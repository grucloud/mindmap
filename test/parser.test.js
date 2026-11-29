import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/parser.js';

test('parses an OrgMode tree', () => {
  const { root } = parse(`@startmindmap
* Root
** A
*** A1
** B
@endmindmap`);
  assert.equal(root.text, 'Root');
  assert.deepEqual(root.children.map((c) => c.text), ['A', 'B']);
  assert.equal(root.children[0].children[0].text, 'A1');
});

test('arithmetic notation sets sides', () => {
  const { root } = parse(`+ Root
++ R
-- L
--- L1`);
  const [r, l] = root.children;
  assert.equal(r.side, 'right');
  assert.equal(l.side, 'left');
  assert.equal(l.children[0].side, 'left');
});

test('"left side" keyword switches following branches', () => {
  const { root } = parse(`* Root
** R
left side
** L`);
  assert.deepEqual(root.children.map((c) => c.side), ['right', 'left']);
});

test('colors and boxless nodes', () => {
  const { root } = parse(`* Root
**[#Orange] Colored
**_ Boxless`);
  assert.equal(root.children[0].color, '#Orange');
  assert.equal(root.children[1].boxless, true);
});

test('ignores comments and blank lines', () => {
  const { root } = parse(`' comment\n\n* Root\n  ' another\n** A`);
  assert.equal(root.children.length, 1);
});

test('rejects orphan nodes', () => {
  assert.throws(() => parse('* Root\n*** too deep'), /no parent/);
});

test('grucloud vpn-aws-gcp fixture: title, skinparam and tree', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('./fixtures/grucloud-vpn-aws-gcp.puml', import.meta.url), 'utf8');
  const { root, title, skinparams } = parse(src);
  const count = (n) => 1 + n.children.reduce((s, c) => s + count(c), 0);
  assert.equal(title, 'Resources for project vpn-aws-gcp');
  assert.deepEqual(skinparams, { monochrome: 'true' });
  assert.equal(root.text, 'Infra');
  assert.equal(count(root), 31);
  const [aws, google] = root.children;
  assert.equal(aws.side, 'right');
  assert.deepEqual(aws.children.map((c) => [c.text, c.children.length]), [['EC2', 14], ['IAM', 2]]);
  assert.equal(google.side, 'left');
  assert.ok(google.children[0].children.every((c) => c.side === 'left'));
});

test('multiline nodes keep their lines, color, boxless flag and stereotype', () => {
  const { root } = parse(`* Root
**[#pink]:line one
  line two;
***_:boxless
text; <<note>>
**:single;`);
  const [multi, single] = root.children;
  assert.equal(multi.text, 'line one\nline two');
  assert.equal(multi.color, '#pink');
  assert.equal(multi.children[0].boxless, true);
  assert.equal(multi.children[0].stereotype, 'note');
  assert.equal(single.text, 'single');
});

test('unterminated multiline node is an error', () => {
  assert.throws(() => parse('* Root\n**:never ends'), /missing ";"/);
});

test('stereotype on a single-line node', () => {
  const { root } = parse('* Root\n** Leaf <<green>>');
  assert.equal(root.children[0].text, 'Leaf');
  assert.equal(root.children[0].stereotype, 'green');
});

test('title, caption, header, footer and legend', () => {
  const doc = parse(`title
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
* Root`);
  assert.equal(doc.title, 'Multi\nline');
  assert.equal(doc.caption, 'Figure 1');
  assert.deepEqual(doc.header, { text: 'Head', align: 'left' });
  assert.deepEqual(doc.footer, { text: 'Foot', align: 'center' });
  assert.deepEqual(doc.legend, { text: 'Legend text', position: 'top', align: 'right' });
});

test('defaults: header right, legend bottom center', () => {
  const doc = parse('header H\nlegend\nL\nendlegend\n* Root');
  assert.equal(doc.header.align, 'right');
  assert.equal(doc.legend.position, 'bottom');
  assert.equal(doc.legend.align, 'center');
});

test('direction keywords', () => {
  assert.equal(parse('* R').direction, 'left-to-right');
  assert.equal(parse('top to bottom direction\n* R').direction, 'top-to-bottom');
  assert.equal(parse('right to left direction\n* R').direction, 'right-to-left');
});

test('<style> blocks are collected, not parsed as nodes', () => {
  const doc = parse('<style>\nnode {\n  BackgroundColor red\n}\n</style>\n* Root');
  assert.match(doc.style, /BackgroundColor red/);
  assert.equal(doc.root.text, 'Root');
});
