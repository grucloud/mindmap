import { parse } from './parser.js';
import { layout } from './layout.js';
import { renderSvg } from './svg.js';
import { defaultTheme } from './theme.js';
import { estimateText } from './measure.js';

/**
 * Render PlantUML mindmap source to an SVG string.
 *
 * @param {string} source  PlantUML text (@startmindmap ... @endmindmap)
 * @param {{ theme?: Partial<typeof defaultTheme>, measureText?: typeof estimateText }} [options]
 * @returns {string}
 */
export function render(source, options = {}) {
  const theme = { ...defaultTheme, ...options.theme };
  const { root } = parse(source);
  if (!root) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"/>\n`;
  }
  const laidOut = layout(root, theme, options.measureText);
  return renderSvg(laidOut, theme);
}

export { parse, layout, renderSvg, defaultTheme, estimateText };
