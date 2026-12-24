import {
  all, and, applyTo, eq, filter, get, isEmpty, isObject, isString, map, not, or, pipe, switchCase,
} from 'riocuru';
import { parse } from './parser.js';
import { layout } from './layout.js';
import { renderSvg } from './svg.js';
import { parseStyle } from './style.js';
import { parseCreole, layoutText } from './creole.js';
import {
  defaultTheme, themeFromSkinparams, resolveElementStyle, resolveBackground,
} from './theme.js';
import { estimateText } from './measure.js';
import { raise } from './errors.js';

const EMPTY_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"/>\n';

/** The title, legend, etc. of a document, from top to bottom. */
const partsOf = ({ header, title, legend, caption, footer }) => [
  { kind: 'header', ...header, textAlign: header?.align },
  { kind: 'title', text: title, align: 'center', textAlign: 'center' },
  { kind: 'legend', ...legend, textAlign: 'left' },
  { kind: 'caption', text: caption, align: 'center', textAlign: 'center' },
  { kind: 'footer', ...footer, textAlign: footer?.align },
];

const hasText = not(pipe(get('text'), or(eq(null), eq(undefined))));

const layoutPart = ({ theme, rules, measureText }) => (part) => pipe(
  part,
  get('kind'),
  resolveElementStyle({ theme, rules }),
  (style) => ({
    ...part,
    style,
    text: pipe(
      part,
      get('text'),
      parseCreole,
      layoutText({ base: style, measureText, maxWidth: style.maxWidth }),
    ),
  }),
);

const layoutRoot = (options) => pipe(get('root'), switchCase(Boolean, layout(options), null));

// Precedence: defaults < skinparams in the source < explicit options.
// <style> rules then apply per node / element on top of the theme.
const optionsFor = ({ theme, measureText = estimateText }) => (doc) => ({
  theme: { ...defaultTheme, ...themeFromSkinparams(doc.skinparams), ...theme },
  rules: parseStyle(doc.style),
  direction: doc.direction,
  measureText,
});

const renderDocument = (options) => pipe(
  all({
    diagram: layoutRoot(options),
    parts: pipe(partsOf, filter(hasText), map(layoutPart(options))),
  }),
  switchCase(
    and(not(get('diagram')), pipe(get('parts'), isEmpty)), EMPTY_SVG,
    ({ diagram, parts }) => pipe(
      diagram,
      renderSvg({ theme: options.theme, parts, background: resolveBackground(options) }),
    ),
  ),
);

/**
 * Create a renderer: `render(options)(source)` returns the SVG string.
 *
 * Curried so it composes in pipelines, e.g. with riocuru:
 *   pipe(readSource, render({ theme }), writeSvg)
 *
 * @type {(options?: { theme?: Partial<typeof defaultTheme>, measureText?: typeof estimateText }) => (source: string) => string}
 */
export const render = (options = {}) => pipe(options, switchCase(
  isString,
  () => raise(new TypeError(
    'render(options) returns a function: call render(options)(source), e.g. render()(source)',
  )),
  not(isObject),
  () => raise(new TypeError('render(options): options must be an object')),
  () => pipe(parse, (doc) => pipe(doc, optionsFor(options), renderDocument, applyTo(doc))),
));

// Public API. Everything else (layout, rendering, Creole and style internals)
// is private and may change in any release.
export { parse, defaultTheme, estimateText };
