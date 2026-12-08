import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { CustomerApi } from '../customer-api';
import { CreateProjectPage } from './create-project-page';

describe('CreateProjectPage', () => {
  it('creates a new home project only and opens its land workspace', async () => {
    const createProject = vi.fn(() => of({ id: 'p9' }));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: CustomerApi, useValue: { createProject } }],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(CreateProjectPage);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('New home construction');
    expect(el.textContent).not.toMatch(/Renovation|Extension/);
    expect(el.querySelectorAll('input[type="radio"]').length).toBe(0);
    expect(el.textContent).not.toContain('Location reference');

    const name = el.querySelector('input') as HTMLInputElement;
    name.value = '  Kandy family home ';
    name.dispatchEvent(new Event('input'));
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await f.whenStable();
    expect(createProject).toHaveBeenCalledWith({
      name: 'Kandy family home',
      projectType: 'NewBuild',
      locationReference: null,
    });
    expect(navigate).toHaveBeenCalledWith(['/app/projects', 'p9', 'land']);
  });

  it('does not submit without a name', () => {
    const createProject = vi.fn();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: CustomerApi, useValue: { createProject } }],
    });
    const f = TestBed.createComponent(CreateProjectPage);
    f.detectChanges();
    (f.nativeElement.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(createProject).not.toHaveBeenCalled();
  });
});
