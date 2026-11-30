import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render } from '../src/index.js';

const src = `@startmindmap
* Root
** Right <&>
left side
** Left
@endmindmap`;

test('renders an svg document', () => {
  const svg = render()(src);
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.equal((svg.match(/<g class="node depth-/g) || []).length, 3);
  assert.equal((svg.match(/<path /g) || []).length, 2);
});

test('escapes text content', () => {
  assert.match(render()(src), /Right &lt;&amp;&gt;/);
});

test('left branches are placed left of the root', () => {
  const svg = render()(src);
  const xs = [...svg.matchAll(/<text x="([\d.]+)"[^>]*>([^<]+)</g)]
    .reduce((acc, [, x, t]) => ({ ...acc, [t]: Number(x) }), {});
  assert.ok(xs.Left < xs.Root && xs.Root < xs['Right &lt;&amp;&gt;']);
});

test('theme overrides apply', () => {
  assert.match(render({ theme: { nodeFill: '#ABCDEF' } })(src), /fill="#ABCDEF"/);
});

test('empty input gives an empty svg', () => {
  assert.match(render()(''), /width="0"/);
});

test('named colors drop the PlantUML # prefix, hex colors keep it', () => {
  const svg = render()('* Root\n**[#lightgreen] A\n**[#FFAA00] B');
  assert.match(svg, /fill="lightgreen"/);
  assert.match(svg, /fill="#FFAA00"/);
});

test('skinparam monochrome ignores inline colors; explicit theme wins over skinparam', () => {
  const src = 'skinparam monochrome true\n* Root\n**[#FFAA00] A';
  assert.doesNotMatch(render()(src), /#FFAA00/);
  assert.match(render({ theme: { monochrome: false } })(src), /#FFAA00/);
});

test('CJK characters are measured as full width', async () => {
  const { estimateText } = await import('../src/measure.js');
  const font = { fontSize: 10 };
  assert.equal(estimateText('日本語', font).width, 30);
  assert.ok(estimateText('日本語', font).width > estimateText('abc', font).width * 1.5);
});

test('render is curried: render(options) returns a reusable renderer', () => {
  const toSvg = render({ theme: { nodeFill: '#123456' } });
  assert.equal(typeof toSvg, 'function');
  assert.match(toSvg('* A'), /fill="#123456"/);
  assert.match(toSvg('* B'), />B</);
  assert.equal(render()('* A'), render({})('* A'));
});

test('render composes with Array.prototype.map and pipelines', () => {
  const pipe = (fns) => (x) => fns.reduce((acc, f) => f(acc), x);
  const svgs = ['* A', '* B'].map(render());
  assert.equal(svgs.length, 2);
  const width = pipe([render(), (svg) => Number(/width="(\d+)"/.exec(svg)[1])])('* A');
  assert.ok(width > 0);
});

test('calling render with the source directly gives a helpful error', () => {
  assert.throws(() => render('* Root'), /render\(options\)\(source\)/);
  assert.throws(() => render(42), TypeError);
});
