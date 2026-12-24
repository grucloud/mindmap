import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { all, first, get, map, pipe, tap } from 'riocuru';
import { render } from '../src/index.js';

const pathOf = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const cli = pathOf('../bin/grucloud-mindmap.js');
const readUtf8 = (path) => readFile(path, 'utf8');
const joinIn = (file) => (dir) => join(dir, file);

/** Run the command with some arguments and standard input: its exit code and output. */
const run = ({ args, input = '' }) => pipe(
  [cli, ...args],
  (command) => spawn(process.execPath, command),
  tap((child) => { child.stdin.end(input); }),
  all({
    code: (child) => pipe(once(child, 'close'), first),
    stdout: pipe(get('stdout'), text),
    stderr: pipe(get('stderr'), text),
  }),
);

const expects = (expected) => (actual) => assert.deepEqual(actual, expected);

test('reads stdin and writes stdout', () => pipe(
  { args: [], input: '* Root\n** é' },
  run,
  expects({ code: 0, stdout: render()('* Root\n** é'), stderr: '' }),
));

test('reads a file and writes another with -o', () => pipe(
  join(tmpdir(), 'mindmap-'),
  mkdtemp,
  joinIn('out.svg'),
  (output) => pipe(
    './fixtures/title.puml',
    pathOf,
    (input) => ({ args: [input, '-o', output] }),
    run,
    expects({ code: 0, stdout: '', stderr: '' }),
    () => [output, pathOf('./fixtures/title.svg')],
    map(readUtf8),
    ([actual, expected]) => assert.equal(actual, expected),
  ),
));

test('--help prints the usage', () => pipe(
  { args: ['--help'] },
  run,
  ({ code, stdout }) => {
    assert.equal(code, 0);
    assert.match(stdout, /^Usage: grucloud-mindmap/);
  },
));

test('an invalid source fails with its line', () => pipe(
  { args: [], input: '* Root\n*** deep' },
  run,
  expects({
    code: 1, stdout: '', stderr: 'grucloud-mindmap: Line 2: node at depth 3 has no parent\n',
  }),
));

test('a missing file fails with a message', () => pipe(
  { args: ['missing.puml'] },
  run,
  ({ code, stderr }) => {
    assert.equal(code, 1);
    assert.match(stderr, /^grucloud-mindmap: ENOENT/);
  },
));
