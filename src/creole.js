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
import {
  all, and, applyTo, assign, callProp, eq, filter, find, flatMap, get, gt, has, isDeepEqual, isEmpty, lt,
  map, not, or, pipe, pluck, switchCase, unless, when,
} from 'riocuru';
import { findLastIndex, findRule, mergeAdjacent, scan } from './collection.js';
import { icons } from './icons.js';
import { execute, matches, toLowerCase, trim } from './text.js';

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

const HEADING_SCALE = [1.6, 1.4, 1.2, 1.1];


/** Runs look the same when the same style properties are set. */
const sameStyle = pipe(map(filter(Boolean)), ({ a, b }) => pipe(b, isDeepEqual(a)));

// ---------------------------------------------------------------- inline markup

const TOGGLES = [
  { marker: '**', name: 'bold' },
  { marker: '//', name: 'italic' },
  { marker: '""', name: 'mono' },
  { marker: '--', name: 'strike' },
  { marker: '__', name: 'underline' },
  { marker: '~~', name: 'wave' },
];

const flag = (name) => ({ style }) => ({ ...style, [name]: true });

/** A tag that needs an argument: without one it stays as text. */
const argument = (name) => ({ style, arg = '' }) => pipe(
  arg,
  switchCase(isEmpty, null, (value) => ({ ...style, [name]: value.trim() })),
);

const sizeTag = ({ style, arg }) => pipe(
  arg,
  Number,
  switchCase(and(Number.isFinite, lt(0)), (n) => ({ ...style, size: n }), null),
);

/** The style inside each tag. */
const TAGS = {
  b: flag('bold'),
  i: flag('italic'),
  u: flag('underline'),
  s: flag('strike'),
  strike: flag('strike'),
  del: flag('strike'),
  w: flag('wave'),
  plain: ({ style }) => ({ scale: style.scale }),
  color: argument('color'),
  back: argument('back'),
  font: argument('font'),
  size: sizeTag,
};

const TAG_RE = /^<(\/?)(b|i|u|s|strike|del|w|plain|color|size|back|font)(?::([^>]+))?>/i;
const ICON_RE = /^<&([\w-]+)>/;

// Plain text in one piece; each character that may start markup on its own.
const PIECES_RE = /[^*/"\-_~<]+|[^]/g;

/*
 * Each reader below looks at the text from `at`. It returns the next state and
 * the runs read, or undefined when its markup is not there.
 *   state: next   index of the first character not read yet
 *          style  the current style
 *          tags   the open tags, each with the style to restore
 */

/** Skip `length` characters of markup and go on with another style. */
const restyle = ({ at, length, style, tags }) => ({ state: { next: at + length, style, tags } });

const toggle = ({ at, tags, style, name }) => restyle({
  at, tags, length: 2, style: { ...style, [name]: !style[name] },
});

const hasMarkerAhead = ({ src, at, marker }) => src.includes(marker, at + 2);

const readToggle = ({ src, at, style, tags }) => pipe(
  TOGGLES,
  find(({ marker }) => src.startsWith(marker, at)),
  switchCase(
    Boolean, ({ marker, name }) => ({ src, at, style, tags, marker, name }),
    undefined,
  ),
  switchCase(
    and(Boolean, or(({ name }) => style[name], hasMarkerAhead)), toggle,
    undefined,
  ),
);

const readText = ({ at, text, style, tags }) => ({
  state: { next: at + text.length, style, tags },
  items: [{ text, style }],
});

// Inside ""monospaced"" only the closing marker is special.
const readMono = switchCase(
  not(get('style.mono')), undefined,
  ({ src, at }) => src.startsWith('""', at), pipe(assign({ name: 'mono' }), toggle),
  readText,
);

const readEscape = switchCase(
  ({ src, at }) => /^~[^]/.test(src.slice(at, at + 2)),
  ({ src, at, style, tags }) => ({
    state: { next: at + 2, style, tags },
    items: [{ text: src[at + 1], style }],
  }),
  undefined,
);

const readIcon = ({ src, at, style, tags }) => pipe(
  src,
  callProp('slice', at),
  execute(ICON_RE),
  switchCase(
    and(Boolean, ([, name]) => has(name)(icons)),
    ([markup, icon]) => ({
      state: { next: at + markup.length, style, tags },
      items: [{ text: '', icon, style }],
    }),
    undefined,
  ),
);

const openTag = ({ at, length, name, arg, style, tags }) => pipe(
  TAGS,
  get([name]),
  applyTo({ style, arg }),
  switchCase(
    Boolean,
    pipe((next) => ({ at, length, style: next, tags: [...tags, { name, saved: style }] }), restyle),
    undefined,
  ),
);

/** Closing a tag also closes the ones opened inside it. */
const closeTag = ({ at, length, name, tags }) => pipe(
  tags,
  findLastIndex(eq(get('name'), name)),
  switchCase(
    eq(-1), undefined,
    pipe((index) => ({ at, length, style: tags[index].saved, tags: tags.slice(0, index) }), restyle),
  ),
);

const readTag = ({ src, at, style, tags }) => pipe(
  src,
  callProp('slice', at),
  execute(TAG_RE),
  switchCase(
    Boolean,
    ([markup, closing, name, arg]) => pipe(
      { at, markup, name, arg, style, tags },
      assign({ length: get('markup.length'), name: pipe(get('name'), toLowerCase) }),
      switchCase(() => closing, closeTag, openTag),
    ),
    undefined,
  ),
);

const readMarkup = (place) => readMono(place)
  ?? readToggle(place)
  ?? readEscape(place)
  ?? readIcon(place)
  ?? readTag(place)
  ?? readText(place);

// A piece may have been read already, in part or in full, by the markup before it.
const readPiece = (src) => ({ state, item: piece }) => pipe(
  { state, piece },
  () => Math.max(piece.index, state.next),
  (at) => ({ ...state, src, at, text: src.slice(at, piece.index + piece[0].length) }),
  switchCase(pipe(get('text'), isEmpty), () => ({ state }), readMarkup),
);

const isIcon = get('icon');

const mergeText = mergeAdjacent({
  same: and(
    not(pipe(get('previous'), isIcon)),
    not(pipe(get('item'), isIcon)),
    ({ previous, item }) => sameStyle({ a: previous.style, b: item.style }),
  ),
  merge: ({ previous, item }) => ({ ...previous, text: previous.text + item.text }),
});

/**
 * Parse one line of inline Creole into styled runs, on top of a base style.
 * @type {(base?: RunStyle & { scale?: number }) => (src: string) => Run[]}
 */
export const parseInline = (base = {}) => (src) => pipe(
  [...src.matchAll(PIECES_RE)],
  scan({ initial: { next: 0, style: base, tags: [] }, step: readPiece(src) }),
  get('items'),
  mergeText,
);

// ---------------------------------------------------------------- line markup

/** PlantUML's <U+XXXX> escape, e.g. <U+003B> for ";" inside multiline nodes. */
const decodeUnicode = callProp(
  'replace',
  /<U\+([0-9A-Fa-f]{4,6})>/g,
  (_, hex) => String.fromCodePoint(parseInt(hex, 16)),
);

const lineBlock = ({ runs, indent = 0, marker = null }) => ({ type: 'line', runs, indent, marker });

const readNumbered = ({ state, match: [, { length: level }, text] }) => pipe(
  state,
  get(['counters', level - 1], 0),
  (previous) => previous + 1,
  (count) => ({
    state: { ...state, counters: [...Array.from({ length: level - 1 }, (_, i) => state.counters[i]), count] },
    items: [lineBlock({ runs: parseInline()(text), indent: level, marker: `${count}.` })],
  }),
);

const readHeading = ({ match: [, { length: level }, text] }) => lineBlock({
  runs: parseInline({ bold: true, scale: HEADING_SCALE[level - 1] })(text),
});

/** Any line but a numbered one restarts the numbering. */
const restartCounters = (readBlock) => (line) => ({
  state: { ...line.state, counters: [] },
  items: [readBlock(line)],
});

const RULES = [
  { pattern: /^<code>$/i, read: ({ state }) => ({ state: { ...state, inCode: true } }) },
  {
    pattern: /^(-{4,}|={4,}|\.{4,}|_{4,})$/,
    read: restartCounters(({ match }) => ({ type: 'hr', char: match[1][0] })),
  },
  {
    pattern: /^(\*{1,6})\s+(.*)$/,
    read: restartCounters(({ match: [, bullets, text] }) =>
      lineBlock({ runs: parseInline()(text), indent: bullets.length, marker: '•' })),
  },
  { pattern: /^(#{1,6})\s+(.*)$/, read: readNumbered },
  { pattern: /^(={1,4})\s+(.*)$/, read: restartCounters(readHeading) },
  { pattern: /^/, read: restartCounters(({ line }) => lineBlock({ runs: parseInline()(line) })) },
];

const readLine = ({ state, item: raw }) => pipe(
  raw,
  trim,
  (line) => pipe(line, findRule(RULES), ({ read, match }) => read({ state, line, match })),
);

const readCodeLine = ({ state, item: raw }) => pipe(
  raw,
  trim,
  switchCase(
    matches(/^<\/code>$/i), () => ({ state: { ...state, inCode: false } }),
    () => ({ state, items: [lineBlock({ runs: [{ text: raw, style: { mono: true } }] })] }),
  ),
);

/**
 * Parse Creole text (possibly multi-line) into blocks.
 * @type {(text: string) => Block[]}
 */
export const parseCreole = pipe(
  (text) => String(text),
  decodeUnicode,
  callProp('split', '\n'),
  scan({
    initial: { counters: [], inCode: false },
    step: switchCase(get('state.inCode'), readCodeLine, readLine),
  }),
  get('items'),
);

// ---------------------------------------------------------------- layout

/**
 * @typedef {{ fontSize: number, fontFamily: string, bold: boolean, italic: boolean, mono: boolean }} Font
 */

/** Resolve the effective font of a run given the block's base font. */
const runFont = (base) => pipe(
  (style) => ({ style, base }),
  all({
    fontSize: ({ style }) => (style.size ?? base.fontSize) * (style.scale ?? 1),
    fontFamily: switchCase(get('style.mono'), 'monospace', get('style.font', base.fontFamily)),
    bold: or(get('style.bold'), get('base.bold')),
    italic: or(get('style.italic'), get('base.italic')),
    mono: pipe(get('style.mono'), Boolean),
  }),
);

/**
 * @typedef {{ x: number, width: number, run: Run, font: Font }} PlacedRun
 * @typedef {{ type: 'line', y: number, height: number, width: number, items: PlacedRun[] }
 *         | { type: 'hr', y: number, height: number, width: number, char: string }} PlacedLine
 * @typedef {{ width: number, height: number, lines: PlacedLine[] }} TextBox
 */

const lineHeightOf = (fontSize) => fontSize * 1.2;
const maxOf = (values) => Math.max(0, ...values);

const measureRun = ({ base, measureText }) => (run) => pipe(
  run,
  get('style'),
  runFont(base),
  (font) => ({
    run,
    font,
    width: pipe(run, switchCase(isIcon, font.fontSize, ({ text }) => measureText(text, font).width)),
  }),
);

/** Split a run into words and spaces, so that long lines can wrap. An icon stays whole. */
const splitRun = unless(isIcon, (run) => pipe(
  run,
  get('text'),
  callProp('split', /(\s+)/),
  filter(Boolean),
  map((text) => ({ ...run, text })),
));

const isSpace = pipe(get('run.text'), matches(/^\s+$/));

const dropTrailingSpaces = (row) => pipe(
  row,
  findLastIndex(not(isSpace)),
  (lastWord) => row.slice(0, lastWord + 1),
);

const placeToken = ({ hang, maxWidth }) => ({ state: { x, row, wrapped }, item: token }) => pipe(
  token,
  switchCase(
    and(() => maxWidth, not(isSpace), () => row.length, gt(x + token.width, maxWidth)),
    () => ({
      state: { x: hang + token.width, row: [{ ...token, x: hang }], wrapped: true },
      items: [dropTrailingSpaces(row)],
    }),
    // Drop leading spaces only on wrapped continuation rows; keep authored indentation.
    and(isSpace, () => wrapped, () => isEmpty(row)),
    () => ({ state: { x, row, wrapped } }),
    () => ({ state: { x: x + token.width, row: [...row, { ...token, x }], wrapped } }),
  ),
);

/** Merge adjacent word tokens that share a style back into single runs. */
const mergeTokens = mergeAdjacent({
  same: and(
    not(pipe(get('previous.run'), isIcon)),
    not(pipe(get('item.run'), isIcon)),
    ({ previous, item }) => sameStyle({ a: previous.run.style, b: item.run.style }),
  ),
  merge: ({ previous, item }) => ({
    ...previous,
    run: { ...previous.run, text: previous.run.text + item.run.text },
    width: item.x + item.width - previous.x,
  }),
});

const wrapRuns = ({ hang, maxWidth, measure }) => pipe(
  flatMap(splitRun),
  map(measure),
  scan({ initial: { x: hang, row: [], wrapped: false }, step: placeToken({ hang, maxWidth }) }),
  ({ state, items }) => [...items, state.row],
  map(mergeTokens),
);

const markerOf = ({ block, measure }) => pipe(
  block,
  get('marker'),
  switchCase(Boolean, (marker) => [measure({ text: `${marker} `, style: {} })], () => []),
);

const layoutLine = ({ base, maxWidth, measure }) => (block) => pipe(
  { block, measure },
  markerOf,
  (marker) => ({ marker, indent: Math.max(block.indent - 1, 0) * base.fontSize * 1.2 }),
  ({ marker, indent }) => pipe(
    block,
    get('runs'),
    wrapRuns({ hang: marker.reduce((x, { width }) => x + width, indent), maxWidth, measure }),
    ([firstRow, ...rows]) => [[...marker.map(assign({ x: indent })), ...firstRow], ...rows],
  ),
  map((items) => ({
    type: 'line',
    height: Math.max(
      lineHeightOf(base.fontSize * (block.runs[0]?.style.scale ?? 1)),
      ...items.map(pipe(get('font.fontSize'), lineHeightOf)),
    ),
    width: maxOf(items.map((item) => item.x + item.width)),
    items,
  })),
);

const layoutRule = (base) => ({ char }) => [{ type: 'hr', height: base.fontSize * 0.6, width: 0, char }];

const isRule = eq(get('type'), 'hr');

/** Stack the lines, and stretch the separators to the widest one. */
const stackLines = (base) => pipe(
  scan({
    initial: 0,
    step: ({ state: y, item: line }) => ({ state: y + line.height, items: [{ ...line, y }] }),
  }),
  all({
    width: pipe(get('items'), pluck('width'), maxOf),
    height: pipe(get('state'), unless(Boolean, () => lineHeightOf(base.fontSize))),
    lines: get('items'),
  }),
  assign({ lines: ({ lines, width }) => pipe(lines, map(when(isRule, assign({ width })))) }),
);

/**
 * Measure, wrap and position Creole blocks. Coordinates are relative to the
 * top-left corner of the text box.
 *
 * @param {{ base: { fontSize: number, fontFamily: string, bold?: boolean, italic?: boolean },
 *           measureText: (text: string, font: Font) => { width: number }, maxWidth?: number|null }} options
 * @returns {(blocks: Block[]) => TextBox}
 */
export const layoutText = ({ base, measureText, maxWidth = null }) => pipe(
  flatMap(switchCase(
    isRule, layoutRule(base),
    layoutLine({ base, maxWidth, measure: measureRun({ base, measureText }) }),
  )),
  stackLines(base),
);
