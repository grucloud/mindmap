import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInline, parseCreole, layoutText } from '../src/creole.js';
import { estimateText } from '../src/measure.js';

const flat = (runs) => runs.map((r) => (r.icon ? `<&${r.icon}>` : r.text));

test('wiki-style markup', () => {
  const runs = parseInline('a **b** //c// ""d"" --e-- __f__ ~~g~~');
  assert.deepEqual(flat(runs), ['a ', 'b', ' ', 'c', ' ', 'd', ' ', 'e', ' ', 'f', ' ', 'g']);
  const styles = runs.filter((_, i) => i % 2).map((r) => Object.keys(r.style).filter((k) => r.style[k]));
  assert.deepEqual(styles, [['bold'], ['italic'], ['mono'], ['strike'], ['underline'], ['wave']]);
});

test('unmatched markers and unknown tags stay literal', () => {
  assert.deepEqual(flat(parseInline('a -- b')), ['a -- b']);
  assert.deepEqual(flat(parseInline('<svg> & <&nope>')), ['<svg> & <&nope>']);
});

test('html tags nest and restore', () => {
  const runs = parseInline('<color:red>r <b>rb</b></color> n');
  assert.deepEqual(runs.map((r) => [r.text, r.style.color ?? null, Boolean(r.style.bold)]),
    [['r ', 'red', false], ['rb', 'red', true], [' n', null, false]]);
});

test('escape, monospace disables markup, icons, sizes', () => {
  assert.deepEqual(flat(parseInline('~**x~**')), ['**x**']);
  assert.deepEqual(flat(parseInline('""**x**""')), ['**x**']);
  assert.deepEqual(flat(parseInline('<&star> hi')), ['<&star>', ' hi']);
  assert.equal(parseInline('<size:20>big</size>')[0].style.size, 20);
});

test('line markup: bullets, numbers, separators, headings, code, unicode escapes', () => {
  const blocks = parseCreole('* a\n** b\n# one\n# two\n----\n= H\n<code>\n  x<U+003B>\n</code>');
  assert.deepEqual(blocks.map((b) => (b.type === 'hr' ? 'hr' : `${b.indent}${b.marker ?? ''}`)),
    ['1•', '2•', '11.', '12.', 'hr', '0', '0']);
  assert.equal(blocks[6].runs[0].text, '  x;');
  assert.equal(blocks[6].runs[0].style.mono, true);
});

test('wrapping respects max width and keeps words whole', () => {
  const base = { fontSize: 10, fontFamily: 'sans-serif' };
  const box = layoutText(parseCreole('one two three four five six'), base, estimateText, 60);
  assert.ok(box.lines.length > 1);
  for (const line of box.lines) assert.ok(line.width <= 60 || line.items.length === 1);
  const words = box.lines.flatMap((l) => l.items.map((i) => i.run.text.trim())).join(' ');
  assert.equal(words, 'one two three four five six');
});
