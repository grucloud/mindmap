/**
 * Turn a laid-out mindmap (plus title, legend, etc.) into an SVG string.
 */
import {
  all,
  and,
  assign,
  eq,
  filter,
  filterOut,
  get,
  gte,
  isEmpty,
  isIn,
  join as joinWith,
  map,
  not,
  or,
  pipe,
  prepend,
  some,
  switchCase,
  unless,
  when,
  replace,
} from 'riocuru';
import { mergeAdjacent, scan } from './collection.js';
import { icons } from './icons.js';
import { matches, toLowerCase, trim } from './text.js';

export const escapeXml = pipe(
  (text) => String(text),
  replace(/&/g, '&amp;'),
  replace(/</g, '&lt;'),
  replace(/>/g, '&gt;'),
  replace(/"/g, '&quot;'),
  replace(/'/g, '&apos;'),
);

/**
 * PlantUML accepts "#RGB", "#RRGGBB" and named colors written as "#Name" or
 * "Name". SVG wants named colors without the "#" (and we lower-case them).
 */
export const normalizeColor = when(Boolean, pipe(
  trim,
  unless(
    matches(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i),
    pipe(replace(/^#/, ''), toLowerCase),
  ),
));

const colorAttr = pipe(normalizeColor, escapeXml);

const r = (n) => Math.round(n * 100) / 100;
const join = joinWith('');

/** Attributes from { name: value }. Those without a value are left out. */
const attributes = pipe(
  Object.entries,
  filterOut(([, value]) => pipe(value, or(eq(null), eq(undefined), eq('')))),
  map(([name, value]) => ` ${name}="${escapeXml(value)}"`),
  join,
);

// ---------------------------------------------------------------- text

const decorations = pipe(
  all([switchCase(get('underline'), 'underline', null), switchCase(get('strike'), 'line-through', null)]),
  filter(Boolean),
  joinWith(' '),
);

/** The value of a font property, when it differs from the one of the enclosing <text>. */
const changed = (name) => switchCase(eq(get(['font', name]), get(['base', name])), null, get(['font', name]));

const runAttrs = pipe(
  all({
    'font-family': changed('fontFamily'),
    'font-size': pipe(changed('fontSize'), when(Boolean, r)),
    'font-weight': pipe(changed('bold'), switchCase(eq(null), null, Boolean, 'bold', 'normal')),
    'font-style': pipe(changed('italic'), switchCase(eq(null), null, Boolean, 'italic', 'normal')),
    fill: pipe(get('run.style.color'), normalizeColor),
    'text-decoration': pipe(get('run.style'), decorations),
  }),
  attributes,
);

const renderRun = (base) => ({ font, run }) => pipe(
  { font, run, base },
  runAttrs,
  (attrs) => ({ attrs, text: escapeXml(run.text) }),
  switchCase(get('attrs'), ({ attrs, text }) => `<tspan${attrs}>${text}</tspan>`, get('text')),
);

const baseEmphasis = pipe(
  all({
    'font-weight': switchCase(get('bold'), 'bold', null),
    'font-style': switchCase(get('italic'), 'italic', null),
  }),
  attributes,
);

/** A <text> element with runs that follow each other. */
const renderRuns = (style) => ({ x, y, anchor, items }) => pipe(
  items,
  map(renderRun(style)),
  join,
  (content) => ({
    content, left: r(x), top: r(y), font: escapeXml(style.fontFamily),
    emphasis: baseEmphasis(style), fill: colorAttr(style.fontColor),
  }),
  ({ content, left, top, font, emphasis, fill }) =>
    `<text x="${left}" y="${top}" text-anchor="${anchor}" dominant-baseline="central" xml:space="preserve" font-family="${font}" font-size="${style.fontSize}"${emphasis} fill="${fill}">${content}</text>`,
);

const renderRule = ({ x1, x2, y, color, dash = '' }) =>
  `<line x1="${r(x1)}" y1="${r(y)}" x2="${r(x2)}" y2="${r(y)}" stroke="${colorAttr(color)}" stroke-width="1"${dash}/>`;

/** A separator: "=" is a double line and "." a dashed one. */
const renderSeparator = pipe(
  all({
    char: get('line.char'),
    x1: get('left'),
    x2: ({ left, contentWidth }) => left + contentWidth,
    y: get('middle'),
    color: get('style.fontColor'),
  }),
  switchCase(
    eq(get('char'), '='), (rule) => [{ ...rule, y: rule.y - 1.5 }, { ...rule, y: rule.y + 1.5 }],
    eq(get('char'), '.'), (rule) => [{ ...rule, dash: ' stroke-dasharray="2,2"' }],
    (rule) => [rule],
  ),
  map(renderRule),
  join,
);

const WAVE_STEP = 2;

/** A zig-zag underline for ~~waved~~ text (SVG has no portable wavy decoration). */
const renderWave = ({ x, y, width, color }) => pipe(
  width,
  (length) => Math.ceil(length / WAVE_STEP) + 1,
  (length) => Array.from({ length }, (_, i) => x + i * WAVE_STEP),
  filter(gte(x + width)),
  map((px, i) => `${r(px)},${r(y + (i % 2) * 1.5)}`),
  joinWith(' L'),
  (points) => `<path class="wave" d="M${points}" fill="none" stroke="${colorAttr(color)}" stroke-width="1"/>`,
);

const isWaved = and(get('run.style.wave'), pipe(get('run.text'), trim));

/** What is drawn under a run: the wave and the background color. */
const renderMarks = ({ line, start, top, middle, style }) => pipe(
  all([
    switchCase(
      isWaved,
      pipe(
        ({ x, width, font, run }) => ({
          x: start + x,
          y: middle + font.fontSize * 0.55,
          width,
          color: run.style.color ?? style.fontColor,
        }),
        renderWave,
      ),
      '',
    ),
    switchCase(
      get('run.style.back'),
      ({ x, width, run }) =>
        `<rect x="${r(start + x)}" y="${r(top)}" width="${r(width)}" height="${r(line.height)}" fill="${colorAttr(run.style.back)}"/>`,
      '',
    ),
  ]),
  join,
);

const renderIcon = ({ start, middle, style }) => ({ x, font: { fontSize }, run }) =>
  `<g class="icon icon-${run.icon}" transform="translate(${r(start + x)},${r(middle - fontSize / 2)}) scale(${r(fontSize / 8)})"`
  + ` fill="${colorAttr(run.style.color ?? style.fontColor)}">${icons[run.icon]}</g>`;

const isIcon = get('run.icon');

/** Lines up the text between two icons. */
const groupRuns = pipe(
  map((item) => ({ icon: isIcon(item), items: [item] })),
  mergeAdjacent({
    same: and(not(get('previous.icon')), not(get('item.icon'))),
    merge: ({ previous, item }) => ({ items: [...previous.items, ...item.items] }),
  }),
);

/** Icons break a line into segments, each at its own place. */
const renderSegments = (place) => pipe(
  get('items'),
  groupRuns,
  map(switchCase(
    get('icon'), pipe(get('items.0'), renderIcon(place)),
    pipe(
      ({ items }) => ({ x: place.start + items[0].x, y: place.middle, anchor: 'start', items }),
      renderRuns(place.style),
    ),
  )),
  join,
);

const ANCHORS = {
  left: ({ left, items }) => ({ anchor: 'start', x: left + items[0].x }),
  center: ({ left, contentWidth }) => ({ anchor: 'middle', x: left + contentWidth / 2 }),
  right: ({ left, contentWidth }) => ({ anchor: 'end', x: left + contentWidth }),
};

// One <text> per line, anchored by alignment so small font-metric
// differences between the estimate and the real font stay invisible.
const renderWholeLine = ({ align, left, contentWidth, middle, style }) => pipe(
  get('items'),
  switchCase(
    isEmpty, '',
    (items) => pipe(
      { left, contentWidth, items },
      ANCHORS[align],
      assign({ y: middle, items }),
      renderRuns(style),
    ),
  ),
);

const renderTextLine = (place) => pipe(
  place,
  get('line'),
  all([
    pipe(get('items'), map(renderMarks(place)), join),
    switchCase(pipe(get('items'), some(isIcon)), renderSegments(place), renderWholeLine(place)),
  ]),
  join,
);

/** Space before a line in its content area. */
const alignOffset = ({ align, free }) => pipe(align, switchCase(eq('center'), free / 2, eq('right'), free, 0));

/**
 * Render a laid-out text box.
 * @param {{ left: number, top: number, contentWidth: number, align: 'left'|'center'|'right',
 *           style: import('./theme.js').ComputedStyle }} area  the content area
 * @returns {(box: import('./creole.js').TextBox) => string}
 */
const renderText = ({ left, top, contentWidth, align, style }) => pipe(
  get('lines'),
  map(pipe(
    (line) => ({
      line,
      align,
      style,
      left,
      contentWidth,
      start: left + alignOffset({ align, free: contentWidth - line.width }),
      top: top + line.y,
      middle: top + line.y + line.height / 2,
    }),
    switchCase(eq(get('line.type'), 'hr'), renderSeparator, renderTextLine),
  )),
  join,
);

// ---------------------------------------------------------------- diagram

const isForward = eq(get('dir'), 1);

const verticalEdge = pipe(
  all({
    x1: ({ from }) => from.x + from.width / 2,
    y1: switchCase(isForward, ({ from }) => from.y + from.height, get('from.y')),
    x2: ({ to }) => to.x + to.width / 2,
    y2: switchCase(isForward, get('to.y'), ({ to }) => to.y + to.height),
  }),
  assign({ my: ({ y1, y2 }) => (y1 + y2) / 2 }),
  map(r),
  ({ x1, y1, x2, y2, my }) => `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`,
);

const horizontalEdge = pipe(
  all({
    x1: switchCase(isForward, ({ from }) => from.x + from.width, get('from.x')),
    y1: ({ from }) => from.y + from.height / 2,
    x2: switchCase(isForward, get('to.x'), ({ to }) => to.x + to.width),
    y2: ({ to }) => to.y + to.height / 2,
  }),
  assign({ mx: ({ x1, x2 }) => (x1 + x2) / 2 }),
  map(r),
  ({ x1, y1, x2, y2, mx }) => `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`,
);

const edgePath = switchCase(eq(get('axis'), 'y'), verticalEdge, horizontalEdge);

const renderEdge = (edge) =>
  `<path d="${edgePath(edge)}" fill="none" stroke="${colorAttr(edge.style.color)}" stroke-width="${edge.style.width}"/>`;

const renderBox = ({ x, y, width, height, style }) =>
  `<rect x="${r(x)}" y="${r(y)}" width="${r(width)}" height="${r(height)}" rx="${r(style.radius)}" ry="${r(style.radius)}"`
  + ` fill="${colorAttr(style.background)}" stroke="${colorAttr(style.lineColor)}" stroke-width="${style.lineThickness}"/>`;

const nodeClass = pipe(
  get('source'),
  all([
    'node',
    pipe(get('depth'), prepend('depth-')),
    switchCase(get('stereotype'), pipe(get('stereotype'), prepend('stereotype-')), null),
  ]),
  filter(Boolean),
  joinWith(' '),
  escapeXml,
);

// Single-line text is centred in its box; multi-line text is left-aligned like PlantUML.
const nodeAlign = pipe(get('text.lines.length'), switchCase(eq(1), 'center', 'left'));

const renderNodeText = (node) => pipe(node, get('text'), renderText({
  left: node.x + node.style.paddingX,
  top: node.y + (node.height - node.text.height) / 2,
  contentWidth: node.width - node.style.paddingX * 2,
  align: nodeAlign(node),
  style: node.style,
}));

const renderNode = pipe(
  all({
    name: nodeClass,
    box: switchCase(get('source.boxless'), '', renderBox),
    text: renderNodeText,
  }),
  ({ name, box, text }) => `<g class="${name}">${box}${text}</g>`,
);

const renderGroup = ({ name, render }) => pipe(
  get(name),
  map(render),
  joinWith('\n      '),
  (content) => `    <g class="${name}">\n      ${content}\n    </g>`,
);

const renderDiagram = pipe(
  all([
    renderGroup({ name: 'edges', render: renderEdge }),
    renderGroup({ name: 'nodes', render: renderNode }),
  ]),
  joinWith('\n'),
);

// ---------------------------------------------------------------- document

/**
 * @typedef {Object} Part
 * @property {'header'|'title'|'legend'|'caption'|'footer'} kind
 * @property {import('./creole.js').TextBox} text
 * @property {import('./theme.js').ComputedStyle} style
 * @property {'left'|'center'|'right'} align      position of the block in the page
 * @property {'top'|'bottom'} [position]       of the legend
 * @property {'left'|'center'|'right'} textAlign  alignment of lines inside the block
 */


const hasFrame = not(and(eq(get('style.background'), 'none'), eq(get('style.lineColor'), 'none')));

const renderPartText = ({ x, y, text, textAlign, style }) => pipe(text, renderText({
  left: x + style.paddingX,
  top: y + style.paddingY,
  contentWidth: text.width,
  align: textAlign,
  style,
}));

const renderPart = pipe(
  all({ kind: get('kind'), frame: switchCase(hasFrame, renderBox, ''), text: renderPartText }),
  ({ kind, frame, text }) => `  <g class="${kind}">${frame}${text}</g>`,
);

const sizePart = assign({
  width: ({ text, style }) => Math.ceil(text.width + style.paddingX * 2),
  height: ({ text, style }) => Math.ceil(text.height + style.paddingY * 2),
});

const isAboveDiagram = or(
  pipe(get('kind'), isIn(['header', 'title'])),
  and(eq(get('kind'), 'legend'), eq(get('position'), 'top')),
);

/** Left edge of a part in the page. */
const partX = ({ margin, pageWidth }) => ({ align, width }) => pipe(align, switchCase(
  eq('left'), margin,
  eq('right'), pageWidth - margin - width,
  (pageWidth - width) / 2,
));

const partBlock = ({ margin, pageWidth }) => (part) => ({
  height: part.height,
  render: pipe((y) => ({ ...part, x: partX({ margin, pageWidth })(part), y }), renderPart),
});

// The diagram carries its own margin on every side, so no extra gap is added next to it.
const diagramBlock = ({ diagram, pageWidth }) => ({
  isDiagram: true,
  height: diagram.height,
  render: pipe(
    all({ x: () => r((pageWidth - diagram.width) / 2), y: r, content: () => renderDiagram(diagram) }),
    ({ x, y, content }) => `  <g class="diagram" transform="translate(${x},${y})">\n${content}\n  </g>`,
  ),
});

/** Stack the blocks on the page. `gap` comes before the next part, `tail` after the last block. */
const stackBlocks = ({ margin, titleGap }) => pipe(
  scan({
    initial: { y: 0, gap: margin, tail: 0 },
    step: ({ state, item }) => pipe(
      item,
      get('isDiagram'),
      switchCase(
        Boolean, () => ({ y: state.y, gap: 0, tail: 0 }),
        () => ({ y: state.y + state.gap, gap: titleGap, tail: margin }),
      ),
      (next) => ({ state: { y: next.y + item.height, gap: next.gap, tail: next.tail }, items: [item.render(next.y)] }),
    ),
  }),
  ({ state: { y, tail }, items }) => ({ height: Math.ceil(y + tail), body: items }),
);

/**
 * From top to bottom: header, title, top legend, diagram, bottom legend, caption, footer.
 * @param {{ theme: object, parts: Part[], background: string }} options  parts in the order above
 * @returns {(diagram: import('./layout.js').Diagram|null) => string}
 */
export const renderSvg = ({ theme: { margin, titleGap }, parts, background }) => (diagram) => pipe(
  parts,
  map(sizePart),
  (sized) => ({
    sized,
    pageWidth: Math.ceil(Math.max(diagram?.width ?? 0, ...sized.map(({ width }) => width + margin * 2))),
  }),
  assign({
    blocks: ({ pageWidth }) => pipe(
      diagram,
      switchCase(Boolean, () => [diagramBlock({ diagram, pageWidth })], () => []),
    ),
  }),
  ({ sized, pageWidth, blocks }) => pipe(
    [
      ...pipe(sized, filter(isAboveDiagram), map(partBlock({ margin, pageWidth }))),
      ...blocks,
      ...pipe(sized, filterOut(isAboveDiagram), map(partBlock({ margin, pageWidth }))),
    ],
    stackBlocks({ margin, titleGap }),
    ({ height, body }) => [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${pageWidth}" height="${height}" viewBox="0 0 ${pageWidth} ${height}">`,
      `  <rect width="100%" height="100%" fill="${colorAttr(background)}"/>`,
      ...body,
      '</svg>',
      '',
    ],
    joinWith('\n'),
  ),
);
