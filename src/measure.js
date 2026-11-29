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
    if (isWide(ch.codePointAt(0))) units += 1.0;
    else if ('il.,:;|!\'`'.includes(ch)) units += 0.3;
    else if ('mwMW@'.includes(ch)) units += 0.85;
    else if (ch === ' ') units += 0.3;
    else if (ch >= 'A' && ch <= 'Z') units += 0.65;
    else units += 0.55;
  }
  return { width: units * fontSize, height: fontSize * 1.2 };
}

/** East Asian wide/fullwidth ranges (CJK, Hangul, kana, fullwidth forms). */
function isWide(cp) {
  return (cp >= 0x1100 && cp <= 0x115F)
    || (cp >= 0x2E80 && cp <= 0xA4CF)
    || (cp >= 0xAC00 && cp <= 0xD7A3)
    || (cp >= 0xF900 && cp <= 0xFAFF)
    || (cp >= 0xFE30 && cp <= 0xFE4F)
    || (cp >= 0xFF00 && cp <= 0xFF60)
    || (cp >= 0xFFE0 && cp <= 0xFFE6)
    || (cp >= 0x20000 && cp <= 0x3FFFD);
}
