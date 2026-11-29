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
