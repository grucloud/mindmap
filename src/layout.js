import {
  all, assign, eq, filter, flatten, get, identity, isEmpty, map, pick, pipe, pluck, reduce, switchCase,
} from 'riocuru';
import { scan } from './collection.js';
import { estimateText } from './measure.js';
import { parseCreole, layoutText } from './creole.js';
import { resolveNodeStyle, resolveArrowStyle } from './theme.js';

const sum = reduce((total, value) => total + value, 0);

/** How the main and cross axes of a direction map to x and y, with its gaps. */
const axesOf = ({ theme, direction }) => pipe(
  direction,
  switchCase(
    eq('top-to-bottom'), () => ({
      axis: 'y',
      mirror: 1,
      levelGap: theme.verticalLevelGap,
      siblingGap: theme.horizontalSiblingGap,
      sizesOf: all({ mainSize: get('height'), crossSize: get('width') }),
      positionOf: all({ x: get('cross'), y: get('main') }),
    }),
    (name) => ({
      axis: 'x',
      mirror: pipe(name, switchCase(eq('right-to-left'), -1, 1)),
      levelGap: theme.horizontalGap,
      siblingGap: theme.verticalGap,
      sizesOf: all({ mainSize: get('width'), crossSize: get('height') }),
      positionOf: all({ x: get('main'), y: get('cross') }),
    }),
  ),
);

/** 1 for a node that grows along the main axis, -1 for one that grows against it. */
const directionOf = ({ mirror }) => pipe(
  get('side'),
  switchCase(eq('left'), -1, 1),
  (dir) => dir * mirror,
);

/** Extent of siblings along the cross axis. */
const blockSize = ({ siblingGap }) => switchCase(
  isEmpty, 0,
  pipe(
    all({ sizes: pipe(pluck('subtree'), sum), gaps: ({ length }) => siblingGap * (length - 1) }),
    ({ sizes, gaps }) => sizes + gaps,
  ),
);

// ---------------------------------------------------------------- sizes, from the leaves up

const textWidthLimit = switchCase(
  get('maxWidth'), ({ maxWidth, paddingX }) => Math.max(1, maxWidth - paddingX * 2),
  null,
);

const layoutNodeText = (measureText) => ({ source, style }) => pipe(
  source,
  get('text'),
  parseCreole,
  layoutText({ base: style, measureText, maxWidth: textWidthLimit(style) }),
);

/** A box for the node, with the ones of its descendants in `children`. */
const sizeTree = (context) => pipe(
  all({
    source: identity,
    side: get('side'),
    style: resolveNodeStyle(context),
    dir: directionOf(context.axes),
    children: pipe(get('children'), map((child) => sizeTree(context)(child))),
  }),
  assign({ text: layoutNodeText(context.measureText) }),
  assign({
    width: ({ text, style }) => Math.ceil(text.width + style.paddingX * 2),
    height: ({ text, style }) => Math.ceil(text.height + style.paddingY * 2),
  }),
  (box) => ({ ...box, ...context.axes.sizesOf(box) }),
  assign({ block: pipe(get('children'), blockSize(context.axes)) }),
  assign({ subtree: ({ crossSize, block }) => Math.max(crossSize, block) }),
);

// ---------------------------------------------------------------- places, from the root down

/** Near and far edges on the main axis: a child starts one level gap away from its parent. */
const mainOf = ({ levelGap }) => switchCase(
  eq(get('child.dir'), 1), ({ parent }) => parent.main + parent.mainSize + levelGap,
  ({ parent, child }) => parent.main - levelGap - child.mainSize,
);

/** Place a child, whose subtree starts at `start` on the cross axis, and its descendants. */
const placeChild = (axes) => ({ parent, child, start }) => pipe(
  { parent, child },
  mainOf(axes),
  (main) => ({ ...child, main, cross: start + (child.subtree - child.crossSize) / 2 }),
  placeChildren({ axes, startOf: ({ block }) => start + (child.subtree - block) / 2 }),
);

/** Stack the children on the cross axis, from the start given by `startOf`. */
const placeChildren = ({ axes, startOf }) => (parent) => pipe(
  parent,
  get('children'),
  scan({
    initial: startOf(parent),
    step: ({ state: start, item: child }) => ({
      state: start + child.subtree + axes.siblingGap,
      items: [placeChild(axes)({ parent, child, start })],
    }),
  }),
  ({ items }) => ({ ...parent, children: items }),
);

/** The children of the root that grow in one direction, centred on it. */
const placeSide = ({ axes, dir }) => pipe(
  assign({ children: pipe(get('children'), filter(eq(get('dir'), dir))) }),
  placeChildren({ axes, startOf: pipe(get('children'), blockSize(axes), (size) => -size / 2) }),
  get('children'),
);

/** Place the root at the origin and both of its sides, keeping the order of the source. */
const placeTree = (axes) => pipe(
  assign({ main: 0, cross: ({ crossSize }) => -crossSize / 2 }),
  (root) => pipe(
    root,
    all([placeSide({ axes, dir: 1 }), placeSide({ axes, dir: -1 })]),
    flatten,
    map((child) => [child.source, child]),
    (placed) => new Map(placed),
    (placed) => ({ ...root, children: root.children.map(({ source }) => placed.get(source)) }),
  ),
);

// ---------------------------------------------------------------- diagram

const flattenTree = (tree) => [tree, ...tree.children.flatMap(flattenTree)];

const boundsOf = (boxes) => ({
  minX: Math.min(...boxes.map(get('x'))),
  minY: Math.min(...boxes.map(get('y'))),
  maxX: Math.max(...boxes.map(({ x, width }) => x + width)),
  maxY: Math.max(...boxes.map(({ y, height }) => y + height)),
});

const positionTree = ({ positionOf }) => (box) => ({
  ...box,
  ...positionOf(box),
  children: box.children.map(positionTree({ positionOf })),
});

/** Turn boxes into nodes, moved by an offset. */
const moveTree = ({ dx, dy }) => (box) => ({
  dir: box.dir,
  node: {
    ...pipe(box, pick(['source', 'side', 'style', 'text', 'width', 'height'])),
    x: box.x + dx,
    y: box.y + dy,
  },
  children: box.children.map(moveTree({ dx, dy })),
});

/** An edge from each node to each of its children. */
const collectEdges = ({ axes, arrowOf }) => (parent) => parent.children.flatMap((child) => [
  {
    from: parent.node,
    to: child.node,
    axis: axes.axis,
    dir: child.dir,
    style: arrowOf(child.node.source),
  },
  ...collectEdges({ axes, arrowOf })(child),
]);

const buildDiagram = ({ theme: { margin }, axes, arrowOf }) => (boxes) => pipe(
  boxes,
  flattenTree,
  boundsOf,
  ({ minX, minY, maxX, maxY }) => ({
    tree: moveTree({ dx: margin - minX, dy: margin - minY })(boxes),
    width: Math.ceil(maxX - minX + margin * 2),
    height: Math.ceil(maxY - minY + margin * 2),
  }),
  ({ tree, width, height }) => ({
    nodes: pipe(tree, flattenTree, pluck('node')),
    edges: collectEdges({ axes, arrowOf })(tree),
    width,
    height,
  }),
);

/**
 * Compute positions for every node.
 *
 * The tree grows along a "main" axis (x for left/right layouts, y for
 * top-to-bottom) and siblings stack along the "cross" axis. The root sits in
 * the middle; branches on the 'right' side grow in the positive main
 * direction, 'left' branches in the negative one. Parents are centred on
 * their children.
 *
 *   left-to-right (default): right branches → right, left branches → left
 *   right-to-left:           mirrored
 *   top-to-bottom:           right branches → down, left branches → up
 *
 * @param {{ theme: object, measureText?: Function, rules?: import('./style.js').Rule[],
 *           direction?: import('./parser.js').Direction }} options
 * @returns {(root: import('./parser.js').MindmapNode) => Diagram}
 *
 * @typedef {Object} LaidOutNode
 * @property {import('./parser.js').MindmapNode} source
 * @property {number} x  top-left
 * @property {number} y  top-left
 * @property {number} width
 * @property {number} height
 * @property {'left'|'right'|'root'} side
 * @property {import('./theme.js').ComputedStyle} style
 * @property {import('./creole.js').TextBox} text
 *
 * @typedef {{ from: LaidOutNode, to: LaidOutNode, axis: 'x'|'y', dir: 1|-1,
 *             style: { color: string, width: number } }} Edge
 *
 * @typedef {{ nodes: LaidOutNode[], edges: Edge[], width: number, height: number }} Diagram
 */
export const layout = ({
  theme, measureText = estimateText, rules = [], direction = 'left-to-right',
}) => pipe(
  { theme, direction },
  axesOf,
  (axes) => pipe(
    sizeTree({ theme, rules, measureText, axes }),
    placeTree(axes),
    positionTree(axes),
    buildDiagram({ theme, axes, arrowOf: resolveArrowStyle({ theme, rules }) }),
  ),
);
