/**
 * Parse PlantUML mindmap source into a document model.
 *
 * Supported:
 *   - @startmindmap / @endmindmap (optional)
 *   - OrgMode bullets:      * ** ***
 *   - Arithmetic notation:  + ++ (right side), - -- (left side)
 *   - "left side" / "right side" keywords
 *   - Inline color:         **[#Orange] text
 *   - Boxless nodes:        **_ text
 *   - Multiline nodes:      **:line 1
 *                           line 2;
 *   - Stereotypes:          ** text <<green>>   (targets .green in <style>)
 *   - Comments:             ' single-line comment
 *   - title / caption / header / footer / legend (single- and multi-line)
 *   - <style> ... </style>  (raw text, interpreted by style.js)
 *   - skinparam <name> <value>
 *   - top to bottom / left to right / right to left direction
 *
 * Node and decoration text is kept as raw Creole; see creole.js.
 */

// bullets, optional [#color], optional _ (boxless), then either ":multiline" or " text"
const NODE_RE = /^([*+-])(\1*)(?:\[(#[^\]]+)\])?(_)?(?::(.*)|\s+(.*)|$)/;
const STEREOTYPE_RE = /\s*<<\s*([\w-]+)\s*>>\s*$/;
const MULTILINE_END_RE = /;\s*(?:<<\s*[\w-]+\s*>>)?\s*$/;

/**
 * @typedef {Object} MindmapNode
 * @property {string} text           Creole source; multiline nodes contain "\n"
 * @property {number} depth          1 for the root
 * @property {'left'|'right'|'root'} side
 * @property {string|null} color
 * @property {boolean} boxless
 * @property {string|null} stereotype
 * @property {MindmapNode[]} children
 *
 * @typedef {'left'|'center'|'right'} HAlign
 * @typedef {{ text: string, align: HAlign }} Banner
 * @typedef {{ text: string, align: HAlign, position: 'top'|'bottom' }} Legend
 * @typedef {'left-to-right'|'right-to-left'|'top-to-bottom'} Direction
 *
 * @typedef {Object} MindmapDocument
 * @property {MindmapNode|null} root
 * @property {string|null} title
 * @property {string|null} caption
 * @property {Banner|null} header
 * @property {Banner|null} footer
 * @property {Legend|null} legend
 * @property {Direction} direction
 * @property {string} style          concatenated <style> block contents
 * @property {Record<string, string>} skinparams  keys lower-cased
 */

/**
 * @param {string} source
 * @returns {MindmapDocument}
 */
export function parse(source) {
  const lines = String(source).split(/\r?\n/);
  /** @type {MindmapDocument} */
  const doc = {
    root: null,
    title: null,
    caption: null,
    header: null,
    footer: null,
    legend: null,
    direction: 'left-to-right',
    style: '',
    skinparams: {},
  };
  /** @type {MindmapNode[]} stack[i] = last node seen at depth i+1 */
  const stack = [];
  let defaultSide = 'right';
  let i = 0;

  const fail = (lineIndex, msg) => {
    throw new SyntaxError(`Line ${lineIndex + 1}: ${msg}`);
  };

  /** Collect lines until one matches `endRe`; returns the trimmed lines. */
  const readBlock = (startIndex, endRe, what) => {
    const out = [];
    for (let j = startIndex + 1; j < lines.length; j++) {
      if (endRe.test(lines[j].trim())) {
        i = j;
        return out;
      }
      out.push(lines[j]);
    }
    return fail(startIndex, `unterminated ${what}`);
  };
  const joinTrimmed = (ls) => ls.map((l) => l.trim()).join('\n').replace(/^\n+|\n+$/g, '');

  for (i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();
    const lineIndex = i;
    if (!line || line.startsWith("'")) continue;
    if (/^@(start|end)mindmap/i.test(line)) continue;
    if (/^left\s+side$/i.test(line)) { defaultSide = 'left'; continue; }
    if (/^right\s+side$/i.test(line)) { defaultSide = 'right'; continue; }

    let m;
    if ((m = /^(top\s+to\s+bottom|left\s+to\s+right|right\s+to\s+left)\s+direction$/i.exec(line))) {
      doc.direction = /** @type {Direction} */ (m[1].toLowerCase().split(/\s+/).join('-'));
      continue;
    }

    if ((m = /^<style>(.*)$/i.exec(line))) {
      const rest = m[1];
      const close = rest.search(/<\/style>/i);
      if (close >= 0) {
        doc.style += rest.slice(0, close) + '\n';
      } else {
        doc.style += rest + '\n' + readBlock(lineIndex, /^<\/style>$/i, '<style> block').join('\n') + '\n';
      }
      continue;
    }

    if ((m = /^skinparam\s+(\S+)\s+(.+)$/i.exec(line))) {
      doc.skinparams[m[1].toLowerCase()] = m[2].trim();
      continue;
    }

    if ((m = /^title(?:\s+(.*))?$/i.exec(line))) {
      doc.title = m[1]?.trim()
        ? m[1].trim()
        : joinTrimmed(readBlock(lineIndex, /^end\s*title$/i, 'title'));
      continue;
    }

    if ((m = /^caption\s+(.+)$/i.exec(line))) {
      doc.caption = m[1].trim();
      continue;
    }

    if ((m = /^(?:(left|center|right)\s+)?(header|footer)(?:\s+(.*))?$/i.exec(line))) {
      const kind = m[2].toLowerCase();
      const align = /** @type {HAlign} */ ((m[1] ?? (kind === 'header' ? 'right' : 'center')).toLowerCase());
      const text = m[3]?.trim()
        ? m[3].trim()
        : joinTrimmed(readBlock(lineIndex, new RegExp(`^end\\s*${kind}$`, 'i'), kind));
      doc[kind] = { text, align };
      continue;
    }

    if ((m = /^legend(?:\s+(top|bottom))?(?:\s+(left|center|right))?\s*$/i.exec(line))) {
      doc.legend = {
        text: joinTrimmed(readBlock(lineIndex, /^end\s*legend$/i, 'legend')),
        position: /** @type {'top'|'bottom'} */ ((m[1] ?? 'bottom').toLowerCase()),
        align: /** @type {HAlign} */ ((m[2] ?? 'center').toLowerCase()),
      };
      continue;
    }

    m = NODE_RE.exec(line);
    if (!m) fail(lineIndex, `cannot parse "${raw}"`);
    const [, bullet, rest, color, boxless, multiStart, singleText] = m;
    const depth = 1 + rest.length;

    let text;
    let stereotype = null;
    if (multiStart !== undefined) {
      // Multiline: everything from ":" up to the first line ending with ";".
      const parts = [multiStart];
      let j = i;
      while (!MULTILINE_END_RE.test(parts[parts.length - 1])) {
        j++;
        if (j >= lines.length) fail(lineIndex, 'unterminated multiline node (missing ";")');
        parts.push(lines[j]);
      }
      i = j;
      let last = parts.pop();
      const st = STEREOTYPE_RE.exec(last);
      if (st) { stereotype = st[1]; last = last.slice(0, st.index); }
      parts.push(last.replace(/;\s*$/, ''));
      text = dedent(parts).replace(/^\n+|\n+$/g, '');
    } else {
      text = (singleText ?? '').trim();
      const st = STEREOTYPE_RE.exec(text);
      if (st) { stereotype = st[1]; text = text.slice(0, st.index).trim(); }
    }

    /** @type {MindmapNode} */
    const node = {
      text,
      depth,
      side: 'right',
      color: color ?? null,
      boxless: Boolean(boxless),
      stereotype,
      children: [],
    };

    if (depth === 1) {
      if (doc.root) fail(lineIndex, 'only one root node is allowed');
      node.side = 'root';
      doc.root = node;
      stack.length = 0;
      stack.push(node);
      continue;
    }

    const parent = stack[depth - 2];
    if (!parent) fail(lineIndex, `node at depth ${depth} has no parent`);
    if (bullet === '+') node.side = 'right';
    else if (bullet === '-') node.side = 'left';
    else node.side = defaultSide;
    // Descendants of a first-level branch inherit its side.
    if (depth > 2) node.side = parent.side;

    parent.children.push(node);
    stack.length = depth - 1;
    stack.push(node);
  }

  return doc;
}

/**
 * Remove the indentation shared by the continuation lines of a multiline node
 * (the first part follows ":" directly and is only right-trimmed).
 * @param {string[]} parts
 */
function dedent(parts) {
  const [first, ...rest] = parts;
  const indents = rest.filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)[0].length);
  const cut = indents.length ? Math.min(...indents) : 0;
  return [first.trimEnd(), ...rest.map((l) => l.slice(cut).trimEnd())].join('\n');
}
