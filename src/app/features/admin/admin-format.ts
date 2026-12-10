import { BadgeTone } from '../../shared/ui/badge/badge';

const ACRONYMS: Record<string, string> = {
  mysql: 'MySQL',
  rag: 'RAG',
  ai: 'AI',
  api: 'API',
  uda: 'UDA',
  id: 'ID',
  pdf: 'PDF',
  dxf: 'DXF',
  svg: 'SVG',
  v3: 'V3',
};

/** "ADMIN.account_created" → "Admin account created": readable text for raw enum and event names. */
export function readable(value: string | null | undefined): string {
  if (!value) return '';
  const words = value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replaceAll(/[._-]+/g, ' ')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((w) => ACRONYMS[w] ?? w);
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A UUID or long id shortened for tables; the full value stays available as a title/detail. */
export function shortId(id: string | null | undefined): string {
  if (!id) return '—';
  return id.length > 13 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

/** Operational status words mapped to a badge tone. Unknown words stay neutral. */
export function statusTone(status: string): BadgeTone {
  const s = status.toLowerCase();
  if (/(succeed|success|ready|accept|approved|healthy|active|complete|intact|published)/.test(s))
    return 'success';
  if (/(fail|error|reject|damaged|unhealthy|expired|blocked)/.test(s)) return 'danger';
  if (/(pending|running|queued|processing|draft|review|degraded|attention|submitted)/.test(s))
    return 'warning';
  return 'neutral';
}

/** Parses the API's UTC timestamps; null when the value is missing or not a date. */
export function parseUtc(value: string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "9 Dec 2026, 14:05" in the viewer's time zone; the exact UTC value is kept for the tooltip. */
export function formatWhen(value: string | null | undefined): string {
  const d = parseUtc(value);
  return d
    ? d.toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
}
