/**
 * Turn a laid-out mindmap into an SVG string.
 */

export function escapeXml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * PlantUML accepts "#RGB", "#RRGGBB" and named colors written as "#Name".
 * SVG wants named colors without the "#".
 */
export function normalizeColor(color) {
  if (!color) return color;
  const c = color.trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c)) return c;
  return c.replace(/^#/, '');
}

const r = (n) => Math.round(n * 100) / 100;

function edgePath({ from, to }) {
  const goesLeft = to.side === 'left';
  const x1 = goesLeft ? from.x : from.x + from.width;
  const y1 = from.y + from.height / 2;
  const x2 = goesLeft ? to.x + to.width : to.x;
  const y2 = to.y + to.height / 2;
  const mx = (x1 + x2) / 2;
  return `M${r(x1)},${r(y1)} C${r(mx)},${r(y1)} ${r(mx)},${r(y2)} ${r(x2)},${r(y2)}`;
}

function renderNode(n, theme) {
  const { source } = n;
  const cx = n.x + n.width / 2;
  const cy = n.y + n.height / 2;
  const parts = [];
  if (!source.boxless) {
    parts.push(
      `<rect x="${r(n.x)}" y="${r(n.y)}" width="${r(n.width)}" height="${r(n.height)}"` +
      ` rx="${theme.nodeRadius}" ry="${theme.nodeRadius}"` +
      ` fill="${escapeXml((!theme.monochrome && normalizeColor(source.color)) || theme.nodeFill)}"` +
      ` stroke="${theme.nodeStroke}" stroke-width="${theme.nodeStrokeWidth}"/>`
    );
  }
  parts.push(
    `<text x="${r(cx)}" y="${r(cy)}" text-anchor="middle" dominant-baseline="central"` +
    ` font-family="${escapeXml(theme.fontFamily)}" font-size="${theme.fontSize}"` +
    ` fill="${theme.fontColor}">${escapeXml(source.text)}</text>`
  );
  return `<g class="node depth-${source.depth}">${parts.join('')}</g>`;
}

/**
 * @param {ReturnType<import('./layout.js').layout>} laidOut
 * @param {object} theme
 * @param {{ title?: { text: string, width: number, height: number } | null }} [extras]
 * @returns {string}
 */
export function renderSvg(laidOut, theme, { title = null } = {}) {
  const { nodes, edges } = laidOut;
  const titleH = title ? title.height + theme.titleGap : 0;
  const width = Math.ceil(Math.max(laidOut.width, title ? title.width + theme.margin * 2 : 0));
  const height = Math.ceil(laidOut.height + titleH);
  const offsetX = r((width - laidOut.width) / 2);
  const titleEl = title
    ? `  <text class="title" x="${r(width / 2)}" y="${r(theme.margin + title.height / 2)}" text-anchor="middle" dominant-baseline="central"` +
      ` font-family="${escapeXml(theme.fontFamily)}" font-size="${theme.titleFontSize}" font-weight="bold" fill="${theme.fontColor}">${escapeXml(title.text)}</text>\n`
    : '';
  const edgeEls = edges
    .map((e) => `<path d="${edgePath(e)}" fill="none" stroke="${theme.edgeColor}" stroke-width="${theme.edgeWidth}"/>`)
    .join('\n    ');
  const nodeEls = nodes.map((n) => renderNode(n, theme)).join('\n    ');
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `  <rect width="100%" height="100%" fill="${theme.background}"/>`,
    titleEl + `  <g class="diagram" transform="translate(${offsetX},${r(titleH)})">`,
    `  <g class="edges">\n    ${edgeEls}\n  </g>`,
    `  <g class="nodes">\n    ${nodeEls}\n  </g>`,
    `  </g>`,
    `</svg>`,
    '',
  ].join('\n');
}
