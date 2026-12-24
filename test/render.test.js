import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callProp, get, gt, isFunction, lt, map, pipe, size, tap } from 'riocuru';
import { estimateText, render } from '../src/index.js';

const equals = (expected) => tap((actual) => assert.deepEqual(actual, expected));
const like = (pattern) => tap((actual) => assert.match(actual, pattern));
const unlike = (pattern) => tap((actual) => assert.doesNotMatch(actual, pattern));
const countOf = (pattern) => pipe(callProp('matchAll', pattern), Array.from, size);
const isTrue = tap((actual) => assert.equal(actual, true));

const src = `@startmindmap
* Root
** Right <&>
left side
** Left
@endmindmap`;

test('renders an svg document', () => pipe(
  src,
  render(),
  like(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/),
  tap(pipe(countOf(/<g class="node depth-/g), equals(3))),
  tap(pipe(countOf(/<path /g), equals(2))),
));

test('escapes text content', () => pipe(src, render(), like(/Right &lt;&amp;&gt;/)));

test('left branches are placed left of the root', () => pipe(
  src,
  render(),
  callProp('matchAll', /<text x="([\d.]+)"[^>]*>([^<]+)</g),
  Array.from,
  map(([, x, text]) => [text, Number(x)]),
  Object.fromEntries,
  tap(pipe(lt(get('Left'), get('Root')), isTrue)),
  tap(pipe(lt(get('Root'), get(['Right &lt;&amp;&gt;'])), isTrue)),
));

test('theme overrides apply', () => pipe(
  src,
  render({ theme: { nodeFill: '#ABCDEF' } }),
  like(/fill="#ABCDEF"/),
));

test('empty input gives an empty svg', () => pipe('', render(), like(/width="0"/)));

test('named colors drop the PlantUML # prefix, hex colors keep it', () => pipe(
  '* Root\n**[#lightgreen] A\n**[#FFAA00] B',
  render(),
  like(/fill="lightgreen"/),
  like(/fill="#FFAA00"/),
));

test('skinparam monochrome ignores inline colors; explicit theme wins over skinparam', () => pipe(
  'skinparam monochrome true\n* Root\n**[#FFAA00] A',
  tap(pipe(render(), unlike(/#FFAA00/))),
  tap(pipe(render({ theme: { monochrome: false } }), like(/#FFAA00/))),
));

const widthAt10 = (text) => estimateText(text, { fontSize: 10 }).width;

test('CJK characters are measured as full width', () => {
  pipe('日本語', widthAt10, equals(30));
  pipe('abc', widthAt10, (width) => width * 1.5, gt(30), isTrue);
});

test('render is curried: render(options) returns a reusable renderer', () => pipe(
  { theme: { nodeFill: '#123456' } },
  render,
  tap(pipe(isFunction, isTrue)),
  (toSvg) => {
    pipe('* A', toSvg, like(/fill="#123456"/));
    pipe('* B', toSvg, like(/>B</));
    pipe('* A', render({}), (svg) => pipe('* A', render(), equals(svg)));
  },
));

test('render composes with Array.prototype.map and pipelines', () => {
  assert.equal(['* A', '* B'].map(render()).length, 2);
  pipe('* A', render(), (svg) => /width="(\d+)"/.exec(svg)[1], Number, lt(0), isTrue);
});

test('a waved underline, icons and a legend are drawn', () => pipe(
  'legend top\nL\nendlegend\n* ~~wave~~ <&star>',
  render(),
  like(/<path class="wave" d="M/),
  like(/<g class="icon icon-star"/),
  like(/<g class="legend">/),
));

test('calling render with the source directly gives a helpful error', () => {
  assert.throws(() => render('* Root'), /render\(options\)\(source\)/);
  assert.throws(() => render(42), TypeError);
  assert.throws(() => render(null), TypeError);
});
