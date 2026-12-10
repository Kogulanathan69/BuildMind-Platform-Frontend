import { Routes } from '@angular/router';
import { authGuard, guestGuard } from '../../core/auth/auth.guards';
import { AuthHero } from '../../layouts/auth-layout/auth-layout';

const hero = (title: string, accent: string, lead: string): { authHero: AuthHero } => ({
  authHero: { title, accent, lead },
});

/** Authentication pages inside the auth layout. Owner: F — Foundation. */
export const AUTH_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'sign-in' },
  {
    path: 'sign-in',
    data: hero(
      'Welcome',
      'Back.',
      'Sign in to continue your home planning journey with BuildMind.',
    ),
    title: 'Sign in',
    canMatch: [guestGuard],
    loadComponent: () => import('./sign-in').then((m) => m.SignIn),
  },
  {
    path: 'register',
    data: hero(
      'Start Your',
      'Home.',
      'Create your account and plan your home on your own land, step by step.',
    ),
    title: 'Create account',
    canMatch: [guestGuard],
    loadComponent: () => import('./register').then((m) => m.Register),
  },
  {
    path: 'change-password',
    data: hero('Keep It', 'Secure.', 'Your account needs a new password before you continue.'),
    title: 'Choose a new password',
    canMatch: [authGuard],
    loadComponent: () => import('./change-password').then((m) => m.ChangePassword),
  },
  {
    path: 'verify',
    data: hero('Almost', 'There.', 'Confirm your email to activate your BuildMind account.'),
    title: 'Verify email',
    loadComponent: () => import('./verify-email').then((m) => m.VerifyEmail),
  },
  {
    path: 'verify-code',
    data: hero('Almost', 'There.', 'Confirm your email to activate your BuildMind account.'),
    title: 'Verify your email',
    loadComponent: () => import('./verify-code').then((m) => m.VerifyCode),
  },
  {
    path: 'forgot-password',
    data: hero('Forgot Your', 'Password?', 'We will email you a secure link to choose a new one.'),
    title: 'Reset password',
    loadComponent: () => import('./forgot-password').then((m) => m.ForgotPassword),
  },
  {
    path: 'reset-password',
    data: hero('A Fresh', 'Start.', 'Choose a new password to get back to your plans.'),
    title: 'Choose a new password',
    loadComponent: () => import('./reset-password').then((m) => m.ResetPassword),
  },
];
