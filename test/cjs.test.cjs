// CommonJS consumers load the ES module through require(esm),
// available without flags since Node 20.19 / 22.12.
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('require() of the package works from CommonJS', () => {
  const lib = require('plantuml-mindmap-svg');
  assert.equal(typeof lib.render, 'function');
  assert.equal(typeof lib.parse, 'function');
  assert.match(lib.render('* Root\n** Child'), /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
});
