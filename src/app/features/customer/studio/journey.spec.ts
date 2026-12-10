import { describe, expect, it } from 'vitest';
import { ProjectLifecycle } from '../customer-api';
import {
  LandFacts,
  friendlyCode,
  friendlyStatus,
  journeySteps,
  nextActionFor,
  projectTypeLabel,
  recommendedAction,
} from './journey';

const lifecycle = (satisfied: string[], nextActions: string[] = []): ProjectLifecycle => ({
  projectId: 'p1',
  stage: 'DRAFT',
  milestones: [
    'SURVEY_UPLOADED',
    'LAND_CONFIRMED',
    'REQUIREMENTS_COMPLETED',
    'PLAN_GENERATED',
    'PLAN_SELECTED',
    'PLAN_CONFIRMED',
    'REPORT_READY',
    'ARCHITECT_REVIEW_REQUESTED',
  ].map((code) => ({
    code,
    required: code !== 'SURVEY_UPLOADED',
    satisfied: satisfied.includes(code),
  })),
  nextActions,
  stale: { staleGenerationJobs: 0, stalePlans: 0, staleReports: 0, supersededConfirmations: 0 },
});

const ALL = [
  'LAND_CONFIRMED',
  'REQUIREMENTS_COMPLETED',
  'PLAN_GENERATED',
  'PLAN_SELECTED',
  'PLAN_CONFIRMED',
  'REPORT_READY',
];
const view = (l: ProjectLifecycle | null, land: LandFacts | null = null) =>
  journeySteps(l, land).map((s) => `${s.key}:${s.status}`);

describe('nine-stage journey mapping', () => {
  it('starts at locating the land, with requirements available and the rest waiting', () => {
    expect(view(lifecycle([]))).toEqual([
      'create:completed',
      'locate:current',
      'boundary:blocked',
      'confirm:blocked',
      'needs:available',
      'generate:blocked',
      'design:blocked',
      'reports:blocked',
      'architect:optional',
    ]);
  });

  it('uses land facts for location and an unconfirmed boundary', () => {
    expect(view(lifecycle([]), { hasLocation: true, hasBoundary: false }).slice(1, 4)).toEqual([
      'locate:completed',
      'boundary:current',
      'confirm:blocked',
    ]);
    expect(view(lifecycle([]), { hasLocation: true, hasBoundary: true }).slice(1, 4)).toEqual([
      'locate:completed',
      'boundary:completed',
      'confirm:current',
    ]);
    // A boundary without a location: location stays the current step, the boundary counts.
    expect(view(lifecycle([]), { hasLocation: false, hasBoundary: true }).slice(1, 3)).toEqual([
      'locate:current',
      'boundary:completed',
    ]);
  });

  it('keeps a missing location open but not blocking once the land is confirmed', () => {
    expect(
      view(lifecycle(['LAND_CONFIRMED']), { hasLocation: false, hasBoundary: true }).slice(1, 5),
    ).toEqual(['locate:available', 'boundary:completed', 'confirm:completed', 'needs:current']);
  });

  it('without land facts treats a confirmed land as located and bounded', () => {
    expect(view(lifecycle(['LAND_CONFIRMED'])).slice(1, 5)).toEqual([
      'locate:completed',
      'boundary:completed',
      'confirm:completed',
      'needs:current',
    ]);
  });

  it('needs selection and confirmation before the design stage is done', () => {
    const steps = view(
      lifecycle(['LAND_CONFIRMED', 'REQUIREMENTS_COMPLETED', 'PLAN_GENERATED', 'PLAN_SELECTED']),
    );
    expect(steps.slice(5, 7)).toEqual(['generate:completed', 'design:current']);
  });

  it('shows what the backend reports, while the current step stays the first unfinished one', () => {
    const steps = view(lifecycle(['REPORT_READY']));
    expect(steps[7]).toBe('reports:completed');
    expect(steps[1]).toBe('locate:current');
  });

  it('is complete with every required milestone; the architect stage stays optional', () => {
    const steps = journeySteps(lifecycle(ALL));
    expect(steps.filter((s) => s.key !== 'architect').every((s) => s.done)).toBe(true);
    expect(steps.find((s) => s.key === 'architect')?.status).toBe('optional');
    expect(steps.some((s) => s.current)).toBe(false);
  });
});

describe('recommended next action', () => {
  it('follows the backend next-action code first (develop and older names)', () => {
    expect(recommendedAction(lifecycle([], ['START_GENERATION']))?.segment).toBe('generation');
    expect(recommendedAction(lifecycle([], ['GENERATE_REPORT']))?.segment).toBe('reports');
    expect(nextActionFor('REQUEST_ARCHITECT_REVIEW_OPTIONAL')?.segment).toBe('review');
    expect(nextActionFor('CONFIRM_LAND')?.cta).toBe('Open land workspace');
  });

  it('falls back to the first unfinished step when the codes are unknown or absent', () => {
    expect(recommendedAction(lifecycle(['LAND_CONFIRMED'], ['SOMETHING_NEW']))?.segment).toBe(
      'requirements',
    );
  });

  it('guides to locating, then the boundary, before the backend land action', () => {
    const l = lifecycle([], ['CONFIRM_LAND']);
    expect(recommendedAction(l, { hasLocation: false, hasBoundary: false })?.cta).toBe(
      'Locate your land',
    );
    expect(recommendedAction(l, { hasLocation: true, hasBoundary: false })?.cta).toBe(
      'Define your boundary',
    );
    expect(recommendedAction(l, { hasLocation: true, hasBoundary: true })?.cta).toBe(
      'Open land workspace',
    );
  });

  it('returns nothing when the journey is complete and no action is given', () => {
    expect(recommendedAction(lifecycle([...ALL, 'ARCHITECT_REVIEW_REQUESTED']))).toBeNull();
  });
});

describe('friendly labels', () => {
  it('translates stage codes and keeps unknown codes readable', () => {
    expect(friendlyCode('DRAFT')).toBe('Getting started');
    expect(friendlyCode('PLAN_GENERATED')).toBe('Design options ready');
    expect(friendlyCode('ARCHITECT_REVIEW_REQUESTED')).toBe('Architect review requested');
    expect(friendlyCode('SOME_FUTURE_STAGE')).toBe('Some future stage');
  });

  it('labels project types and statuses', () => {
    expect(projectTypeLabel('NewBuild')).toBe('New home');
    expect(projectTypeLabel(null)).toBe('Home planning');
    expect(friendlyStatus('Archived')).toBe('Archived');
    expect(friendlyStatus('Created')).toBe('Draft');
    expect(friendlyStatus('Active')).toBe('In progress');
  });
});
