import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { all, eq, every, get, map, pipe, pluck, reduce, size, tap } from 'riocuru';
import { parse } from '../src/parser.js';

const equals = (expected) => tap((actual) => assert.deepEqual(actual, expected));
/** Check the value at each path. */
const has = (expected) => tap((actual) => pipe(
  expected,
  map((value, path) => pipe(actual, get(path), equals(value))),
));
const parsing = (source) => () => parse(source);

test('parses an OrgMode tree', () => pipe(
  `@startmindmap
* Root
** A
*** A1
** B
@endmindmap`,
  parse,
  get('root'),
  has({ text: 'Root', 'children.0.children.0.text': 'A1' }),
  get('children'),
  pluck('text'),
  equals(['A', 'B']),
));

test('arithmetic notation sets sides', () => pipe(
  `+ Root
++ R
-- L
--- L1`,
  parse,
  has({
    'root.children.0.side': 'right',
    'root.children.1.side': 'left',
    'root.children.1.children.0.side': 'left',
  }),
));

test('"left side" keyword switches following branches', () => pipe(
  `* Root
** R
left side
** L`,
  parse,
  get('root.children'),
  pluck('side'),
  equals(['right', 'left']),
));

test('colors and boxless nodes', () => pipe(
  `* Root
**[#Orange] Colored
**_ Boxless`,
  parse,
  has({ 'root.children.0.color': '#Orange', 'root.children.1.boxless': true }),
));

test('ignores comments and blank lines', () => pipe(
  `' comment\n\n* Root\n  ' another\n** A`,
  parse,
  get('root.children'),
  size,
  equals(1),
));

test('rejects orphan nodes', () => assert.throws(parsing('* Root\n*** too deep'), /no parent/));

test('errors name the line, and the first one is reported', () => {
  assert.throws(parsing('* Root\n*** deep\n**:never ends'), {
    name: 'SyntaxError',
    message: 'Line 2: node at depth 3 has no parent',
  });
  assert.throws(parsing('* Root\n* Other'), /^SyntaxError: Line 2: only one root node is allowed$/);
  assert.throws(parsing('* Root\ngarbage'), /^SyntaxError: Line 2: cannot parse "garbage"$/);
  assert.throws(parsing('legend\nL'), /^SyntaxError: Line 1: unterminated legend$/);
});

const countNodes = (node) => pipe(node, get('children'), reduce((count, child) => count + countNodes(child), 1));

test('grucloud vpn-aws-gcp fixture: title, skinparam and tree', () => pipe(
  readFile(new URL('./fixtures/grucloud-vpn-aws-gcp.puml', import.meta.url), 'utf8'),
  parse,
  has({
    title: 'Resources for project vpn-aws-gcp',
    skinparams: { monochrome: 'true' },
    'root.text': 'Infra',
    'root.children.0.side': 'right',
    'root.children.1.side': 'left',
  }),
  get('root'),
  tap(pipe(countNodes, equals(31))),
  tap(pipe(
    get('children.0.children'),
    map(all([get('text'), get('children.length')])),
    equals([['EC2', 14], ['IAM', 2]]),
  )),
  get('children.1.children.0.children'),
  every(eq(get('side'), 'left')),
  equals(true),
));

test('multiline nodes keep their lines, color, boxless flag and stereotype', () => pipe(
  `* Root
**[#pink]:line one
  line two;
***_:boxless
text; <<note>>
**:single;`,
  parse,
  get('root.children'),
  has({
    '0.text': 'line one\nline two',
    '0.color': '#pink',
    '0.children.0.boxless': true,
    '0.children.0.stereotype': 'note',
    '1.text': 'single',
  }),
));

test('unterminated multiline node is an error', () =>
  assert.throws(parsing('* Root\n**:never ends'), /missing ";"/));

test('stereotype on a single-line node', () => pipe(
  '* Root\n** Leaf <<green>>',
  parse,
  has({ 'root.children.0.text': 'Leaf', 'root.children.0.stereotype': 'green' }),
));

test('title, caption, header, footer and legend', () => pipe(
  `title
Multi
line
end title
caption Figure 1
left header
Head
endheader
footer Foot
legend top right
Legend text
endlegend
* Root`,
  parse,
  has({
    title: 'Multi\nline',
    caption: 'Figure 1',
    header: { text: 'Head', align: 'left' },
    footer: { text: 'Foot', align: 'center' },
    legend: { text: 'Legend text', position: 'top', align: 'right' },
  }),
));

test('defaults: header right, legend bottom center', () => pipe(
  'header H\nlegend\nL\nendlegend\n* Root',
  parse,
  has({ 'header.align': 'right', 'legend.position': 'bottom', 'legend.align': 'center' }),
));

test('direction keywords', () => {
  pipe('* R', parse, has({ direction: 'left-to-right' }));
  pipe('top to bottom direction\n* R', parse, has({ direction: 'top-to-bottom' }));
  pipe('right to left direction\n* R', parse, has({ direction: 'right-to-left' }));
});

test('<style> blocks are collected, not parsed as nodes', () => pipe(
  '<style>\nnode {\n  BackgroundColor red\n}\n</style>\n* Root',
  parse,
  tap(({ style }) => assert.match(style, /BackgroundColor red/)),
  has({ 'root.text': 'Root' }),
));
