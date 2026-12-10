import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { AccessService } from '../../core/auth/access.service';
import { moduleGuard } from '../../core/auth/auth.guards';
import { MONITORING_MODULE } from './staff.contracts';

/** A monitoring kind needs the module that owns it; unknown kinds are not a real page. */
const monitoringGuard: CanActivateFn = (route) => {
  const module = MONITORING_MODULE[route.paramMap.get('kind') ?? ''];
  return module && inject(AccessService).canView(module)
    ? true
    : inject(Router).createUrlTree(['/forbidden']);
};

/** Staff portal routes. The parent route needs the STAFF role; module pages also need their module. */
export const STAFF_ROUTES: Routes = [
  {
    path: '',
    title: 'Staff dashboard',
    loadComponent: () => import('./staff-dashboard-page').then((m) => m.StaffDashboardPage),
  },
  {
    path: 'tasks',
    title: 'Tasks',
    loadComponent: () => import('./staff-tasks-page').then((m) => m.StaffTasksPage),
  },
  {
    path: 'tasks/:taskId',
    title: 'Task',
    loadComponent: () => import('./staff-task-detail-page').then((m) => m.StaffTaskDetailPage),
  },
  {
    path: 'proposals',
    title: 'Proposals',
    loadComponent: () => import('./staff-proposals-page').then((m) => m.StaffProposalsPage),
  },
  {
    path: 'monitoring/:kind',
    title: 'Monitoring',
    canActivate: [monitoringGuard],
    loadComponent: () => import('./staff-reference-pages').then((m) => m.StaffMonitoringPage),
  },
  {
    path: 'policies',
    title: 'Policies',
    canActivate: [moduleGuard('SYSTEM_POLICIES')],
    loadComponent: () => import('./staff-reference-pages').then((m) => m.StaffPoliciesPage),
  },
  {
    path: 'regulatory-constraints',
    title: 'Regulatory constraints',
    canActivate: [moduleGuard('REGULATORY_CONSTRAINTS')],
    loadComponent: () => import('./staff-reference-pages').then((m) => m.StaffConstraintsPage),
  },
  {
    path: 'rule-candidates',
    title: 'Rule candidates',
    canActivate: [moduleGuard('REGULATORY_CONSTRAINTS')],
    loadComponent: () => import('./staff-reference-pages').then((m) => m.StaffCandidatesPage),
  },
  {
    path: 'projects/:id',
    title: 'Project detail',
    canActivate: [moduleGuard('PROJECTS')],
    loadComponent: () =>
      import('./staff-project-detail-page').then((m) => m.StaffProjectDetailPage),
  },
  {
    path: 'profile',
    title: 'Profile and security',
    loadComponent: () => import('../customer/profile/profile-page').then((m) => m.ProfilePage),
  },
  {
    path: 'notifications',
    title: 'Notifications',
    loadComponent: () =>
      import('../customer/notifications/notifications-page').then((m) => m.NotificationsPage),
  },
  // Staff prototype route aliases keep working (module guards still apply at target).
  { path: 'dashboard', pathMatch: 'full', redirectTo: '' },
  { path: 'projects', pathMatch: 'full', redirectTo: 'monitoring/projects' },
  { path: 'review/regulations', pathMatch: 'full', redirectTo: 'regulatory-constraints' },
  { path: 'revisions', pathMatch: 'full', redirectTo: 'proposals' },
  { path: 'reports', pathMatch: 'full', redirectTo: 'monitoring/reports' },
  { path: 'settings', pathMatch: 'full', redirectTo: 'policies' },
];
