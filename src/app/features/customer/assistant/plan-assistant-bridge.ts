import { Injectable, Signal, signal } from '@angular/core';
import { EditCandidate, ProjectPlan } from '../customer-api';
import { PlanSelection } from '../plans/plan-canvas';

/** What the open Design Studio offers the BuildMind AI panel: its plan, and where previews go. */
export interface PlanAssistantHost {
  readonly projectId: Signal<string>;
  readonly plan: Signal<ProjectPlan | null>;
  readonly selection: Signal<PlanSelection | null>;
  /** Shows (or closes) a planner-validated preview beside the saved plan. */
  candidate(candidate: EditCandidate | null): void;
  level(level: number): void;
  /** A change was saved as a new revision. */
  applied(): void;
}

/** Connects the one floating BuildMind AI panel to the Design Studio that is on screen, if any. */
@Injectable({ providedIn: 'root' })
export class PlanAssistantBridge {
  readonly host = signal<PlanAssistantHost | null>(null);
}
