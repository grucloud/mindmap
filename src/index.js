import { parse } from './parser.js';
import { layout } from './layout.js';
import { renderSvg } from './svg.js';
import { defaultTheme, themeFromSkinparams } from './theme.js';
import { estimateText } from './measure.js';

/**
 * Render PlantUML mindmap source to an SVG string.
 *
 * @param {string} source  PlantUML text (@startmindmap ... @endmindmap)
 * @param {{ theme?: Partial<typeof defaultTheme>, measureText?: typeof estimateText }} [options]
 * @returns {string}
 */
export function render(source, options = {}) {
  const { root, title, skinparams } = parse(source);
  // Precedence: defaults < skinparams in the source < explicit options.
  const theme = { ...defaultTheme, ...themeFromSkinparams(skinparams), ...options.theme };
  const measureText = options.measureText ?? estimateText;
  if (!root) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"/>\n`;
  }
  const laidOut = layout(root, theme, measureText);
  const titleBox = title
    ? { text: title, ...measureText(title, { fontSize: theme.titleFontSize, fontFamily: theme.fontFamily }) }
    : null;
  return renderSvg(laidOut, theme, { title: titleBox });
}

export { parse, layout, renderSvg, defaultTheme, themeFromSkinparams, estimateText };
