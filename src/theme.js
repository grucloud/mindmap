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
 * @param {Record<string, string>} skinparams  keys are lower-cased
 */
export function themeFromSkinparams(skinparams = {}) {
  const out = {};
  if ('monochrome' in skinparams) out.monochrome = /^(true|reverse)$/i.test(skinparams.monochrome);
  return out;
}

const COLOR_PROPS = ['background', 'lineColor', 'fontColor'];

function withoutColors(props, theme) {
  if (!theme.monochrome) return props;
  const out = { ...props };
  for (const k of COLOR_PROPS) delete out[k];
  return out;
}

function fontFlags(fontStyle) {
  const s = fontStyle ?? '';
  return { bold: /bold/.test(s), italic: /italic/.test(s) };
}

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

/**
 * Resolve the final style of a node: theme defaults, then <style> rules,
 * then the inline [#color].
 * @returns {ComputedStyle}
 */
export function resolveNodeStyle(theme, rules, node) {
  const p = withoutColors(nodeStyle(rules, node), theme);
  const inline = theme.monochrome ? null : node.color;
  return {
    background: inline ?? p.background ?? theme.nodeFill,
    lineColor: p.lineColor ?? theme.nodeStroke,
    lineThickness: p.lineThickness ?? theme.nodeStrokeWidth,
    fontColor: p.fontColor ?? theme.fontColor,
    fontSize: p.fontSize ?? theme.fontSize,
    fontFamily: p.fontFamily ?? theme.fontFamily,
    ...fontFlags(p.fontStyle),
    radius: p.roundCorner != null ? p.roundCorner / 2 : theme.nodeRadius,
    paddingX: p.padding?.x ?? theme.paddingX,
    paddingY: p.padding?.y ?? theme.paddingY,
    maxWidth: p.maxWidth ?? theme.maxWidth,
  };
}

/** @returns {{ color: string, width: number }} */
export function resolveArrowStyle(theme, rules, child) {
  const p = withoutColors(arrowStyle(rules, child), theme);
  return {
    color: p.lineColor ?? theme.edgeColor,
    width: p.lineThickness ?? theme.edgeWidth,
  };
}

/**
 * Style of a document element: 'title' | 'caption' | 'header' | 'footer' | 'legend'.
 * @returns {ComputedStyle}
 */
export function resolveElementStyle(theme, rules, element) {
  const p = withoutColors(elementStyle(rules, element), theme);
  const defaults = {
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
  }[element] ?? {};
  const s = { ...defaults, ...p };
  return {
    background: s.background ?? 'none',
    lineColor: s.lineColor ?? 'none',
    lineThickness: s.lineThickness ?? 0,
    fontColor: s.fontColor ?? theme.fontColor,
    fontSize: s.fontSize ?? theme.fontSize,
    fontFamily: s.fontFamily ?? theme.fontFamily,
    ...fontFlags(s.fontStyle),
    radius: (s.roundCorner ?? 0) / 2,
    paddingX: s.padding?.x ?? 0,
    paddingY: s.padding?.y ?? 0,
    maxWidth: s.maxWidth ?? null,
    align: s.align,
  };
}

/** Document background from `document { BackgroundColor ... }` or the theme. */
export function resolveBackground(theme, rules) {
  const p = withoutColors(elementStyle(rules, 'document'), theme);
  return p.background ?? theme.background;
}
