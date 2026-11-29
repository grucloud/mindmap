/**
 * Parse PlantUML mindmap source into a tree.
 *
 * Supported so far:
 *   - @startmindmap / @endmindmap (optional)
 *   - OrgMode bullets:      * ** ***
 *   - Arithmetic notation:  + ++ (right side), - -- (left side)
 *   - "left side" / "right side" keywords
 *   - Inline color:         **[#Orange] text
 *   - Boxless nodes:        **_ text
 *   - Comments:             ' single-line comment
 *   - title <text>
 *   - skinparam <name> <value>  (collected; see theme.js for the ones applied)
 *
 * TODO: multiline nodes (:text;), <style> blocks, caption/header/footer/legend,
 *       Creole markup, icons (<&icon>), top-to-bottom direction.
 */

const NODE_RE = /^([*+-])(\1*)(?:\[(#[^\]]+)\])?(_)?\s+(.*)$/;

/**
 * @typedef {Object} MindmapNode
 * @property {string} text
 * @property {number} depth          1 for the root
 * @property {'left'|'right'|'root'} side
 * @property {string|null} color
 * @property {boolean} boxless
 * @property {MindmapNode[]} children
 */

/**
 * @param {string} source
 * @returns {{ root: MindmapNode | null, title: string | null, skinparams: Record<string, string> }}
 */
export function parse(source) {
  const lines = String(source).split(/\r?\n/);
  /** @type {MindmapNode|null} */
  let root = null;
  /** @type {MindmapNode[]} stack[i] = last node seen at depth i+1 */
  const stack = [];
  let defaultSide = 'right';
  /** @type {string|null} */
  let title = null;
  /** @type {Record<string, string>} */
  const skinparams = {};

  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith("'")) return;
    if (/^@(start|end)mindmap/i.test(line)) return;
    if (/^left\s+side$/i.test(line)) { defaultSide = 'left'; return; }
    if (/^right\s+side$/i.test(line)) { defaultSide = 'right'; return; }

    const titleMatch = /^title\s+(.+)$/i.exec(line);
    if (titleMatch) { title = titleMatch[1].trim(); return; }

    const skinMatch = /^skinparam\s+(\S+)\s+(.+)$/i.exec(line);
    if (skinMatch) { skinparams[skinMatch[1].toLowerCase()] = skinMatch[2].trim(); return; }

    const m = NODE_RE.exec(line);
    if (!m) {
      throw new SyntaxError(`Line ${index + 1}: cannot parse "${raw}"`);
    }
    const [, bullet, rest, color, boxless, text] = m;
    const depth = 1 + rest.length;

    const node = {
      text: text.trim(),
      depth,
      side: 'right',
      color: color ?? null,
      boxless: Boolean(boxless),
      children: [],
    };

    if (depth === 1) {
      if (root) throw new SyntaxError(`Line ${index + 1}: only one root node is allowed`);
      node.side = 'root';
      root = node;
      stack.length = 0;
      stack.push(node);
      return;
    }

    const parent = stack[depth - 2];
    if (!parent) {
      throw new SyntaxError(`Line ${index + 1}: node at depth ${depth} has no parent`);
    }
    if (bullet === '+') node.side = 'right';
    else if (bullet === '-') node.side = 'left';
    else node.side = defaultSide;
    // Descendants of a first-level branch inherit its side.
    if (depth > 2) node.side = parent.side;

    parent.children.push(node);
    stack.length = depth - 1;
    stack.push(node);
  });

  return { root, title, skinparams };
}
