import { test } from 'node:test';
import assert from 'node:assert/strict';
import { get, objOf, pipe, tap } from 'riocuru';
import { parseStyle, nodeStyle, arrowStyle, elementStyle } from '../src/style.js';

const equals = (expected) => tap((actual) => assert.deepEqual(actual, expected));
const node = (fields) => ({ children: [], boxless: false, stereotype: null, ...fields });
const parent = (depth) => node({ depth, children: [1] });
const leaf = pipe(objOf('depth'), node);

test('nested selectors and both property syntaxes', () => pipe(
  `mindmapDiagram {
    node {
      BackgroundColor lightGreen
      FontSize: 12;
    }
  }`,
  parseStyle,
  (rules) => pipe(2, leaf, nodeStyle(rules)),
  equals({ background: 'lightGreen', fontSize: 12 }),
));

test('specificity: node < depth < stereotype, later wins on ties', () => pipe(
  `
    .hot { BackgroundColor red }
    :depth(1) { BackgroundColor white }
    node { BackgroundColor gray }
    leafNode { BackgroundColor green }`,
  parseStyle,
  (rules) => pipe(nodeStyle(rules), get('background')),
  (background) => {
    pipe(2, parent, background, equals('white'));
    pipe(2, leaf, background, equals('green'));
    pipe({ depth: 2, stereotype: 'hot' }, node, background, equals('red'));
    pipe(3, parent, background, equals('gray'));
  },
));

test('rootNode, boxless, :depth(0) is the root', () => pipe(
  'rootNode { FontStyle bold }\nboxless { FontColor green }\n:depth(0) { FontSize 20 }',
  parseStyle,
  nodeStyle,
  (styleOf) => {
    pipe(1, parent, styleOf, equals({ fontStyle: 'bold', fontSize: 20 }));
    pipe({ depth: 2, boxless: true }, node, styleOf, equals({ fontColor: 'green' }));
  },
));

test('arrow rules, optionally scoped by the target node', () => pipe(
  'arrow { LineColor red }\n:depth(2) { arrow { LineThickness 3 } }',
  parseStyle,
  (rules) => {
    pipe(2, leaf, arrowStyle(rules), equals({ lineColor: 'red' }));
    pipe(3, leaf, arrowStyle(rules), equals({ lineColor: 'red', lineThickness: 3 }));
    pipe(3, leaf, nodeStyle(rules), equals({}));
  },
));

test('element styles and padding / unknown properties', () => pipe(
  // "Constructor" is a name that every object inherits
  'title { FontSize 30 }\nlegend { Padding 4 8; Shadowing 1; Constructor 1 }',
  parseStyle,
  elementStyle,
  (styleOf) => {
    pipe('title', styleOf, equals({ fontSize: 30 }));
    pipe('legend', styleOf, equals({ padding: { x: 8, y: 4 } }));
  },
));
