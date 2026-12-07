import { Injectable, inject } from '@angular/core';
import { SessionStore } from '../../../core/auth/session.store';
import { StagedLocation } from './land-location-section';

/**
 * Pins chosen but not yet stored by the server, so moving between Land, Survey and the extraction never loses
 * them. Held in memory only and keyed by the signed-in customer, so one customer never sees another's pin.
 */
@Injectable({ providedIn: 'root' })
export class ProjectPinDrafts {
  private readonly session = inject(SessionStore);
  private readonly drafts = new Map<string, StagedLocation>();

  get(projectId: string): StagedLocation | null {
    return this.drafts.get(this.key(projectId)) ?? null;
  }

  keep(projectId: string, location: StagedLocation): void {
    this.drafts.set(this.key(projectId), location);
  }

  forget(projectId: string): void {
    this.drafts.delete(this.key(projectId));
  }

  private key(projectId: string): string {
    return `${this.session.user()?.id ?? ''}:${projectId}`;
  }
}
