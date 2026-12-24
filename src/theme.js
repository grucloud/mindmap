import { get, has, omit, pipe, switchCase, when } from 'riocuru';
import { nodeStyle, arrowStyle, elementStyle } from './style.js';

/** Default visual settings, close to PlantUML's default skin. */
export const defaultTheme = {
  fontFamily: 'sans-serif',
  fontSize: 14,
  fontColor: '#000000',
  nodeFill: '#F1F1F1',
  nodeStroke: '#181818',
  nodeStrokeWidth: 1.5,
  nodeRadius: 4,
  paddingX: 10,
  paddingY: 8,
  /** Wrap node text wider than this (px); null = never wrap. */
  maxWidth: null,
  edgeColor: '#181818',
  edgeWidth: 1,
  /** Left/right layouts: gap between levels and between siblings. */
  horizontalGap: 40,
  verticalGap: 12,
  /** Top-to-bottom layout: gap between levels and between siblings. */
  verticalLevelGap: 30,
  horizontalSiblingGap: 15,
  margin: 10,
  background: '#FFFFFF',
  /** Vertical space between stacked document parts (header, title, diagram, ...). */
  titleGap: 10,
  titleFontSize: 18,
  captionFontSize: 14,
  headerFontSize: 10,
  headerFontColor: '#888888',
  footerFontSize: 10,
  footerFontColor: '#888888',
  legendFill: '#DDDDDD',
  legendStroke: '#181818',
  legendRadius: 8,
  legendPadding: 8,
  /** When true, colors from inline [#color] and <style> are ignored (skinparam monochrome true). */
  monochrome: false,
};

/**
 * Map parsed skinparams onto theme overrides. Unknown skinparams are ignored.
 * Keys are lower-cased.
 * @type {(skinparams: Record<string, string>) => Partial<typeof defaultTheme>}
 */
export const themeFromSkinparams = switchCase(
  has('monochrome'),
  ({ monochrome }) => ({ monochrome: /^(true|reverse)$/i.test(monochrome) }),
  () => ({}),
);

const withoutColors = (theme) => when(
  () => theme.monochrome,
  omit(['background', 'lineColor', 'fontColor']),
);

const fontFlags = pipe(
  get('fontStyle', ''),
  (style) => ({ bold: /bold/.test(style), italic: /italic/.test(style) }),
);

/**
 * @typedef {Object} ComputedStyle
 * @property {string} background
 * @property {string} lineColor
 * @property {number} lineThickness
 * @property {string} fontColor
 * @property {number} fontSize
 * @property {string} fontFamily
 * @property {boolean} bold
 * @property {boolean} italic
 * @property {number} radius
 * @property {number} paddingX
 * @property {number} paddingY
 * @property {number|null} maxWidth
 * @property {string} [align]
 */

// Monochrome ignores the inline [#color].
const inlineColor = switchCase(get('theme.monochrome'), null, get('node.color'));

/**
 * Resolve the final style of a node: theme defaults, then <style> rules,
 * then the inline [#color].
 * @returns {(node: import('./parser.js').MindmapNode) => ComputedStyle}
 */
export const resolveNodeStyle = ({ theme, rules }) => (node) => pipe(
  node,
  nodeStyle(rules),
  withoutColors(theme),
  (props) => ({
    background: inlineColor({ theme, node }) ?? props.background ?? theme.nodeFill,
    lineColor: props.lineColor ?? theme.nodeStroke,
    lineThickness: props.lineThickness ?? theme.nodeStrokeWidth,
    fontColor: props.fontColor ?? theme.fontColor,
    fontSize: props.fontSize ?? theme.fontSize,
    fontFamily: props.fontFamily ?? theme.fontFamily,
    ...fontFlags(props),
    radius: (props.roundCorner ?? theme.nodeRadius * 2) / 2,
    paddingX: props.padding?.x ?? theme.paddingX,
    paddingY: props.padding?.y ?? theme.paddingY,
    maxWidth: props.maxWidth ?? theme.maxWidth,
  }),
);

/** @returns {(child: import('./parser.js').MindmapNode) => { color: string, width: number }} */
export const resolveArrowStyle = ({ theme, rules }) => pipe(
  arrowStyle(rules),
  withoutColors(theme),
  (props) => ({
    color: props.lineColor ?? theme.edgeColor,
    width: props.lineThickness ?? theme.edgeWidth,
  }),
);

const elementDefaults = (theme) => ({
  title: { fontSize: theme.titleFontSize, fontStyle: 'bold' },
  caption: { fontSize: theme.captionFontSize },
  header: { fontSize: theme.headerFontSize, fontColor: theme.headerFontColor },
  footer: { fontSize: theme.footerFontSize, fontColor: theme.footerFontColor },
  legend: {
    background: theme.legendFill,
    lineColor: theme.legendStroke,
    lineThickness: 1,
    roundCorner: theme.legendRadius * 2,
    padding: { x: theme.legendPadding, y: theme.legendPadding },
  },
});

/**
 * Style of a document element: 'title' | 'caption' | 'header' | 'footer' | 'legend'.
 * @returns {(element: string) => ComputedStyle}
 */
export const resolveElementStyle = ({ theme, rules }) => (element) => pipe(
  element,
  elementStyle(rules),
  withoutColors(theme),
  (props) => ({ ...elementDefaults(theme)[element], ...props }),
  (props) => ({
    background: props.background ?? 'none',
    lineColor: props.lineColor ?? 'none',
    lineThickness: props.lineThickness ?? 0,
    fontColor: props.fontColor ?? theme.fontColor,
    fontSize: props.fontSize ?? theme.fontSize,
    fontFamily: props.fontFamily ?? theme.fontFamily,
    ...fontFlags(props),
    radius: (props.roundCorner ?? 0) / 2,
    paddingX: props.padding?.x ?? 0,
    paddingY: props.padding?.y ?? 0,
    maxWidth: props.maxWidth ?? null,
    align: props.align,
  }),
);

/** Document background from `document { BackgroundColor ... }` or the theme. */
export const resolveBackground = ({ theme, rules }) => pipe(
  'document',
  elementStyle(rules),
  withoutColors(theme),
  get('background', theme.background),
);
