import { BadgeTone } from '../../shared/ui/badge/badge';

export type TaskStatus = 'OPEN' | 'IN_PROGRESS' | 'ESCALATED' | 'DONE' | 'CANCELLED';

export const TASK_STATUSES: readonly TaskStatus[] = [
  'OPEN',
  'IN_PROGRESS',
  'ESCALATED',
  'DONE',
  'CANCELLED',
];

export const TASK_LABELS: Readonly<Record<TaskStatus, string>> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  ESCALATED: 'Escalated',
  DONE: 'Done',
  CANCELLED: 'Cancelled',
};

const TONES: Readonly<Record<TaskStatus, BadgeTone>> = {
  OPEN: 'info',
  IN_PROGRESS: 'accent',
  ESCALATED: 'warning',
  DONE: 'success',
  CANCELLED: 'neutral',
};

/** Allowed moves (develop `TaskStatuses.CanMove`). DONE and CANCELLED are terminal. */
const NEXT: Readonly<Record<TaskStatus, readonly TaskStatus[]>> = {
  OPEN: ['IN_PROGRESS', 'ESCALATED', 'DONE', 'CANCELLED'],
  IN_PROGRESS: ['ESCALATED', 'DONE', 'CANCELLED'],
  ESCALATED: ['IN_PROGRESS', 'DONE', 'CANCELLED'],
  DONE: [],
  CANCELLED: [],
};

const isStatus = (s: string): s is TaskStatus => (TASK_STATUSES as readonly string[]).includes(s);

export const nextStatuses = (status: string): readonly TaskStatus[] =>
  isStatus(status) ? NEXT[status] : [];

export const taskLabel = (status: string): string =>
  isStatus(status) ? TASK_LABELS[status] : status;

export const taskTone = (status: string): BadgeTone =>
  isStatus(status) ? TONES[status] : 'neutral';
