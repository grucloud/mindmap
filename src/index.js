import { parse } from './parser.js';
import { layout } from './layout.js';
import { renderSvg } from './svg.js';
import { parseStyle } from './style.js';
import { parseCreole, layoutText } from './creole.js';
import {
  defaultTheme, themeFromSkinparams, resolveElementStyle, resolveBackground,
} from './theme.js';
import { estimateText } from './measure.js';

/**
 * Render PlantUML mindmap source to an SVG string.
 *
 * @param {string} source  PlantUML text (@startmindmap ... @endmindmap)
 * @param {{ theme?: Partial<typeof defaultTheme>, measureText?: typeof estimateText }} [options]
 * @returns {string}
 */
export function render(source, options = {}) {
  const doc = parse(source);
  // Precedence: defaults < skinparams in the source < explicit options.
  // <style> rules then apply per node / element on top of the theme.
  const theme = { ...defaultTheme, ...themeFromSkinparams(doc.skinparams), ...options.theme };
  const measureText = options.measureText ?? estimateText;
  const rules = parseStyle(doc.style);

  const parts = [];
  const addPart = (kind, text, extra) => {
    if (text == null) return;
    const style = resolveElementStyle(theme, rules, kind);
    const box = layoutText(parseCreole(text), style, measureText, style.maxWidth);
    parts.push({ kind, text: box, style, ...extra });
  };
  addPart('header', doc.header?.text, { align: doc.header?.align, textAlign: doc.header?.align });
  addPart('title', doc.title, { align: 'center', textAlign: 'center' });
  addPart('legend', doc.legend?.text, { align: doc.legend?.align, textAlign: 'left', position: doc.legend?.position });
  addPart('caption', doc.caption, { align: 'center', textAlign: 'center' });
  addPart('footer', doc.footer?.text, { align: doc.footer?.align, textAlign: doc.footer?.align });

  if (!doc.root && !parts.length) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"/>\n`;
  }
  const diagram = doc.root
    ? layout(doc.root, theme, measureText, { rules, direction: doc.direction })
    : null;
  return renderSvg(diagram, theme, { parts, background: resolveBackground(theme, rules) });
}

// Public API. Everything else (layout, rendering, Creole and style internals)
// is private and may change in any release.
export { parse, defaultTheme, estimateText };
