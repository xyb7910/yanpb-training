/**
 * Server-side reads for the platform admin area (`/admin/**`).
 *
 * Conventions (see AGENTS.md §3):
 * - every query goes through the request-scoped server client so RLS applies;
 * - the one exception is the `public.profiles` directory read, which has no
 *   platform-staff policy yet — see `createDirectoryClient()` below;
 * - no embedded/relations selects — ids are collected first and resolved with
 *   follow-up `.in(...)` queries (hand-authored database types have no relations);
 * - every function returns a Chinese, user-facing error string instead of throwing.
 */
import type { AuditLog, OrganizationRow, Profile, TrainingSetPublication } from "@yanpb/database-types";
import { ORG_ROLE_LABELS, PAGE_SIZE, type OrgRoleName } from "@yanpb/shared-types";
import { requirePlatformStaff } from "@/lib/auth/session";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerClient, createTrainingClient } from "@/lib/supabase/server";
import {
  lastMonthBuckets,
  monthRangeIso,
  sanitizeLike,
  shanghaiDayEndIso,
  shanghaiDayStartIso,
  type OrganizationStatusFilter,
  type PublicationStatusFilter,
} from "./params";

type ServerClient = Awaited<ReturnType<typeof createServerClient>>;
type TrainingClient = Awaited<ReturnType<typeof createTrainingClient>>;

/** Audit page size (the spec fixes it at 50 rows). */
export const AUDIT_PAGE_SIZE = 50;
/** CSV export guard rail. */
export const AUDIT_EXPORT_LIMIT = 5000;

function capture(scope: string, error: unknown): string {
  logServerError(scope, error);
  return toUserMessage(error);
}

function uniqueIds(values: Array<string | null | undefined>): string[] {
  return Array.from(new Set(values.filter((value): value is string => typeof value === "string" && value.length > 0)));
}

/**
 * Platform-staff directory client (read-only, service_role).
 *
 * Why elevated access is required:
 * - `public.profiles` RLS only exposes the caller's own row (`profiles_select_self`
 *   in `supabase/migrations/0009_rls_public.sql`). Platform staff have no policy
 *   (nor view/RPC) that lets them read the user directory needed by
 *   `/admin/users` and by every "who did what" name lookup (audit actor,
 *   training-set author, organization creator).
 * - This helper is read-only and only selects presentation columns
 *   (`id`, `display_name`, `avatar_url`, `created_at`); it never reads emails
 *   (`auth.users`) and never writes.
 * - Explicit authorization check: `requirePlatformStaff()` runs first, therefore
 *   a non-platform caller receives a 404 before the elevated client is created.
 * - If `SUPABASE_SERVICE_ROLE_KEY` is missing, it degrades to the RLS-bound
 *   session client (names show "—") instead of crashing the page.
 *
 * TODO(db): replace with a platform-staff SELECT policy on `public.profiles`, or
 * a SECURITY DEFINER directory view/RPC, then drop the service-role client here.
 */
async function createDirectoryClient(): Promise<ServerClient> {
  await requirePlatformStaff();
  try {
    return createAdminClient();
  } catch (error) {
    logServerError("admin.directory.service_role", error);
    return createServerClient();
  }
}

/** Best-effort profile display names (read through the platform directory client). */
async function loadProfileNames(
  directory: ServerClient,
  ids: Array<string | null | undefined>,
): Promise<Map<string, string>> {
  const unique = uniqueIds(ids);
  if (unique.length === 0) return new Map();
  const { data, error } = await directory.from("profiles").select("id, display_name").in("id", unique);
  if (error) {
    logServerError("admin.profiles.names", error);
    return new Map();
  }
  return new Map((data ?? []).map((row) => [row.id, row.display_name]));
}

async function loadOrganizationNames(
  client: ServerClient,
  ids: Array<string | null | undefined>,
): Promise<Map<string, string>> {
  const unique = uniqueIds(ids);
  if (unique.length === 0) return new Map();
  const { data, error } = await client.from("organizations").select("id, name").in("id", unique);
  if (error) {
    logServerError("admin.organizations.names", error);
    return new Map();
  }
  return new Map((data ?? []).map((row) => [row.id, row.name]));
}

/* -------------------------------------------------------------------------- */
/* audit helpers (dashboard + audit page + CSV export)                        */
/* -------------------------------------------------------------------------- */

export type AdminAuditRow = {
  log: AuditLog;
  actorName: string | null;
  orgName: string | null;
};

async function resolveAuditRows(
  client: ServerClient,
  directory: ServerClient,
  logs: AuditLog[],
): Promise<AdminAuditRow[]> {
  if (logs.length === 0) return [];
  const [actorNames, orgNames] = await Promise.all([
    loadProfileNames(
      directory,
      logs.map((log) => log.actor_id),
    ),
    loadOrganizationNames(
      client,
      logs.map((log) => log.org_id),
    ),
  ]);
  return logs.map((log) => ({
    log,
    actorName: log.actor_id ? (actorNames.get(log.actor_id) ?? null) : null,
    orgName: log.org_id ? (orgNames.get(log.org_id) ?? null) : null,
  }));
}

async function loadRecentAudits(
  client: ServerClient,
  directory: ServerClient,
  training: TrainingClient,
  limit: number,
): Promise<{ rows: AdminAuditRow[]; error: string | null }> {
  const { data, error } = await training
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return { rows: [], error: capture("admin.audit.recent", error) };
  return { rows: await resolveAuditRows(client, directory, data ?? []), error: null };
}

/* -------------------------------------------------------------------------- */
/* dashboard                                                                  */
/* -------------------------------------------------------------------------- */

export type AdminDashboardData = {
  organizationTotal: number | null;
  organizationActive: number | null;
  userTotal: number | null;
  approvedPublicationTotal: number | null;
  pendingPublicationTotal: number | null;
  recentAudits: AdminAuditRow[];
  error: string | null;
};

export async function getAdminDashboardData(): Promise<AdminDashboardData> {
  const client = await createServerClient();
  const directory = await createDirectoryClient();
  const training = await createTrainingClient();

  const [organizations, activeOrganizations, profiles, approved, pending] = await Promise.all([
    client.from("organizations").select("id", { count: "exact", head: true }),
    client.from("organizations").select("id", { count: "exact", head: true }).eq("status", "active"),
    // User total must count every profile, not only the RLS-visible ones.
    directory.from("profiles").select("id", { count: "exact", head: true }),
    training
      .from("training_set_publications")
      .select("id", { count: "exact", head: true })
      .eq("status", "approved"),
    training
      .from("training_set_publications")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending_review"),
  ]);

  let error: string | null = null;
  const results: Array<[string, { error: unknown }]> = [
    ["admin.dashboard.organizations", organizations],
    ["admin.dashboard.active_organizations", activeOrganizations],
    ["admin.dashboard.profiles", profiles],
    ["admin.dashboard.approved_publications", approved],
    ["admin.dashboard.pending_publications", pending],
  ];
  for (const [scope, result] of results) {
    if (result.error && !error) error = capture(scope, result.error);
  }

  const recent = await loadRecentAudits(client, directory, training, 8);
  if (recent.error && !error) error = recent.error;

  return {
    organizationTotal: organizations.error ? null : (organizations.count ?? 0),
    organizationActive: activeOrganizations.error ? null : (activeOrganizations.count ?? 0),
    userTotal: profiles.error ? null : (profiles.count ?? 0),
    approvedPublicationTotal: approved.error ? null : (approved.count ?? 0),
    pendingPublicationTotal: pending.error ? null : (pending.count ?? 0),
    recentAudits: recent.rows,
    error,
  };
}

/* -------------------------------------------------------------------------- */
/* organizations                                                              */
/* -------------------------------------------------------------------------- */

export type AdminOrganizationRow = {
  org: OrganizationRow;
  ownerName: string | null;
  memberCount: number | null;
};

export type AdminOrganizationList = {
  rows: AdminOrganizationRow[];
  total: number;
  error: string | null;
};

export async function listAdminOrganizations(input: {
  q: string;
  status: OrganizationStatusFilter;
  page: number;
}): Promise<AdminOrganizationList> {
  const client = await createServerClient();
  const directory = await createDirectoryClient();
  const from = (input.page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;
  const pattern = sanitizeLike(input.q);

  let query = client.from("organizations").select("*", { count: "exact" });
  if (input.status !== "all") query = query.eq("status", input.status);
  if (pattern) query = query.or(`name.ilike.%${pattern}%,slug.ilike.%${pattern}%`);

  const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, to);
  if (error) {
    return { rows: [], total: 0, error: capture("admin.organizations.list", error) };
  }

  const organizations = data ?? [];
  const ownerNames = await loadProfileNames(
    directory,
    organizations.map((org) => org.created_by),
  );

  const memberCounts = await Promise.all(
    organizations.map(async (org) => {
      const { count: activeMembers, error: countError } = await client
        .from("organization_members")
        .select("id", { count: "exact", head: true })
        .eq("org_id", org.id)
        .eq("status", "active");
      return { orgId: org.id, value: countError ? null : (activeMembers ?? 0) };
    }),
  );
  const memberCountMap = new Map(memberCounts.map((entry) => [entry.orgId, entry.value]));

  return {
    rows: organizations.map((org) => ({
      org,
      ownerName: ownerNames.get(org.created_by) ?? null,
      memberCount: memberCountMap.get(org.id) ?? null,
    })),
    total: count ?? 0,
    error: null,
  };
}

export type AdminOrganizationDetail = {
  org: OrganizationRow | null;
  ownerName: string | null;
  classTotal: number | null;
  classActive: number | null;
  memberTotal: number | null;
  memberActive: number | null;
  error: string | null;
};

export async function getAdminOrganizationDetail(orgId: string): Promise<AdminOrganizationDetail> {
  const client = await createServerClient();
  const directory = await createDirectoryClient();
  const { data: org, error } = await client.from("organizations").select("*").eq("id", orgId).maybeSingle();
  if (error) {
    return {
      org: null,
      ownerName: null,
      classTotal: null,
      classActive: null,
      memberTotal: null,
      memberActive: null,
      error: capture("admin.organizations.detail", error),
    };
  }
  if (!org) {
    return {
      org: null,
      ownerName: null,
      classTotal: null,
      classActive: null,
      memberTotal: null,
      memberActive: null,
      error: null,
    };
  }

  const [owner, classTotal, classActive, memberTotal, memberActive] = await Promise.all([
    directory.from("profiles").select("display_name").eq("id", org.created_by).maybeSingle(),
    client.from("classes").select("id", { count: "exact", head: true }).eq("org_id", org.id),
    client.from("classes").select("id", { count: "exact", head: true }).eq("org_id", org.id).eq("status", "active"),
    client
      .from("organization_members")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id),
    client
      .from("organization_members")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id)
      .eq("status", "active"),
  ]);

  let detailError: string | null = null;
  for (const [scope, result] of [
    ["admin.organizations.detail.classes", classTotal],
    ["admin.organizations.detail.active_classes", classActive],
    ["admin.organizations.detail.members", memberTotal],
    ["admin.organizations.detail.active_members", memberActive],
  ] as Array<[string, { error: unknown }]>) {
    if (result.error && !detailError) detailError = capture(scope, result.error);
  }

  return {
    org,
    ownerName: owner.data?.display_name ?? null,
    classTotal: classTotal.error ? null : (classTotal.count ?? 0),
    classActive: classActive.error ? null : (classActive.count ?? 0),
    memberTotal: memberTotal.error ? null : (memberTotal.count ?? 0),
    memberActive: memberActive.error ? null : (memberActive.count ?? 0),
    error: detailError,
  };
}

/* -------------------------------------------------------------------------- */
/* users                                                                      */
/* -------------------------------------------------------------------------- */

export type AdminUserRow = {
  /** Minimal presentation columns of `public.profiles` (no email, no private fields). */
  profile: Pick<Profile, "id" | "display_name" | "avatar_url" | "created_at">;
  platformRoles: string[];
  organizationCount: number;
  organizationRoles: string[];
};

export type AdminUserList = {
  rows: AdminUserRow[];
  total: number;
  error: string | null;
};

export async function listAdminUsers(input: { q: string; page: number }): Promise<AdminUserList> {
  const client = await createServerClient();
  // Platform staff have no `profiles` SELECT policy for other users, so the
  // directory read goes through the audited read-only service client.
  const directory = await createDirectoryClient();
  const from = (input.page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;
  const pattern = sanitizeLike(input.q);

  let query = directory
    .from("profiles")
    .select("id, display_name, avatar_url, created_at", { count: "exact" });
  if (pattern) query = query.ilike("display_name", `%${pattern}%`);

  const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, to);
  if (error) {
    return { rows: [], total: 0, error: capture("admin.users.list", error) };
  }

  const profiles = data ?? [];
  const userIds = profiles.map((profile) => profile.id);
  if (userIds.length === 0) return { rows: [], total: count ?? 0, error: null };

  const [platformRoles, memberships] = await Promise.all([
    client.from("platform_roles").select("user_id, role").in("user_id", userIds),
    client
      .from("organization_members")
      .select("user_id, role")
      .in("user_id", userIds)
      .eq("status", "active"),
  ]);

  if (platformRoles.error) {
    logServerError("admin.users.platform_roles", platformRoles.error);
  }
  if (memberships.error) {
    logServerError("admin.users.memberships", memberships.error);
  }

  const roleMap = new Map<string, string[]>();
  for (const row of platformRoles.data ?? []) {
    const list = roleMap.get(row.user_id) ?? [];
    list.push(row.role);
    roleMap.set(row.user_id, list);
  }

  const orgCountMap = new Map<string, number>();
  const orgRoleMap = new Map<string, string[]>();
  for (const row of memberships.data ?? []) {
    orgCountMap.set(row.user_id, (orgCountMap.get(row.user_id) ?? 0) + 1);
    const labels = orgRoleMap.get(row.user_id) ?? [];
    const label = ORG_ROLE_LABELS[row.role as OrgRoleName] ?? row.role;
    if (!labels.includes(label)) labels.push(label);
    orgRoleMap.set(row.user_id, labels);
  }

  return {
    rows: profiles.map((profile) => ({
      profile,
      platformRoles: roleMap.get(profile.id) ?? [],
      organizationCount: orgCountMap.get(profile.id) ?? 0,
      organizationRoles: orgRoleMap.get(profile.id) ?? [],
    })),
    total: count ?? 0,
    error: null,
  };
}

/* -------------------------------------------------------------------------- */
/* marketplace publications                                                   */
/* -------------------------------------------------------------------------- */

export type AdminPublicationRow = {
  publication: TrainingSetPublication;
  trainingSetTitle: string | null;
  orgName: string | null;
  ownerName: string | null;
  versionNo: number | null;
  problemCount: number | null;
  reviewerName: string | null;
};

export type AdminPublicationList = {
  rows: AdminPublicationRow[];
  total: number;
  error: string | null;
};

export async function listAdminPublications(input: {
  status: PublicationStatusFilter;
  page: number;
}): Promise<AdminPublicationList> {
  const client = await createServerClient();
  const directory = await createDirectoryClient();
  const training = await createTrainingClient();
  const from = (input.page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  let query = training.from("training_set_publications").select("*", { count: "exact" });
  if (input.status !== "all") query = query.eq("status", input.status);

  const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, to);
  if (error) {
    return { rows: [], total: 0, error: capture("admin.marketplace.list", error) };
  }

  const publications = data ?? [];
  if (publications.length === 0) return { rows: [], total: count ?? 0, error: null };

  const setIds = uniqueIds(publications.map((row) => row.training_set_id));
  const versionIds = uniqueIds(publications.map((row) => row.version_id));

  const [sets, versions, reviewerNames] = await Promise.all([
    // `training` schema tables must be queried through the schema-scoped client.
    training.from("training_sets").select("id, title, org_id, owner_id").in("id", setIds),
    training.from("training_set_versions").select("id, version_no").in("id", versionIds),
    loadProfileNames(
      directory,
      publications.map((row) => row.reviewed_by),
    ),
  ]);

  if (sets.error) logServerError("admin.marketplace.sets", sets.error);
  if (versions.error) logServerError("admin.marketplace.versions", versions.error);

  const setMap = new Map((sets.data ?? []).map((set) => [set.id, set]));
  const versionMap = new Map((versions.data ?? []).map((version) => [version.id, version]));

  const orgIds = uniqueIds((sets.data ?? []).map((set) => set.org_id));
  const ownerIds = uniqueIds((sets.data ?? []).map((set) => set.owner_id));
  const [orgNames, ownerNames] = await Promise.all([
    loadOrganizationNames(client, orgIds),
    loadProfileNames(directory, ownerIds),
  ]);

  const problemCounts = await Promise.all(
    versionIds.map(async (versionId) => {
      const { count: itemCount, error: countError } = await training
        .from("training_set_items")
        .select("id", { count: "exact", head: true })
        .eq("version_id", versionId);
      return { versionId, value: countError ? null : (itemCount ?? 0) };
    }),
  );
  const problemCountMap = new Map(problemCounts.map((entry) => [entry.versionId, entry.value]));

  return {
    rows: publications.map((publication) => {
      const set = setMap.get(publication.training_set_id);
      const version = versionMap.get(publication.version_id);
      return {
        publication,
        trainingSetTitle: set?.title ?? null,
        orgName: set ? (orgNames.get(set.org_id) ?? null) : null,
        ownerName: set ? (ownerNames.get(set.owner_id) ?? null) : null,
        versionNo: version?.version_no ?? null,
        problemCount: problemCountMap.get(publication.version_id) ?? null,
        reviewerName: publication.reviewed_by ? (reviewerNames.get(publication.reviewed_by) ?? null) : null,
      };
    }),
    total: count ?? 0,
    error: null,
  };
}

/* -------------------------------------------------------------------------- */
/* audit logs                                                                 */
/* -------------------------------------------------------------------------- */

export type AdminAuditFilters = {
  action: string;
  orgId: string | null;
  from: string | null;
  to: string | null;
};

export type AdminAuditPage = {
  rows: AdminAuditRow[];
  total: number;
  error: string | null;
};

function applyAuditFilters(filters: AdminAuditFilters, training: TrainingClient) {
  const actionPattern = sanitizeLike(filters.action);
  let query = training.from("audit_logs").select("*", { count: "exact" });
  if (actionPattern) query = query.ilike("action", `%${actionPattern}%`);
  if (filters.orgId) query = query.eq("org_id", filters.orgId);
  if (filters.from) query = query.gte("created_at", shanghaiDayStartIso(filters.from));
  if (filters.to) query = query.lte("created_at", shanghaiDayEndIso(filters.to));
  return query;
}

export async function listAdminAuditLogs(input: {
  filters: AdminAuditFilters;
  page: number;
}): Promise<AdminAuditPage> {
  const client = await createServerClient();
  const directory = await createDirectoryClient();
  const training = await createTrainingClient();
  const from = (input.page - 1) * AUDIT_PAGE_SIZE;
  const to = from + AUDIT_PAGE_SIZE - 1;

  const { data, count, error } = await applyAuditFilters(input.filters, training)
    .order("created_at", { ascending: false })
    .range(from, to);
  if (error) return { rows: [], total: 0, error: capture("admin.audit.list", error) };

  return { rows: await resolveAuditRows(client, directory, data ?? []), total: count ?? 0, error: null };
}

export type AdminAuditExport = {
  rows: AdminAuditRow[];
  total: number;
  truncated: boolean;
  error: string | null;
};

export async function exportAdminAuditLogs(filters: AdminAuditFilters): Promise<AdminAuditExport> {
  const client = await createServerClient();
  const directory = await createDirectoryClient();
  const training = await createTrainingClient();

  const { data, count, error } = await applyAuditFilters(filters, training)
    .order("created_at", { ascending: false })
    .range(0, AUDIT_EXPORT_LIMIT - 1);
  if (error) {
    return { rows: [], total: 0, truncated: false, error: capture("admin.audit.export", error) };
  }

  const total = count ?? 0;
  return {
    rows: await resolveAuditRows(client, directory, data ?? []),
    total,
    truncated: total > AUDIT_EXPORT_LIMIT,
    error: null,
  };
}

export async function listOrganizationFilterOptions(): Promise<{
  options: Array<{ id: string; name: string }>;
  error: string | null;
}> {
  const client = await createServerClient();
  const { data, error } = await client.from("organizations").select("id, name").order("name").limit(200);
  if (error) return { options: [], error: capture("admin.audit.org_options", error) };
  return { options: data ?? [], error: null };
}

/* -------------------------------------------------------------------------- */
/* reports                                                                    */
/* -------------------------------------------------------------------------- */

export type AdminReportBucket = {
  key: string;
  label: string;
  organizations: number;
  users: number;
  publications: number;
  assignments: number;
};

export type AdminReportData = {
  buckets: AdminReportBucket[];
  totals: {
    organizations: number;
    users: number;
    publications: number;
    assignments: number;
  };
  error: string | null;
};

const REPORT_MONTHS = 6;

export async function getAdminReportData(): Promise<AdminReportData> {
  const client = await createServerClient();
  const directory = await createDirectoryClient();
  const training = await createTrainingClient();
  const buckets = lastMonthBuckets(REPORT_MONTHS);

  let error: string | null = null;

  const monthly = await Promise.all(
    buckets.map(async (bucket) => {
      const range = monthRangeIso(bucket.key);
      const [organizations, users, publications, assignments] = await Promise.all([
        client
          .from("organizations")
          .select("id", { count: "exact", head: true })
          .gte("created_at", range.start)
          .lt("created_at", range.end),
        // All profiles, not only the RLS-visible ones (see createDirectoryClient).
        directory
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .gte("created_at", range.start)
          .lt("created_at", range.end),
        training
          .from("training_set_publications")
          .select("id", { count: "exact", head: true })
          .eq("status", "approved")
          .gte("created_at", range.start)
          .lt("created_at", range.end),
        training
          .from("assignments")
          .select("id", { count: "exact", head: true })
          .gte("created_at", range.start)
          .lt("created_at", range.end),
      ]);

      for (const [scope, result] of [
        ["admin.reports.organizations", organizations],
        ["admin.reports.users", users],
        ["admin.reports.publications", publications],
        ["admin.reports.assignments", assignments],
      ] as Array<[string, { error: unknown }]>) {
        if (result.error && !error) error = capture(scope, result.error);
      }

      return {
        key: bucket.key,
        label: bucket.label,
        organizations: organizations.count ?? 0,
        users: users.count ?? 0,
        publications: publications.count ?? 0,
        assignments: assignments.count ?? 0,
      };
    }),
  );

  return {
    buckets: monthly,
    totals: {
      organizations: monthly.reduce((sum, item) => sum + item.organizations, 0),
      users: monthly.reduce((sum, item) => sum + item.users, 0),
      publications: monthly.reduce((sum, item) => sum + item.publications, 0),
      assignments: monthly.reduce((sum, item) => sum + item.assignments, 0),
    },
    error,
  };
}
