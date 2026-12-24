/**
 * PlantUML <style> blocks: a small CSS-like language.
 *
 *   <style>
 *   mindmapDiagram {
 *     node { BackgroundColor lightGreen }
 *     :depth(1) { BackgroundColor white }
 *     rootNode { FontStyle bold }
 *     leafNode { RoundCorner 20 }
 *     boxless { FontColor darkgreen }
 *     .warning { BackgroundColor #FFBBCC }      // matches ** text <<warning>>
 *     arrow { LineColor red }
 *     :depth(2) { arrow { LineThickness 2 } }  // arrows leading to depth-2 nodes
 *   }
 *   title { FontSize 20 }
 *   legend { BackgroundColor #EEEEEE }
 *   </style>
 *
 * Node selectors (combine by nesting or with spaces): node, rootNode, leafNode,
 * boxless, :depth(N), .stereotype, arrow.
 * Element selectors: title, caption, header, footer, legend, document.
 *
 * Properties: BackgroundColor, LineColor, LineThickness, FontColor, FontSize,
 * FontName, FontStyle, RoundCorner, Padding, MaximumWidth, HorizontalAlignment.
 *
 * Later and more specific rules win; inline [#color] beats any rule.
 */
import {
  and, callProp, eq, every, filter, filterOut, first, flatMap, get, gt, identity, includes, isEmpty,
  isIn, last, lt, map, not, or, pipe, reduce, size, switchCase, unless, when,
} from 'riocuru';
import { mergeAdjacent, scan } from './collection.js';
import { execute, toLowerCase, trim } from './text.js';

/**
 * @typedef {{ selectors: string[], props: Record<string, any> }} Rule
 */

const WRAPPERS = ['mindmapdiagram', 'element', 'diagram', 'root', '*'];

// CSS order: one value, or vertical horizontal, or top right bottom left
const parsePadding = pipe(
  trim,
  callProp('split', /\s+/),
  map(Number),
  switchCase(
    not(every(Number.isFinite)), NaN,
    eq(size, 1), ([side]) => ({ x: side, y: side }),
    pipe(size, gt(4)), ([y, x]) => ({ x, y }),
    ([top, right, bottom, left]) => ({ x: Math.max(right, left), y: Math.max(top, bottom) }),
  ),
);

const PROPERTIES = new Map([
  ['backgroundcolor', { name: 'background', read: identity }],
  ['linecolor', { name: 'lineColor', read: identity }],
  ['linethickness', { name: 'lineThickness', read: Number }],
  ['fontcolor', { name: 'fontColor', read: identity }],
  ['fontsize', { name: 'fontSize', read: Number }],
  ['fontname', { name: 'fontFamily', read: identity }],
  ['fontstyle', { name: 'fontStyle', read: toLowerCase }],
  ['roundcorner', { name: 'roundCorner', read: Number }],
  ['padding', { name: 'padding', read: parsePadding }],
  ['maximumwidth', { name: 'maxWidth', read: Number }],
  ['horizontalalignment', { name: 'align', read: toLowerCase }],
]);

const removeComments = pipe(
  callProp('replace', /\/\*[\s\S]*?\*\//g, ''),
  callProp('split', '\n'),
  map(pipe(callProp('replace', /^\s*'.*$/, ''), callProp('replace', /\s\/\/.*$/, ''))),
  callProp('join', '\n'),
);

/** "FontSize: 12" → { fontSize: 12 }; undefined for an unknown property or a bad value. */
const parseDeclaration = pipe(
  (text) => /^\s*([A-Za-z]+)\s*:?\s*(.*?)\s*$/.exec(text) ?? [],
  ([, name = '', value = '']) => ({ property: PROPERTIES.get(name.toLowerCase()), value }),
  switchCase(
    or(not(get('property')), pipe(get('value'), isEmpty)), undefined,
    ({ property, value }) => ({ name: property.name, value: property.read(value) }),
  ),
  switchCase(
    pipe(get('value'), or(Number.isNaN, isIn([Infinity, -Infinity]))), undefined,
    identity,
  ),
);

/** The rules of a list of declarations, for each of the selector alternatives. */
const parseRules = (contexts) => pipe(
  callProp('split', /[;\n]/),
  map(parseDeclaration),
  filter(Boolean),
  flatMap(({ name, value }) => pipe(
    contexts,
    map((selectors) => ({ selectors, props: { [name]: value } })),
  )),
);

/** "node .green :depth(2)" → ["node", ".green", ":depth(2)"], wrappers dropped. */
const parseSelector = pipe(
  trim,
  callProp('split', /\s+|(?=[.:])/),
  filter(Boolean),
  map(pipe(
    unless(callProp('startsWith', '.'), toLowerCase),
    callProp('replace', /^:depth\(\s*(\d+)\s*\)$/, ':depth($1)'),
  )),
  filterOut(isIn(WRAPPERS)),
);

/** Every alternative of "a, b", nested in every one of the parent's. */
const nestSelectors = (parents) => pipe(
  callProp('split', ','),
  map(parseSelector),
  (alternatives) => pipe(
    parents,
    flatMap((parent) => pipe(alternatives, map((selectors) => [...parent, ...selectors]))),
  ),
);

// "FontSize 12\n node {": the last line is the selector, the lines before it are properties.
const openBlock = ({ stack, chunk }) => pipe(
  chunk,
  execute(/^([^]*\n)?(.*)$/),
  ([, declarations = '', selector]) => ({
    state: [...stack, pipe(selector, nestSelectors(last(stack)))],
    items: pipe(declarations, parseRules(last(stack))),
  }),
);

const closeBlock = ({ stack, chunk }) => ({
  state: pipe(stack, when(pipe(size, lt(1)), callProp('slice', 0, -1))),
  items: pipe(chunk, parseRules(last(stack))),
});

const selectorText = pipe(get('selectors'), callProp('join', ' '));

/** Collapse consecutive single-property rules that share selectors. */
const mergeRules = mergeAdjacent({
  same: eq(pipe(get('previous'), selectorText), pipe(get('item'), selectorText)),
  merge: ({ previous, item }) => ({
    selectors: previous.selectors,
    props: { ...previous.props, ...item.props },
  }),
});

/**
 * @type {(css?: string) => Rule[]}
 */
export const parseStyle = pipe(
  (css) => String(css ?? ''),
  removeComments,
  callProp('matchAll', /([^{}]*)([{}])/g),
  Array.from,
  // The state is a stack of selector contexts, each a list of alternatives.
  scan({
    initial: [[[]]],
    step: ({ state: stack, item: [, chunk, brace] }) => pipe(
      { stack, chunk, brace },
      switchCase(eq(get('brace'), '{'), openBlock, closeBlock),
    ),
  }),
  get('items'),
  mergeRules,
);

const selectorWeight = switchCase(
  isIn(['node', 'arrow']), 0,
  callProp('startsWith', '.'), 100,
  10,
);

const specificity = pipe(
  get('selectors'),
  map(selectorWeight),
  reduce((sum, weight) => sum + weight, 0),
);

const isRoot = eq(get('depth'), 1);
const isLeaf = pipe(get('children'), isEmpty);

// PlantUML counts the root as depth 0.
const depthOf = pipe(callProp('replace', /^:depth\((\d+)\)$/, '$1'), Number, (depth) => depth + 1);

/** @type {(node: import('./parser.js').MindmapNode) => (selector: string) => boolean} */
const matchesNode = (node) => switchCase(
  eq('node'), true,
  eq('rootnode'), () => isRoot(node),
  eq('leafnode'), () => pipe(node, and(isLeaf, not(isRoot))),
  eq('boxless'), () => node.boxless,
  callProp('startsWith', '.'), eq(callProp('slice', 1), () => node.stereotype),
  callProp('startsWith', ':depth('), eq(depthOf, () => node.depth),
  false,
);

/** The properties of the rules that apply, the most specific ones last. */
const collect = (applies) => pipe(
  filter(pipe(get('selectors'), applies)),
  callProp('toSorted', (a, b) => specificity(a) - specificity(b)),
  flatMap(pipe(get('props'), Object.entries)),
  Object.fromEntries,
);

const hasArrow = includes('arrow');

/**
 * Style properties for a mindmap node.
 * @type {(rules: Rule[]) => (node: import('./parser.js').MindmapNode) => Record<string, any>}
 */
export const nodeStyle = (rules) => (node) => pipe(
  rules,
  collect(and(not(isEmpty), not(hasArrow), every(matchesNode(node)))),
);

/**
 * Style properties for the arrow leading into `child`.
 * @type {(rules: Rule[]) => (child: import('./parser.js').MindmapNode) => Record<string, any>}
 */
export const arrowStyle = (rules) => (child) => pipe(
  rules,
  collect(and(hasArrow, every(or(eq('arrow'), matchesNode(child))))),
);

/**
 * Style properties for a document element (title, caption, header, footer, legend, document).
 * @type {(rules: Rule[]) => (element: string) => Record<string, any>}
 */
export const elementStyle = (rules) => (element) => pipe(
  rules,
  collect(and(eq(size, 1), pipe(first, eq(element)))),
);
