import { ChangeDetectionStrategy, Component, ElementRef, inject, viewChild } from '@angular/core';
import { AssistantStore } from './assistant-store';

/**
 * BuildMind AI Agent: the approved trigger of the assistant, placed in each page heading. The panel,
 * conversation and guides stay in the single assistant widget of the customer shell; outside that
 * shell there is no assistant, so nothing is drawn.
 */
@Component({
  selector: 'bm-ai-agent',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ai-agent-button.html',
  styleUrl: './ai-agent-button.css',
})
export class AiAgentButton {
  protected readonly store = inject(AssistantStore, { optional: true });
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>('button');

  protected toggle(): void {
    this.store?.toggle(this.button()?.nativeElement ?? null);
  }
}
