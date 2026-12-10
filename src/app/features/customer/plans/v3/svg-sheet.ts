/**
 * Helpers for showing a server-generated drawing sheet (bm-drawings/3 SVG) inline: the markup is parsed, reduced to
 * plain drawing elements (no scripts, no event handlers, no external references) and its CAD layers become toggles.
 */
const ALLOWED = new Set([
  'svg',
  'g',
  'line',
  'polyline',
  'polygon',
  'path',
  'rect',
  'circle',
  'text',
  'title',
  'metadata',
  'tspan',
]);

export function sanitizeSheet(markup: string): SVGSVGElement | null {
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  const root = doc.documentElement;
  if (
    !root ||
    root.nodeName.toLowerCase() !== 'svg' ||
    doc.getElementsByTagName('parsererror').length
  )
    return null;
  const walk = (el: Element): void => {
    for (const child of Array.from(el.children)) {
      if (!ALLOWED.has(child.nodeName.toLowerCase())) {
        child.remove();
        continue;
      }
      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        const value = attr.value.trim().toLowerCase();
        if (
          name.startsWith('on') ||
          name === 'href' ||
          name === 'xlink:href' ||
          value.startsWith('javascript:') ||
          value.includes('url(')
        ) {
          child.removeAttribute(attr.name);
        }
      }
      walk(child);
    }
  };
  for (const attr of Array.from(root.attributes))
    if (attr.name.toLowerCase().startsWith('on')) root.removeAttribute(attr.name);
  walk(root);
  return root as unknown as SVGSVGElement;
}

/** The sheet number and name the drawing engine wrote into the sheet, when it has one. */
export function sheetTitle(svg: Element): string | null {
  const title = Array.from(svg.children).find((c) => c.nodeName.toLowerCase() === 'title');
  return title?.textContent?.trim() || null;
}

/** The sheet a viewer should open on: the floor plan when the set has one. */
export function primarySheetIndex(titles: readonly string[]): number {
  return Math.max(
    0,
    titles.findIndex((title) => /floor plan/i.test(title)),
  );
}

/** CAD layer names present in the sheet (group ids written by the drawing engine). */
export function sheetLayers(svg: Element): string[] {
  return Array.from(svg.querySelectorAll('g[data-layer]'))
    .map((g) => g.getAttribute('data-layer') ?? '')
    .filter(Boolean);
}

export function setLayerVisible(svg: Element, layer: string, visible: boolean): void {
  for (const g of Array.from(svg.querySelectorAll(`g[data-layer="${CSS.escape(layer)}"]`))) {
    (g as SVGGElement).style.display = visible ? '' : 'none';
  }
}

/** Groups CAD layers into the toggles the studio shows. */
export const LAYER_GROUPS: Record<string, string[]> = {
  Dimensions: ['A-ANNO-DIMS'],
  Furniture: ['A-FURN', 'A-FIXT'],
  Annotations: ['A-ANNO-TEXT', 'A-AREA-IDEN', 'A-ANNO-SYMB'],
  Envelope: ['A-SITE-ENVL'],
  Stairs: ['A-STRS', 'A-STRS-ABOVE'],
};

export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Zoom about a point (sheet units), clamped between 5 % and 100 % of the sheet. */
export function zoomAt(
  vb: ViewBox,
  full: ViewBox,
  factor: number,
  cx: number,
  cy: number,
): ViewBox {
  const w = Math.min(full.w, Math.max(full.w * 0.05, vb.w / factor));
  const h = (w / vb.w) * vb.h;
  return { x: cx - ((cx - vb.x) * w) / vb.w, y: cy - ((cy - vb.y) * h) / vb.h, w, h };
}

export function pan(vb: ViewBox, dx: number, dy: number): ViewBox {
  return { ...vb, x: vb.x + dx, y: vb.y + dy };
}
