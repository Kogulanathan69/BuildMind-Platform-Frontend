import { Routes } from '@angular/router';
import { authGuard, guestGuard } from '../../core/auth/auth.guards';

/** Authentication pages inside the auth layout. Owner: F — Foundation. */
export const AUTH_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'sign-in' },
  {
    path: 'sign-in',
    title: 'Sign in',
    canMatch: [guestGuard],
    loadComponent: () => import('./sign-in').then((m) => m.SignIn),
  },
  {
    path: 'register',
    title: 'Create account',
    canMatch: [guestGuard],
    loadComponent: () => import('./register').then((m) => m.Register),
  },
  {
    path: 'change-password',
    title: 'Choose a new password',
    canMatch: [authGuard],
    loadComponent: () => import('./change-password').then((m) => m.ChangePassword),
  },
  {
    path: 'verify',
    title: 'Verify email',
    loadComponent: () => import('./verify-email').then((m) => m.VerifyEmail),
  },
  {
    path: 'verify-code',
    title: 'Verify your email',
    loadComponent: () => import('./verify-code').then((m) => m.VerifyCode),
  },
  {
    path: 'forgot-password',
    title: 'Reset password',
    loadComponent: () => import('./forgot-password').then((m) => m.ForgotPassword),
  },
  {
    path: 'reset-password',
    title: 'Choose a new password',
    loadComponent: () => import('./reset-password').then((m) => m.ResetPassword),
  },
];
