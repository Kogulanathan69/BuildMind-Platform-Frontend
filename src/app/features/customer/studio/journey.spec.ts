import { describe, expect, it } from 'vitest';
import { ProjectLifecycle } from '../customer-api';
import {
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
  ].map((code) => ({
    code,
    required: code !== 'SURVEY_UPLOADED',
    satisfied: satisfied.includes(code),
  })),
  nextActions,
  stale: { staleGenerationJobs: 0, stalePlans: 0, staleReports: 0, supersededConfirmations: 0 },
});

const view = (l: ProjectLifecycle | null) =>
  journeySteps(l).map((s) => `${s.key}:${s.done ? 'done' : s.current ? 'current' : 'todo'}`);

describe('journey mapping', () => {
  it('marks only the project as done when nothing else is satisfied, and land as current', () => {
    expect(view(lifecycle([]))).toEqual([
      'project:done',
      'land:current',
      'needs:todo',
      'design:todo',
      'review:todo',
      'reports:todo',
    ]);
    expect(view(null)[1]).toBe('land:current');
  });

  it('needs both generated and selected before design is done', () => {
    const steps = view(lifecycle(['LAND_CONFIRMED', 'REQUIREMENTS_COMPLETED', 'PLAN_GENERATED']));
    expect(steps.slice(1, 4)).toEqual(['land:done', 'needs:done', 'design:current']);
  });

  it('never marks a later step done while an earlier required one is missing', () => {
    expect(view(lifecycle(['REQUIREMENTS_COMPLETED', 'REPORT_READY'])).slice(1)).toEqual([
      'land:current',
      'needs:todo',
      'design:todo',
      'review:todo',
      'reports:todo',
    ]);
  });

  it('is complete only when every required milestone is satisfied', () => {
    const all = journeySteps(
      lifecycle([
        'LAND_CONFIRMED',
        'REQUIREMENTS_COMPLETED',
        'PLAN_GENERATED',
        'PLAN_SELECTED',
        'PLAN_CONFIRMED',
        'REPORT_READY',
      ]),
    );
    expect(all.every((s) => s.done)).toBe(true);
    expect(all.some((s) => s.current)).toBe(false);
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

  it('returns nothing when the journey is complete and no action is given', () => {
    expect(
      recommendedAction(
        lifecycle([
          'LAND_CONFIRMED',
          'REQUIREMENTS_COMPLETED',
          'PLAN_GENERATED',
          'PLAN_SELECTED',
          'PLAN_CONFIRMED',
          'REPORT_READY',
        ]),
      ),
    ).toBeNull();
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
