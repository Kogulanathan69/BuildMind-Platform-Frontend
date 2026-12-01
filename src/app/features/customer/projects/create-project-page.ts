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

@Component({
  selector: 'bm-create-project-page',
  imports: [ReactiveFormsModule, RouterLink, Button, FormAlert, FormField, BmInput, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './create-project-page.html',
  styleUrl: './create-project-page.css',
})
export class CreateProjectPage {
  private readonly api = inject(CustomerApi);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly submit$ = createSubmitState();
  /** The project types the create contract accepts, as selection cards. */
  protected readonly types: readonly {
    value: string;
    label: string;
    hint: string;
    icon: IconName;
  }[] = [
    { value: 'NewBuild', label: 'New home', hint: 'Build from the ground up', icon: 'home' },
    { value: 'Renovation', label: 'Renovation', hint: 'Reimagine an existing home', icon: 'edit' },
    { value: 'Extension', label: 'Extension', hint: 'Add space to your home', icon: 'plus' },
  ];
  protected readonly form = this.fb.group({
    name: ['', [Validators.required, notBlank, Validators.maxLength(120)]],
    projectType: ['NewBuild', [Validators.required]],
    locationReference: ['', [Validators.maxLength(200)]],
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
          projectType: value.projectType,
          locationReference: value.locationReference.trim() || null,
        }),
      (project) => void this.router.navigate(['/app/projects', project.id]),
    );
  }
}
