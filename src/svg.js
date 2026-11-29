/**
 * Turn a laid-out mindmap (plus title, legend, etc.) into an SVG string.
 */
import { icons } from './icons.js';

export function escapeXml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * PlantUML accepts "#RGB", "#RRGGBB" and named colors written as "#Name" or
 * "Name". SVG wants named colors without the "#" (and we lower-case them).
 */
export function normalizeColor(color) {
  if (!color) return color;
  const c = color.trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c)) return c;
  return c.replace(/^#/, '').toLowerCase();
}

const r = (n) => Math.round(n * 100) / 100;
const attr = (name, value) => (value == null || value === '' ? '' : ` ${name}="${escapeXml(value)}"`);

// ---------------------------------------------------------------- text

/**
 * Attributes for a run, relative to the enclosing <text> element's base font.
 */
function runAttrs(item, base) {
  const { font, run } = item;
  const deco = [run.style.underline ? 'underline' : '', run.style.strike ? 'line-through' : '']
    .filter(Boolean).join(' ');
  return attr('font-family', font.fontFamily !== base.fontFamily ? font.fontFamily : null)
    + attr('font-size', font.fontSize !== base.fontSize ? r(font.fontSize) : null)
    + attr('font-weight', font.bold !== base.bold ? (font.bold ? 'bold' : 'normal') : null)
    + attr('font-style', font.italic !== base.italic ? (font.italic ? 'italic' : 'normal') : null)
    + attr('fill', run.style.color ? normalizeColor(run.style.color) : null)
    + attr('text-decoration', deco || null);
}

/**
 * Render a laid-out text box.
 * @param {import('./creole.js').TextBox} box
 * @param {number} ox  left of the content area
 * @param {number} oy  top of the content area
 * @param {number} contentWidth
 * @param {'left'|'center'|'right'} align
 * @param {import('./theme.js').ComputedStyle} style
 */
function renderText(box, ox, oy, contentWidth, align, style) {
  const base = {
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    bold: style.bold,
    italic: style.italic,
  };
  const textOpen = (x, anchor) => `<text x="${r(x)}" y="__Y__" text-anchor="${anchor}" dominant-baseline="central"`
    + ` xml:space="preserve" font-family="${escapeXml(base.fontFamily)}" font-size="${base.fontSize}"`
    + `${base.bold ? ' font-weight="bold"' : ''}${base.italic ? ' font-style="italic"' : ''}`
    + ` fill="${escapeXml(normalizeColor(style.fontColor))}">`;
  const out = [];

  for (const line of box.lines) {
    const offset = align === 'center' ? (contentWidth - line.width) / 2
      : align === 'right' ? contentWidth - line.width : 0;
    const cy = oy + line.y + line.height / 2;
    const offsetFor = (it) => offset + it.x;

    if (line.type === 'hr') {
      const stroke = ` stroke="${escapeXml(normalizeColor(style.fontColor))}" stroke-width="1"`;
      const dash = line.char === '.' ? ' stroke-dasharray="2,2"' : '';
      const x2 = ox + contentWidth;
      if (line.char === '=') {
        out.push(`<line x1="${r(ox)}" y1="${r(cy - 1.5)}" x2="${r(x2)}" y2="${r(cy - 1.5)}"${stroke}/>`);
        out.push(`<line x1="${r(ox)}" y1="${r(cy + 1.5)}" x2="${r(x2)}" y2="${r(cy + 1.5)}"${stroke}/>`);
      } else {
        out.push(`<line x1="${r(ox)}" y1="${r(cy)}" x2="${r(x2)}" y2="${r(cy)}"${stroke}${dash}/>`);
      }
      continue;
    }

    for (const it of line.items) {
      if (it.run.style.wave && it.run.text.trim()) {
        out.push(wavePath(ox + offsetFor(it), cy + it.font.fontSize * 0.55, it.width,
          normalizeColor(it.run.style.color ?? style.fontColor)));
      }
      if (it.run.style.back) {
        out.push(`<rect x="${r(ox + offsetFor(it))}" y="${r(oy + line.y)}" width="${r(it.width)}" height="${r(line.height)}"`
          + ` fill="${escapeXml(normalizeColor(it.run.style.back))}"/>`);
      }
    }

    const tspan = (it) => {
      const a = runAttrs(it, base);
      return a ? `<tspan${a}>${escapeXml(it.run.text)}</tspan>` : escapeXml(it.run.text);
    };
    const hasIcons = line.items.some((it) => it.run.icon);

    if (!hasIcons) {
      // One <text> per line, anchored by alignment so small font-metric
      // differences between the estimate and the real font stay invisible.
      if (!line.items.length) continue;
      const x = align === 'center' ? ox + contentWidth / 2 : align === 'right' ? ox + contentWidth : ox + line.items[0].x;
      const anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';
      out.push(textOpen(x, anchor).replace('__Y__', r(cy)) + line.items.map(tspan).join('') + '</text>');
      continue;
    }

    // Icons break the line into separately positioned segments.
    let segment = [];
    const flush = () => {
      if (!segment.length) return;
      out.push(textOpen(ox + offset + segment[0].x, 'start').replace('__Y__', r(cy)) + segment.map(tspan).join('') + '</text>');
      segment = [];
    };
    for (const it of line.items) {
      if (!it.run.icon) { segment.push(it); continue; }
      flush();
      const size = it.font.fontSize;
      const color = normalizeColor(it.run.style.color ?? style.fontColor);
      out.push(`<g class="icon icon-${it.run.icon}" transform="translate(${r(ox + offset + it.x)},${r(cy - size / 2)}) scale(${r(size / 8)})"`
        + ` fill="${escapeXml(color)}">${icons[it.run.icon]}</g>`);
    }
    flush();
  }
  return out.join('');
}

/** A zig-zag underline for ~~waved~~ text (SVG has no portable wavy decoration). */
function wavePath(x, y, width, color) {
  const step = 2;
  let d = `M${r(x)},${r(y)}`;
  for (let i = 1, px = x + step; px <= x + width; i++, px += step) d += ` L${r(px)},${r(y + (i % 2 ? 1.5 : 0))}`;
  return `<path class="wave" d="${d}" fill="none" stroke="${escapeXml(color)}" stroke-width="1"/>`;
}

// ---------------------------------------------------------------- diagram

function edgePath({ from, to, axis, dir }) {
  if (axis === 'y') {
    const x1 = from.x + from.width / 2;
    const y1 = dir > 0 ? from.y + from.height : from.y;
    const x2 = to.x + to.width / 2;
    const y2 = dir > 0 ? to.y : to.y + to.height;
    const my = (y1 + y2) / 2;
    return `M${r(x1)},${r(y1)} C${r(x1)},${r(my)} ${r(x2)},${r(my)} ${r(x2)},${r(y2)}`;
  }
  const x1 = dir > 0 ? from.x + from.width : from.x;
  const y1 = from.y + from.height / 2;
  const x2 = dir > 0 ? to.x : to.x + to.width;
  const y2 = to.y + to.height / 2;
  const mx = (x1 + x2) / 2;
  return `M${r(x1)},${r(y1)} C${r(mx)},${r(y1)} ${r(mx)},${r(y2)} ${r(x2)},${r(y2)}`;
}

function renderNode(n) {
  const { source, style } = n;
  const parts = [];
  if (!source.boxless) {
    parts.push(
      `<rect x="${r(n.x)}" y="${r(n.y)}" width="${r(n.width)}" height="${r(n.height)}"`
      + ` rx="${r(style.radius)}" ry="${r(style.radius)}"`
      + ` fill="${escapeXml(normalizeColor(style.background))}"`
      + ` stroke="${escapeXml(normalizeColor(style.lineColor))}" stroke-width="${style.lineThickness}"/>`,
    );
  }
  // Single-line text is centred in its box; multi-line text is left-aligned like PlantUML.
  const align = n.text.lines.length === 1 ? 'center' : 'left';
  parts.push(renderText(n.text, n.x + style.paddingX, n.y + (n.height - n.text.height) / 2, n.width - style.paddingX * 2, align, style));
  const cls = ['node', `depth-${source.depth}`, source.stereotype ? `stereotype-${source.stereotype}` : '']
    .filter(Boolean).join(' ');
  return `<g class="${escapeXml(cls)}">${parts.join('')}</g>`;
}

function renderDiagram(diagram) {
  const edgeEls = diagram.edges
    .map((e) => `<path d="${edgePath(e)}" fill="none" stroke="${escapeXml(normalizeColor(e.style.color))}" stroke-width="${e.style.width}"/>`)
    .join('\n      ');
  const nodeEls = diagram.nodes.map(renderNode).join('\n      ');
  return `    <g class="edges">\n      ${edgeEls}\n    </g>\n    <g class="nodes">\n      ${nodeEls}\n    </g>`;
}

// ---------------------------------------------------------------- document

/**
 * @typedef {Object} Part
 * @property {'header'|'title'|'legend'|'caption'|'footer'} kind
 * @property {import('./creole.js').TextBox} text
 * @property {import('./theme.js').ComputedStyle} style
 * @property {'left'|'center'|'right'} align      position of the block in the page
 * @property {'left'|'center'|'right'} textAlign  alignment of lines inside the block
 */

function renderPart(part, x, y, width, height) {
  const { style, text, kind } = part;
  const out = [];
  if (style.background !== 'none' || style.lineColor !== 'none') {
    out.push(`<rect x="${r(x)}" y="${r(y)}" width="${r(width)}" height="${r(height)}" rx="${r(style.radius)}" ry="${r(style.radius)}"`
      + ` fill="${escapeXml(normalizeColor(style.background))}" stroke="${escapeXml(normalizeColor(style.lineColor))}"`
      + ` stroke-width="${style.lineThickness}"/>`);
  }
  out.push(renderText(text, x + style.paddingX, y + style.paddingY, text.width, part.textAlign, style));
  return `  <g class="${kind}">${out.join('')}</g>`;
}

/**
 * @param {import('./layout.js').Diagram|null} diagram
 * @param {object} theme
 * @param {{ parts?: Part[], background?: string }} [extras]
 * @returns {string}
 */
export function renderSvg(diagram, theme, { parts = [], background = theme.background } = {}) {
  const sizeOf = (p) => ({
    w: Math.ceil(p.text.width + p.style.paddingX * 2),
    h: Math.ceil(p.text.height + p.style.paddingY * 2),
  });
  const top = parts.filter((p) => p.kind === 'header' || p.kind === 'title' || (p.kind === 'legend' && p.position === 'top'));
  const bottom = parts.filter((p) => !top.includes(p));
  const order = { header: 0, title: 1, legend: 2, caption: 3, footer: 4 };
  top.sort((a, b) => order[a.kind] - order[b.kind]);
  bottom.sort((a, b) => order[a.kind] - order[b.kind]);

  const width = Math.ceil(Math.max(
    diagram?.width ?? 0,
    ...parts.map((p) => sizeOf(p).w + theme.margin * 2),
  ));

  // Vertical stack: [header, title, top legend] diagram [bottom legend, caption, footer].
  // The diagram carries its own margin on every side, so no extra gap is added next to it.
  const body = [];
  let y = 0;
  let previous = null; // 'part' | 'diagram' | null
  const place = (p) => {
    const { w, h } = sizeOf(p);
    y += previous === 'part' ? theme.titleGap : previous === 'diagram' ? 0 : theme.margin;
    const x = p.align === 'left' ? theme.margin : p.align === 'right' ? width - theme.margin - w : (width - w) / 2;
    body.push(renderPart(p, x, y, w, h));
    y += h;
    previous = 'part';
  };

  top.forEach(place);
  if (diagram) {
    const dx = r((width - diagram.width) / 2);
    body.push(`  <g class="diagram" transform="translate(${dx},${r(y)})">\n${renderDiagram(diagram)}\n  </g>`);
    y += diagram.height;
    previous = 'diagram';
  }
  bottom.forEach(place);
  if (previous === 'part') y += theme.margin;
  const height = Math.ceil(y);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `  <rect width="100%" height="100%" fill="${escapeXml(normalizeColor(background))}"/>`,
    ...body,
    '</svg>',
    '',
  ].join('\n');
}
