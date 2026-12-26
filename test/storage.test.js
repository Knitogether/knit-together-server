const test = require('node:test');
const assert = require('node:assert/strict');
const {imageType,uploadToGCS} = require('../config/storage');
test('image signature and declared type must match', () => {
  const buffer = Buffer.from('89504e470d0a1a0a','hex');
  assert.equal(imageType(buffer),'png');
  assert.throws(()=>imageType(Buffer.from('<html>')));
  assert.throws(()=>uploadToGCS({buffer,mimetype:'image/jpeg'},'test'));
});
