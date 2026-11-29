/** Type declarations for plantuml-mindmap-svg. */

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
  horizontalGap: number;
  verticalGap: number;
  verticalLevelGap: number;
  horizontalSiblingGap: number;
  margin: number;
  background: string;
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
  theme?: Partial<Theme>;
  measureText?: MeasureText;
}

/** Render PlantUML mindmap source to an SVG string. */
export function render(source: string, options?: RenderOptions): string;

/** Parse PlantUML mindmap source. Throws SyntaxError on invalid input. */
export function parse(source: string): MindmapDocument;

export interface StyleRule {
  selectors: string[];
  props: Record<string, unknown>;
  order: number;
}

/** Parse the contents of <style> blocks into rules. */
export function parseStyle(css: string): StyleRule[];

export interface RunStyle {
  bold?: boolean;
  italic?: boolean;
  mono?: boolean;
  strike?: boolean;
  underline?: boolean;
  wave?: boolean;
  color?: string;
  size?: number;
  back?: string;
  font?: string;
}
export interface Run { text: string; style: RunStyle; icon?: string; }
export type Block =
  | { type: 'line'; runs: Run[]; indent: number; marker: string | null }
  | { type: 'hr'; char: string };

/** Parse Creole text into line blocks of styled runs. */
export function parseCreole(text: string): Block[];

export interface PlacedRun { x: number; width: number; run: Run; font: Required<Font>; }
export type PlacedLine =
  | { type: 'line'; y: number; height: number; width: number; items: PlacedRun[] }
  | { type: 'hr'; y: number; height: number; width: number; char: string };
export interface TextBox { width: number; height: number; lines: PlacedLine[]; }

/** Measure, wrap and position Creole blocks. */
export function layoutText(blocks: Block[], base: Font, measureText: MeasureText, maxWidth?: number | null): TextBox;

export interface ComputedStyle {
  background: string;
  lineColor: string;
  lineThickness: number;
  fontColor: string;
  fontSize: number;
  fontFamily: string;
  bold: boolean;
  italic: boolean;
  radius: number;
  paddingX: number;
  paddingY: number;
  maxWidth: number | null;
  align?: string;
}

export interface LaidOutNode {
  source: MindmapNode;
  /** Top-left corner. */
  x: number;
  y: number;
  width: number;
  height: number;
  side: Side;
  style: ComputedStyle;
  text: TextBox;
}

export interface Edge {
  from: LaidOutNode;
  to: LaidOutNode;
  axis: 'x' | 'y';
  dir: 1 | -1;
  style: { color: string; width: number };
}

export interface Diagram {
  nodes: LaidOutNode[];
  edges: Edge[];
  width: number;
  height: number;
}

/** Compute node positions and edges for a parsed tree. */
export function layout(
  root: MindmapNode,
  theme: Theme,
  measureText?: MeasureText,
  options?: { rules?: StyleRule[]; direction?: Direction },
): Diagram;

export interface Part {
  kind: 'header' | 'title' | 'legend' | 'caption' | 'footer';
  text: TextBox;
  style: ComputedStyle;
  align: HAlign;
  textAlign: HAlign;
  position?: 'top' | 'bottom';
}

/** Turn a laid-out diagram and its decorations into an SVG string. */
export function renderSvg(diagram: Diagram | null, theme: Theme, extras?: { parts?: Part[]; background?: string }): string;

export const defaultTheme: Theme;

/** Map parsed skinparams onto theme overrides. */
export function themeFromSkinparams(skinparams?: Record<string, string>): Partial<Theme>;

/** Default text-width estimate. */
export const estimateText: MeasureText & ((text: string, font: Font) => { width: number; height: number });
