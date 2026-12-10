import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { CustomerApi } from '../customer-api';
import { PlanEditApi } from '../plans/plan-edit-api';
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

const pageApi = {
  assistantStatus: vi.fn(() => of({ available: true, model: 'llm-test', reason: null })),
  voiceStatus: vi.fn(() => throwError(() => new Error('no voice here'))),
  askAssistant: vi.fn(() => of({ kind: 'reply', model: 'llm-test', reply: 'From your page.' })),
  getLand: vi.fn(() => of(null)),
};

async function say(el: HTMLElement, settle: () => Promise<void>, text: string) {
  const box = el.querySelector<HTMLTextAreaElement>('#bm-da-input')!;
  box.value = text;
  box.dispatchEvent(new Event('input'));
  await settle();
  el.querySelector('form')!.dispatchEvent(new Event('submit'));
  await settle();
  await settle();
}

async function mount(ask: AssistantApi['ask']) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'app/dashboard', component: Blank },
        { path: 'app/projects/:id/land', component: Blank },
      ]),
      AssistantStore,
      { provide: AssistantApi, useValue: { ask } },
      { provide: CustomerApi, useValue: pageApi },
      { provide: PlanEditApi, useValue: {} },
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
    await new Promise((done) => setTimeout(done));
    expect(document.activeElement?.id).toBe('bm-da-input');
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

  it('answers a regulation question from the documents, with sources and the typed area', async () => {
    const ask = vi.fn(() => of(answer));
    const { el, launcher, settle, store } = await mount(ask);
    pageApi.askAssistant.mockClear();
    launcher().click();
    await settle();
    await say(el, settle, 'What is the rear setback?');
    store.jurisdiction.set('  Colombo Municipal Council planning area ');
    await say(el, settle, 'And the building line?');
    expect(ask.mock.calls[0]).toEqual(['What is the rear setback?', undefined, 'auto']);
    expect(ask.mock.calls[1]).toEqual([
      'And the building line?',
      'Colombo Municipal Council planning area',
      'auto',
    ]);
    expect(pageApi.askAssistant).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Relevant excerpts found');
    expect(el.textContent).toContain('Sources (1)');
    expect(el.textContent).toContain('Preliminary reference only.');
    store.reset();
    expect(store.jurisdiction()).toBe('');
  });

  it('answers a suggested question about BuildMind with the page assistant', async () => {
    const ask = vi.fn(() => of(answer));
    const { el, launcher, settle } = await mount(ask);
    launcher().click();
    await settle();
    el.querySelector<HTMLButtonElement>('[aria-label="Suggested questions"] button')!.click();
    await settle();
    await settle();
    expect(ask).not.toHaveBeenCalled();
    expect(el.textContent).toContain('How does BuildMind work?');
    expect(el.textContent).toContain('From your page.');
  });

  it('says when the regulation assistant is not enabled', async () => {
    const ask = vi.fn(() =>
      throwError(() => new AppError({ kind: 'not-found', status: 404, message: 'Not found' })),
    );
    const { el, launcher, settle } = await mount(ask);
    launcher().click();
    await settle();
    await say(el, settle, 'What are the setbacks?');
    expect(el.textContent).toContain('The regulation assistant is not enabled');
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
    TestBed.configureTestingModule({ providers: [AssistantStore] });
    const store = TestBed.inject(AssistantStore);
    expect(store.effectiveArea()).toBe('');
    store.projectArea.set('Maharagama Urban Council planning area');
    expect(store.effectiveArea()).toBe('Maharagama Urban Council planning area');
    store.jurisdiction.set('Colombo Municipal Council planning area');
    expect(store.effectiveArea()).toBe('Colombo Municipal Council planning area');
  });
});
