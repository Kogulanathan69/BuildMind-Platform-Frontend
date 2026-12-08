import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../../core/api/app-error';
import { SAMPLE, samplePlan } from '../../../../shared/plan/plan-sample';
import { CustomerApi, EditCandidate } from '../../customer-api';
import { PlanEditApi } from '../plan-edit-api';
import { DesignAssistant } from './design-assistant';

type Mut<T> = { -readonly [K in keyof T]: Mut<T[K]> };

/** What the live proposals endpoint returns: a candidate whose geometry is a JSON string. */
function proposalFor(plan: ReturnType<typeof samplePlan>) {
  const geometry = structuredClone(plan.geometry) as unknown as Mut<typeof plan.geometry>;
  const bedroom = geometry.floors[0]!.rooms.find((r) => r.name === 'Bedroom')!;
  const xs = bedroom.polygon.map((p) => p.x);
  const right = Math.max(...xs);
  bedroom.polygon = bedroom.polygon.map((p) => (p.x === right ? { ...p, x: p.x + 0.5 } : p));
  return {
    applied: false,
    notice: 'Preview only.',
    proposalSource: 'RULE_BASED_LOCAL',
    proposedCommand: { commandType: 'resizeRoom', payload: {} },
    candidate: {
      baseRevisionId: plan.revisionId,
      geometryJson: JSON.stringify(geometry),
      candidateId: 'cand-ai-1',
      createdAtUtc: '2026-11-30T00:00:00Z',
      expiresAtUtc: '2026-11-30T00:15:00Z',
      geometryHash: 'cand-hash',
      planId: plan.planId,
      projectId: plan.projectId,
      validation: {
        geometryHash: 'cand-hash',
        geometryValid: true,
        hasBlockingIssues: false,
        regulatoryEvidenceStatus: 'UNVERIFIED',
        requirementsMatch: true,
        validatedAtUtc: '2026-11-30T00:00:00Z',
        validationId: 'val-1',
        validatorVersion: 'test',
      },
    },
  };
}

describe('DesignAssistant', () => {
  let plan = samplePlan();
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let fixture: ComponentFixture<DesignAssistant>;
  let changes: (EditCandidate | null)[];
  let applied: number;

  async function render(
    proposeAiEdit: () => unknown,
    assistantTurn: () => unknown = () => of({ kind: 'fallback', mode: 'rule-based' }),
    assistantStatus: () => unknown = () => throwError(() => new Error('probe unavailable')),
  ) {
    api = {
      assistantStatus: vi.fn(assistantStatus),
      assistantTurn: vi.fn(assistantTurn),
      proposeAiEdit: vi.fn(proposeAiEdit),
      applyEditCandidate: vi.fn(() => of({})),
      rejectEditCandidate: vi.fn(() => of({})),
    };
    TestBed.configureTestingModule({
      imports: [DesignAssistant],
      providers: [
        { provide: CustomerApi, useValue: api },
        {
          provide: PlanEditApi,
          useValue: { checkEdit: vi.fn(() => of({ accepted: false, reasons: [] })) },
        },
      ],
    });
    fixture = TestBed.createComponent(DesignAssistant);
    fixture.componentRef.setInput('projectId', SAMPLE.projectId);
    fixture.componentRef.setInput('plan', plan);
    changes = [];
    applied = 0;
    fixture.componentInstance.candidateChange.subscribe((c) => changes.push(c));
    fixture.componentInstance.planChanged.subscribe(() => applied++);
    await settle();
  }

  const root = () => fixture.nativeElement as HTMLElement;
  const text = () => root().textContent?.replace(/\s+/g, ' ') ?? '';
  async function settle() {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  async function say(message: string) {
    const box = root().querySelector('textarea') as HTMLTextAreaElement;
    box.value = message;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    box.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    await settle();
    await settle();
    await new Promise((r) => setTimeout(r, 0));
    await settle();
  }
  const button = (label: string) =>
    [...root().querySelectorAll('button')].find((b) => b.textContent?.trim() === label) as
      HTMLButtonElement | undefined;

  beforeEach(() => {
    plan = samplePlan();
  });

  it('asks which room when the request names none, without calling the planner', async () => {
    await render(() => of(proposalFor(plan)));
    await say('make it bigger');
    expect(api['proposeAiEdit']!).not.toHaveBeenCalled();
    expect(text()).toMatch(/which room/i);
    expect(changes).toEqual([]);
  });

  it('previews a supported change next to the saved plan and saves nothing', async () => {
    await render(() => of(proposalFor(plan)));
    await say('make the bedroom bigger');
    expect(api['proposeAiEdit']!).toHaveBeenCalledTimes(1);
    expect(api['proposeAiEdit']!.mock.calls[0]![3]).toMatch(/bedroom/i);
    expect(changes).toHaveLength(1);
    expect(changes[0]?.candidateId).toBe('cand-ai-1');
    expect(text()).toContain('preview, not saved');
    expect(api['applyEditCandidate']!).not.toHaveBeenCalled();
  });

  it('rejecting discards the preview and never applies it', async () => {
    await render(() => of(proposalFor(plan)));
    await say('make the bedroom bigger');
    button('Reject')!.click();
    await settle();
    expect(api['rejectEditCandidate']!).toHaveBeenCalledWith(
      SAMPLE.projectId,
      plan.planId,
      'cand-ai-1',
    );
    expect(api['applyEditCandidate']!).not.toHaveBeenCalled();
    expect(changes.at(-1)).toBeNull();
    expect(text()).toMatch(/plan is unchanged/i);
  });

  it('applies only after the explicit Apply and the evidence acknowledgement', async () => {
    await render(() => of(proposalFor(plan)));
    await say('make the bedroom bigger');
    expect(button('Apply change')!.disabled).toBe(true);
    const box = root().querySelector(
      '[data-testid="assistant-log"] input[type="checkbox"]',
    ) as HTMLInputElement;
    box.click();
    await settle();
    button('Apply change')!.click();
    await settle();
    expect(api['applyEditCandidate']!).toHaveBeenCalledWith(
      SAMPLE.projectId,
      plan.planId,
      'cand-ai-1',
      true,
    );
    expect(applied).toBe(1);
  });

  it('explains a planner refusal in words and offers no preview', async () => {
    await render(() =>
      throwError(
        () =>
          new AppError({
            kind: 'validation',
            message: 'refused',
            code: 'OPENING_NO_LONGER_FITS_WALL',
            status: 422,
          }),
      ),
    );
    await say('make the bedroom bigger');
    expect(text()).toMatch(/your plan was not changed/i);
    expect(changes).toEqual([]);
    expect(root().querySelector('[data-testid="assistant-proposal"]')).toBeNull();
  });

  describe('with the language model', () => {
    const reply =
      (text: string, options: { label: string; send: string }[] = []) =>
      () =>
        of({
          kind: 'reply',
          intent: 'clarify',
          mode: 'llm',
          model: 'gpt-test',
          reply: text,
          options,
        });

    it('shows the model reply and its quick replies, and only then claims to be AI-powered', async () => {
      await render(
        () => of(proposalFor(plan)),
        reply('Which bedroom would you like to enlarge?', [{ label: 'Bedroom', send: 'Bedroom' }]),
      );
      expect(root().querySelector('[data-testid="assistant-mode"]')).toBeNull();
      await say('Make my bedroom bigger.');
      expect(text()).toContain('Which bedroom would you like to enlarge?');
      expect(root().querySelector('[data-testid="assistant-mode"]')?.textContent).toContain(
        'gpt-test',
      );
      expect(api['proposeAiEdit']).not.toHaveBeenCalled();
    });

    it('sends the conversation so far, the selected room and the revision it is bound to', async () => {
      await render(() => of(proposalFor(plan)), reply('How much?'));
      await say('Make my bedroom bigger.');
      await say('10 percent');
      const [, planId, request] = api['assistantTurn']!.mock.calls[1]!;
      expect(planId).toBe(plan.planId);
      expect(request.expectedBaseRevisionId).toBe(plan.revisionId);
      expect(request.message).toBe('10 percent');
      expect(request.history.map((h: { text: string }) => h.text)).toContain('How much?');
      expect(request.history.length).toBeLessThanOrEqual(8);
    });

    it('previews a model-understood proposal through the same card and still saves nothing', async () => {
      const p = proposalFor(plan);
      await render(
        () => of(p),
        () =>
          of({
            kind: 'proposal',
            mode: 'llm',
            model: 'gpt-test',
            reply: 'Enlarging Bedroom by 10%.',
            roomName: 'Bedroom',
            proposalSource: 'LLM:gpt-test',
            candidate: p.candidate,
          }),
      );
      await say('make the bedroom bigger');
      expect(changes[0]?.candidateId).toBe('cand-ai-1');
      expect(text()).toContain('understood by gpt-test');
      expect(api['applyEditCandidate']).not.toHaveBeenCalled();
    });

    it('falls back to the labelled rule-based parser when the provider is unavailable', async () => {
      await render(
        () => of(proposalFor(plan)),
        () => of({ kind: 'fallback', mode: 'rule-based', reason: 'AI_UNAVAILABLE' }),
      );
      await say('make the bedroom bigger');
      expect(root().querySelector('[data-testid="assistant-mode"]')?.textContent).toMatch(
        /rule-based fallback/i,
      );
      expect(text()).toMatch(
        /did not answer this message \(the AI provider could not be reached\)/i,
      );
      expect(text()).toContain('AI_UNAVAILABLE');
      expect(root().querySelector('[data-testid="assistant-source"]')?.textContent).toMatch(
        /rule-based parser \(not an AI model\)/i,
      );
      expect(api['proposeAiEdit']).toHaveBeenCalledTimes(1);
      expect(text()).not.toMatch(/AI language model/);
    });

    it('also falls back when the request itself fails (network or server error)', async () => {
      await render(
        () => of(proposalFor(plan)),
        () => throwError(() => new AppError({ kind: 'server', message: 'x', status: 500 })),
      );
      await say('make the bedroom bigger');
      expect(api['proposeAiEdit']).toHaveBeenCalledTimes(1);
      expect(root().querySelector('[data-testid="assistant-mode"]')?.textContent).toMatch(
        /rule-based fallback/i,
      );
      // never silent: the failure is named
      expect(text()).toContain('ASSISTANT_HTTP_500');
      expect(text()).toMatch(/returned an error \(HTTP 500\)/);
    });

    it('shows the real state before any message: the status probe says the model is ready', async () => {
      await render(
        () => of(proposalFor(plan)),
        reply('x'),
        () => of({ available: true, mode: 'llm', model: 'gpt-test', reason: null }),
      );
      expect(root().querySelector('[data-testid="assistant-mode"]')?.textContent).toContain(
        'gpt-test',
      );
    });

    it('shows why the model is unavailable before any message, and never claims AI', async () => {
      await render(
        () => of(proposalFor(plan)),
        reply('x'),
        () => of({ available: false, mode: 'rule-based', model: null, reason: 'AI_AUTH_FAILED' }),
      );
      const badge = root().querySelector('[data-testid="assistant-mode"]')?.textContent ?? '';
      expect(badge).toMatch(/rule-based fallback/i);
      expect(badge).toMatch(/credentials were rejected/i);
      expect(badge).not.toMatch(/AI language model/);
    });

    it('answers "explain my plan" from the plan itself when the model is unavailable', async () => {
      await render(
        () => of(proposalFor(plan)),
        () => of({ kind: 'fallback', mode: 'rule-based', reason: 'AI_NOT_CONFIGURED' }),
      );
      await say('Explain my house plan');
      expect(text()).toMatch(/Your plan has \d+ rooms/);
      expect(text()).toMatch(/measured from the saved plan/);
      expect(api['proposeAiEdit']).not.toHaveBeenCalled();
    });

    it('sends the open proposal so effect questions are measured by the server', async () => {
      const p = proposalFor(plan);
      await render(
        () => of(p),
        (() => {
          let n = 0;
          return () =>
            ++n === 1
              ? of({
                  kind: 'proposal',
                  mode: 'llm',
                  model: 'gpt-test',
                  reply: 'Enlarging.',
                  roomName: 'Bedroom',
                  proposalSource: 'LLM:gpt-test',
                  candidate: p.candidate,
                })
              : of({
                  kind: 'reply',
                  intent: 'answer',
                  mode: 'llm',
                  model: 'gpt-test',
                  reply: 'ok',
                });
        })(),
      );
      await say('make the bedroom bigger');
      await say('how does this affect the neighbouring rooms?');
      const request = api['assistantTurn']!.mock.calls[1]![2];
      expect(request.candidateId).toBe('cand-ai-1');
      expect(api['applyEditCandidate']).not.toHaveBeenCalled();
    });

    it('shows the explanation the server wrote for a refusal', async () => {
      await render(
        () => of(proposalFor(plan)),
        () =>
          throwError(
            () =>
              new AppError({
                kind: 'validation',
                message: 'refused',
                code: 'ROOMS_OVERLAP',
                status: 422,
                explanation: 'Bedroom 1 would overlap the Hallway, so I did not change anything.',
              }),
          ),
      );
      await say('make the bedroom bigger');
      expect(text()).toContain('Bedroom 1 would overlap the Hallway');
    });

    it('explains an engine refusal of a model proposal without falling back', async () => {
      await render(
        () => of(proposalFor(plan)),
        () =>
          throwError(
            () =>
              new AppError({
                kind: 'validation',
                message: 'refused',
                code: 'OPENING_NO_LONGER_FITS_WALL',
                status: 422,
              }),
          ),
      );
      await say('make the bedroom bigger');
      expect(text()).toMatch(/your plan was not changed/i);
      expect(api['proposeAiEdit']).not.toHaveBeenCalled();
      expect(changes).toEqual([]);
    });
  });
});
