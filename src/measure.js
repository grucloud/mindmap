import { and, get, map, not, or, pipe, reduce, switchCase } from 'riocuru';
import { matches } from './text.js';

/** East Asian wide/fullwidth ranges (CJK, Hangul, kana, fullwidth forms). */
const isWide = matches(
  /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6\u{20000}-\u{3FFFD}]/u,
);

/** Width of a character, in units of the font size. */
const monoUnits = switchCase(isWide, 1.2, 0.6);
const proportionalUnits = switchCase(
  isWide, 1.0,
  matches(/[il.,:;|!'` ]/), 0.3,
  matches(/[mwMW@]/), 0.85,
  matches(/[A-Z]/), 0.65,
  0.55,
);

const textUnits = ({ text, mono }) => pipe(
  text,
  Array.from,
  map(switchCase(() => mono, monoUnits, proportionalUnits)),
  reduce((sum, units) => sum + units, 0),
);

const boldFactor = switchCase(and(get('bold'), not(get('mono'))), 1.08, 1);

// Serif faces (Times, Georgia, DejaVu Serif...) run wider than the sans-serif baseline.
const isSerif = and(matches(/serif|times|georgia|garamond/i), not(matches(/sans/i)));
const familyFactor = switchCase(or(get('mono'), not(pipe(get('fontFamily'), isSerif))), 1, 1.12);

/**
 * Text measurement. Node has no DOM, so this is an estimate based on
 * average glyph widths. Pass a custom `measureText` to the renderer for
 * exact metrics (for example, one backed by canvas or opentype.js).
 *
 * @type {(text: string, font: { fontSize: number, fontFamily?: string, bold?: boolean, mono?: boolean }) => { width: number, height: number }}
 */
export const estimateText = pipe(
  (...[text, { fontSize, fontFamily = '', bold = false, mono = false }]) =>
    ({ text, fontSize, fontFamily, bold, mono }),
  (font) => ({
    width: textUnits(font) * font.fontSize * boldFactor(font) * familyFactor(font),
    height: font.fontSize * 1.2,
  }),
);
