// CommonJS consumers load the ES module through require(esm)
// (no flag needed on Node 22.12+, the minimum this package supports).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const lib = require('@grucloud/mindmap');
const { defaultTheme, estimateText, parse, render } = lib;

test('require() of the package works from CommonJS', () => {
  assert.ok(render instanceof Function);
  assert.ok(parse instanceof Function);
  // These exports and no others
  assert.deepEqual({ ...lib }, { defaultTheme, estimateText, parse, render });
  assert.match(render()('* Root\n** Child'), /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
});
