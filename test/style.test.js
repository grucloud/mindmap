import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStyle, nodeStyle, arrowStyle, elementStyle } from '../src/style.js';

const node = (depth, extra = {}) => ({ depth, children: [], boxless: false, stereotype: null, ...extra });

test('nested selectors and both property syntaxes', () => {
  const rules = parseStyle(`mindmapDiagram {
    node {
      BackgroundColor lightGreen
      FontSize: 12;
    }
  }`);
  assert.deepEqual(nodeStyle(rules, node(2)), { background: 'lightGreen', fontSize: 12 });
});

test('specificity: node < depth < stereotype, later wins on ties', () => {
  const rules = parseStyle(`
    .hot { BackgroundColor red }
    :depth(1) { BackgroundColor white }
    node { BackgroundColor gray }
    leafNode { BackgroundColor green }`);
  assert.equal(nodeStyle(rules, node(2, { children: [1] })).background, 'white');
  assert.equal(nodeStyle(rules, node(2)).background, 'green');
  assert.equal(nodeStyle(rules, node(2, { stereotype: 'hot' })).background, 'red');
  assert.equal(nodeStyle(rules, node(3, { children: [1] })).background, 'gray');
});

test('rootNode, boxless, :depth(0) is the root', () => {
  const rules = parseStyle('rootNode { FontStyle bold }\nboxless { FontColor green }\n:depth(0) { FontSize 20 }');
  assert.deepEqual(nodeStyle(rules, node(1, { children: [1] })), { fontStyle: 'bold', fontSize: 20 });
  assert.deepEqual(nodeStyle(rules, node(2, { boxless: true })), { fontColor: 'green' });
});

test('arrow rules, optionally scoped by the target node', () => {
  const rules = parseStyle('arrow { LineColor red }\n:depth(2) { arrow { LineThickness 3 } }');
  assert.deepEqual(arrowStyle(rules, node(2)), { lineColor: 'red' });
  assert.deepEqual(arrowStyle(rules, node(3)), { lineColor: 'red', lineThickness: 3 });
  assert.deepEqual(nodeStyle(rules, node(3)), {});
});

test('element styles and padding / unknown properties', () => {
  const rules = parseStyle('title { FontSize 30 }\nlegend { Padding 4 8; Shadowing 1 }');
  assert.deepEqual(elementStyle(rules, 'title'), { fontSize: 30 });
  assert.deepEqual(elementStyle(rules, 'legend'), { padding: { x: 8, y: 4 } });
});
