import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AppError } from '../../../core/api/app-error';
import { SessionStore } from '../../../core/auth/session.store';
import { applyServerErrors } from '../../../shared/forms/form-errors';
import { createSubmitState } from '../../../shared/forms/submit-state';
import {
  fieldsMatch,
  notBlank,
  passwordPolicy,
  sriLankaPhone,
} from '../../../shared/forms/validators';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { FormField } from '../../../shared/ui/form-field/form-field';
import { BmInput } from '../../../shared/ui/form-field/input.directive';
import { PasswordInput } from '../../../shared/ui/password-input/password-input';
import { ErrorState } from '../../../shared/ui/states/error-state';
import {
  AccountSession,
  CustomerApi,
  CustomerProfile,
  SecurityEvent,
  SecurityStatus,
} from '../customer-api';
import { AiAgentButton } from '../assistant/ai-agent-button';

@Component({
  selector: 'bm-profile-page',
  imports: [
    AiAgentButton,
    DatePipe,
    ReactiveFormsModule,
    Button,
    FormAlert,
    FormField,
    BmInput,
    PasswordInput,
    ErrorState,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile-page.html',
  styleUrl: './profile-page.css',
})
export class ProfilePage {
  protected readonly tabs = [
    { key: 'profile', label: 'Profile' },
    { key: 'preferences', label: 'Preferences' },
    { key: 'security', label: 'Privacy & Security' },
    { key: 'sessions', label: 'Active Sessions' },
  ] as const;
  protected readonly tab = signal<'profile' | 'preferences' | 'security' | 'sessions'>('profile');
  private readonly api = inject(CustomerApi);
  private readonly session = inject(SessionStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly profile = signal<CustomerProfile | null>(null);
  protected avatarInitial(): string {
    const p = this.profile();
    const raw =
      (typeof p?.fullName === 'string' && p.fullName.trim()) ||
      (typeof p?.email === 'string' && p.email.trim()) ||
      'U';
    return raw.slice(0, 1).toUpperCase();
  }
  protected readonly security = signal<SecurityStatus | null>(null);
  protected readonly sessions = signal<readonly AccountSession[]>([]);
  protected readonly events = signal<readonly SecurityEvent[]>([]);
  protected readonly sessionsError = signal<AppError | null>(null);
  protected readonly eventsError = signal<AppError | null>(null);
  protected readonly revokingSession = signal<string | null>(null);
  protected readonly loadError = signal<AppError | null>(null);
  protected readonly profileDone = signal(false);
  protected readonly passwordDone = signal(false);
  protected readonly profileSubmit = createSubmitState();
  protected readonly passwordSubmit = createSubmitState();
  protected readonly verificationSubmit = createSubmitState();
  protected readonly verificationConfirm = createSubmitState();
  protected readonly verificationMessage = signal<string | null>(null);
  protected readonly profileForm = this.fb.group({
    fullName: ['', [Validators.required, notBlank, Validators.maxLength(100)]],
    phoneNumber: ['', [sriLankaPhone]],
  });
  protected readonly passwordForm = this.fb.group(
    {
      currentPassword: ['', [Validators.required]],
      newPassword: ['', [Validators.required, passwordPolicy()]],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: [fieldsMatch('newPassword', 'confirmPassword')] },
  );
  protected readonly verificationForm = this.fb.group({
    code: ['', [Validators.required, Validators.pattern(/^[0-9a-fA-F]{64}$/)]],
  });

  constructor() {
    effect(() => {
      const error = this.profileSubmit.error();
      if (error) applyServerErrors(this.profileForm, error);
    });
    effect(() => {
      const error = this.passwordSubmit.error();
      if (error) applyServerErrors(this.passwordForm, error);
    });
    this.load();
  }

  protected load(): void {
    this.loadError.set(null);
    this.api
      .getProfile()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (profile) => {
          this.profile.set(profile);
          this.profileForm.setValue({
            fullName: typeof profile.fullName === 'string' ? profile.fullName : '',
            phoneNumber: typeof profile.phoneNumber === 'string' ? profile.phoneNumber : '',
          });
        },
        error: (error: AppError) => this.loadError.set(error),
      });
    this.api
      .getSecurity()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (value) => this.security.set(value) });
    this.loadSessions();
    this.api
      .listSecurityEvents()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (events) => this.events.set(events),
        error: (error: AppError) => this.eventsError.set(error),
      });
  }

  private loadSessions(): void {
    this.sessionsError.set(null);
    this.api
      .listSessions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (sessions) => this.sessions.set(sessions),
        error: (error: AppError) => this.sessionsError.set(error),
      });
  }

  protected revokeSession(sessionId: string): void {
    if (this.revokingSession()) return;
    this.revokingSession.set(sessionId);
    this.api
      .revokeSession(sessionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.revokingSession.set(null);
          this.loadSessions();
        },
        error: (error: AppError) => {
          this.revokingSession.set(null);
          this.sessionsError.set(error);
        },
      });
  }

  protected requestVerification(): void {
    this.verificationMessage.set(null);
    this.verificationSubmit.run(
      () => this.api.requestEmailVerification(),
      () => {
        this.verificationMessage.set(
          'A single-use verification code was sent to your account email.',
        );
        this.security.update((value) => (value ? { ...value, verificationPending: true } : value));
      },
    );
  }

  protected confirmVerification(): void {
    this.verificationForm.markAllAsTouched();
    if (this.verificationForm.invalid) return;
    this.verificationConfirm.run(
      () => this.api.confirmEmailVerification(this.verificationForm.controls.code.value),
      () => {
        this.verificationMessage.set('Email address verified.');
        this.verificationForm.reset();
        this.security.update((value) =>
          value ? { ...value, emailVerified: true, verificationPending: false } : value,
        );
      },
    );
  }

  protected saveProfile(): void {
    this.profileForm.markAllAsTouched();
    if (this.profileForm.invalid) return;
    this.profileDone.set(false);
    const value = this.profileForm.getRawValue();
    this.profileSubmit.run(
      () => this.api.updateProfile(value.fullName.trim(), value.phoneNumber.trim() || null),
      (profile) => {
        this.profile.set(profile);
        const current = this.session.user();
        if (current) this.session.set({ ...current, displayName: profile.fullName as string });
        this.profileDone.set(true);
      },
    );
  }

  protected changePassword(): void {
    this.passwordForm.markAllAsTouched();
    if (this.passwordForm.invalid) return;
    this.passwordDone.set(false);
    const value = this.passwordForm.getRawValue();
    this.passwordSubmit.run(
      () => this.api.changePassword(value.currentPassword, value.newPassword),
      () => {
        this.passwordForm.reset();
        this.passwordDone.set(true);
      },
    );
  }
}
