/**
 * Text measurement. Node has no DOM, so this is an estimate based on
 * average glyph widths. Pass a custom `measureText` to the renderer for
 * exact metrics (for example, one backed by canvas or opentype.js).
 *
 * @param {string} text
 * @param {{ fontSize: number }} font
 * @returns {{ width: number, height: number }}
 */
export function estimateText(text, { fontSize }) {
  let units = 0;
  for (const ch of text) {
    if ('il.,:;|!\'`'.includes(ch)) units += 0.3;
    else if ('mwMW@'.includes(ch)) units += 0.85;
    else if (ch === ' ') units += 0.3;
    else if (ch >= 'A' && ch <= 'Z') units += 0.65;
    else units += 0.55;
  }
  return { width: units * fontSize, height: fontSize * 1.2 };
}
