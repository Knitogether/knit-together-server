const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const axios = require('axios');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
process.env.JWT_SECRET = require('node:crypto').randomUUID();
const redis = require('../config/redis');

test('OAuth adapters to API, private room, refresh and logout', { skip: !process.env.KNIT_TEST_PORT }, async t => {
  const sessions = new Map();
  for (const [method,name] of [['set','set'],['get','get'],['del','delete']]) {
    t.mock.method(redis, method, (...args) => sessions[name](...args));
  }
  t.mock.method(OAuth2Client.prototype, 'getToken', async () => ({tokens:{id_token:'stub',access_token:'stub'}}));
  t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async () => ({
    getPayload: () => ({sub:'g', email:'g@example.org', name:'Google'})
  }));
  t.mock.method(axios, 'post', async () => ({data:{access_token:'stub'}}));
  t.mock.method(axios, 'get', async () => ({data:{response:{id:'n',email:'n@example.org',nickname:'Naver'}}}));
  await mongoose.connect('mongodb://127.0.0.1:'+Number(process.env.KNIT_TEST_PORT)+'/knit_api_'+process.pid);
  let ready = false;
  const app = require('../src/app')(() => ready);
  const server = app.listen(0,'127.0.0.1');
  t.after(async () => {
    server.close();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  await new Promise(resolve => server.once('listening',resolve));
  const call = (url, body, token, method = 'POST') => fetch('http://127.0.0.1:'+server.address().port+'/api/'+url, {
    method, headers:{'Content-Type':'application/json', Authorization:'Bearer '+token}, body:JSON.stringify(body)
  });
  const health = () => fetch('http://127.0.0.1:'+server.address().port+'/health');
  assert.equal((await health()).status,503);
  ready = true;
  assert.equal((await health()).status,200);
  const login = async provider => {
    const response = await call('auth/'+provider,{code:'test',state:'state'});
    assert.equal(response.status,200);
    return response.json();
  };
  const google = await login('google');
  const naver = await login('naver');
  await login('naver');
  assert.equal(await User.countDocuments(),2);
  assert.equal(await User.countDocuments({accessToken:{$exists:true}}),0);
  for (const body of [{title:' '},{title:'x',isPrivate:'maybe'},{title:'x',description:'x'.repeat(31)}]) {
    assert.equal((await call('room/create',body,google.accessToken)).status,400);
  }
  assert.equal((await call('user/edit',{ name:{} },google.accessToken,'PATCH')).status,400);
  const created = await call('room/create',{title:'Private',isPrivate:true,password:'secret'},google.accessToken);
  assert.equal(created.status,201);
  const {roomId} = await created.json();
  const route = 'room/verify/'+roomId;
  assert.equal((await call(route,{password:'wrong'},naver.accessToken)).status,400);
  assert.equal((await call(route,{password:'secret'},naver.accessToken)).status,200);
  const wip = await (await call('user/wip',undefined,naver.accessToken,'GET')).json();
  assert.equal(wip.userRooms[0].id,roomId);
  assert.equal('password' in wip.userRooms[0],false);
  const refresh = () => call('auth/refresh',{refreshToken:google.refreshToken});
  assert.equal((await refresh()).status,200);
  assert.equal((await call('user/me',undefined,google.accessToken,'GET')).status,200);
  assert.equal((await call('auth/logout',{},google.accessToken)).status,200);
  assert.equal((await refresh()).status,403);
  assert.equal((await call('user/me',undefined,google.accessToken,'GET')).status,401);
});
