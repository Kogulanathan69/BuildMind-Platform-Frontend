import { IconName } from '../../../shared/ui/icon/icon-paths';
import { ProjectLifecycle } from '../customer-api';

/**
 * Customer-facing planning journey. A presentation layer over the backend lifecycle
 * (develop `ProjectLifecycleReader`): the codes are never changed, only translated. A step is done
 * only when every milestone behind it is satisfied; nothing is ever shown as a percentage.
 */
export type JourneyKey =
  | 'create'
  | 'locate'
  | 'boundary'
  | 'confirm'
  | 'needs'
  | 'generate'
  | 'design'
  | 'reports'
  | 'architect';

/**
 * completed: done · current: the next required step · available: can be done now, out of order ·
 * blocked: waits for an earlier required step · optional: never required.
 */
export type JourneyStatus = 'completed' | 'current' | 'available' | 'blocked' | 'optional';

export interface JourneyStep {
  readonly key: JourneyKey;
  /** Short label for the stepper. */
  readonly label: string;
  /** The stage name in full. */
  readonly title: string;
  readonly icon: IconName;
  /** Project route segment that does this step ('' = project overview). */
  readonly segment: string;
  readonly status: JourneyStatus;
  readonly done: boolean;
  readonly current: boolean;
}

/** What the land page knows that the lifecycle does not (location and an unconfirmed boundary). */
export interface LandFacts {
  readonly hasBoundary: boolean;
  readonly hasLocation: boolean;
}

interface StepDef {
  readonly key: JourneyKey;
  readonly label: string;
  readonly title: string;
  readonly icon: IconName;
  readonly segment: string;
  readonly optional?: boolean;
  /** Steps the backend lets the customer do before earlier ones are finished. */
  readonly anyOrder?: boolean;
  /** Every milestone must be satisfied (develop `ProjectLifecycleReader` codes). */
  readonly milestones: readonly string[];
}

const STEPS: readonly StepDef[] = [
  {
    key: 'create',
    label: 'Project',
    title: 'Create new home project',
    icon: 'folder',
    segment: '',
    milestones: [],
  },
  {
    key: 'locate',
    label: 'Locate',
    title: 'Locate your land',
    icon: 'map-pin',
    segment: 'land',
    milestones: [],
  },
  {
    key: 'boundary',
    label: 'Boundary',
    title: 'Define your land boundary',
    icon: 'ruler',
    segment: 'land',
    milestones: [],
  },
  {
    key: 'confirm',
    label: 'Confirm',
    title: 'Review and confirm land',
    icon: 'check-circle',
    segment: 'land',
    milestones: ['LAND_CONFIRMED'],
  },
  {
    key: 'needs',
    label: 'Needs',
    title: 'Define home requirements',
    icon: 'grid',
    segment: 'requirements',
    anyOrder: true,
    milestones: ['REQUIREMENTS_COMPLETED'],
  },
  {
    key: 'generate',
    label: 'Generate',
    title: 'Generate AI floor plans',
    icon: 'sparkles',
    segment: 'generation',
    milestones: ['PLAN_GENERATED'],
  },
  {
    key: 'design',
    label: 'Design',
    title: 'Compare, select and customise',
    icon: 'layers',
    segment: 'generation',
    milestones: ['PLAN_SELECTED', 'PLAN_CONFIRMED'],
  },
  {
    key: 'reports',
    label: 'Reports',
    title: 'Regulation evidence and reports',
    icon: 'file-text',
    segment: 'reports',
    milestones: ['REPORT_READY'],
  },
  {
    key: 'architect',
    label: 'Architect',
    title: 'Professional architect review',
    icon: 'users',
    segment: 'review',
    optional: true,
    milestones: ['ARCHITECT_REVIEW_REQUESTED'],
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

/**
 * The nine-stage journey. Land location and an unconfirmed boundary are not lifecycle milestones, so
 * they come from `land` when the caller has loaded it; without it they count as done once the land
 * is confirmed (a confirmed land needs a boundary). Nothing is shown as a percentage.
 */
export function journeySteps(
  lifecycle: ProjectLifecycle | null,
  land: LandFacts | null = null,
): readonly JourneyStep[] {
  const satisfied = new Set(
    (lifecycle?.milestones ?? []).filter((m) => m.satisfied).map((m) => m.code),
  );
  const landConfirmed = satisfied.has('LAND_CONFIRMED');
  const isDone = (s: StepDef): boolean => {
    if (s.key === 'create') return true;
    if (s.key === 'locate') return land ? land.hasLocation : landConfirmed;
    if (s.key === 'boundary') return land ? land.hasBoundary || landConfirmed : landConfirmed;
    return s.milestones.every((code) => satisfied.has(code));
  };
  let currentFound = false;
  return STEPS.map((s) => {
    const done = isDone(s);
    let status: JourneyStatus;
    if (done) status = 'completed';
    else if (s.optional) status = 'optional';
    // The backend does not need a location to confirm land; once confirmed, adding it is open.
    else if (s.key === 'locate' && landConfirmed) status = 'available';
    else if (!currentFound) {
      status = 'current';
      currentFound = true;
    } else status = s.anyOrder ? 'available' : 'blocked';
    return {
      key: s.key,
      label: s.label,
      title: s.title,
      icon: s.icon,
      segment: s.segment,
      status,
      done,
      current: status === 'current',
    };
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
  // Page guidance for the first land tasks; these keys are never sent to or read from the backend.
  LOCATE_LAND: {
    title: 'Let’s find your land.',
    description: 'Search the map for your area and place a pin on your property.',
    cta: 'Locate your land',
    segment: 'land',
  },
  DEFINE_BOUNDARY: {
    title: 'Give us the shape of your land.',
    description: 'Upload your survey plan, enter measurements or draw the boundary on the map.',
    cta: 'Define your boundary',
    segment: 'land',
  },
  UPLOAD_SURVEY: {
    title: 'Add your survey plan.',
    description: 'Upload the survey plan of your land so its measurements can be read and checked.',
    cta: 'Upload survey plan',
    segment: 'survey',
  },
  CONFIRM_LAND: {
    title: 'Let’s understand your land.',
    description: 'Locate your land, define its boundary and confirm it before planning the home.',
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
export function recommendedAction(
  lifecycle: ProjectLifecycle | null,
  land: LandFacts | null = null,
): NextAction | null {
  const step = journeySteps(lifecycle, land).find((s) => s.current);
  // Before the land is confirmed, the land page knows the finer next step (locate, then boundary).
  if (step && (step.key === 'locate' || step.key === 'boundary') && land) {
    return ACTIONS[step.key === 'locate' ? 'LOCATE_LAND' : 'DEFINE_BOUNDARY'] ?? null;
  }
  for (const code of lifecycle?.nextActions ?? []) {
    const action = nextActionFor(code);
    if (action) return action;
  }
  if (!step) return null;
  const byStep: Record<JourneyKey, string> = {
    create: 'LOCATE_LAND',
    locate: 'LOCATE_LAND',
    boundary: 'DEFINE_BOUNDARY',
    confirm: 'CONFIRM_LAND',
    needs: 'SAVE_REQUIREMENTS',
    generate: 'START_GENERATION',
    design: 'EDIT_OR_CONFIRM_PLAN',
    reports: 'GENERATE_REPORT',
    architect: 'REQUEST_ARCHITECT_REVIEW_OPTIONAL',
  };
  return ACTIONS[byStep[step.key]] ?? null;
}

/** The six studio stages shown in the project sidebar, derived from the same milestones. */
export interface StudioStage {
  readonly number: string;
  readonly label: string;
  readonly segment: string;
  readonly done: boolean;
  readonly current: boolean;
}

const STUDIO_STAGES: readonly { label: string; segment: string; milestone: string | null }[] = [
  { label: 'Overview', segment: '', milestone: null },
  { label: 'Land', segment: 'land', milestone: 'LAND_CONFIRMED' },
  { label: 'Needs', segment: 'requirements', milestone: 'REQUIREMENTS_COMPLETED' },
  { label: 'Layouts', segment: 'generation', milestone: 'PLAN_GENERATED' },
  { label: 'Studio', segment: 'generation', milestone: 'PLAN_CONFIRMED' },
  { label: 'Reports', segment: 'reports', milestone: 'REPORT_READY' },
];

export function studioStages(lifecycle: ProjectLifecycle | null): {
  readonly stages: readonly StudioStage[];
  /** The first unfinished stage, or the last one when all are done. */
  readonly stage: number;
} {
  const satisfied = new Set(
    (lifecycle?.milestones ?? []).filter((m) => m.satisfied).map((m) => m.code),
  );
  const done = STUDIO_STAGES.map((s) => s.milestone === null || satisfied.has(s.milestone));
  const open = done.indexOf(false);
  return {
    stages: STUDIO_STAGES.map((s, i) => ({
      number: `0${i + 1}`,
      label: s.label,
      segment: s.segment,
      done: done[i]!,
      current: i === open,
    })),
    stage: open < 0 ? STUDIO_STAGES.length : open + 1,
  };
}
