#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { text } from 'node:stream/consumers';
import { parseArgs } from 'node:util';
import { get, pipe, switchCase, tryCatch } from 'riocuru';
import { render } from '../src/index.js';

const USAGE = `Usage: grucloud-mindmap [input.puml] [-o output.svg]

Reads from stdin when no input file is given; writes to stdout when no -o is given.`;

const readUtf8 = (path) => readFile(path, 'utf8');
const readSource = pipe(get('positionals.0'), switchCase(Boolean, readUtf8, () => text(process.stdin)));

const writeSvg = (path) => (svg) => pipe(
  svg,
  switchCase(() => path, () => writeFile(path, svg), () => process.stdout.write(svg)),
);

const convert = tryCatch(
  (args) => pipe(args, readSource, render(), writeSvg(args.values.output)),
  (error) => {
    console.error(`grucloud-mindmap: ${error.message}`);
    process.exit(1);
  },
);

pipe(
  {
    allowPositionals: true,
    options: {
      output: { type: 'string', short: 'o' },
      help: { type: 'boolean', short: 'h' },
    },
  },
  parseArgs,
  switchCase(get('values.help'), () => console.log(USAGE), convert),
);
