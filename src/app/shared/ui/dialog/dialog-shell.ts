import { ChangeDetectionStrategy, Component, input } from '@angular/core';

let nextId = 0;

/**
 * Standard dialog frame used inside CDK dialogs: title, body and an actions row.
 * CDK Dialog provides the focus trap, Escape to close, aria-modal and focus restore.
 * Pass `[titleId]` to the dialog config's ariaLabelledBy.
 */
@Component({
  selector: 'bm-dialog-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block w-[min(92vw,32rem)] rounded-xl border border-border bg-surface p-6 shadow-card',
  },
  templateUrl: './dialog-shell.html',
  styleUrl: './dialog-shell.css',
})
export class DialogShell {
  readonly heading = input.required<string>();
  readonly titleId = input(`bm-dialog-title-${nextId++}`);
}
