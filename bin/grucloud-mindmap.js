#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { render } from '../src/index.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    output: { type: 'string', short: 'o' },
    help: { type: 'boolean', short: 'h' },
  },
});

if (values.help) {
  console.log('Usage: grucloud-mindmap [input.puml] [-o output.svg]\n\nReads from stdin when no input file is given; writes to stdout when no -o is given.');
  process.exit(0);
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

try {
  const source = positionals[0] ? await readFile(positionals[0], 'utf8') : await readStdin();
  const svg = render()(source);
  if (values.output) await writeFile(values.output, svg);
  else process.stdout.write(svg);
} catch (err) {
  console.error(`grucloud-mindmap: ${err.message}`);
  process.exit(1);
}
