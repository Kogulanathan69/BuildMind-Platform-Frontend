import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { notBlank } from '../../../shared/forms/validators';
import { createSubmitState } from '../../../shared/forms/submit-state';
import { applyServerErrors } from '../../../shared/forms/form-errors';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { FormField } from '../../../shared/ui/form-field/form-field';
import { BmInput } from '../../../shared/ui/form-field/input.directive';
import { Icon } from '../../../shared/ui/icon/icon';
import { IconName } from '../../../shared/ui/icon/icon-paths';
import { CustomerApi } from '../customer-api';
import { AiAgentButton } from '../assistant/ai-agent-button';

/** The only project type customers can create today (develop `ProjectType.NewBuild`). */
export const NEW_HOME_PROJECT_TYPE = 'NewBuild';

@Component({
  selector: 'bm-create-project-page',
  imports: [
    AiAgentButton,
    ReactiveFormsModule,
    RouterLink,
    Button,
    FormAlert,
    FormField,
    BmInput,
    Icon,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './create-project-page.html',
  styleUrl: './create-project-page.css',
})
export class CreateProjectPage {
  private readonly api = inject(CustomerApi);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly submit$ = createSubmitState();
  /**
   * BuildMind plans new homes only. The create contract still takes `projectType`; the page always
   * sends `NewBuild`. Projects created earlier with other types stay readable everywhere else.
   */
  protected readonly projectType = NEW_HOME_PROJECT_TYPE;
  protected readonly journey: readonly { title: string; detail: string; icon: IconName }[] = [
    {
      title: 'Locate and define your land',
      detail: 'Map pin, then survey plan, measurements or map outline',
      icon: 'map-pin',
    },
    {
      title: 'Tell us how you live',
      detail: 'Floors, bedrooms, bathrooms and extra spaces',
      icon: 'grid',
    },
    {
      title: 'Generate and refine designs',
      detail: 'Compare AI floor plan options and adjust your favourite',
      icon: 'sparkles',
    },
    {
      title: 'Reports and optional architect review',
      detail: 'Regulation evidence and a report you can keep',
      icon: 'file-text',
    },
  ];
  protected readonly form = this.fb.group({
    name: ['', [Validators.required, notBlank, Validators.maxLength(120)]],
    locationReference: ['', [Validators.maxLength(240)]],
  });

  constructor() {
    effect(() => {
      const error = this.submit$.error();
      if (error) applyServerErrors(this.form, error);
    });
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    this.submit$.run(
      () =>
        this.api.createProject({
          name: value.name.trim(),
          projectType: NEW_HOME_PROJECT_TYPE,
          // A helpful reference is optional; the authoritative pin/boundary is still chosen next.
          locationReference: value.locationReference.trim() || null,
        }),
      (project) => void this.router.navigate(['/app/projects', project.id, 'land']),
    );
  }
}
