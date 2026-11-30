/** Type declarations for @grucloud/mindmap. */

export type Side = 'left' | 'right' | 'root';
export type HAlign = 'left' | 'center' | 'right';
export type Direction = 'left-to-right' | 'right-to-left' | 'top-to-bottom';

export interface MindmapNode {
  /** Creole source; multiline nodes contain "\n". */
  text: string;
  /** 1 for the root. */
  depth: number;
  side: Side;
  color: string | null;
  boxless: boolean;
  stereotype: string | null;
  children: MindmapNode[];
}

export interface Banner { text: string; align: HAlign; }
export interface Legend { text: string; align: HAlign; position: 'top' | 'bottom'; }

export interface MindmapDocument {
  root: MindmapNode | null;
  title: string | null;
  caption: string | null;
  header: Banner | null;
  footer: Banner | null;
  legend: Legend | null;
  direction: Direction;
  /** Concatenated contents of the <style> blocks. */
  style: string;
  /** Keys are lower-cased. */
  skinparams: Record<string, string>;
}

export interface Font {
  fontSize: number;
  fontFamily?: string;
  bold?: boolean;
  italic?: boolean;
  mono?: boolean;
}

/** Returns the rendered width (px) of `text` in `font`. */
export type MeasureText = (text: string, font: Font) => { width: number; height?: number };

export interface Theme {
  fontFamily: string;
  fontSize: number;
  fontColor: string;
  nodeFill: string;
  nodeStroke: string;
  nodeStrokeWidth: number;
  nodeRadius: number;
  paddingX: number;
  paddingY: number;
  /** Wrap node text wider than this (px); null = never wrap. */
  maxWidth: number | null;
  edgeColor: string;
  edgeWidth: number;
  /** Left/right layouts: gap between levels and between siblings. */
  horizontalGap: number;
  verticalGap: number;
  /** Top-to-bottom layout: gap between levels and between siblings. */
  verticalLevelGap: number;
  horizontalSiblingGap: number;
  margin: number;
  background: string;
  /** Vertical space between stacked document parts (header, title, diagram, ...). */
  titleGap: number;
  titleFontSize: number;
  captionFontSize: number;
  headerFontSize: number;
  headerFontColor: string;
  footerFontSize: number;
  footerFontColor: string;
  legendFill: string;
  legendStroke: string;
  legendRadius: number;
  legendPadding: number;
  /** Ignore colors from inline [#color] and <style>. */
  monochrome: boolean;
}

export interface RenderOptions {
  /** Overrides applied on top of the defaults and the diagram's skinparams. */
  theme?: Partial<Theme>;
  /** Text measurement; defaults to `estimateText`. */
  measureText?: MeasureText;
}

/**
 * Create a renderer: `render(options)(source)` returns the SVG string.
 * The returned function throws SyntaxError on invalid input.
 *
 * @example
 *   const svg = render()(source);
 *   pipe([readSource, render({ theme: { nodeFill: '#fff' } }), writeSvg]);
 */
export function render(options?: RenderOptions): (source: string) => string;

/** Parse PlantUML mindmap source. Throws SyntaxError on invalid input. */
export function parse(source: string): MindmapDocument;

/** The default theme. Pass a partial override as `options.theme`. */
export const defaultTheme: Readonly<Theme>;

/** Default text-width estimate, based on average glyph widths. */
export function estimateText(text: string, font: Font): { width: number; height: number };
