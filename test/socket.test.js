const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');
const client = require('socket.io-client');
const User = require('../models/User');
const Room = require('../models/Room');
const jwt = require('../src/services/jwtService');
const { initWebSocket } = require('../src/websocket/websocket');
const ws = require('../src/websocket/presence');
const wait = (socket, event) => new Promise((resolve,reject) => {
  const timer = setTimeout(() => reject(Error('Timeout: '+event)),4000);
  socket.once(event, data => { clearTimeout(timer); resolve(data); });
});

test('socket capacity, duplicate, chat, signaling, kick, succession', { skip: !process.env.KNIT_TEST_PORT }, async t => {
  await mongoose.connect('mongodb://127.0.0.1:'+Number(process.env.KNIT_TEST_PORT)+'/knit_ws_'+process.pid);
  const server = http.createServer();
  const io = initWebSocket(server);
  const sockets = [];
  t.after(async () => {
    sockets.forEach(s=>s.close());
    await io.close();
    await new Promise(resolve=>setTimeout(resolve,100));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  t.mock.method(jwt,'verifyToken',async userId=>({userId,sid:userId}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const ids = (await User.insertMany(Array.from({length:5},(_,i)=>({
    email:i+'@example.org',name:'test'+i,provider:'test',providerId:String(i)
  })))).map(u=>u.id);
  const {id:roomId} = await Room.create({title:'test',participants:[{userId:ids[0],role:'Host'}]});
  async function join(token, connectionId) {
    const s = client('http://127.0.0.1:'+server.address().port,{auth:{token},transports:['websocket'],reconnection:false});
    sockets.push(s);
    await wait(s,'connect');
    const outcome = new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('join timeout')),4000);
      for (const e of ['connect-members','error']) s.once(e,data=>{clearTimeout(timer);resolve(data.code || 'ok')});
    });
    s.emit('join',{roomId,connectionId});
    return {s,token,result:await outcome};
  }
  const connectionId = require('node:crypto').randomUUID();
  let host = (await join(ids[0], connectionId)).s;
  assert.equal((await join(ids[0])).result,'JOIN_005');
  const joined = await Promise.all(ids.slice(1).map(join));
  assert.equal(joined.filter(x=>x.result==='JOIN_004').length,1);
  assert.equal(ws.count(roomId),4);
  const [one,two] = joined.filter(x=>x.result==='ok');
  // A new tab must not replace a live peer. A reconnect with the same key can.
  assert.equal((await join(ids[0],require('node:crypto').randomUUID())).result,'JOIN_005');
  const oldClosed = wait(host,'disconnect');
  const replacement = await join(ids[0],connectionId);
  assert.equal(replacement.result,'ok');
  await oldClosed;
  host = replacement.s;
  assert.equal(ws.count(roomId),4);
  assert.equal(ws.rooms.get(roomId).get(ids[0]).profile.isHost,true);
  assert.equal((await Room.findById(roomId)).participants.length,4);
  const message = wait(one.s,'new-message');
  host.emit('send-broadcast',{content:'hello'});
  assert.equal((await message).content,'hello');
  const signal = wait(host,'offer');
  one.s.emit('offer',{targetId:ids[0],offer:'sample'});
  assert.equal((await signal).senderId,one.token);
  const dm = wait(one.s,'new-message');
  host.emit('send-dm',{recipientId:one.token,content:'private'});
  assert.equal((await dm).isPrivate,true);
  for (const [event,field] of [['answer','answer'],['ICE','ice']]) {
    const result = wait(one.s,event);
    host.emit(event,{targetId:one.token,[field]:'sample'});
    assert.deepEqual(await result,{senderId:ids[0],[field]:'sample'});
  }
  const kicked = wait(one.s,'kicked');
  const disconnected = wait(one.s,'disconnect');
  host.emit('kick',one.token);
  await kicked; await disconnected;
  assert.equal((await join(one.token)).result,'JOIN_003');
  const update = wait(two.s,'participants-info');
  await ws.removeMember(roomId,ids[0]);
  const {user,members} = await update;
  assert.equal([user,...members].filter(p=>p.isHost).length,1);
  assert.equal(ws.count(roomId),2);
});

test('transport loss rejoins private room; kick prevents automatic return', { skip: !process.env.KNIT_TEST_PORT }, async t => {
  await mongoose.connect('mongodb://127.0.0.1:'+Number(process.env.KNIT_TEST_PORT)+'/knit_rejoin_'+process.pid);
  const server = http.createServer();
  const io = initWebSocket(server);
  const sockets = [];
  t.after(async () => {
    sockets.forEach(s => s.close());
    await io.close();
    await new Promise(resolve => setTimeout(resolve,100));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  t.mock.method(jwt,'verifyToken',async userId => ({userId,sid:userId}));
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const [host,guest] = await User.insertMany(['host','guest'].map(name => ({
    name,email:name+'@example.org',provider:'test',providerId:name
  })));
  const {id:roomId} = await Room.create({title:'private',isPrivate:true,password:await require('bcrypt').hash('test',4),
    participants:[{userId:host.id,role:'Host'}]});
  function connect(token,password) {
    const socket = client('http://127.0.0.1:'+server.address().port,{
      auth:{token},transports:['websocket'],reconnectionDelay:30,randomizationFactor:0
    });
    const connectionId = require('node:crypto').randomUUID();
    socket.on('connect',()=>{
      socket.emit('join',{roomId,connectionId,password});
      password = undefined;
    });
    sockets.push(socket);
    return socket;
  }
  const a = connect(host.id);
  await wait(a,'participants-info');
  const b = connect(guest.id,'test');
  await wait(b,'participants-info');
  for(let i=0;i<2;i++) {
    const before = b.id;
    const info = wait(b,'participants-info');
    const left = wait(a,'disconnect-member');
    b.io.engine.close();
    assert.equal(await left,guest.id);
    assert.equal((await info).members[0].isHost,true);
    assert.notEqual(b.id,before);
    assert.equal(ws.count(roomId),2);
    const received = wait(a,'new-message');
    b.emit('send-broadcast',{content:'back'});
    assert.equal((await received).content,'back');
  }
  const gone = wait(b,'disconnect');
  a.emit('kick',guest.id);
  assert.equal(await gone,'io server disconnect');
  assert.equal(b.active,false);
  assert.equal((await Room.findById(roomId)).participants.length,1);
});
