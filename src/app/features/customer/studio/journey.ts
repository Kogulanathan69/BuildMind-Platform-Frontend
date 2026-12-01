import { IconName } from '../../../shared/ui/icon/icon-paths';
import { ProjectLifecycle } from '../customer-api';

/**
 * Customer-facing planning journey. A presentation layer over the backend lifecycle
 * (develop `ProjectLifecycleReader`): the codes are never changed, only translated. A step is done
 * only when every milestone behind it is satisfied; nothing is ever shown as a percentage.
 */
export type JourneyKey = 'project' | 'land' | 'needs' | 'design' | 'review' | 'reports';

export interface JourneyStep {
  readonly key: JourneyKey;
  readonly label: string;
  readonly icon: IconName;
  /** Project route segment that does this step ('' = project overview). */
  readonly segment: string;
  readonly done: boolean;
  readonly current: boolean;
}

interface StepDef {
  readonly key: JourneyKey;
  readonly label: string;
  readonly icon: IconName;
  readonly segment: string;
  /** Any one of these milestone sets satisfied marks the step done (mock and live code names). */
  readonly milestones: readonly string[];
}

const STEPS: readonly StepDef[] = [
  { key: 'project', label: 'Project', icon: 'folder', segment: '', milestones: [] },
  { key: 'land', label: 'Land', icon: 'map-pin', segment: 'land', milestones: ['LAND_CONFIRMED'] },
  {
    key: 'needs',
    label: 'Needs',
    icon: 'grid',
    segment: 'requirements',
    milestones: ['REQUIREMENTS_COMPLETED'],
  },
  {
    key: 'design',
    label: 'Design',
    icon: 'sparkles',
    segment: 'generation',
    milestones: ['PLAN_GENERATED', 'PLAN_SELECTED'],
  },
  {
    key: 'review',
    label: 'Review',
    icon: 'shield',
    segment: 'generation',
    milestones: ['PLAN_CONFIRMED'],
  },
  {
    key: 'reports',
    label: 'Reports',
    icon: 'file-text',
    segment: 'reports',
    milestones: ['REPORT_READY'],
  },
];

/** Friendly names for backend stage and milestone codes. Unknown codes are shown as sentence case. */
const STAGE_LABELS: Readonly<Record<string, string>> = {
  DRAFT: 'Getting started',
  SURVEY_UPLOADED: 'Survey plan uploaded',
  SURVEY_REVIEWED: 'Survey reviewed',
  LAND_CONFIRMED: 'Land details confirmed',
  REQUIREMENTS_COMPLETED: 'Home requirements completed',
  GENERATION_READY: 'Ready to generate designs',
  PLAN_GENERATED: 'Design options ready',
  PLAN_SELECTED: 'Design selected',
  PLAN_CONFIRMED: 'Design confirmed',
  REPORT_READY: 'Report ready',
  ARCHITECT_REVIEW_REQUESTED: 'Architect review requested',
};

export function friendlyCode(code: string): string {
  const known = STAGE_LABELS[code];
  if (known) return known;
  const words = code.replace(/[_-]+/g, ' ').trim().toLocaleLowerCase();
  return words ? words[0]!.toLocaleUpperCase() + words.slice(1) : code;
}

/** Project status (`Created`, `Active`, `Archived`, …) as a short customer label. */
export function friendlyStatus(status: string): string {
  return status === 'Archived'
    ? 'Archived'
    : status === 'Draft' || status === 'Created'
      ? 'Draft'
      : 'In progress';
}

export function projectTypeLabel(type: string | null | undefined): string {
  switch (type) {
    case 'NewBuild':
      return 'New home';
    case 'Renovation':
      return 'Renovation';
    case 'Extension':
      return 'Extension';
    default:
      return type ? friendlyCode(type) : 'Home planning';
  }
}

/** The six-step journey. Without a lifecycle only "Project" is done (the project exists). */
export function journeySteps(lifecycle: ProjectLifecycle | null): readonly JourneyStep[] {
  const satisfied = new Set(
    (lifecycle?.milestones ?? []).filter((m) => m.satisfied).map((m) => m.code),
  );
  let currentFound = false;
  let chain = true;
  return STEPS.map((s) => {
    const done = chain && s.milestones.every((code) => satisfied.has(code));
    chain = done;
    const current = !done && !currentFound;
    if (current) currentFound = true;
    return { key: s.key, label: s.label, icon: s.icon, segment: s.segment, done, current };
  });
}

export interface NextAction {
  readonly title: string;
  readonly description: string;
  readonly cta: string;
  readonly segment: string;
}

/** Backend next-action codes (develop and the older mock names) → what the customer should do. */
const ACTIONS: Readonly<Record<string, NextAction>> = {
  UPLOAD_SURVEY: {
    title: 'Add your survey plan.',
    description: 'Upload the survey plan of your land so its measurements can be read and checked.',
    cta: 'Upload survey plan',
    segment: 'survey',
  },
  CONFIRM_LAND: {
    title: 'Let’s understand your land.',
    description: 'Mark where your land is and confirm its boundary before planning the home.',
    cta: 'Open land workspace',
    segment: 'land',
  },
  SAVE_REQUIREMENTS: {
    title: 'Tell us how you want to live.',
    description: 'Choose your rooms, spaces and priorities so the layouts fit your household.',
    cta: 'Open requirements workspace',
    segment: 'requirements',
  },
  START_GENERATION: {
    title: 'Generate your design options.',
    description: 'Your land and requirements are ready. Create layout options to compare.',
    cta: 'Open layout generation',
    segment: 'generation',
  },
  GENERATE_LAYOUTS: {
    title: 'Generate your design options.',
    description: 'Your land and requirements are ready. Create layout options to compare.',
    cta: 'Open layout generation',
    segment: 'generation',
  },
  SELECT_ALTERNATIVE: {
    title: 'Choose your favourite layout.',
    description: 'Compare the generated layouts and pick the one to refine.',
    cta: 'Compare layouts',
    segment: 'generation',
  },
  EDIT_OR_CONFIRM_PLAN: {
    title: 'Refine and confirm your design.',
    description: 'Adjust the selected layout, then confirm the revision you want reported.',
    cta: 'Open layout generation',
    segment: 'generation',
  },
  GENERATE_REPORT: {
    title: 'Create your planning report.',
    description: 'Turn the confirmed design into a report you can keep and share.',
    cta: 'Open project reports',
    segment: 'reports',
  },
  CREATE_REPORT: {
    title: 'Create your planning report.',
    description: 'Turn the confirmed design into a report you can keep and share.',
    cta: 'Open project reports',
    segment: 'reports',
  },
  REQUEST_ARCHITECT_REVIEW_OPTIONAL: {
    title: 'Ask an architect to review (optional).',
    description: 'A registered architect can review your report and give professional guidance.',
    cta: 'Open architect review',
    segment: 'review',
  },
  REQUEST_ARCHITECT_REVIEW: {
    title: 'Ask an architect to review (optional).',
    description: 'A registered architect can review your report and give professional guidance.',
    cta: 'Open architect review',
    segment: 'review',
  },
};

export function nextActionFor(code: string): NextAction | null {
  return ACTIONS[code] ?? null;
}

/**
 * The single recommended step: the backend's first known next action; without one, the first
 * unfinished journey step. Null when everything is done.
 */
export function recommendedAction(lifecycle: ProjectLifecycle | null): NextAction | null {
  for (const code of lifecycle?.nextActions ?? []) {
    const action = nextActionFor(code);
    if (action) return action;
  }
  const step = journeySteps(lifecycle).find((s) => s.current);
  if (!step) return null;
  const byStep: Record<JourneyKey, string> = {
    project: 'CONFIRM_LAND',
    land: 'CONFIRM_LAND',
    needs: 'SAVE_REQUIREMENTS',
    design: 'START_GENERATION',
    review: 'EDIT_OR_CONFIRM_PLAN',
    reports: 'GENERATE_REPORT',
  };
  return ACTIONS[byStep[step.key]] ?? null;
}
