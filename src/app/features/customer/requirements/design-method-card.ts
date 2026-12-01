import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { CustomerApi, RequirementsCatalogue, RequirementsSnapshot } from '../customer-api';
import { methodWording } from './design-method';

/**
 * Chooses how the layout is made (AI-assisted or manual). Before the first requirements revision exists
 * the choice travels with the first save. After that it is saved on its own with
 * `PUT /projects/{id}/design-method`, bound to the revision on screen.
 */
@Component({
  selector: 'bm-design-method-card',
  imports: [Button, FormAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './design-method-card.html',
  styleUrl: './design-method-card.css',
})
export class DesignMethodCard {
  readonly projectId = input.required<string>();
  readonly catalogue = input.required<RequirementsCatalogue>();
  readonly snapshot = input<RequirementsSnapshot | null>(null);
  /** The method currently chosen in the page. */
  readonly value = input<string | null>(null);

  readonly valueChange = output<string | null>();
  readonly saved = output<RequirementsSnapshot>();
  readonly reload = output<void>();

  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly saving = signal(false);
  protected readonly savedNote = signal(false);
  protected readonly failure = signal<{ heading: string; message: string; reload: boolean } | null>(
    null,
  );
  protected readonly wording = methodWording;

  protected dirty(current: RequirementsSnapshot): boolean {
    return (this.value() ?? null) !== (current.designMethod ?? null);
  }

  protected choose(method: string): void {
    this.savedNote.set(false);
    this.valueChange.emit(method);
  }

  protected save(current: RequirementsSnapshot): void {
    this.saving.set(true);
    this.savedNote.set(false);
    this.failure.set(null);
    this.api
      .saveDesignMethod(this.projectId(), {
        expectedRevisionId: current.revisionId,
        catalogueVersion: this.catalogue().version,
        designMethod: this.value(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (snapshot) => {
          this.saving.set(false);
          this.savedNote.set(true);
          this.saved.emit(snapshot);
        },
        error: (error: AppError) => {
          this.saving.set(false);
          this.failure.set(
            error.kind === 'conflict'
              ? {
                  heading: 'This changed since you opened it',
                  message: 'Reload to see the latest requirements, then choose again.',
                  reload: true,
                }
              : {
                  heading: 'The design method was not saved',
                  message: error.message,
                  reload: false,
                },
          );
        },
      });
  }
}
