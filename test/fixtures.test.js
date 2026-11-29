import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, layout, render, defaultTheme } from '../src/index.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

// Source: https://github.com/grucloud/grucloud/blob/main/examples/cross-cloud/vpn-aws-gcp/artifacts/resources-mindmap.puml
const grucloud = fixture('grucloud-vpn-aws-gcp.puml');

const countNodes = (n) => 1 + n.children.reduce((s, c) => s + countNodes(c), 0);

test('grucloud vpn-aws-gcp: parses title, skinparam and tree', () => {
  const { root, title, skinparams } = parse(grucloud);
  assert.equal(title, 'Resources for project vpn-aws-gcp');
  assert.deepEqual(skinparams, { monochrome: 'true' });
  assert.equal(root.text, 'Infra');
  assert.equal(countNodes(root), 31);

  const [aws, google] = root.children;
  assert.equal(aws.text, 'aws');
  assert.equal(aws.side, 'right');
  assert.deepEqual(aws.children.map((c) => [c.text, c.children.length]), [['EC2', 14], ['IAM', 2]]);
  assert.equal(google.text, 'google');
  assert.equal(google.side, 'left');
  assert.equal(google.children[0].text, 'compute');
  assert.equal(google.children[0].children.length, 9);
  assert.ok(google.children[0].children.every((c) => c.side === 'left'));
});

test('grucloud vpn-aws-gcp: layout has no overlapping boxes', () => {
  const { root } = parse(grucloud);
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

test('grucloud vpn-aws-gcp: renders svg with title, all nodes and edges', () => {
  const svg = render(grucloud);
  assert.match(svg, /<text class="title"[^>]*>Resources for project vpn-aws-gcp<\/text>/);
  assert.equal((svg.match(/<g class="node depth-/g) || []).length, 31);
  assert.equal((svg.match(/<path /g) || []).length, 30);
  assert.match(svg, />SecurityGroupRuleIngress \(3\)</);
});
