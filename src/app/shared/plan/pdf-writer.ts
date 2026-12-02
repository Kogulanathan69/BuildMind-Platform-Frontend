/**
 * Minimal vector PDF writer (PDF 1.4, no dependencies) for architectural sheets.
 *
 * Units are millimetres with the origin at the bottom-left of the page (y up, like plan coordinates).
 * Text uses the standard Helvetica fonts with WinAnsi encoding: m², ×, ·, – and — are supported;
 * characters outside WinAnsi are replaced by '?', never dropped silently.
 */
const PT_PER_MM = 72 / 25.4;
const n = (v: number): string => (Math.round(v * PT_PER_MM * 100) / 100).toString();
const WIN_ANSI: Readonly<Record<string, number>> = {
  '²': 0xb2,
  '×': 0xd7,
  '·': 0xb7,
  '–': 0x96,
  '—': 0x97,
  '°': 0xb0,
  '±': 0xb1,
  é: 0xe9,
};

export function pdfText(value: string): string {
  let out = '';
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (ch === '(' || ch === ')' || ch === '\\') out += '\\' + ch;
    else if (code >= 0x20 && code < 0x7f) out += ch;
    else if (WIN_ANSI[ch] !== undefined) out += '\\' + WIN_ANSI[ch]!.toString(8).padStart(3, '0');
    else out += '?';
  }
  return out;
}

export interface Pt {
  readonly x: number;
  readonly y: number;
}

export class PdfPage {
  readonly ops: string[] = [];
  constructor(
    readonly widthMm: number,
    readonly heightMm: number,
  ) {}

  gray(stroke: number, fill = stroke): this {
    this.ops.push(`${stroke} G ${fill} g`);
    return this;
  }
  lineWidth(mm: number): this {
    this.ops.push(`${n(mm)} w`);
    return this;
  }
  dash(onMm = 0, offMm = 0): this {
    this.ops.push(onMm ? `[${n(onMm)} ${n(offMm)}] 0 d` : '[] 0 d');
    return this;
  }
  line(a: Pt, b: Pt): this {
    this.ops.push(`${n(a.x)} ${n(a.y)} m ${n(b.x)} ${n(b.y)} l S`);
    return this;
  }
  polygon(points: readonly Pt[], mode: 'stroke' | 'fill' | 'both' = 'stroke'): this {
    if (points.length < 2) return this;
    const [first, ...rest] = points;
    const path = `${n(first!.x)} ${n(first!.y)} m ${rest.map((p) => `${n(p.x)} ${n(p.y)} l`).join(' ')} h`;
    this.ops.push(`${path} ${mode === 'stroke' ? 'S' : mode === 'fill' ? 'f' : 'B'}`);
    return this;
  }
  rect(
    x: number,
    y: number,
    w: number,
    h: number,
    mode: 'stroke' | 'fill' | 'both' = 'stroke',
  ): this {
    this.ops.push(
      `${n(x)} ${n(y)} ${n(w)} ${n(h)} re ${mode === 'stroke' ? 'S' : mode === 'fill' ? 'f' : 'B'}`,
    );
    return this;
  }
  /** Quarter circle from `a` to `b` around `c` (a door swing). */
  quarterArc(c: Pt, a: Pt, b: Pt): this {
    const k = 0.5523;
    const c1 = { x: a.x + k * (b.x - c.x), y: a.y + k * (b.y - c.y) };
    const c2 = { x: b.x + k * (a.x - c.x), y: b.y + k * (a.y - c.y) };
    this.ops.push(
      `${n(a.x)} ${n(a.y)} m ${n(c1.x)} ${n(c1.y)} ${n(c2.x)} ${n(c2.y)} ${n(b.x)} ${n(b.y)} c S`,
    );
    return this;
  }
  ellipse(c: Pt, rx: number, ry: number, mode: 'stroke' | 'fill' | 'both' = 'stroke'): this {
    const k = 0.5523;
    const p = (x: number, y: number) => `${n(x)} ${n(y)}`;
    this.ops.push(
      `${p(c.x + rx, c.y)} m ${p(c.x + rx, c.y + ry * k)} ${p(c.x + rx * k, c.y + ry)} ${p(c.x, c.y + ry)} c ` +
        `${p(c.x - rx * k, c.y + ry)} ${p(c.x - rx, c.y + ry * k)} ${p(c.x - rx, c.y)} c ` +
        `${p(c.x - rx, c.y - ry * k)} ${p(c.x - rx * k, c.y - ry)} ${p(c.x, c.y - ry)} c ` +
        `${p(c.x + rx * k, c.y - ry)} ${p(c.x + rx, c.y - ry * k)} ${p(c.x + rx, c.y)} c ${mode === 'stroke' ? 'S' : mode === 'fill' ? 'f' : 'B'}`,
    );
    return this;
  }
  text(
    x: number,
    y: number,
    value: string,
    sizeMm: number,
    opts: { bold?: boolean; align?: 'left' | 'center' | 'right'; rotate90?: boolean } = {},
  ): this {
    const width = textWidthMm(value, sizeMm);
    const shift = opts.align === 'center' ? width / 2 : opts.align === 'right' ? width : 0;
    const font = opts.bold ? 'F2' : 'F1';
    const matrix = opts.rotate90
      ? `0 1 -1 0 ${n(x)} ${n(y - shift)}`
      : `1 0 0 1 ${n(x - shift)} ${n(y)}`;
    this.ops.push(`BT /${font} ${n(sizeMm)} Tf ${matrix} Tm (${pdfText(value)}) Tj ET`);
    return this;
  }
}

/** Approximate Helvetica advance (average glyph width ≈ 0.52 em), good enough for layout and centring. */
export const textWidthMm = (value: string, sizeMm: number): number => value.length * sizeMm * 0.52;

export class PdfDocument {
  readonly pages: PdfPage[] = [];
  constructor(private readonly title: string) {}

  addPage(widthMm = 420, heightMm = 297): PdfPage {
    const page = new PdfPage(widthMm, heightMm);
    this.pages.push(page);
    return page;
  }

  toBytes(): Uint8Array {
    const objects: string[] = [];
    const add = (body: string): number => objects.push(body);
    const catalog = add('');
    const pagesId = add('');
    const f1 = add(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    );
    const f2 = add(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    );
    const info = add(`<< /Title (${pdfText(this.title)}) /Producer (BuildMind drawing sheets) >>`);
    const kids: number[] = [];
    for (const page of this.pages) {
      const stream = page.ops.join('\n');
      const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      kids.push(
        add(
          `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${n(page.widthMm)} ${n(page.heightMm)}] ` +
            `/Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`,
        ),
      );
    }
    objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objects[pagesId - 1] =
      `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n';
    const offsets: number[] = [];
    objects.forEach((body, i) => {
      offsets.push(out.length);
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xref = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
    out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
  }
}
