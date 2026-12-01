import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { ConfirmService } from '../../../shared/ui/dialog/confirm.service';
import { CustomerApi, ProjectSummary } from '../customer-api';
import { ProjectActions, ownerIdProblem } from './project-actions';

const project = (over: Partial<ProjectSummary> = {}): ProjectSummary => ({
  id: 'p1',
  name: 'Home',
  projectType: null,
  locationReference: null,
  status: 'Active',
  revision: 4,
  createdAtUtc: 'x',
  updatedAtUtc: null,
  ...over,
});
const OWNER = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';

describe('ProjectActions', () => {
  let fixture: ComponentFixture<ProjectActions>;
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let confirm: { confirm: ReturnType<typeof vi.fn> };
  const changed: ProjectSummary[] = [];
  let reloads = 0;

  async function render(
    item: ProjectSummary = project(),
    over: Record<string, unknown> = {},
    confirmed = true,
  ) {
    api = {
      archiveProject: vi.fn(() => of(project({ status: 'Archived', revision: 5 }))),
      restoreProject: vi.fn(() => of(project({ status: 'Created', revision: 5 }))),
      transferProject: vi.fn(() => of(project({ revision: 5 }))),
      ...over,
    };
    confirm = { confirm: vi.fn(async () => confirmed) };
    changed.length = 0;
    reloads = 0;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProjectActions],
      providers: [
        { provide: CustomerApi, useValue: api },
        { provide: ConfirmService, useValue: confirm },
      ],
    });
    fixture = TestBed.createComponent(ProjectActions);
    fixture.componentRef.setInput('project', item);
    fixture.componentInstance.changed.subscribe((p) => changed.push(p));
    fixture.componentInstance.reload.subscribe(() => reloads++);
    await settle();
  }
  async function settle() {
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();
  }
  const root = () => fixture.nativeElement as HTMLElement;
  const text = () => root().textContent?.replace(/\s+/g, ' ') ?? '';
  const button = (label: RegExp) =>
    [...root().querySelectorAll('button')].find((b) =>
      label.test(b.textContent ?? ''),
    ) as HTMLButtonElement;
  async function click(label: RegExp) {
    button(label).click();
    await settle();
  }
  async function owner(value: string) {
    const input = root().querySelector<HTMLInputElement>('#new-owner')!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  }

  it('archives after a confirmation, against the revision on screen', async () => {
    await render();
    await click(/Archive project/);
    expect(confirm.confirm).toHaveBeenCalledTimes(1);
    expect(confirm.confirm.mock.calls[0]![0].title).toBe('Archive this project?');
    expect(api['archiveProject']).toHaveBeenCalledWith('p1', 4);
    expect(changed[0]!.status).toBe('Archived');
    expect(text()).toContain('Project archived.');
  });

  it('does nothing when the confirmation is cancelled', async () => {
    await render(project(), {}, false);
    await click(/Archive project/);
    expect(api['archiveProject']).not.toHaveBeenCalled();
    expect(changed).toEqual([]);
  });

  it('offers Restore, not Archive, for an archived project', async () => {
    await render(project({ status: 'Archived' }));
    expect(button(/Archive project/)).toBeUndefined();
    await click(/Restore project/);
    expect(api['restoreProject']).toHaveBeenCalledWith('p1', 4);
    expect(changed[0]!.status).toBe('Created');
    expect(text()).toContain('Project restored.');
  });

  it('409 says this changed since you opened it, offers Reload and never retries', async () => {
    await render(project(), {
      archiveProject: vi.fn(() =>
        throwError(
          () => new AppError({ kind: 'conflict', message: 'x', code: 'CONFLICT', status: 409 }),
        ),
      ),
    });
    await click(/Archive project/);
    expect(text()).toContain('This changed since you opened it');
    expect(api['archiveProject']).toHaveBeenCalledTimes(1);
    await click(/Reload the project/);
    expect(reloads).toBe(1);
    expect(api['archiveProject']).toHaveBeenCalledTimes(1);
  });

  it('404 means the project is no longer there', async () => {
    await render(project(), {
      archiveProject: vi.fn(() =>
        throwError(() => new AppError({ kind: 'not-found', message: 'x', status: 404 })),
      ),
    });
    await click(/Archive project/);
    expect(text()).toContain('Project not found');
  });

  describe('transfer', () => {
    it('is held until the new owner is a real account ID', async () => {
      await render();
      const transfer = () => button(/Transfer project/);
      expect(transfer().disabled).toBe(true);
      await owner('someone');
      expect(text()).toContain('Enter the new owner’s account ID');
      expect(transfer().disabled).toBe(true);
      await owner('00000000-0000-0000-0000-000000000000');
      expect(transfer().disabled).toBe(true);
      await owner(`  ${OWNER}  `);
      expect(transfer().disabled).toBe(false);
    });

    it('warns that it cannot be undone, then transfers with the trimmed ID and revision, and leaves the project', async () => {
      await render();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await owner(`  ${OWNER}  `);
      await click(/Transfer project/);
      const options = confirm.confirm.mock.calls[0]![0];
      expect(options.tone).toBe('danger');
      expect(options.message).toContain('you will no longer be able to open it');
      expect(options.message).toContain('cannot undo this yourself');
      expect(api['transferProject']).toHaveBeenCalledWith('p1', OWNER, 4);
      expect(navigate).toHaveBeenCalledWith(['/app/projects']);
    });

    it('does nothing when the confirmation is cancelled', async () => {
      await render(project(), {}, false);
      await owner(OWNER);
      await click(/Transfer project/);
      expect(api['transferProject']).not.toHaveBeenCalled();
    });

    it('explains a refused transfer and a stale revision', async () => {
      await render(project(), {
        transferProject: vi.fn(() =>
          throwError(() => new AppError({ kind: 'validation', message: 'x', status: 422 })),
        ),
      });
      await owner(OWNER);
      await click(/Transfer project/);
      expect(text()).toContain('Check the details');
      await render(project(), {
        transferProject: vi.fn(() =>
          throwError(
            () => new AppError({ kind: 'conflict', message: 'x', code: 'CONFLICT', status: 409 }),
          ),
        ),
      });
      await owner(OWNER);
      await click(/Transfer project/);
      expect(text()).toContain('This changed since you opened it');
      expect(api['transferProject']).toHaveBeenCalledTimes(1);
    });
  });
});

describe('ownerIdProblem', () => {
  it('accepts a GUID and refuses everything else', () => {
    expect(ownerIdProblem(OWNER)).toBeNull();
    expect(ownerIdProblem(OWNER.toUpperCase())).toBeNull();
    expect(ownerIdProblem('')).not.toBeNull();
    expect(ownerIdProblem('user@example.com')).not.toBeNull();
    expect(ownerIdProblem('3f2b8c1e-4d5a-4b6c-8d7e')).not.toBeNull();
    expect(ownerIdProblem('00000000-0000-0000-0000-000000000000')).not.toBeNull();
  });
});
