import {
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { passwordStrength } from '../../forms/validators';
import { FORM_FIELD } from '../form-field/form-field';
import { INPUT_CLASSES } from '../form-field/input.directive';
import { Icon } from '../icon/icon';

const STRENGTH_LABEL = ['', 'Weak', 'Fair', 'Good', 'Strong'] as const;

/** Password field with show/hide toggle and an optional strength hint. Works with reactive forms. */
@Component({
  selector: 'bm-password-input',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => PasswordInput), multi: true },
  ],
  host: { class: 'block' },
  templateUrl: './password-input.html',
  styleUrl: './password-input.css',
})
export class PasswordInput implements ControlValueAccessor {
  readonly autocomplete = input<'current-password' | 'new-password'>('current-password');
  readonly showStrength = input(false);

  protected readonly field = inject(FORM_FIELD, { optional: true });
  protected readonly visible = signal(false);
  protected readonly value = signal('');
  protected readonly disabled = signal(false);
  protected readonly strengthId = `bm-pw-strength-${Math.random().toString(36).slice(2, 8)}`;

  protected readonly strength = computed(() => passwordStrength(this.value()));
  protected readonly strengthLabel = computed(() => STRENGTH_LABEL[this.strength()]);
  protected readonly strengthTone = computed(() =>
    this.strength() <= 1 ? 'bg-danger' : this.strength() === 2 ? 'bg-warning' : 'bg-success',
  );
  protected readonly describedBy = computed(() => {
    const ids = [
      this.field?.describedBy() ?? '',
      this.showStrength() && this.value() ? this.strengthId : '',
    ].filter(Boolean);
    return ids.length ? ids.join(' ') : null;
  });
  protected readonly inputClasses = computed(
    () =>
      `${INPUT_CLASSES} pr-12 ${this.field?.invalid() ? 'border-danger' : 'border-border-strong'}`,
  );

  private onChange: (v: string) => void = () => undefined;
  protected onTouched: () => void = () => undefined;

  writeValue(value: string | null): void {
    this.value.set(value ?? '');
  }
  registerOnChange(fn: (v: string) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  protected onInput(value: string): void {
    this.value.set(value);
    this.onChange(value);
  }
}
