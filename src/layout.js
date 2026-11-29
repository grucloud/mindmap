import { estimateText } from './measure.js';
import { parseCreole, layoutText } from './creole.js';
import { resolveNodeStyle, resolveArrowStyle } from './theme.js';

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
 * @param {import('./parser.js').MindmapNode} root
 * @param {object} theme
 * @param {Function} [measureText]
 * @param {{ rules?: import('./style.js').Rule[], direction?: import('./parser.js').Direction }} [options]
 * @returns {Diagram}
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
export function layout(root, theme, measureText = estimateText, { rules = [], direction = 'left-to-right' } = {}) {
  const vertical = direction === 'top-to-bottom';
  const mirror = direction === 'right-to-left' ? -1 : 1;
  const levelGap = vertical ? theme.verticalLevelGap : theme.horizontalGap;
  const siblingGap = vertical ? theme.horizontalSiblingGap : theme.verticalGap;
  const sideDir = (node) => (node.side === 'left' ? -1 : 1) * mirror;

  const boxes = new Map();

  // 1. Style and size every node.
  (function size(node) {
    const style = resolveNodeStyle(theme, rules, node);
    const maxTextWidth = style.maxWidth ? Math.max(1, style.maxWidth - style.paddingX * 2) : null;
    const text = layoutText(parseCreole(node.text), style, measureText, maxTextWidth);
    const width = Math.ceil(text.width + style.paddingX * 2);
    const height = Math.ceil(text.height + style.paddingY * 2);
    boxes.set(node, {
      source: node,
      side: node.side,
      style,
      text,
      width,
      height,
      x: 0,
      y: 0,
      main: 0,
      cross: 0,
      mainSize: vertical ? height : width,
      crossSize: vertical ? width : height,
      subtree: 0,
    });
    node.children.forEach(size);
  })(root);

  // 2. Subtree extents along the cross axis (bottom-up).
  const blockSize = (children) => (children.length
    ? children.reduce((sum, c) => sum + measure(c), 0) + siblingGap * (children.length - 1)
    : 0);
  function measure(node) {
    const box = boxes.get(node);
    box.subtree = Math.max(box.crossSize, blockSize(node.children));
    return box.subtree;
  }

  // 3. Place (top-down). `anchor` is the near edge on the main axis; dir = ±1.
  function place(children, anchor, start, dir) {
    let cross = start;
    for (const child of children) {
      const box = boxes.get(child);
      box.cross = cross + (box.subtree - box.crossSize) / 2;
      box.main = dir > 0 ? anchor : anchor - box.mainSize;
      const next = dir > 0 ? box.main + box.mainSize + levelGap : box.main - levelGap;
      const inner = blockSize(child.children);
      place(child.children, next, cross + (box.subtree - inner) / 2, dir);
      cross += box.subtree + siblingGap;
    }
  }

  const rootBox = boxes.get(root);
  rootBox.main = 0;
  rootBox.cross = -rootBox.crossSize / 2;
  for (const dir of [1, -1]) {
    const branch = root.children.filter((c) => sideDir(c) === dir);
    const block = blockSize(branch);
    const anchor = dir > 0 ? rootBox.mainSize + levelGap : -levelGap;
    place(branch, anchor, -block / 2, dir);
  }

  // 4. Map main/cross to x/y and normalise to positive coordinates.
  const nodes = [...boxes.values()];
  for (const n of nodes) {
    n.x = vertical ? n.cross : n.main;
    n.y = vertical ? n.main : n.cross;
  }
  const minX = Math.min(...nodes.map((n) => n.x));
  const minY = Math.min(...nodes.map((n) => n.y));
  const maxX = Math.max(...nodes.map((n) => n.x + n.width));
  const maxY = Math.max(...nodes.map((n) => n.y + n.height));
  for (const n of nodes) {
    n.x += theme.margin - minX;
    n.y += theme.margin - minY;
    delete n.main; delete n.cross; delete n.mainSize; delete n.crossSize; delete n.subtree;
  }

  /** @type {Edge[]} */
  const edges = [];
  (function collect(node) {
    for (const child of node.children) {
      edges.push({
        from: boxes.get(node),
        to: boxes.get(child),
        axis: vertical ? 'y' : 'x',
        dir: /** @type {1|-1} */ (sideDir(child)),
        style: resolveArrowStyle(theme, rules, child),
      });
      collect(child);
    }
  })(root);

  return {
    nodes,
    edges,
    width: Math.ceil(maxX - minX + theme.margin * 2),
    height: Math.ceil(maxY - minY + theme.margin * 2),
  };
}
