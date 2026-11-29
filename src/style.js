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

const WRAPPERS = new Set(['mindmapdiagram', 'element', 'diagram', 'root', '*']);
const ELEMENTS = new Set(['title', 'caption', 'header', 'footer', 'legend', 'document']);
const NODE_SELECTORS = new Set(['node', 'rootnode', 'leafnode', 'boxless', 'arrow']);

const PROPERTIES = {
  backgroundcolor: ['background', String],
  linecolor: ['lineColor', String],
  linethickness: ['lineThickness', Number],
  fontcolor: ['fontColor', String],
  fontsize: ['fontSize', Number],
  fontname: ['fontFamily', String],
  fontstyle: ['fontStyle', (v) => v.toLowerCase()],
  roundcorner: ['roundCorner', Number],
  padding: ['padding', parsePadding],
  maximumwidth: ['maxWidth', Number],
  horizontalalignment: ['align', (v) => v.toLowerCase()],
};

/**
 * @typedef {{ selectors: string[], props: Record<string, any>, order: number }} Rule
 */

/**
 * @param {string} css
 * @returns {Rule[]}
 */
export function parseStyle(css) {
  const src = String(css ?? '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((l) => l.replace(/^\s*'.*$/, '').replace(/\s\/\/.*$/, ''))
    .join('\n');

  /** @type {Rule[]} */
  const rules = [];
  /** @type {string[][][]} stack of selector contexts (each a list of alternatives) */
  const stack = [[[]]];
  let chunk = '';

  const addProps = (text) => {
    for (const decl of text.split(/[;\n]/)) {
      const m = /^\s*([A-Za-z]+)\s*:?\s*(.*?)\s*$/.exec(decl);
      if (!m || !m[1]) continue;
      const def = PROPERTIES[m[1].toLowerCase()];
      if (!def || m[2] === '') continue;
      const value = def[1](m[2]);
      if (typeof value === 'number' && !Number.isFinite(value)) continue;
      for (const ctx of stack[stack.length - 1]) {
        rules.push({ selectors: ctx, props: { [def[0]]: value }, order: rules.length });
      }
    }
  };

  for (const ch of src) {
    if (ch === '{') {
      // The last line of the chunk is the selector; earlier lines are properties.
      const lines = chunk.split('\n');
      const selectorText = lines.pop().trim();
      addProps(lines.join('\n'));
      const alternatives = selectorText.split(',').map(parseSelector);
      const parent = stack[stack.length - 1];
      stack.push(parent.flatMap((p) => alternatives.map((a) => [...p, ...a])));
      chunk = '';
    } else if (ch === '}') {
      addProps(chunk);
      chunk = '';
      if (stack.length > 1) stack.pop();
    } else {
      chunk += ch;
    }
  }
  return mergeRules(rules);
}

/** "node .green :depth(2)" → ["node", ".green", ":depth(2)"], wrappers dropped. */
function parseSelector(text) {
  return text
    .trim()
    .split(/\s+|(?=[.:])/)
    .filter(Boolean)
    .map((s) => (s.startsWith('.') ? s : s.toLowerCase()))
    .map((s) => s.replace(/^:depth\(\s*(\d+)\s*\)$/, ':depth($1)'))
    .filter((s) => !WRAPPERS.has(s));
}

/** Collapse consecutive single-property rules that share selectors. */
function mergeRules(rules) {
  const out = [];
  for (const r of rules) {
    const prev = out[out.length - 1];
    if (prev && prev.selectors.join(' ') === r.selectors.join(' ')) Object.assign(prev.props, r.props);
    else out.push({ selectors: r.selectors, props: { ...r.props }, order: out.length });
  }
  return out;
}

function parsePadding(v) {
  const n = String(v).trim().split(/\s+/).map(Number);
  if (n.some((x) => !Number.isFinite(x))) return NaN;
  // CSS order: one value, or vertical horizontal, or top right bottom left
  if (n.length === 1) return { x: n[0], y: n[0] };
  if (n.length === 2 || n.length === 3) return { x: n[1], y: n[0] };
  return { x: Math.max(n[1], n[3]), y: Math.max(n[0], n[2]) };
}

function specificity(selectors) {
  let s = 0;
  for (const sel of selectors) {
    if (sel === 'node' || sel === 'arrow') continue;
    s += sel.startsWith('.') ? 100 : 10;
  }
  return s;
}

/**
 * @param {string} sel
 * @param {{ depth: number, isRoot: boolean, isLeaf: boolean, boxless: boolean, stereotype: string|null }} n
 */
function matchesNode(sel, n) {
  if (sel === 'node') return true;
  if (sel === 'rootnode') return n.isRoot;
  if (sel === 'leafnode') return n.isLeaf && !n.isRoot;
  if (sel === 'boxless') return n.boxless;
  if (sel.startsWith('.')) return n.stereotype === sel.slice(1);
  const d = /^:depth\((\d+)\)$/.exec(sel);
  // PlantUML counts the root as depth 0.
  if (d) return n.depth - 1 === Number(d[1]);
  return false;
}

const isNodeSelector = (s) => NODE_SELECTORS.has(s) || s.startsWith('.') || s.startsWith(':depth(');

function collect(rules, predicate) {
  const matched = rules.filter(predicate);
  matched.sort((a, b) => specificity(a.selectors) - specificity(b.selectors) || a.order - b.order);
  return Object.assign({}, ...matched.map((r) => r.props));
}

/**
 * Style properties for a mindmap node.
 * @param {Rule[]} rules
 * @param {import('./parser.js').MindmapNode} node
 */
export function nodeStyle(rules, node) {
  const n = info(node);
  return collect(rules, (r) =>
    r.selectors.length > 0
    && !r.selectors.includes('arrow')
    && r.selectors.every((s) => isNodeSelector(s) && matchesNode(s, n)));
}

/**
 * Style properties for the arrow leading into `child`.
 * @param {Rule[]} rules
 * @param {import('./parser.js').MindmapNode} child
 */
export function arrowStyle(rules, child) {
  const n = info(child);
  return collect(rules, (r) =>
    r.selectors.includes('arrow')
    && r.selectors.every((s) => s === 'arrow' || (isNodeSelector(s) && matchesNode(s, n))));
}

/**
 * Style properties for a document element (title, caption, header, footer, legend, document).
 * @param {Rule[]} rules
 * @param {string} element
 */
export function elementStyle(rules, element) {
  return collect(rules, (r) => r.selectors.length === 1 && r.selectors[0] === element && ELEMENTS.has(element));
}

function info(node) {
  return {
    depth: node.depth,
    isRoot: node.depth === 1,
    isLeaf: node.children.length === 0,
    boxless: node.boxless,
    stereotype: node.stereotype ?? null,
  };
}
