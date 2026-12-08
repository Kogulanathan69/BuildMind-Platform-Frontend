import { MockReply, ok, problem, registerMockReset } from './mock-backend';

/**
 * Demo survey intelligence for the mock build only. Everything here describes an invented sample plan
 * ("Sample Village East", lot 7): no real document, person, parcel or coordinate. The replies follow the
 * develop contracts, including the review versioning, the conflict rule and the location acknowledgement.
 */

interface Pin {
  latitude: number;
  longitude: number;
  localityName: string;
  version: number;
  updatedAtUtc: string;
  source: string;
  verificationStatus: string;
}

interface Review {
  reviewId: string;
  extractionId: string;
  surveyId: string;
  version: number;
  reviewedBy: string;
  createdAtUtc: string;
  fields: Record<string, unknown>[];
  locationAcknowledgement: { outcome: string; explanation: string } | null;
  note: string | null;
}

const EXTRACTION_ID = '00000000-0000-4000-8000-000000097001';
const USER = '00000000-0000-4000-8000-000000000001';
const SUPPLYABLE = new Set([
  'village',
  'town',
  'gn_division',
  'ds_division',
  'postal_address',
  'assessment_number',
  'survey_date',
]);

let pin: Pin | null = null;
let reviews: Review[] = [];

registerMockReset(() => {
  pin = null;
  reviews = [];
});

const field = (
  key: string,
  value: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> => ({
  key,
  value,
  original_text: value,
  page_number: 1,
  method: 'PDF_TEXT',
  classification: 'RELIABLE',
  evidence: [],
  warnings: [],
  ...extra,
});

const FIELDS = [
  field('lot_number', '7', { original_text: 'Lot 7', region: [0.42, 0.4, 0.5, 0.45] }),
  field('survey_plan_number', 'SP/2099/14', { region: [0.06, 0.88, 0.3, 0.91] }),
  field('survey_date', '12 March 2099', {
    classification: 'NEEDS_REVIEW',
    method: 'OCR',
    region: [0.06, 0.92, 0.3, 0.95],
    warnings: [
      'The date was read from an image and may be misread. Check it against the document.',
    ],
  }),
  field('area_m2', '512.40', {
    number: 512.4,
    unit: 'm²',
    original_text: 'Extent 512.40 Sq.Metres',
    region: [0.6, 0.88, 0.94, 0.92],
    method: 'TABLE',
  }),
  field('area_perches', '20.26', {
    number: 20.26,
    unit: 'perches',
    original_text: 'Extent 20.26 Perches',
    region: [0.6, 0.92, 0.94, 0.96],
    method: 'TABLE',
  }),
  field('district', 'Jaffna', { region: [0.06, 0.05, 0.4, 0.08] }),
  field('province', 'Northern', { region: [0.06, 0.08, 0.4, 0.11] }),
  field('street', 'Temple Road', {
    classification: 'NEEDS_REVIEW',
    original_text: 'Temple Rd.',
    region: [0.06, 0.11, 0.4, 0.14],
  }),
  field('road', 'Temple Road', { region: [0.36, 0.7, 0.64, 0.74] }),
  field('access_lane', 'Church Lane', {
    classification: 'NEEDS_REVIEW',
    region: [0.7, 0.4, 0.82, 0.44],
    warnings: ['A lane is named. Its width and any right of way are not stated.'],
  }),
];

const DIMENSION = (text: string, value: number, region: number[]) => ({
  value,
  original_text: text,
  unit: null,
  unit_status: 'NOT_STATED',
  status: 'CANDIDATE',
  method: 'VECTOR_OCR',
  region,
  length_pt: 100,
  warnings: ['A dimension candidate. It is not confirmed as a boundary length.'],
});

function extraction(): unknown {
  return {
    extraction: {
      createdAtUtc: '2026-12-06T09:00:00Z',
      extractionId: EXTRACTION_ID,
      method: 'PDF text, tables and drawing analysis (on this system)',
      outcome: 'NEEDS_REVIEW',
      evidence: {
        extraction_id: EXTRACTION_ID,
        file_id: '00000000-0000-4000-8000-000000097002',
        status: 'NEEDS_REVIEW',
        measurements: [],
        lot_reference: null,
        reported_area: null,
        diagnostics: [],
        completed_at_utc: '2026-12-06T09:00:04Z',
        fields: FIELDS,
        not_detected: ['village', 'north', 'boundary_lengths', 'bearings'],
        coverage: 'PARTIAL',
        pages: [{ page_number: 1, width: 595, height: 842, text_source: 'PDF_TEXT' }],
        drawing: {
          analysed: true,
          page_number: 1,
          dimensions: [
            DIMENSION('20,00', 20, [0.3, 0.3, 0.45, 0.33]),
            DIMENSION('25,62', 25.62, [0.5, 0.52, 0.64, 0.55]),
          ],
          scale: {
            stated: '1:500',
            implied_if_metres: 562,
            status: 'INCONSISTENT',
            warning:
              'The stated scale is 1:500, but the lettered values imply about 1:562 on this page if they are metres. Do not measure distances from this page.',
          },
          outline: {
            status: 'DRAFT_CLOSED',
            reference: 'DOCUMENT_RELATIVE',
            points: [
              [0.3, 0.36],
              [0.64, 0.34],
              [0.66, 0.6],
              [0.3, 0.58],
            ],
            edges: [0, 1, 2, 3].map((i) => ({ from: i, to: (i + 1) % 4, dimension_index: null })),
            open_segments: [],
            reason: null,
            warnings: [
              'A draft outline from the lines drawn around the lot label, in the document’s own orientation. Review it before relying on it.',
            ],
          },
          north: {
            status: 'UNAVAILABLE',
            reference: 'DOCUMENT_RELATIVE',
            angle_deg: null,
            region: null,
          },
          notes: [],
        },
      },
    },
    failureCode: null,
    notice:
      'Survey values were read from your document on this system. Review them before they inform your land details.',
    processingStatus: 'Completed',
    surveyId: '',
  };
}

function check(): unknown {
  const evidence = [
    { source: 'SURVEY', field: 'district', value: 'Jaffna' },
    { source: 'SURVEY', field: 'province', value: 'Northern' },
    { source: 'SURVEY', field: 'street', value: 'Temple Road' },
  ];
  const acknowledgement = reviews.at(-1)?.locationAcknowledgement ?? null;
  const base = {
    exactParcel: 'NOT_VERIFIED',
    distanceMetres: null,
    uncertainty: ['This comparison cannot identify or verify the exact parcel.'],
  };
  const selected = pin
    ? {
        localityName: pin.localityName,
        latitude: pin.latitude,
        longitude: pin.longitude,
        origin: 'PROJECT_PIN',
      }
    : null;
  let comparison;
  if (!pin) {
    comparison = {
      ...base,
      outcome: 'INSUFFICIENT_INFORMATION',
      reasons: ['No location has been selected for this project.'],
      evidence,
      requiresAcknowledgement: false,
    };
  } else if (/kandy|galle|colombo|matara/i.test(pin.localityName)) {
    comparison = {
      ...base,
      outcome: 'CLEAR_MISMATCH',
      reasons: ['The area name you entered names a different district from the survey.'],
      evidence: [
        { source: 'SELECTED', field: 'localityName', value: pin.localityName },
        ...evidence,
      ],
      requiresAcknowledgement: true,
    };
  } else if (/jaffna|sample|temple/i.test(pin.localityName)) {
    comparison = {
      ...base,
      outcome: 'POSSIBLE_MATCH',
      reasons: ['The area name you entered matches the survey’s street.'],
      evidence: [
        { source: 'SELECTED', field: 'localityName', value: pin.localityName },
        ...evidence,
      ],
      requiresAcknowledgement: false,
      uncertainty: [
        'The pin position itself was not compared with the survey’s place names: no authorised geocoding service is configured.',
        ...base.uncertainty,
      ],
    };
  } else {
    comparison = {
      ...base,
      outcome: 'VALIDATION_UNAVAILABLE',
      reasons: [
        'Nothing in the selected location can be compared with the survey. A pin position cannot be compared with place names without an authorised geocoding service.',
      ],
      evidence: [
        { source: 'SELECTED', field: 'localityName', value: pin.localityName },
        ...evidence,
      ],
      requiresAcknowledgement: false,
    };
  }
  return { comparison, selected, acknowledgement };
}

/** The sample plan as an image, so the viewer, page controls and source marks can be shown. */
function pageImage(): Blob {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 595 842" width="595" height="842">
<rect width="595" height="842" fill="ivory"/>
<g font-family="Arial, sans-serif" fill="black" font-size="11">
<text x="36" y="48">District: Jaffna</text><text x="36" y="72">Province: Northern</text><text x="36" y="96">Temple Rd.</text>
<polygon points="178,303 381,286 393,505 178,488" fill="none" stroke="black" stroke-width="1.6"/>
<text x="250" y="352" font-size="14">Lot 7</text>
<text x="240" y="270" font-size="10">20,00</text><text x="300" y="450" font-size="10">25,62</text>
<line x1="178" y1="270" x2="381" y2="262" stroke="black"/>
<text x="210" y="600" font-size="12">Temple Road</text><line x1="150" y1="560" x2="440" y2="560" stroke="black" stroke-dasharray="6 4"/>
<text x="416" y="342" font-size="10">Church Lane</text>
<text x="36" y="750">Plan No. SP/2099/14</text><text x="36" y="772">Surveyed 12 March 2099</text>
<text x="360" y="750">Extent 512.40 Sq.Metres</text><text x="360" y="772">Extent 20.26 Perches</text>
<text x="36" y="805" font-size="9">Scale 1:500 (sample document for demonstration)</text>
</g></svg>`;
  return new Blob([svg], { type: 'image/svg+xml' });
}

function submit(surveyId: string, body: unknown): MockReply {
  const b = (body ?? {}) as {
    extractionId?: string;
    expectedVersion?: number;
    decisions?: {
      key: string;
      fieldIndex: number | null;
      action: string;
      value?: string;
      acknowledgeConflict?: boolean;
    }[];
    locationAcknowledgement?: { outcome: string; explanation: string } | null;
    note?: string | null;
  };
  const decisions = b.decisions ?? [];
  const ack = b.locationAcknowledgement ?? null;
  if (
    typeof b.expectedVersion !== 'number' ||
    (decisions.length === 0 && !ack) ||
    decisions.length > 100
  )
    return problem(422, 'REVIEW_INVALID');
  if (ack && (ack.explanation.trim().length < 10 || ack.explanation.trim().length > 500))
    return problem(422, 'LOCATION_EXPLANATION_INVALID');
  if (b.extractionId !== EXTRACTION_ID) return problem(409, 'STALE_EXTRACTION');
  const latest = reviews.at(-1);
  if ((latest?.version ?? 0) !== b.expectedVersion) return problem(409, 'STALE_REVIEW_VERSION');
  const merged = [...(latest?.fields ?? [])];
  for (const d of decisions) {
    const supplied = d.action === 'SUPPLY';
    const source = supplied ? null : FIELDS[d.fieldIndex ?? -1];
    if (!['CONFIRM', 'CORRECT', 'REJECT', 'SUPPLY'].includes(d.action))
      return problem(422, 'ACTION_INVALID');
    if (supplied ? !SUPPLYABLE.has(d.key) : !source || source['key'] !== d.key)
      return problem(422, supplied ? 'FIELD_NOT_SUPPLYABLE' : 'FIELD_NOT_FOUND');
    if ((d.action === 'CORRECT' || supplied) && !d.value?.trim())
      return problem(422, 'VALUE_REQUIRED');
    if (
      d.action === 'CONFIRM' &&
      source?.['classification'] === 'CONFLICTING' &&
      !d.acknowledgeConflict
    )
      return problem(422, 'CONFLICT_NOT_ACKNOWLEDGED');
    const entry = {
      key: d.key,
      fieldIndex: d.fieldIndex,
      action: d.action,
      extractedValue: (source?.['value'] as string | undefined) ?? null,
      value: d.action === 'CORRECT' || supplied ? d.value!.trim() : (source?.['value'] ?? null),
      unit: (source?.['unit'] as string | undefined) ?? null,
      number: null,
      basis:
        d.action === 'REJECT'
          ? 'CUSTOMER_REJECTED'
          : supplied
            ? 'CUSTOMER_SUPPLIED'
            : d.action === 'CORRECT'
              ? 'CUSTOMER_CORRECTED'
              : 'CUSTOMER_CONFIRMED',
      classification: (source?.['classification'] as string | undefined) ?? null,
    };
    const at = merged.findIndex((f) => f['key'] === d.key && f['fieldIndex'] === d.fieldIndex);
    if (at >= 0) merged.splice(at, 1);
    merged.push(entry);
  }
  const current = (check() as { comparison: { outcome: string; requiresAcknowledgement: boolean } })
    .comparison;
  const explained = ack ?? latest?.locationAcknowledgement ?? null;
  if (
    current.requiresAcknowledgement &&
    decisions.some((d) => d.action !== 'REJECT') &&
    explained?.outcome !== current.outcome
  )
    return problem(422, 'LOCATION_MISMATCH_UNACKNOWLEDGED');
  const review: Review = {
    reviewId: `00000000-0000-4000-8000-0000000${String(98000 + reviews.length)}`,
    extractionId: EXTRACTION_ID,
    surveyId,
    version: (latest?.version ?? 0) + 1,
    reviewedBy: USER,
    createdAtUtc: new Date().toISOString(),
    fields: merged,
    locationAcknowledgement: explained,
    note: b.note ?? null,
  };
  reviews.push(review);
  return ok(
    {
      review,
      notice: 'Your decisions were recorded as a new revision. The survey document is unchanged.',
    },
    201,
  );
}

/** Routes under `projects/{demo}/`; `known` says whether a survey id exists in the demo. */
export function surveyIntelligenceReply(
  rest: string,
  method: string,
  body: unknown,
  known: (surveyId: string) => boolean,
): MockReply | null {
  if (rest === 'location') {
    if (method === 'GET') return ok({ pin });
    if (method === 'PUT') {
      const b = body as {
        expectedVersion: number;
        latitude: number;
        longitude: number;
        localityName: string;
      };
      if ((pin?.version ?? 0) !== b.expectedVersion) return problem(409, 'STALE_LOCATION');
      if (!(Math.abs(b.latitude) <= 90 && Math.abs(b.longitude) <= 180) || !b.localityName?.trim())
        return problem(422, 'LAND_LOCATION_INVALID');
      pin = {
        latitude: b.latitude,
        longitude: b.longitude,
        localityName: b.localityName.trim(),
        version: (pin?.version ?? 0) + 1,
        updatedAtUtc: new Date().toISOString(),
        source: 'CUSTOMER_PIN',
        verificationStatus: 'UNVERIFIED',
      };
      return ok({ pin });
    }
    return null;
  }
  const m = /^surveys\/([^/]+)\/(extraction|file|location-check|field-reviews|pages\/(\d+))$/.exec(
    rest,
  );
  if (!m) return null;
  const surveyId = m[1]!;
  if (!known(surveyId)) return problem(404, 'NOT_FOUND');
  if (method === 'GET' && m[2] === 'extraction')
    return ok({ ...(extraction() as object), surveyId });
  if (method === 'GET' && m[2] === 'file')
    return ok(new Blob(['%PDF-1.4 sample'], { type: 'application/pdf' }));
  if (method === 'GET' && m[2]?.startsWith('pages/'))
    return Number(m[3]) === 1 ? ok(pageImage()) : problem(404, 'PAGE_NOT_FOUND');
  if (method === 'GET' && m[2] === 'location-check') return ok(check());
  if (m[2] === 'field-reviews') {
    if (method === 'GET') return ok({ reviews });
    if (method === 'POST') return submit(surveyId, body);
  }
  return null;
}
