import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { samplePlan } from '../../../shared/plan/plan-sample';
import { CustomerApi } from '../customer-api';
import { PlanEditApi } from '../plans/plan-edit-api';
import { V3Api } from '../plans/v3/v3-api';
import { AssistantApi } from './assistant-api';
import { AssistantStore } from './assistant-store';
import { AssistantWidget } from './assistant-widget';

@Component({ template: '' })
class Blank {}

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

const voiceStatus = {
  transcription: {
    available: true,
    model: 'stt-test',
    reason: null,
    maxSeconds: 60,
    maxBytes: 1_000_000,
  },
  speech: {
    available: true,
    model: 'tts-test',
    reason: null,
    voices: ['coral', 'onyx'],
    defaultVoice: 'coral',
    maxChars: 1500,
  },
  languages: ['en', 'ta', 'tanglish'],
  disclosure: 'AI-generated voice.',
};

describe('BuildMind AI on every customer page', () => {
  let fixture: ComponentFixture<AssistantWidget>;
  let store: AssistantStore;
  let api: Record<string, ReturnType<typeof vi.fn>>;

  async function settle() {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    fixture.detectChanges();
  }
  const root = () => fixture.nativeElement as HTMLElement;
  const byId = (id: string) => root().querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const button = (label: string) =>
    [...root().querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
  const select = (id: string) => byId(id) as HTMLSelectElement;
  const go = async (url: string) => {
    await TestBed.inject(Router).navigateByUrl(url);
    await settle();
  };
  async function say(text: string) {
    const box = root().querySelector<HTMLTextAreaElement>('#bm-da-input')!;
    box.value = text;
    box.dispatchEvent(new Event('input'));
    await settle();
    root().querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
  }

  async function render(url: string, hasPlan = true) {
    const plan = samplePlan();
    api = {
      assistantStatus: vi.fn(() => of({ available: true, model: 'llm-test', reason: null })),
      voiceStatus: vi.fn(() => of(voiceStatus)),
      assistantTurn: vi.fn(() => of({ kind: 'reply', model: 'llm-test', reply: 'Turn.' })),
      askAssistant: vi.fn(() => of({ kind: 'reply', model: 'llm-test', reply: 'Page answer.' })),
      listProjectPlans: vi.fn(() =>
        of({
          plans: hasPlan
            ? [
                {
                  planId: plan.planId,
                  headRevisionId: plan.revisionId,
                  headVersionNumber: 3,
                  headCreatedAtUtc: '2026-12-01T00:00:00Z',
                  confirmation: null,
                },
              ]
            : [],
        }),
      ),
      getPlan: vi.fn(() => of(plan)),
      getLand: vi.fn(() => of(null)),
      getProject: vi.fn(() => of(null)),
    };
    TestBed.configureTestingModule({
      imports: [AssistantWidget],
      providers: [
        provideRouter([{ path: '**', component: Blank }]),
        AssistantStore,
        { provide: CustomerApi, useValue: api },
        { provide: PlanEditApi, useValue: {} },
        { provide: V3Api, useValue: { envelope: () => of(null) } },
        { provide: AssistantApi, useValue: { ask: vi.fn(() => throwError(() => new Error('x'))) } },
      ],
    });
    store = TestBed.inject(AssistantStore);
    fixture = TestBed.createComponent(AssistantWidget);
    await TestBed.inject(Router).navigateByUrl(url);
    store.open.set(true);
    await settle();
  }

  for (const [name, url] of [
    ['Dashboard', '/app/dashboard'],
    ['Project Overview', `/app/projects/${A}`],
    ['Land & Location', `/app/projects/${A}/land`],
    ['Home Requirements', `/app/projects/${A}/requirements`],
    ['AI Layouts', `/app/projects/${A}/generation`],
    ['Reports & Drawings', `/app/projects/${A}/reports`],
    ['Project Gallery', `/app/projects/${A}/gallery`],
    ['Regulation Evidence', `/app/projects/${A}/regulations`],
  ] as const) {
    it(`offers the microphone, voice settings and chat on ${name}`, async () => {
      await render(url);
      button('Voice')!.click();
      await settle();
      expect(byId('assistant-orb')).not.toBeNull();
      expect(byId('assistant-language')).not.toBeNull();
      expect(byId('assistant-autoread')).not.toBeNull();
      expect(root().textContent).not.toContain('Open a saved plan in Design Studio');
      expect(root().querySelector('#bm-da-input')).not.toBeNull();
    });
  }

  it('answers a general question without any project', async () => {
    await render('/app/dashboard');
    await say('How does BuildMind work?');
    expect(api['askAssistant']).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'How does BuildMind work?', page: 'dashboard' }),
    );
    expect(api['askAssistant']!.mock.calls[0]![0].projectId).toBeUndefined();
    expect(api['listProjectPlans']).not.toHaveBeenCalled();
    expect(root().textContent).toContain('Page answer.');
  });

  it('sends the open project, its saved plan and the page, without opening Design Studio', async () => {
    await render(`/app/projects/${A}/reports`);
    expect(api['getPlan']).toHaveBeenCalled();
    await say('What is in my plan?');
    expect(api['askAssistant']).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: A, planId: samplePlan().planId, page: 'reports' }),
    );
    expect(api['assistantTurn']).not.toHaveBeenCalled();
  });

  it('never changes a plan outside Design Studio', async () => {
    await render(`/app/projects/${A}/gallery`);
    button('Modify a room')!.click();
    await settle();
    expect(root().textContent).toContain('Design Studio');
    expect(api['assistantTurn']).not.toHaveBeenCalled();
    expect(api['askAssistant']).not.toHaveBeenCalled();
  });

  it('offers the Viva Presentation wherever the project has a saved plan', async () => {
    await render(`/app/projects/${A}/reports`);
    button('Viva Presentation')!.click();
    await settle();
    expect(byId('viva')).not.toBeNull();
  });

  it('says what the Viva Presentation needs when there is no saved plan', async () => {
    await render(`/app/projects/${A}/requirements`, false);
    button('Viva Presentation')!.click();
    await settle();
    expect(byId('viva')).toBeNull();
    expect(root().textContent).toContain('needs a saved floor plan');
  });

  it('keeps the conversation and voice choices within a project, and not across projects', async () => {
    await render(`/app/projects/${A}/reports`);
    button('Voice')!.click();
    await settle();
    select('assistant-language').value = 'ta';
    select('assistant-language').dispatchEvent(new Event('change'));
    (byId('assistant-autoread') as HTMLInputElement).click();
    store.tab.set('chat');
    await say('Remember this question');
    await go(`/app/projects/${A}/gallery`);
    expect(root().textContent).toContain('Remember this question');

    await go(`/app/projects/${B}/reports`);
    expect(root().textContent).not.toContain('Remember this question');
    button('Voice')!.click();
    await settle();
    // Preferences belong to the customer, the conversation to the project.
    expect(select('assistant-language').value).toBe('ta');
    expect((byId('assistant-autoread') as HTMLInputElement).checked).toBe(true);

    store.tab.set('chat');
    await go(`/app/projects/${A}/reports`);
    expect(root().textContent).toContain('Remember this question');
  });

  it('keeps the conversation after minimising and forgets everything at sign-out', async () => {
    await render('/app/dashboard');
    await say('Keep me');
    store.open.set(false);
    await settle();
    store.open.set(true);
    await settle();
    expect(root().textContent).toContain('Keep me');
    store.reset();
    await settle();
    store.open.set(true);
    await settle();
    expect(root().textContent).not.toContain('Keep me');
  });

  it('keeps a reply that arrives while the panel is minimised', async () => {
    await render('/app/dashboard');
    const reply = new Subject<{ kind: string; reply: string }>();
    api['askAssistant']!.mockReturnValue(reply);
    await say('Slow question');
    store.open.set(false);
    fixture.detectChanges();
    reply.next({ kind: 'reply', reply: 'Late answer.' });
    reply.complete();
    await settle();
    store.open.set(true);
    await settle();
    expect(root().textContent).toContain('Late answer.');
  });

  it('says the AI service did not answer instead of inventing one', async () => {
    await render('/app/dashboard');
    api['askAssistant']!.mockReturnValue(
      throwError(() => new AppError({ kind: 'rate-limited', status: 429, message: 'x' })),
    );
    await say('Hello');
    expect(root().textContent).toContain('did not answer');
    expect(root().textContent).not.toContain('Page answer.');
  });
});
