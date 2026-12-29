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

import {
  all,
  and,
  append,
  assign,
  callProp,
  eq,
  filter,
  first,
  get,
  groupBy,
  gt,
  identity,
  isEmpty,
  last,
  map,
  not,
  objOf,
  pipe,
  prepend,
  reduce,
  set,
  switchCase,
  tap,
  join,
  replace,
  slice,
  split,
} from 'riocuru';
import { findRule, scan } from './collection.js';
import { raise } from './errors.js';
import { execute, matches, toLowerCase, trim } from './text.js';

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
 * A statement of the source: `change(lines)(state)` applies it to the parser state.
 * A statement with `closes` takes the following lines, up to the one it accepts.
 * @typedef {{ change: (lines: string[]) => (state: object) => object, closes?: (raw: string) => boolean,
 *             what?: string, keepsLast?: boolean, index: number, lines: string[] }} Statement
 */

const fail = ({ index, message }) => raise(new SyntaxError(`Line ${index + 1}: ${message}`));

const joinLines = join('\n');
const trimNewlines = replace(/^\n+|\n+$/g, '');
const joinTrimmed = pipe(map(trim), joinLines, trimNewlines);

/** The group of a match, lower-cased. */
const keyword = (path) => pipe(get(path), toLowerCase);

const changeDoc = (change) => assign({ doc: pipe(get('doc'), change) });

/** A statement on one line. */
const single = (change) => ({ change: () => change });

/** A statement on several lines, up to `end`. */
const block = ({ end, what, change }) => ({ closes: pipe(trim, matches(end)), what, change });

/** A text on the line of the keyword or, without one, on the lines up to `end`. */
const textOrBlock = (spec) => switchCase(
  isEmpty, pipe(() => pipe(spec, assign({ change: pipe(get('change'), (change) => pipe(joinTrimmed, change)) })), block),
  pipe(spec.change, single),
);

// ---------------------------------------------------------------- nodes

const splitStereotype = (text) => pipe(
  text,
  execute(STEREOTYPE_RE),
  switchCase(
    Boolean,
    (match) => ({ text: text.slice(0, match.index), stereotype: match[1] }),
    () => ({ text, stereotype: null }),
  ),
);

const indentOf = (line) => /^[ \t]*/.exec(line)[0].length;

const commonIndent = pipe(
  filter(trim),
  map(indentOf),
  switchCase(isEmpty, 0, (indents) => Math.min(...indents)),
);

/**
 * Remove the indentation shared by the continuation lines of a multiline node
 * (the first part follows ":" directly and is only right-trimmed).
 */
const dedent = ([first, ...rest]) => pipe(
  rest,
  commonIndent,
  (indent) => pipe(rest, map(slice(indent))),
  prepend([first]),
  map(callProp('trimEnd')),
  joinLines,
);

const singleLineText = pipe(splitStereotype, assign({ text: pipe(get('text'), trim) }));

const multilineText = (lines) => pipe(
  lines,
  last,
  splitStereotype,
  assign({
    text: pipe(
      get('text'),
      replace(/;\s*$/, ''),
      (lastLine) => [...lines.slice(0, -1), lastLine],
      dedent,
      trimNewlines,
    ),
  }),
);

const isDepth = (depth) => eq(get('place.depth'), depth);

// Descendants of a first-level branch inherit its side.
const sideOf = switchCase(
  isDepth(1), 'root',
  not(isDepth(2)), get('state.branchSide'),
  eq(get('place.bullet'), '+'), 'right',
  eq(get('place.bullet'), '-'), 'left',
  get('state.side'),
);

const failAt = (messageOf) => pipe(all({ index: get('place.index'), message: messageOf }), fail);

const checkPlace = tap(switchCase(
  and(isDepth(1), not(pipe(get('state.path'), isEmpty))), failAt('only one root node is allowed'),
  gt(get('place.depth'), ({ state }) => state.path.length + 1),
  failAt(({ place }) => `node at depth ${place.depth} has no parent`),
  undefined,
));

/**
 * Add a node to the state. `place` is what its first line says: index, bullet, depth, color and boxless.
 */
const addNode = (place) => ({ text, stereotype }) => (state) => pipe(
  { state, place },
  checkPlace,
  all({
    side: sideOf,
    id: () => state.nodes.length,
    ancestors: () => state.path.slice(0, place.depth - 1),
  }),
  tap(({ side, id, ancestors }) => state.nodes.push({
    id,
    parent: last(ancestors),
    node: { text, depth: place.depth, side, color: place.color, boxless: place.boxless, stereotype },
  })),
  ({ side, id, ancestors }) => ({ ...state, path: [...ancestors, id], branchSide: side }),
);

const openNode = pipe(
  all({
    place: all({
      index: get('index'),
      bullet: get('match.1'),
      depth: ({ match }) => 1 + match[2].length,
      color: get('match.3', null),
      boxless: pipe(get('match.4'), Boolean),
    }),
    multiStart: get('match.5'),
    text: get('match.6', ''),
  }),
  ({ place, multiStart, text }) => pipe(
    multiStart,
    switchCase(
      eq(undefined), () => pipe(text, singleLineText, addNode(place), single),
      matches(MULTILINE_END_RE), (line) => pipe([line], multilineText, addNode(place), single),
      (line) => ({
        closes: matches(MULTILINE_END_RE),
        keepsLast: true,
        what: 'multiline node (missing ";")',
        change: pipe(prepend([line]), multilineText, addNode(place)),
      }),
    ),
  ),
);

/** Nest the nodes under their parents, from the root down. */
const nestNodes = (childrenOf) => ({ id, node }) => ({
  ...node,
  children: (childrenOf.get(id) ?? []).map(nestNodes(childrenOf)),
});

const buildTree = (nodes) => pipe(
  nodes,
  first,
  switchCase(Boolean, pipe(nodes, groupBy('parent'), nestNodes), null),
);

// ---------------------------------------------------------------- statements

const appendStyle = (css) => changeDoc(assign({ style: pipe(get('style'), append(`${css}\n`)) }));

const openStyle = pipe(
  get('match.1'),
  switchCase(
    matches(/<\/style>/i),
    pipe(replace(/<\/style>.*$/i, ''), appendStyle, single),
    pipe(
      (firstLine) => ({
        end: /^<\/style>$/i,
        what: '<style> block',
        change: pipe(joinLines, prepend(`${firstLine}\n`), appendStyle),
      }),
      block,
    ),
  ),
);

const setSkinparam = ([, name, value]) => assign({
  skinparams: ({ skinparams }) => ({ ...skinparams, [name.toLowerCase()]: value.trim() }),
});

const setText = (name) => (text) => changeDoc(set(name, text));

const DEFAULT_ALIGN = { header: 'right', footer: 'center' };

const openBanner = pipe(
  all({
    kind: keyword('match.2'),
    align: get('match.1'),
    text: get('match.3', ''),
  }),
  assign({ align: ({ kind, align }) => (align ?? DEFAULT_ALIGN[kind]).toLowerCase() }),
  ({ kind, align, text }) => pipe(
    text,
    trim,
    textOrBlock({
      end: new RegExp(`^end\\s*${kind}$`, 'i'),
      what: kind,
      change: pipe(all({ text: identity, align }), setText(kind)),
    }),
  ),
);

const openLegend = ({ match: [, position = 'bottom', align = 'center'] }) => block({
  end: /^end\s*legend$/i,
  what: 'legend',
  change: pipe(
    joinTrimmed,
    (text) => ({ text, position: position.toLowerCase(), align: align.toLowerCase() }),
    setText('legend'),
  ),
});

/** The first pattern that matches a trimmed line tells how to read it. */
const RULES = [
  // Blank lines, comments and the optional @startmindmap / @endmindmap
  { pattern: /^$|^'|^@(?:start|end)mindmap/i, open: () => single(identity) },
  {
    pattern: /^(left|right)\s+side$/i,
    open: pipe(keyword('match.1'), (side) => set('side', side), single),
  },
  {
    pattern: /^(top\s+to\s+bottom|left\s+to\s+right|right\s+to\s+left)\s+direction$/i,
    open: pipe(keyword('match.1'), replace(/\s+/g, '-'), setText('direction'), single),
  },
  { pattern: /^<style>(.*)$/i, open: openStyle },
  {
    pattern: /^skinparam\s+(\S+)\s+(.+)$/i,
    open: pipe(get('match'), setSkinparam, changeDoc, single),
  },
  {
    pattern: /^title(?:\s+(.*))?$/i,
    open: pipe(
      get('match.1', ''),
      trim,
      textOrBlock({ end: /^end\s*title$/i, what: 'title', change: setText('title') }),
    ),
  },
  {
    pattern: /^caption\s+(.+)$/i,
    open: pipe(get('match.1'), trim, setText('caption'), single),
  },
  { pattern: /^(?:(left|center|right)\s+)?(header|footer)(?:\s+(.*))?$/i, open: openBanner },
  { pattern: /^legend(?:\s+(top|bottom))?(?:\s+(left|center|right))?\s*$/i, open: openLegend },
  { pattern: NODE_RE, open: openNode },
  {
    pattern: /^/,
    open: ({ index, raw }) => single(() => fail({ index, message: `cannot parse "${raw}"` })),
  },
];

const openStatement = ({ item: raw, index }) => pipe(
  raw,
  trim,
  findRule(RULES),
  ({ open, match }) => open({ index, raw, match }),
  assign({ index, lines: () => [] }),
  switchCase(
    get('closes'), objOf('state'),
    (statement) => ({ state: null, items: [statement] }),
  ),
);

const continueStatement = ({ state: statement, item: raw }) => pipe(
  { ...statement, lines: [...statement.lines, raw] },
  switchCase(
    not(() => statement.closes(raw)), objOf('state'),
    get('keepsLast'), (longer) => ({ state: null, items: [longer] }),
    () => ({ state: null, items: [statement] }),
  ),
);

const unterminated = ({ index, what }) => ({
  lines: [],
  change: () => () => fail({ index, message: `unterminated ${what}` }),
});

/** Group the lines into statements. Errors are kept for later, so that the first one is reported. */
const readStatements = pipe(
  scan({ initial: null, step: switchCase(get('state'), continueStatement, openStatement) }),
  switchCase(
    get('state'), ({ state, items }) => [...items, unterminated(state)],
    get('items'),
  ),
);

const initialState = () => ({
  doc: {
    root: null,
    title: null,
    caption: null,
    header: null,
    footer: null,
    legend: null,
    direction: 'left-to-right',
    style: '',
    skinparams: {},
  },
  // Side of the first-level "*" branches, set by "left side" and "right side"
  side: 'right',
  // The last node and its ancestors, by id from the root down, and the side of their branch
  path: [],
  branchSide: 'root',
  nodes: [],
});

/**
 * @type {(source: string) => MindmapDocument}
 */
export const parse = pipe(
  (source) => String(source),
  split(/\r?\n/),
  readStatements,
  map(({ change, lines }) => change(lines)),
  reduce((state, change) => change(state), initialState),
  ({ doc, nodes }) => ({ ...doc, root: buildTree(nodes) }),
);
