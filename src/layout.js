import { estimateText } from './measure.js';

/**
 * Compute positions for every node.
 *
 * Root sits in the middle; right-side branches grow rightwards, left-side
 * branches grow leftwards. Each subtree is stacked vertically and parents
 * are centred on their children.
 *
 * @param {import('./parser.js').MindmapNode} root
 * @param {object} theme
 * @param {(text: string, font: {fontSize: number, fontFamily: string}) => {width: number, height: number}} [measureText]
 * @returns {{ nodes: LaidOutNode[], edges: Edge[], width: number, height: number }}
 *
 * @typedef {Object} LaidOutNode
 * @property {import('./parser.js').MindmapNode} source
 * @property {number} x  top-left
 * @property {number} y  top-left
 * @property {number} width
 * @property {number} height
 * @property {'left'|'right'|'root'} side
 *
 * @typedef {{ from: LaidOutNode, to: LaidOutNode }} Edge
 */
export function layout(root, theme, measureText = estimateText) {
  const font = { fontSize: theme.fontSize, fontFamily: theme.fontFamily };
  const boxes = new Map();

  // 1. Size every node.
  (function size(node) {
    const t = measureText(node.text, font);
    boxes.set(node, {
      source: node,
      side: node.side,
      width: Math.ceil(t.width + theme.paddingX * 2),
      height: Math.ceil(t.height + theme.paddingY * 2),
      x: 0,
      y: 0,
      subtreeHeight: 0,
    });
    node.children.forEach(size);
  })(root);

  // 2. Subtree heights (bottom-up).
  const subtreeHeight = (children) => {
    if (!children.length) return 0;
    return children.reduce((sum, c) => sum + measureSubtree(c), 0)
      + theme.verticalGap * (children.length - 1);
  };
  function measureSubtree(node) {
    const box = boxes.get(node);
    box.subtreeHeight = Math.max(box.height, subtreeHeight(node.children));
    return box.subtreeHeight;
  }

  // 3. Place (top-down). dir = +1 grows right, -1 grows left.
  function place(children, anchorX, top, dir) {
    let y = top;
    for (const child of children) {
      const box = boxes.get(child);
      box.y = y + (box.subtreeHeight - box.height) / 2;
      box.x = dir > 0 ? anchorX : anchorX - box.width;
      const nextAnchor = dir > 0
        ? box.x + box.width + theme.horizontalGap
        : box.x - theme.horizontalGap;
      const childBlock = subtreeHeight(child.children);
      place(child.children, nextAnchor, y + (box.subtreeHeight - childBlock) / 2, dir);
      y += box.subtreeHeight + theme.verticalGap;
    }
  }

  const rootBox = boxes.get(root);
  const right = root.children.filter((c) => c.side !== 'left');
  const left = root.children.filter((c) => c.side === 'left');
  right.forEach(measureSubtree);
  left.forEach(measureSubtree);
  const rightH = subtreeHeight(right);
  const leftH = subtreeHeight(left);

  rootBox.x = 0;
  rootBox.y = -rootBox.height / 2;
  place(right, rootBox.width + theme.horizontalGap, -rightH / 2, +1);
  place(left, -theme.horizontalGap, -leftH / 2, -1);

  // 4. Normalise to positive coordinates with a margin.
  const nodes = [...boxes.values()];
  const minX = Math.min(...nodes.map((n) => n.x));
  const minY = Math.min(...nodes.map((n) => n.y));
  const maxX = Math.max(...nodes.map((n) => n.x + n.width));
  const maxY = Math.max(...nodes.map((n) => n.y + n.height));
  for (const n of nodes) {
    n.x += theme.margin - minX;
    n.y += theme.margin - minY;
    delete n.subtreeHeight;
  }

  const edges = [];
  (function collect(node) {
    for (const child of node.children) {
      edges.push({ from: boxes.get(node), to: boxes.get(child) });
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
