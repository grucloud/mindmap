/**
 * Creole rich text, as used by PlantUML for node and decoration text.
 *
 * Inline markup:
 *   **bold**  //italic//  ""monospaced""  --stroked--  __underlined__  ~~waved~~
 *   <b> <i> <u> <s> <strike> <del> <w> <plain>
 *   <color:red> <size:18> <back:yellow> <font:Courier>   (closed by </color> etc.)
 *   <&icon-name>   Open Iconic icon
 *   ~x             escapes x
 *   <U+003B>       unicode code point
 *
 * Line markup (meaningful in multiline text):
 *   * bullet / ** nested bullet      # numbered / ## nested numbered
 *   = Heading (= to ====)            ---- / ==== / .... / ____ separators
 *   <code> ... </code>               verbatim monospaced lines
 */
import { icons } from './icons.js';

/**
 * @typedef {Object} RunStyle
 * @property {boolean} [bold]
 * @property {boolean} [italic]
 * @property {boolean} [mono]
 * @property {boolean} [strike]
 * @property {boolean} [underline]
 * @property {boolean} [wave]
 * @property {string}  [color]
 * @property {number}  [size]
 * @property {string}  [back]
 * @property {string}  [font]
 *
 * @typedef {{ text: string, style: RunStyle, icon?: string }} Run
 *
 * @typedef {{ type: 'line', runs: Run[], indent: number, marker: string|null }} LineBlock
 * @typedef {{ type: 'hr', char: string }} RuleBlock
 * @typedef {LineBlock | RuleBlock} Block
 */

const TOGGLES = [
  ['**', 'bold'],
  ['//', 'italic'],
  ['""', 'mono'],
  ['--', 'strike'],
  ['__', 'underline'],
  ['~~', 'wave'],
];

const TAG_RE = /^<(\/?)(b|i|u|s|strike|del|w|plain|color|size|back|font)(?::([^>]+))?>/i;
const ICON_RE = /^<&([\w-]+)>/;

const HEADING_SCALE = [1.6, 1.4, 1.2, 1.1];

/**
 * Parse Creole text (possibly multi-line) into blocks.
 * @param {string} text
 * @returns {Block[]}
 */
export function parseCreole(text) {
  const blocks = [];
  const counters = [];
  let inCode = false;

  for (const raw of decodeUnicode(String(text)).split('\n')) {
    const line = raw.trim();

    if (inCode) {
      if (/^<\/code>$/i.test(line)) { inCode = false; continue; }
      blocks.push({ type: 'line', runs: [{ text: raw, style: { mono: true } }], indent: 0, marker: null });
      continue;
    }
    if (/^<code>$/i.test(line)) { inCode = true; continue; }

    if (/^(-{4,}|={4,}|\.{4,}|_{4,})$/.test(line)) {
      blocks.push({ type: 'hr', char: line[0] });
      counters.length = 0;
      continue;
    }

    let m;
    if ((m = /^(\*{1,6})\s+(.*)$/.exec(line))) {
      counters.length = 0;
      blocks.push({ type: 'line', runs: parseInline(m[2]), indent: m[1].length, marker: '•' });
      continue;
    }
    if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) {
      const level = m[1].length;
      counters.length = level;
      counters[level - 1] = (counters[level - 1] ?? 0) + 1;
      blocks.push({ type: 'line', runs: parseInline(m[2]), indent: level, marker: `${counters[level - 1]}.` });
      continue;
    }
    counters.length = 0;
    if ((m = /^(={1,4})\s+(.*)$/.exec(line))) {
      const scale = HEADING_SCALE[m[1].length - 1];
      blocks.push({ type: 'line', runs: parseInline(m[2], { bold: true, scale }), indent: 0, marker: null });
      continue;
    }
    blocks.push({ type: 'line', runs: parseInline(line), indent: 0, marker: null });
  }
  return blocks;
}

/** PlantUML's <U+XXXX> escape, e.g. <U+003B> for ";" inside multiline nodes. */
function decodeUnicode(s) {
  return s.replace(/<U\+([0-9A-Fa-f]{4,6})>/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

/**
 * Parse one line of inline Creole into styled runs.
 * @param {string} src
 * @param {RunStyle & { scale?: number }} [base]
 * @returns {Run[]}
 */
export function parseInline(src, base = {}) {
  /** @type {Run[]} */
  const runs = [];
  let style = { ...base };
  let buf = '';
  /** @type {{ tag: string, saved: RunStyle }[]} */
  const tags = [];

  const flush = () => {
    if (!buf) return;
    const last = runs[runs.length - 1];
    if (last && !last.icon && sameStyle(last.style, style)) last.text += buf;
    else runs.push({ text: buf, style: { ...style } });
    buf = '';
  };
  const setStyle = (next) => { flush(); style = next; };

  for (let i = 0; i < src.length;) {
    const ch = src[i];

    // Inside ""monospaced"" only the closing marker is special.
    if (style.mono && !base.mono) {
      if (src.startsWith('""', i)) { setStyle({ ...style, mono: false }); i += 2; continue; }
      buf += ch; i++; continue;
    }

    let handled = false;
    for (const [marker, prop] of TOGGLES) {
      if (!src.startsWith(marker, i)) continue;
      if (style[prop]) { setStyle({ ...style, [prop]: false }); i += 2; handled = true; break; }
      if (src.indexOf(marker, i + 2) !== -1) { setStyle({ ...style, [prop]: true }); i += 2; handled = true; break; }
    }
    if (handled) continue;

    if (ch === '~' && i + 1 < src.length) { buf += src[i + 1]; i += 2; continue; }

    if (ch === '<') {
      const rest = src.slice(i);
      const icon = ICON_RE.exec(rest);
      if (icon && icons[icon[1]]) {
        flush();
        runs.push({ text: '', icon: icon[1], style: { ...style } });
        i += icon[0].length;
        continue;
      }
      const tag = TAG_RE.exec(rest);
      if (tag) {
        const [whole, closing, nameRaw, arg] = tag;
        const name = nameRaw.toLowerCase();
        if (!closing) {
          const next = applyTag(style, name, arg);
          if (next) {
            tags.push({ tag: name, saved: style });
            setStyle(next);
            i += whole.length;
            continue;
          }
        } else {
          const idx = findLastIndex(tags, (t) => t.tag === name);
          if (idx !== -1) {
            setStyle(tags[idx].saved);
            tags.length = idx;
            i += whole.length;
            continue;
          }
        }
      }
    }

    buf += ch;
    i++;
  }
  flush();
  return runs;
}

/** @returns {RunStyle|null} */
function applyTag(style, name, arg) {
  switch (name) {
    case 'b': return { ...style, bold: true };
    case 'i': return { ...style, italic: true };
    case 'u': return { ...style, underline: true };
    case 's': case 'strike': case 'del': return { ...style, strike: true };
    case 'w': return { ...style, wave: true };
    case 'plain': return { scale: style.scale };
    case 'color': return arg ? { ...style, color: arg.trim() } : null;
    case 'back': return arg ? { ...style, back: arg.trim() } : null;
    case 'font': return arg ? { ...style, font: arg.trim() } : null;
    case 'size': {
      const n = Number(arg);
      return Number.isFinite(n) && n > 0 ? { ...style, size: n } : null;
    }
    default: return null;
  }
}

function sameStyle(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if ((a[k] || undefined) !== (b[k] || undefined)) return false;
  return true;
}

function findLastIndex(arr, fn) {
  for (let i = arr.length - 1; i >= 0; i--) if (fn(arr[i])) return i;
  return -1;
}

/**
 * Resolve the effective font of a run given the block's base font.
 * @param {RunStyle & { scale?: number }} style
 * @param {{ fontSize: number, fontFamily: string, bold?: boolean, italic?: boolean }} base
 */
export function runFont(style, base) {
  const fontSize = (style.size ?? base.fontSize) * (style.scale ?? 1);
  return {
    fontSize,
    fontFamily: style.mono ? 'monospace' : (style.font ?? base.fontFamily),
    bold: Boolean(style.bold || base.bold),
    italic: Boolean(style.italic || base.italic),
    mono: Boolean(style.mono),
  };
}

/**
 * @typedef {{ x: number, width: number, run: Run, font: ReturnType<typeof runFont> }} PlacedRun
 * @typedef {{ type: 'line', y: number, height: number, width: number, items: PlacedRun[] }
 *         | { type: 'hr', y: number, height: number, width: number, char: string }} PlacedLine
 * @typedef {{ width: number, height: number, lines: PlacedLine[] }} TextBox
 */

/**
 * Measure, wrap and position Creole blocks. Coordinates are relative to the
 * top-left corner of the text box.
 *
 * @param {Block[]} blocks
 * @param {{ fontSize: number, fontFamily: string, bold?: boolean, italic?: boolean }} base
 * @param {(text: string, font: object) => { width: number }} measureText
 * @param {number|null} [maxWidth]
 * @returns {TextBox}
 */
export function layoutText(blocks, base, measureText, maxWidth = null) {
  const lineHeightOf = (size) => size * 1.2;
  /** @type {PlacedLine[]} */
  const lines = [];
  let y = 0;

  const measureRun = (run) => {
    const font = runFont(run.style, base);
    const width = run.icon ? font.fontSize : measureText(run.text, font).width;
    return { run, font, width };
  };

  for (const block of blocks) {
    if (block.type === 'hr') {
      const height = base.fontSize * 0.6;
      lines.push({ type: 'hr', y, height, width: 0, char: block.char });
      y += height;
      continue;
    }

    const indentWidth = block.indent ? (block.indent - 1) * base.fontSize * 1.2 : 0;
    const marker = block.marker
      ? measureRun({ text: `${block.marker} `, style: {} })
      : null;
    const hang = indentWidth + (marker?.width ?? 0);

    // Tokenise into words / spaces / icons so long lines can wrap.
    const tokens = [];
    for (const run of block.runs) {
      if (run.icon) { tokens.push(measureRun(run)); continue; }
      for (const piece of run.text.split(/(\s+)/)) {
        if (piece) tokens.push(measureRun({ ...run, text: piece }));
      }
    }

    /** @type {PlacedRun[][]} */
    const rows = [[]];
    let x = hang;
    for (const tok of tokens) {
      const isSpace = !tok.run.icon && /^\s+$/.test(tok.run.text);
      const row = rows[rows.length - 1];
      if (maxWidth && !isSpace && row.length && x + tok.width > maxWidth) {
        // drop trailing spaces, start a new row at the hanging indent
        while (row.length && /^\s+$/.test(row[row.length - 1].run.text)) x -= row.pop().width;
        rows.push([]);
        x = hang;
      }
      // Drop leading spaces only on wrapped continuation rows; keep authored indentation.
      if (isSpace && rows.length > 1 && rows[rows.length - 1].length === 0) continue;
      rows[rows.length - 1].push({ ...tok, x });
      x += tok.width;
    }

    rows.forEach((row, index) => {
      const items = mergeRuns(row);
      if (index === 0 && marker) items.unshift({ ...marker, x: indentWidth });
      const height = Math.max(
        lineHeightOf(base.fontSize * (block.runs[0]?.style.scale ?? 1)),
        ...items.map((it) => lineHeightOf(it.font.fontSize)),
      );
      const width = items.length ? Math.max(...items.map((it) => it.x + it.width)) : 0;
      lines.push({ type: 'line', y, height, width, items });
      y += height;
    });
  }

  const width = Math.max(0, ...lines.map((l) => l.width));
  for (const l of lines) if (l.type === 'hr') l.width = width;
  return { width, height: y || lineHeightOf(base.fontSize), lines };
}

/** Merge adjacent word tokens that share a style back into single runs. */
function mergeRuns(row) {
  const out = [];
  for (const it of row) {
    const prev = out[out.length - 1];
    if (prev && !prev.run.icon && !it.run.icon && sameStyle(prev.run.style, it.run.style)) {
      prev.run = { ...prev.run, text: prev.run.text + it.run.text };
      prev.width = it.x + it.width - prev.x;
    } else {
      out.push({ ...it, run: { ...it.run } });
    }
  }
  return out;
}
