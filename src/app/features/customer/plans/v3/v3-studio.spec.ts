import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AppError } from '../../../../core/api/app-error';
import { RevisionV3, V3Api } from './v3-api';
import { V3Studio, compareRevisions } from './v3-studio';

function revision(n: number, kitchen: number): RevisionV3 {
  return {
    revision: n,
    integrityHash: `sha256:${n}`,
    source: 'GENERATED',
    geometry: {
      schemaVersion: 'bm-geometry/3.1',
      planId: 'p',
      revision: n,
      integrityHash: `sha256:${n}`,
      levels: [],
      floors: [
        {
          level: 0,
          openings: [],
          spaces: [
            {
              id: 'k',
              code: 'A',
              name: 'Kitchen',
              type: 'kitchen',
              category: 'ROOM',
              polygon: [],
              polygonAreaM2: kitchen,
            },
            {
              id: 'h',
              code: 'B',
              name: 'Hallway',
              type: 'hallway',
              category: 'CIRCULATION',
              polygon: [],
              polygonAreaM2: 5,
            },
          ],
        },
      ],
      areas: { grossFloorAreaM2: 100 + kitchen, netUsableM2: 80 },
    },
  } as RevisionV3;
}

describe('V3Studio', () => {
  it('compares two revisions room by room', () => {
    const rows = compareRevisions(revision(1, 10), revision(2, 12));
    expect(rows.find((r) => r.name === 'Kitchen')).toEqual({ name: 'Kitchen', a: 10, b: 12 });
    expect(rows.at(-1)).toEqual({ name: 'Gross floor area', a: 110, b: 112 });
  });

  it('shows an honest unavailable state when V3 is not enabled in the build', async () => {
    const api = {
      revisions: () => throwError(() => new AppError({ kind: 'config', message: 'not available' })),
    };
    TestBed.configureTestingModule({ providers: [{ provide: V3Api, useValue: api }] });
    const fixture = TestBed.createComponent(V3Studio);
    fixture.componentRef.setInput('projectId', 'p');
    fixture.componentRef.setInput('planId', 'pl');
    await fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No authoritative V3 revision');
  });

  it('reports a rejected edit without changing the revision', async () => {
    const api = {
      revisions: () =>
        of([{ revision: 1, integrityHash: 'sha256:1', source: 'GENERATED', createdAtUtc: '' }]),
      revision: () => of(revision(1, 10)),
      edit: () =>
        of({
          status: 'REJECTED',
          revision: null,
          rejections: [{ code: 'CORRIDOR_TOO_NARROW' }],
          warnings: [],
          changes: [],
        }),
    };
    TestBed.configureTestingModule({ providers: [{ provide: V3Api, useValue: api }] });
    const fixture = TestBed.createComponent(V3Studio);
    fixture.componentRef.setInput('projectId', 'p');
    fixture.componentRef.setInput('planId', 'pl');
    await fixture.componentInstance.ngOnInit();
    const studio = fixture.componentInstance as unknown as {
      tab: { set(v: string): void };
      selectedSpace: { set(v: string): void };
      resize(s: string, d: number): Promise<void>;
      revisionNumber(): number;
      undoStack(): unknown[];
    };
    studio.tab.set('edit');
    studio.selectedSpace.set('k');
    await studio.resize('E', 1);
    fixture.detectChanges();
    expect(studio.revisionNumber()).toBe(1);
    expect(studio.undoStack().length).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('Not saved');
    expect(fixture.nativeElement.textContent).toContain('CORRIDOR_TOO_NARROW');
  });
});
