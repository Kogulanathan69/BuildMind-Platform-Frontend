import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { CustomerApi, ProjectPlan } from '../customer-api';
import { PlanEditApi } from '../plans/plan-edit-api';
import { samplePlan } from '../../../shared/plan/plan-sample';
import { AssistantApi } from './assistant-api';
import { AssistantStore } from './assistant-store';
import { AssistantWidget } from './assistant-widget';
import { PlanAssistantBridge } from './plan-assistant-bridge';

const voiceStatus = {
  transcription: {
    available: true,
    model: 'stt-test',
    reason: null,
    maxSeconds: 60,
    maxBytes: 1_000_000,
  },
  speech: {
    available: false,
    model: 'tts-test',
    reason: 'x',
    voices: ['coral', 'onyx'],
    defaultVoice: 'coral',
    maxChars: 1500,
  },
  languages: ['en', 'ta', 'tanglish'],
  disclosure: 'AI-generated voice.',
};

describe('BuildMind AI unified panel', () => {
  let fixture: ComponentFixture<AssistantWidget>;
  let store: AssistantStore;
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let regulations: ReturnType<typeof vi.fn>;

  async function settle() {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const root = () => fixture.nativeElement as HTMLElement;
  const byId = (id: string) => root().querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const button = (label: string) =>
    [...root().querySelectorAll('button')].find((b) => b.textContent?.trim() === label);

  async function render(withPlan: boolean) {
    api = {
      assistantStatus: vi.fn(() => of({ available: true, model: 'llm-test', reason: null })),
      voiceStatus: vi.fn(() => of(voiceStatus)),
      assistantTurn: vi.fn(() => of({ kind: 'reply', model: 'llm-test', reply: 'Hello.' })),
      getLand: vi.fn(() => of(null)),
    };
    regulations = vi.fn(() =>
      of({
        answer: 'Setbacks need review.',
        citations: [],
        warnings: [],
        disclaimer: 'Preliminary only.',
      }),
    );
    TestBed.configureTestingModule({
      imports: [AssistantWidget],
      providers: [
        provideRouter([]),
        AssistantStore,
        { provide: CustomerApi, useValue: api },
        { provide: PlanEditApi, useValue: {} },
        { provide: AssistantApi, useValue: { ask: regulations } },
      ],
    });
    if (withPlan) {
      const plan = samplePlan() as unknown as ProjectPlan;
      TestBed.inject(PlanAssistantBridge).host.set({
        projectId: signal('p1'),
        plan: signal(plan),
        selection: signal(null),
        candidate: vi.fn(),
        level: vi.fn(),
        applied: vi.fn(),
      });
    }
    store = TestBed.inject(AssistantStore);
    fixture = TestBed.createComponent(AssistantWidget);
    store.open.set(true);
    await settle();
  }

  it('offers Chat, Voice and Viva Presentation tabs and one panel', async () => {
    await render(true);
    const tabs = [...root().querySelectorAll('[role="tab"]')].map((t) => t.textContent?.trim());
    expect(tabs).toEqual(['Chat', 'Voice', 'Viva Presentation']);
    expect(root().querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(byId('design-assistant')).not.toBeNull();
  });

  it('shows the real provider availability on the status cards', async () => {
    await render(true);
    expect(byId('status-model')?.textContent).toContain('llm-test');
    expect(byId('status-stt')?.getAttribute('data-state')).toBe('ok');
    expect(byId('status-tts')?.getAttribute('data-state')).toBe('down');
    expect(byId('status-tts')?.textContent).toContain('Unavailable');
  });

  it('shows the voice controls only on the Voice tab', async () => {
    await render(true);
    expect(byId('assistant-orb')).toBeNull();
    button('Voice')!.click();
    await settle();
    expect(byId('assistant-orb')).not.toBeNull();
    expect(byId('voice-state')?.textContent).toContain('Ready');
    for (const label of ['Pause', 'Stop', 'Replay', 'Read Aloud'])
      expect(button(label), label).toBeDefined();
    expect(byId('assistant-language')).not.toBeNull();
    expect(byId('assistant-autoread')).not.toBeNull();
  });

  it('keeps the plan conversation when the panel is minimised and reopened', async () => {
    await render(true);
    button('Explain this plan')!.click();
    await settle();
    await settle();
    store.open.set(false);
    await settle();
    store.open.set(true);
    await settle();
    expect(root().textContent).toContain('Hello.');
  });

  it('answers "Check regulations" from the regulation assistant, not the plan editor', async () => {
    await render(true);
    button('Check regulations')!.click();
    await settle();
    await settle();
    expect(regulations).toHaveBeenCalledTimes(1);
    expect(api['assistantTurn']).not.toHaveBeenCalled();
    expect(root().textContent).toContain('Setbacks need review.');
    expect(root().textContent).toContain('Preliminary only.');
  });
});
