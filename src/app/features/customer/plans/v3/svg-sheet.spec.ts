import {
  pan,
  primarySheetIndex,
  sanitizeSheet,
  sheetTitle,
  setLayerVisible,
  sheetLayers,
  zoomAt,
} from './svg-sheet';

const SHEET = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297" onload="alert(1)">
<script>alert(2)</script><foreignObject><div>x</div></foreignObject>
<g id="A-WALL" data-layer="A-WALL"><polygon points="0,0 1,0 1,1" onclick="steal()"/></g>
<g id="A-ANNO-DIMS" data-layer="A-ANNO-DIMS"><a href="javascript:evil()"><text>3600</text></a><text style="fill:url(http://x)">2400</text></g></svg>`;

describe('svg sheet helpers', () => {
  it('keeps drawing elements and strips scripts, handlers, links and external references', () => {
    const svg = sanitizeSheet(SHEET)!;
    const markup = svg.outerHTML;
    expect(markup).not.toContain('script');
    expect(markup).not.toContain('foreignObject');
    expect(markup).not.toContain('onclick');
    expect(markup).not.toContain('onload');
    expect(markup).not.toContain('javascript');
    expect(markup).not.toContain('url(');
    expect(markup).toContain('2400');
  });

  it('rejects markup that is not an SVG document', () => {
    expect(sanitizeSheet('<html><body>x</body></html>')).toBeNull();
    expect(sanitizeSheet('<svg')).toBeNull();
  });

  it('lists and toggles CAD layers', () => {
    const svg = sanitizeSheet(SHEET)!;
    expect(sheetLayers(svg)).toEqual(['A-WALL', 'A-ANNO-DIMS']);
    setLayerVisible(svg, 'A-ANNO-DIMS', false);
    expect((svg.querySelector('g[data-layer="A-ANNO-DIMS"]') as SVGGElement).style.display).toBe(
      'none',
    );
    setLayerVisible(svg, 'A-ANNO-DIMS', true);
    expect((svg.querySelector('g[data-layer="A-ANNO-DIMS"]') as SVGGElement).style.display).toBe(
      '',
    );
  });

  it('zooms about the centre within limits and pans', () => {
    const full = { x: 0, y: 0, w: 420, h: 297 };
    const z = zoomAt(full, full, 2, 210, 148.5);
    expect(z.w).toBeCloseTo(210);
    expect(z.x).toBeCloseTo(105);
    expect(zoomAt(full, full, 1000, 0, 0).w).toBeCloseTo(21);
    expect(zoomAt(full, full, 0.1, 0, 0).w).toBeCloseTo(420);
    expect(pan(z, 10, -5)).toEqual({ ...z, x: z.x + 10, y: z.y - 5 });
  });
});

describe('sheetTitle', () => {
  it('reads the sheet number and name written by the drawing engine', () => {
    const sheet = sanitizeSheet(
      '<svg xmlns="http://www.w3.org/2000/svg"><title>A-001 Ground floor plan</title></svg>',
    )!;
    expect(sheetTitle(sheet)).toBe('A-001 Ground floor plan');
    expect(sheetTitle(sanitizeSheet('<svg xmlns="http://www.w3.org/2000/svg"/>')!)).toBeNull();
  });
});

describe('primarySheetIndex', () => {
  it('opens on the floor plan sheet, or the first sheet when there is none', () => {
    expect(primarySheetIndex(['A-000 Cover', 'A-001 Site plan', 'A-002 Ground floor plan'])).toBe(
      2,
    );
    expect(primarySheetIndex(['A-000 Cover', 'A-003 Elevations'])).toBe(0);
    expect(primarySheetIndex([])).toBe(0);
  });
});
