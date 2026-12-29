/**
 * Snapshot tests: every test/fixtures/<name>.puml is rendered and compared
 * byte-for-byte with test/fixtures/<name>.svg.
 *
 * To create missing snapshots or refresh changed ones, run:
 *   npm run test:update
 * then review the .svg diffs before committing.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import {
  and,
  append,
  callProp,
  eq,
  filter,
  forEach,
  get,
  isEmpty,
  lt,
  map,
  not,
  pipe,
  switchCase,
  tap,
  tryCatch,
  when,
  endsWith,
  slice,
} from 'riocuru';
import { parse, render, defaultTheme } from '../src/index.js';
import { layout } from '../src/layout.js';

const isUpdate = eq(process.env.UPDATE_SNAPSHOTS, '1');
const fixture = (file) => new URL(`./fixtures/${file}`, import.meta.url);
const readUtf8 = (url) => readFile(url, 'utf8');
const readSource = pipe(append('.puml'), fixture, readUtf8);
const write = (content) => (url) => writeFile(url, content);
const report = (t) => (message) => t.diagnostic(message);
const isOk = (message) => (value) => assert.ok(value, message);
const equals = (expected) => (actual) => assert.equal(actual, expected);

const readSnapshot = (name) => pipe(
  name,
  append('.svg'),
  tryCatch(pipe(fixture, readUtf8), () => assert.fail(`missing snapshot ${name}.svg (run: npm run test:update)`)),
);

const updateSnapshot = ({ name, t }) => (svg) => pipe(
  name,
  append('.svg'),
  fixture,
  write(svg),
  () => `wrote ${name}.svg`,
  report(t),
);

const checkSnapshot = ({ name }) => (svg) => pipe(
  name,
  readSnapshot,
  (expected) => pipe(svg, equals(expected)),
);

const testSnapshot = (name) => (t) => pipe(
  name,
  readSource,
  render(),
  switchCase(isUpdate, updateSnapshot({ name, t }), checkSnapshot({ name })),
);

const overlaps = (a) => (b) => and(
  lt(a.x, b.x + b.width),
  lt(b.x, a.x + a.width),
  lt(a.y, b.y + b.height),
  lt(b.y, a.y + a.height),
)();

const checkNoOverlap = forEach((a, i, nodes) => pipe(
  nodes,
  slice(i + 1),
  forEach((b) => assert.ok(!overlaps(a)(b), `"${a.source.text}" overlaps "${b.source.text}"`)),
));

const testOverlap = (name) => () => pipe(
  name,
  readSource,
  parse,
  get('root'),
  when(Boolean, pipe(layout({ theme: defaultTheme }), get('nodes'), checkNoOverlap)),
);

test('fixtures', (t) => pipe(
  '',
  fixture,
  readdir,
  filter(endsWith('.puml')),
  map(slice(0, -'.puml'.length)),
  callProp('toSorted'),
  tap(pipe(not(isEmpty), isOk('no fixtures'))),
  map((name) => Promise.all([
    t.test(`${name}: svg matches snapshot`, testSnapshot(name)),
    t.test(`${name}: no overlapping boxes`, testOverlap(name)),
  ])),
));
