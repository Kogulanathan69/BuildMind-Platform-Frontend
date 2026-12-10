import { IconName } from '../../shared/ui/icon/icon-paths';

export interface NavItem {
  readonly label: string;
  readonly link: string;
  readonly icon: IconName;
  /** Optional step badge ("01".."06") for the customer project journey. */
  readonly step?: string;
  /** Optional completion key checked against real project lifecycle state. */
  readonly completionKey?:
    'overview' | 'land' | 'requirements' | 'generation' | 'studio' | 'reports';
  /** Match the URL exactly (for index routes such as /admin). */
  readonly exact?: boolean;
  /** Staff navigation: the module a staff member must hold to see this entry. */
  readonly module?: string;
}

export interface NavGroup {
  readonly label: string;
  readonly items: readonly NavItem[];
}

/**
 * Customer studio workspace navigation. Only genuinely supported destinations are listed.
 */
export const CUSTOMER_NAV: readonly NavItem[] = [
  { label: 'Dashboard', link: '/app/dashboard', icon: 'grid', exact: true },
  { label: 'My Projects', link: '/app/projects', icon: 'folder' },
  { label: 'Plans & Credits', link: '/app/plans', icon: 'layers' },
  { label: 'Settings', link: '/app/profile', icon: 'settings' },
  { label: 'Notifications', link: '/app/notifications', icon: 'bell' },
];

/**
 * Primary 6-step project journey matching the BuildMind V3 architectural studio references.
 * `link` is relative to `/app/projects/:id`.
 */
export const CUSTOMER_PROJECT_NAV: readonly NavItem[] = [
  {
    label: 'Project Overview',
    link: '',
    icon: 'home',
    step: '01',
    completionKey: 'overview',
    exact: true,
  },
  { label: 'Land & Location', link: 'land', icon: 'map-pin', step: '02', completionKey: 'land' },
  {
    label: 'Home Requirements',
    link: 'requirements',
    icon: 'check-circle',
    step: '03',
    completionKey: 'requirements',
  },
  {
    label: 'AI Layouts',
    link: 'generation',
    icon: 'sparkles',
    step: '04',
    completionKey: 'generation',
  },
  {
    label: 'Design Studio',
    link: 'manual-plan',
    icon: 'edit',
    step: '05',
    completionKey: 'studio',
  },
  {
    label: 'Reports & Drawings',
    link: 'reports',
    icon: 'file-text',
    step: '06',
    completionKey: 'reports',
  },
];

/** Contextual project tools preserved alongside the 6-step journey (no routes removed). */
export const CUSTOMER_PROJECT_TOOLS_NAV: readonly NavItem[] = [
  { label: 'Survey plan', link: 'survey', icon: 'upload' },
  { label: 'Project Summary', link: 'completion', icon: 'check-circle' },
  { label: 'Project Gallery', link: 'gallery', icon: 'grid' },
  { label: 'Regulation evidence', link: 'regulations', icon: 'shield' },
  { label: 'Architect review', link: 'review', icon: 'users' },
];

export const CUSTOMER_PRIMARY_ACTION: NavItem = {
  label: 'New project',
  link: '/app/start',
  icon: 'plus',
};

export const CUSTOMER_ACCOUNT_NAV: readonly NavItem[] = [
  { label: 'Profile', link: '/app/profile', icon: 'user' },
  { label: 'Plans and credits', link: '/app/plans', icon: 'layers' },
  { label: 'Notifications', link: '/app/notifications', icon: 'bell' },
  { label: 'Help and support', link: '/contact', icon: 'help-circle' },
];

/** Admin navigation. Entries are added as their pages are built (all admin pages are built). */
export const ADMIN_NAV: readonly NavGroup[] = [
  { label: 'Overview', items: [{ label: 'Dashboard', link: '/admin', icon: 'grid', exact: true }] },
  {
    label: 'People',
    items: [
      { label: 'Accounts', link: '/admin/accounts', icon: 'users' },
      { label: 'Staff', link: '/admin/staff', icon: 'shield' },
      { label: 'Roles & permissions', link: '/admin/roles', icon: 'lock' },
      { label: 'Customers', link: '/admin/customers', icon: 'user' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { label: 'Proposals', link: '/admin/proposals', icon: 'file-text' },
      { label: 'Tasks', link: '/admin/tasks', icon: 'check-circle' },
      { label: 'Projects', link: '/admin/monitoring/projects', icon: 'folder' },
      { label: 'AI & RAG monitoring', link: '/admin/ai-monitoring', icon: 'activity' },
      { label: 'Survey uploads', link: '/admin/monitoring/surveys', icon: 'file' },
      { label: 'Generation jobs', link: '/admin/monitoring/generation-jobs', icon: 'sparkles' },
      { label: 'Reports', link: '/admin/monitoring/reports', icon: 'download' },
      {
        label: 'Architect requests',
        link: '/admin/monitoring/architect-requests',
        icon: 'compass',
      },
    ],
  },
  {
    label: 'Governance',
    items: [
      { label: 'Regulations review', link: '/admin/regulations', icon: 'shield' },
      { label: 'System health', link: '/admin/system-health', icon: 'activity' },
      { label: 'Audit log', link: '/admin/audit', icon: 'server' },
      { label: 'Rule versions (V3)', link: '/admin/regulations/rules-v3', icon: 'layers' },
      { label: 'Policies', link: '/admin/policies', icon: 'settings' },
      { label: 'Requirement catalogue', link: '/admin/catalogue', icon: 'ruler' },
      { label: 'Architects', link: '/admin/architects', icon: 'compass' },
    ],
  },
];

/**
 * Staff navigation. Module pages appear only for modules the staff member holds (from
 * `GET /users/me/access`); the server still decides every request. Monitoring kinds follow the
 * backend's module map: projects and generation jobs need PROJECTS, surveys SURVEYS, reports
 * REPORTS and architect requests ARCHITECT_REQUESTS.
 */
export function buildStaffNav(modules: readonly string[]): readonly NavGroup[] {
  const has = (m: string) => modules.includes(m);
  const monitoring = (
    [
      { label: 'Projects', link: '/staff/monitoring/projects', icon: 'folder', module: 'PROJECTS' },
      {
        label: 'Generation jobs',
        link: '/staff/monitoring/generation-jobs',
        icon: 'sparkles',
        module: 'PROJECTS',
      },
      {
        label: 'Survey uploads',
        link: '/staff/monitoring/surveys',
        icon: 'file',
        module: 'SURVEYS',
      },
      { label: 'Reports', link: '/staff/monitoring/reports', icon: 'download', module: 'REPORTS' },
      {
        label: 'Architect requests',
        link: '/staff/monitoring/architect-requests',
        icon: 'compass',
        module: 'ARCHITECT_REQUESTS',
      },
    ] as NavItem[]
  ).filter((i) => has(i.module ?? ''));
  const reference: NavItem[] = [];
  if (has('SYSTEM_POLICIES'))
    reference.push({ label: 'Policies', link: '/staff/policies', icon: 'settings' });
  if (has('REGULATORY_CONSTRAINTS')) {
    reference.push({
      label: 'Regulatory constraints',
      link: '/staff/regulatory-constraints',
      icon: 'shield',
    });
    reference.push({ label: 'Rule candidates', link: '/staff/rule-candidates', icon: 'file-text' });
  }
  const groups: NavGroup[] = [
    {
      label: 'Overview',
      items: [{ label: 'Dashboard', link: '/staff', icon: 'grid', exact: true }],
    },
    {
      label: 'Work',
      items: [
        { label: 'Tasks', link: '/staff/tasks', icon: 'check-circle' },
        { label: 'Proposals', link: '/staff/proposals', icon: 'file-text' },
      ],
    },
  ];
  if (monitoring.length) groups.push({ label: 'Monitoring', items: monitoring });
  if (reference.length) groups.push({ label: 'Reference data', items: reference });
  return groups;
}

/** Public navigation. Section links scroll the Home Page; pages are routed. */
export interface PublicNavItem {
  readonly label: string;
  readonly link: string;
  readonly fragment?: string;
}

export const PUBLIC_NAV: readonly PublicNavItem[] = [
  { label: 'Home', link: '/' },
  { label: 'Features', link: '/', fragment: 'features' },
  { label: 'How It Works', link: '/', fragment: 'how-it-works' },
  { label: 'About', link: '/about' },
  { label: 'Contact', link: '/contact' },
];
