import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { RegulationApi } from './regulation-api';
import { RuleForm } from './rule-form';
import { RuleVersion } from './rule-v3-api';

const document = {
  documentId: 'doc-1',
  documentName: 'Synthetic building rules',
  documentSha256: 'd'.repeat(64),
  jurisdiction: 'SYNTH-AUTHORITY-1',
  authority: 'Synthetic Authority',
  synthetic: true,
  chunkCount: 12,
};

const stored: RuleVersion = {
  id: 'r',
  ruleId: 'SYN-SETBACK_FRONT',
  version: 1,
  category: 'SETBACK_FRONT',
  payloadSha256: 'c'.repeat(64),
  synthetic: true,
  publication: 'PUBLISHED',
  effectiveFrom: '2020-01-01',
  effectiveTo: null,
  declaredReviewerId: 'rev',
  declaredReviewedOn: '2026-01-01',
  createdBy: 'a',
  createdAtUtc: '',
  events: [],
};

interface Hooks {
  draft: { update(fn: (d: Record<string, unknown>) => Record<string, unknown>): void };
  problems(): readonly string[];
  payload(): Record<string, unknown>;
  chooseDocument(id: string): void;
  importJson(text: string): void;
  submit(): void;
}

function render(existing: RuleVersion[] = []) {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: RegulationApi,
        useValue: { documents: () => of({ synthetic: true, documents: [document] }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(RuleForm);
  fixture.componentRef.setInput('existing', existing);
  fixture.detectChanges();
  return { fixture, hooks: fixture.componentInstance as unknown as Hooks };
}

function fill(hooks: Hooks, over: Record<string, unknown> = {}) {
  hooks.draft.update((d) => ({
    ...d,
    ruleId: 'SYN-MIN_ROOM_AREA',
    version: 1,
    category: 'MIN_ROOM_AREA',
    value: 7.5,
    jurisdictionIds: 'SYNTH-AUTHORITY-1',
    effectiveFrom: '2026-01-01',
    pdfPage: 4,
    originalText: 'Habitable rooms shall have an area of not less than 7.5 square metres.',
    reviewerId: 'reviewer-1',
    reviewedOn: '2026-02-01',
    evidenceNote: 'Checked against page 4 of the synthetic fixture.',
    ...over,
  }));
  hooks.chooseDocument('doc-1');
}

describe('RuleForm', () => {
  it('fixes the unit and comparison from the category but never supplies the threshold', () => {
    const { fixture, hooks } = render();
    hooks.draft.update((d) => ({ ...d, category: 'PLOT_COVERAGE_MAX' }));
    fixture.detectChanges();
    expect(hooks.payload()['unit']).toBe('percent');
    expect(hooks.payload()['operator']).toBe('<=');
    expect(hooks.problems()).toContain('A threshold is required; it is never assumed.');
  });

  it('pins the source to the selected document and its checksum', () => {
    const { fixture, hooks } = render();
    hooks.chooseDocument('doc-1');
    fixture.detectChanges();
    const source = hooks.payload()['source'] as Record<string, unknown>;
    expect(source['documentId']).toBe('doc-1');
    expect(source['documentVersion']).toBe('d'.repeat(64));
    expect(source['issuingAuthority']).toBe('Synthetic Authority');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('12 indexed sections');
  });

  it('refuses a duplicate version and a coverage limit outside its range', () => {
    const { hooks } = render([stored]);
    fill(hooks, { ruleId: 'SYN-SETBACK_FRONT', category: 'SETBACK_FRONT', version: 1, value: 3 });
    expect(hooks.problems().some((p) => p.includes('already stored'))).toBe(true);
    fill(hooks, { category: 'PLOT_COVERAGE_MAX', value: 140 });
    expect(hooks.problems().some((p) => p.includes('at most 100 percent'))).toBe(true);
  });

  it('refuses a real rule while activation is on hold', () => {
    const { hooks } = render();
    fill(hooks);
    hooks.draft.update((d) => ({ ...d, synthetic: false }));
    expect(hooks.problems().some((p) => p.includes('STEP 8B / G06'))).toBe(true);
  });

  it('emits a complete bm-rule/3.0 payload once nothing is outstanding', () => {
    const { fixture, hooks } = render();
    const sent: Record<string, unknown>[] = [];
    fixture.componentInstance.submitted.subscribe((p) => sent.push(p));
    fill(hooks);
    expect(hooks.problems()).toEqual([]);
    hooks.submit();
    expect(sent.length).toBe(1);
    expect(sent[0]!['schemaVersion']).toBe('bm-rule/3.0');
    expect((sent[0]!['review'] as Record<string, unknown>)['reviewerId']).toBe('reviewer-1');
    expect((sent[0]!['applicability'] as Record<string, unknown>)['jurisdictionIds']).toEqual([
      'SYNTH-AUTHORITY-1',
    ]);
  });

  it('loads a prepared payload into the structured fields and reports invalid JSON', () => {
    const { fixture, hooks } = render();
    hooks.importJson('{ not json');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('not valid JSON');
    hooks.importJson(
      JSON.stringify({
        ruleId: 'SYN-MIN_STAIR_WIDTH',
        version: 3,
        category: 'MIN_STAIR_WIDTH',
        value: 0.9,
        applicability: { jurisdictionIds: ['SYNTH-AUTHORITY-1'] },
        source: { documentId: 'doc-1', pdfPage: 9 },
        synthetic: true,
      }),
    );
    expect(hooks.payload()['ruleId']).toBe('SYN-MIN_STAIR_WIDTH');
    expect(hooks.payload()['version']).toBe(3);
    expect(hooks.payload()['unit']).toBe('m');
  });
});
