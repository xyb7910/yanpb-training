import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bell,
  BookOpenCheck,
  Building2,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  FileCheck2,
  FileText,
  GraduationCap,
  History,
  Home,
  LayoutDashboard,
  Library,
  ListChecks,
  ListTodo,
  ScrollText,
  Settings,
  ShieldCheck,
  Store,
  Ticket,
  Trophy,
  Upload,
  User,
  Users,
} from "lucide-react";

export const NAV_ICONS = {
  dashboard: LayoutDashboard,
  users: Users,
  settings: Settings,
  classes: GraduationCap,
  invites: Ticket,
  problems: Library,
  import: Upload,
  sets: ListChecks,
  assignments: ClipboardList,
  submissions: FileCheck2,
  review: CheckSquare,
  contests: Trophy,
  analytics: BarChart3,
  home: Home,
  tasks: ListTodo,
  history: History,
  calendar: CalendarDays,
  profile: User,
  orgs: Building2,
  marketplace: Store,
  reports: FileText,
  audit: ScrollText,
  notifications: Bell,
  platform: ShieldCheck,
  book: BookOpenCheck,
} as const;

export type NavIconName = keyof typeof NAV_ICONS;

export type NavItem = {
  href: string;
  label: string;
  icon: NavIconName;
  badge?: number | string;
  exact?: boolean;
};

export type NavSection = {
  title?: string;
  items: NavItem[];
};

export type NavIconComponent = LucideIcon;
