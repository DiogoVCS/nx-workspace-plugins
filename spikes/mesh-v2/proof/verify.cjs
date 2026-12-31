const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
module.exports = (file) => {
  const expected = require('./gateway16/package-lock.json').packages[
    'node_modules/@lab/mesh-v2'
  ].integrity;
  const digest =
    'sha512-' +
    createHash('sha512').update(readFileSync(file)).digest('base64');
  assert.equal(digest, expected, 'Unexpected Mesh archive');
  console.log('Verified', digest);
};
