import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  all,
  eq,
  every,
  filter,
  flatMap,
  get,
  keys,
  lt,
  lte,
  map,
  or,
  pipe,
  size,
  switchCase,
  tap,
  join,
  trim,
  compact,
} from 'riocuru';
import { parseInline, parseCreole, layoutText } from '../src/creole.js';
import { estimateText } from '../src/measure.js';

const equals = (expected) => tap((actual) => assert.deepEqual(actual, expected));
const flat = map(switchCase(get('icon'), ({ icon }) => `<&${icon}>`, get('text')));
const inlineTexts = pipe(parseInline(), flat);

test('wiki-style markup', () => pipe(
  'a **b** //c// ""d"" --e-- __f__ ~~g~~',
  parseInline(),
  tap(pipe(flat, equals(['a ', 'b', ' ', 'c', ' ', 'd', ' ', 'e', ' ', 'f', ' ', 'g']))),
  filter((_, i) => i % 2),
  map(pipe(get('style'), compact, keys)),
  equals([['bold'], ['italic'], ['mono'], ['strike'], ['underline'], ['wave']]),
));

test('unmatched markers and unknown tags stay literal', () => {
  pipe('a -- b', inlineTexts, equals(['a -- b']));
  pipe('<svg> & <&nope>', inlineTexts, equals(['<svg> & <&nope>']));
  // Names that every object inherits are not icons
  pipe('<&constructor>', inlineTexts, equals(['<&constructor>']));
});

test('html tags nest and restore', () => pipe(
  '<color:red>r <b>rb</b></color> n',
  parseInline(),
  map(all([get('text'), get('style.color', null), pipe(get('style.bold'), Boolean)])),
  equals([['r ', 'red', false], ['rb', 'red', true], [' n', null, false]]),
));

test('escape, monospace disables markup, icons, sizes', () => {
  pipe('~**x~**', inlineTexts, equals(['**x**']));
  pipe('""**x**""', inlineTexts, equals(['**x**']));
  pipe('<&star> hi', inlineTexts, equals(['<&star>', ' hi']));
  pipe('<size:20>big</size>', parseInline(), get('0.style.size'), equals(20));
});

test('line markup: bullets, numbers, separators, headings, code, unicode escapes', () => pipe(
  '* a\n** b\n# one\n# two\n----\n= H\n<code>\n  x<U+003B>\n</code>',
  parseCreole,
  tap(pipe(
    map(switchCase(eq(get('type'), 'hr'), 'hr', ({ indent, marker }) => `${indent}${marker ?? ''}`)),
    equals(['1•', '2•', '11.', '12.', 'hr', '0', '0']),
  )),
  get('6.runs.0'),
  tap(pipe(get('text'), equals('  x;'))),
  get('style.mono'),
  equals(true),
));

test('wrapping respects max width and keeps words whole', () => pipe(
  'one two three four five six',
  parseCreole,
  layoutText({ base: { fontSize: 10, fontFamily: 'sans-serif' }, measureText: estimateText, maxWidth: 60 }),
  get('lines'),
  tap(pipe(size, lt(1), equals(true))),
  tap(pipe(every(or(pipe(get('width'), (width) => lte(width, 60)()), eq(get('items.length'), 1))), equals(true))),
  flatMap(pipe(get('items'), map(pipe(get('run.text'), trim)))),
  join(' '),
  equals('one two three four five six'),
));
