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
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { parse, render, defaultTheme } from '../src/index.js';
import { layout } from '../src/layout.js';

const dir = fileURLToPath(new URL('./fixtures/', import.meta.url));
const update = process.env.UPDATE_SNAPSHOTS === '1';
const fixtures = readdirSync(dir).filter((f) => f.endsWith('.puml')).sort();

test('fixtures directory is not empty', () => {
  assert.ok(fixtures.length > 0);
});

for (const file of fixtures) {
  const name = file.slice(0, -'.puml'.length);
  const source = readFileSync(join(dir, file), 'utf8');
  const snapshotPath = join(dir, `${name}.svg`);

  test(`${name}: svg matches snapshot`, (t) => {
    const actual = render()(source);
    if (update) {
      writeFileSync(snapshotPath, actual);
      t.diagnostic(`wrote ${name}.svg`);
      return;
    }
    assert.ok(existsSync(snapshotPath), `missing snapshot ${name}.svg (run: npm run test:update)`);
    assert.equal(actual, readFileSync(snapshotPath, 'utf8'));
  });

  test(`${name}: no overlapping boxes`, () => {
    const { root } = parse(source);
    if (!root) return;
    const { nodes } = layout(root, defaultTheme);
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        const overlap = a.x < b.x + b.width && b.x < a.x + a.width
          && a.y < b.y + b.height && b.y < a.y + a.height;
        assert.ok(!overlap, `"${a.source.text}" overlaps "${b.source.text}"`);
      }
    }
  });
}
