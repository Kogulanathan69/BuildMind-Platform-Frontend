import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { AiAgentButton } from './ai-agent-button';
import { AssistantApi, AssistantResponse } from './assistant-api';
import { assistantContextFor, projectIdOf, projectPlanningArea } from './assistant-context';
import { AssistantStore } from './assistant-store';
import { AssistantWidget } from './assistant-widget';

@Component({ template: '' })
class Blank {}

/** The shell's single panel beside a page heading's trigger. */
@Component({
  imports: [AssistantWidget, AiAgentButton],
  template: '<bm-assistant-widget /><bm-ai-agent />',
})
class Host {}

const answer: AssistantResponse = {
  contractVersion: '1',
  status: 'OK',
  answer: 'Relevant excerpts found: [UDA regulations, p.12] Rear space…',
  citations: [
    {
      passageId: 'p1',
      documentId: 'd'.repeat(64),
      sourceTitle: 'UDA regulations',
      jurisdiction: null,
      page: 12,
      excerpt: 'Rear space…',
      evidenceStatus: 'CANDIDATE',
    },
  ],
  warnings: [],
  groundedOnly: true,
  legalStatusVerified: false,
  answerGenerated: true,
  disclaimer: 'Preliminary reference only.',
};

async function mount(ask: AssistantApi['ask']) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'app/dashboard', component: Blank },
        { path: 'app/projects/:id/land', component: Blank },
      ]),
      AssistantStore,
      { provide: AssistantApi, useValue: { ask } },
    ],
  });
  const fixture = TestBed.createComponent(Host);
  await TestBed.inject(Router).navigateByUrl('/app/dashboard');
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const launcher = () => el.querySelector('bm-ai-agent button') as HTMLButtonElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { fixture, el, launcher, settle, store: TestBed.inject(AssistantStore) };
}

describe('BuildMind AI assistant', () => {
  it('draws no trigger outside the customer shell, where there is no assistant', () => {
    const fixture = TestBed.createComponent(AiAgentButton);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('button')).toBeNull();
  });

  it('shows the approved name and artwork, and returns focus to the trigger on close', async () => {
    const { fixture, el, launcher, settle } = await mount(vi.fn());
    document.body.appendChild(fixture.nativeElement);
    expect(el.querySelectorAll('bm-ai-agent button')).toHaveLength(1);
    expect(launcher().textContent?.replace(/s+/g, ' ').trim()).toBe('BuildMind AI Agent');
    expect(launcher().querySelector('img')?.getAttribute('src')).toBe(
      '/media/workspace/ai-agent-robot.webp',
    );
    launcher().click();
    await settle();
    expect(document.activeElement?.id).toBe('bm-assistant-input');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    expect(el.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(launcher());
    fixture.nativeElement.remove();
  });

  it('opens and closes from the trigger, with the guide for the current screen', async () => {
    const { el, launcher, settle } = await mount(vi.fn());
    expect(el.querySelector('[role="dialog"]')).toBeNull();
    expect(launcher().getAttribute('aria-expanded')).toBe('false');
    launcher().click();
    await settle();
    expect(el.querySelector('[role="dialog"]')?.textContent).toContain('Guide · Overview');
    expect(launcher().getAttribute('aria-expanded')).toBe('true');
    launcher().click();
    await settle();
    expect(el.querySelector('[role="dialog"]')).toBeNull();
  });

  it('suggests questions for the screen the customer is on', async () => {
    const { el, launcher, settle } = await mount(vi.fn());
    await TestBed.inject(Router).navigateByUrl('/app/projects/p1/land');
    launcher().click();
    await settle();
    expect(el.textContent).toContain('Guide · Land workspace');
    expect(el.textContent).toContain('How do I confirm land in BuildMind?');
    expect(assistantContextFor('/app/projects/p1/plans/x').key).toBe('plan');
    expect(assistantContextFor('/app/projects/p1').key).toBe('project');
    expect(assistantContextFor('/app/start').key).toBe('start');
  });

  it('sends the planning area only when the customer typed one', async () => {
    const ask = vi.fn(() => of(answer));
    const { launcher, settle, store } = await mount(ask);
    launcher().click();
    await settle();
    store.ask('Rear setback?');
    store.jurisdiction.set('  Colombo Municipal Council planning area ');
    store.pending.set(false);
    store.ask('Rear setback in Colombo?');
    expect(ask.mock.calls[0]).toEqual(['Rear setback?', undefined]);
    expect(ask.mock.calls[1]).toEqual([
      'Rear setback in Colombo?',
      'Colombo Municipal Council planning area',
    ]);
    store.reset();
    expect(store.jurisdiction()).toBe('');
  });

  it('sends only the question text and shows the real answer with its sources and disclaimer', async () => {
    const ask = vi.fn(() => of(answer));
    const { el, launcher, settle } = await mount(ask);
    launcher().click();
    await settle();
    (
      Array.from(
        el.querySelectorAll('[aria-label="Suggested questions"] button'),
      )[0] as HTMLButtonElement
    ).click();
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]).toEqual(['How does BuildMind work?', undefined]);
    expect(el.textContent).toContain('Relevant excerpts found');
    expect(el.textContent).toContain('Sources (1)');
    expect(el.textContent).toContain('Preliminary reference only.');
    expect(el.querySelector('[data-testid="assistant-status"]')?.textContent).toContain('Live');
  });

  it('reports a server without the assistant as unavailable and disables sending', async () => {
    const ask = vi.fn(() =>
      throwError(() => new AppError({ kind: 'not-found', status: 404, message: 'Not found' })),
    );
    const { el, launcher, settle, store } = await mount(ask);
    launcher().click();
    await settle();
    store.ask('What are setbacks?');
    await settle();
    expect(el.textContent).toContain('Live AI chat is not enabled on this BuildMind server yet');
    expect(el.querySelector('[data-testid="assistant-status"]')?.textContent).toContain(
      'unavailable',
    );
    expect((el.querySelector('textarea') as HTMLTextAreaElement).disabled).toBe(true);
    store.ask('Again?');
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('offers a retry after a temporary failure and never retries on its own', async () => {
    const ask = vi
      .fn()
      .mockReturnValueOnce(
        throwError(() => new AppError({ kind: 'rate-limited', status: 429, message: 'x' })),
      )
      .mockReturnValueOnce(of(answer));
    const { el, settle, store } = await mount(ask);
    store.open.set(true);
    store.ask('Setbacks?');
    await settle();
    expect(el.textContent).toContain('Too many questions at once');
    expect(ask).toHaveBeenCalledTimes(1);
    (
      Array.from(el.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Try again'),
      ) as HTMLButtonElement
    ).click();
    await settle();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(el.textContent).not.toContain('Too many questions');
  });

  it('shows a waiting state while the answer is on its way', async () => {
    const pending = new Subject<AssistantResponse>();
    const { el, settle, store } = await mount(() => pending);
    store.open.set(true);
    store.ask('Setbacks?');
    await settle();
    expect(el.textContent).toContain('BuildMind AI is answering');
    pending.next(answer);
    pending.complete();
    await settle();
    expect(el.textContent).not.toContain('is answering');
  });

  it('forgets the conversation on reset (sign-out)', async () => {
    const { store } = await mount(() => of(answer));
    store.open.set(true);
    store.ask('Hello');
    expect(store.messages().length).toBe(2);
    store.reset();
    expect(store.messages()).toEqual([]);
    expect(store.open()).toBe(false);
    expect(store.availability()).toBe('unknown');
  });
});

describe('assistant planning area from project context', () => {
  it('maps covered places to the corpus label and passes others through untouched', () => {
    expect(projectPlanningArea('Pita Kotte, Colombo 07')).toBe(
      'Colombo Municipal Council planning area',
    );
    expect(projectPlanningArea('Maharagama')).toBe('Maharagama Urban Council planning area');
    expect(projectPlanningArea('Vannapannai, Jaffna')).toBe('Vannapannai, Jaffna');
    expect(projectPlanningArea('  ')).toBeNull();
    expect(projectPlanningArea(undefined)).toBeNull();
  });

  it('reads the project id only from project screens', () => {
    const id = '2d6cfc33-289b-49c5-8134-718432068e01';
    expect(projectIdOf('/app/projects/' + id + '/land')).toBe(id);
    expect(projectIdOf('/app/dashboard')).toBeNull();
    expect(projectIdOf('/app/projects')).toBeNull();
  });

  it('uses the project area unless the customer types one', () => {
    TestBed.configureTestingModule({
      providers: [AssistantStore, { provide: AssistantApi, useValue: { ask: () => of() } }],
    });
    const store = TestBed.inject(AssistantStore);
    expect(store.effectiveArea()).toBe('');
    store.projectArea.set('Maharagama Urban Council planning area');
    expect(store.effectiveArea()).toBe('Maharagama Urban Council planning area');
    store.jurisdiction.set('Colombo Municipal Council planning area');
    expect(store.effectiveArea()).toBe('Colombo Municipal Council planning area');
  });
});
