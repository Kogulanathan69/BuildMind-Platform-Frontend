import { Routes } from '@angular/router';

const page = () => import('./admin-page').then((m) => m.AdminPage);
const accounts = () => import('./accounts-page').then((m) => m.AdminAccountsPage);

/** Admin portal routes. Every page needs the ADMIN role (`roleGuard('ADMIN')` on the parent). */
export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    title: 'Admin dashboard',
    loadComponent: () => import('./dashboard-page').then((m) => m.AdminDashboardPage),
  },
  { path: 'accounts', title: 'Accounts', loadComponent: accounts, data: { customersOnly: false } },
  {
    path: 'accounts/:userId',
    title: 'Account',
    loadComponent: () => import('./account-detail-page').then((m) => m.AdminAccountDetailPage),
  },
  { path: 'customers', title: 'Customers', loadComponent: accounts, data: { customersOnly: true } },
  {
    path: 'staff',
    title: 'Staff',
    loadComponent: () => import('./staff-page').then((m) => m.AdminStaffPage),
  },
  {
    path: 'proposals',
    title: 'Proposals',
    loadComponent: () => import('./proposals-page').then((m) => m.AdminProposalsPage),
  },
  {
    path: 'tasks',
    title: 'Tasks',
    loadComponent: () => import('./tasks-page').then((m) => m.AdminTasksPage),
  },
  {
    path: 'tasks/:taskId',
    title: 'Task',
    loadComponent: () => import('./task-detail-page').then((m) => m.AdminTaskDetailPage),
  },
  {
    path: 'policies',
    title: 'Policies',
    loadComponent: () => import('./policies-page').then((m) => m.AdminPoliciesPage),
  },
  {
    path: 'catalogue',
    title: 'Requirement catalogue',
    loadComponent: () => import('./catalogue-page').then((m) => m.AdminCataloguePage),
  },
  {
    path: 'architects',
    title: 'Architects',
    loadComponent: () => import('./architects-page').then((m) => m.AdminArchitectsPage),
  },
  {
    path: 'regulations',
    title: 'Regulations review',
    loadComponent: () => import('./regulations-page').then((m) => m.AdminRegulationsPage),
  },
  {
    path: 'regulations/rules-v3',
    title: 'Rule versions (V3)',
    loadComponent: () => import('./rules-v3-page').then((m) => m.AdminRulesV3Page),
  },
  {
    path: 'regulations/extractions/:jobId',
    title: 'Extraction job',
    loadComponent: () => import('./regulation-job-page').then((m) => m.AdminRegulationJobPage),
  },
  {
    path: 'regulations/candidates',
    title: 'Rule candidates',
    loadComponent: () =>
      import('./regulation-candidates-page').then((m) => m.AdminRegulationCandidatesPage),
  },
  {
    path: 'regulations/candidates/:candidateId',
    title: 'Rule candidate',
    loadComponent: () =>
      import('./regulation-candidate-page').then((m) => m.AdminRegulationCandidatePage),
  },
  { path: 'audit', title: 'Audit log', loadComponent: page, data: { section: 'audit' } },
  {
    path: 'monitoring/:kind',
    title: 'Monitoring',
    loadComponent: page,
    data: { section: 'monitoring' },
  },
  {
    path: 'roles',
    title: 'Roles and permissions',
    loadComponent: () => import('./roles-page').then((m) => m.AdminRolesPage),
  },
  {
    path: 'system-health',
    title: 'System health',
    loadComponent: () => import('./system-health-page').then((m) => m.AdminSystemHealthPage),
  },
  {
    path: 'ai-monitoring',
    title: 'AI and RAG monitoring',
    loadComponent: () => import('./ai-monitoring-page').then((m) => m.AdminAiMonitoringPage),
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
  // Earlier URLs and Admin prototype route aliases keep working.
  { path: 'dashboard', pathMatch: 'full', redirectTo: '' },
  { path: 'users', pathMatch: 'full', redirectTo: 'accounts' },
  { path: 'system', pathMatch: 'full', redirectTo: 'system-health' },
  { path: 'audit-logs', pathMatch: 'full', redirectTo: 'audit' },
  { path: 'settings', pathMatch: 'full', redirectTo: 'policies' },
  { path: 'rule-approvals', pathMatch: 'full', redirectTo: 'regulations/rules-v3' },
  { path: 'projects', pathMatch: 'full', redirectTo: 'monitoring/projects' },
  { path: 'surveys', pathMatch: 'full', redirectTo: 'monitoring/surveys' },
  { path: 'jobs', pathMatch: 'full', redirectTo: 'monitoring/generation-jobs' },
  { path: 'exports', pathMatch: 'full', redirectTo: 'monitoring/reports' },
  { path: 'reports', pathMatch: 'full', redirectTo: 'monitoring/reports' },
];
