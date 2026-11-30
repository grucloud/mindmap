// CommonJS consumers load the ES module through require(esm)
// (no flag needed on Node 22.12+, the minimum this package supports).
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('require() of the package works from CommonJS', () => {
  const lib = require('@grucloud/mindmap');
  assert.equal(typeof lib.render, 'function');
  assert.equal(typeof lib.parse, 'function');
  assert.deepEqual(Object.keys(lib).sort(), ['defaultTheme', 'estimateText', 'parse', 'render']);
  assert.match(lib.render()('* Root\n** Child'), /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
});
