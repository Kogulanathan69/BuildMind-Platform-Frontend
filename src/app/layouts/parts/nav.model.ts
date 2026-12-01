import { IconName } from '../../shared/ui/icon/icon-paths';

export interface NavItem {
  readonly label: string;
  readonly link: string;
  readonly icon: IconName;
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
 * Customer navigation. Routes are the approved proposals from the plan; they resolve once
 * module A registers them (step 8 onward). "Saved Ideas" from the mockups is left out until the
 * Team Captain decides its content source.
 */
export const CUSTOMER_NAV: readonly NavItem[] = [
  { label: 'Dashboard', link: '/app/dashboard', icon: 'home' },
  { label: 'My Projects', link: '/app/projects', icon: 'layers' },
];

export const CUSTOMER_PRIMARY_ACTION: NavItem = {
  label: 'New Project',
  link: '/app/start',
  icon: 'plus',
};

export const CUSTOMER_ACCOUNT_NAV: readonly NavItem[] = [
  { label: 'Profile', link: '/app/profile', icon: 'user' },
  { label: 'Plans and credits', link: '/app/plans', icon: 'layers' },
  { label: 'Notifications', link: '/app/notifications', icon: 'bell' },
];

/** Admin navigation. Entries are added as their pages are built (all admin pages are built). */
export const ADMIN_NAV: readonly NavGroup[] = [
  { label: 'Overview', items: [{ label: 'Dashboard', link: '/admin', icon: 'grid', exact: true }] },
  {
    label: 'People',
    items: [
      { label: 'Accounts', link: '/admin/accounts', icon: 'users' },
      { label: 'Customers', link: '/admin/customers', icon: 'user' },
      { label: 'Staff', link: '/admin/staff', icon: 'shield' },
    ],
  },
  {
    label: 'Work',
    items: [
      { label: 'Proposals', link: '/admin/proposals', icon: 'file-text' },
      { label: 'Tasks', link: '/admin/tasks', icon: 'check-circle' },
    ],
  },
  {
    label: 'Monitoring',
    items: [
      { label: 'Projects', link: '/admin/monitoring/projects', icon: 'folder' },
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
    label: 'System',
    items: [
      { label: 'Requirement catalogue', link: '/admin/catalogue', icon: 'ruler' },
      { label: 'Architects', link: '/admin/architects', icon: 'compass' },
      { label: 'Regulations review', link: '/admin/regulations', icon: 'shield' },
      { label: 'Policies', link: '/admin/policies', icon: 'settings' },
      { label: 'Audit log', link: '/admin/audit', icon: 'server' },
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
