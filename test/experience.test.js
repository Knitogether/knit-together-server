const test = require('node:test');
const assert = require('node:assert/strict');
const { advance } = require('../src/services/experience');
test('linear 3h, 6h levels with rollover', () => {
  assert.deepEqual(advance({},10800), {level:1,exp:0});
  assert.deepEqual(advance({},32400), {level:2,exp:0});
  assert.deepEqual(advance({level:0,exp:99},324), {level:1,exp:1});
});
