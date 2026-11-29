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
  edgeColor: '#181818',
  edgeWidth: 1,
  horizontalGap: 40,
  verticalGap: 12,
  margin: 10,
  background: '#FFFFFF',
  titleFontSize: 18,
  titleGap: 10,
  /** When true, inline node colors are ignored (skinparam monochrome true). */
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
