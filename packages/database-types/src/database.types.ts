/**
 * Hand-authored database contract for Yanpb Training Hub.
 *
 * NOTE: Once a real Supabase project is linked, regenerate the authoritative file with:
 *   npx supabase gen types typescript --linked > packages/database-types/src/database.types.ts
 * The shapes below are kept structurally compatible with generated output so swapping is
 * a drop-in replacement.
 *
 * Deliberate simplification: `Relationships` arrays are empty, therefore embedded selects
 * (`.select("organizations(...)")`) are NOT type-supported. Use separate queries or RPCs.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type TableDef<Row> = {
  Row: Row;
  Insert: Partial<Row>;
  Update: Partial<Row>;
  Relationships: [];
};

/* -------------------------------------------------------------------------- */
/* public schema                                                              */
/* -------------------------------------------------------------------------- */

export type ProfileRow = {
  id: string;
  display_name: string;
  real_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  locale: string;
  timezone: string;
  created_at: string;
  updated_at: string;
};

export type PlatformRoleRow = {
  id: string;
  user_id: string;
  role: "platform_admin" | "support";
  granted_by: string | null;
  granted_at: string;
  note: string | null;
};

export type OrganizationRow = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  logo_url: string | null;
  status: "active" | "suspended";
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type OrganizationMemberRow = {
  id: string;
  org_id: string;
  user_id: string;
  role: "owner" | "admin" | "coach" | "assistant" | "student";
  status: "active" | "invited" | "removed";
  joined_at: string;
  removed_at: string | null;
};

export type ClassRow = {
  id: string;
  org_id: string;
  name: string;
  code: string;
  description: string | null;
  term: string | null;
  status: "active" | "archived";
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type ClassMemberRow = {
  id: string;
  class_id: string;
  user_id: string;
  role: "instructor" | "assistant" | "student";
  status: "active" | "invited" | "removed";
  joined_at: string;
};

export type InviteRow = {
  id: string;
  org_id: string;
  scope: "org" | "class";
  class_id: string | null;
  role: string;
  code_hash: string;
  code_hint: string;
  created_by: string;
  expires_at: string;
  max_uses: number;
  used_count: number;
  revoked_at: string | null;
  created_at: string;
};

/* -------------------------------------------------------------------------- */
/* training schema                                                            */
/* -------------------------------------------------------------------------- */

export type OjPlatformRow = {
  id: string;
  key: string;
  name: string;
  homepage_url: string;
  allowed_hosts: string[];
  url_pattern: string | null;
  created_at: string;
};

export type ProblemRow = {
  id: string;
  platform_id: string;
  external_id: string;
  title: string;
  url: string;
  difficulty_original: string | null;
  difficulty_internal: number | null;
  competition_tags: string[];
  summary: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type TagRow = {
  id: string;
  kind: "knowledge" | "algorithm" | "competition";
  name: string;
  slug: string;
  created_at: string;
};

export type ProblemTagRow = {
  problem_id: string;
  tag_id: string;
  created_at: string;
};

export type TrainingSetRow = {
  id: string;
  org_id: string;
  owner_id: string;
  title: string;
  description: string | null;
  visibility: "private" | "team" | "public";
  status: "active" | "archived";
  latest_version_id: string | null;
  created_at: string;
  updated_at: string;
};

export type TrainingSetVersionRow = {
  id: string;
  training_set_id: string;
  version_no: number;
  status: "draft" | "published" | "archived";
  title_snapshot: string;
  description_snapshot: string | null;
  created_by: string;
  created_at: string;
  published_at: string | null;
  checksum: string | null;
  parent_version_id: string | null;
  note: string | null;
};

export type TrainingSetSectionRow = {
  id: string;
  version_id: string;
  title: string;
  sort_order: number;
  created_at: string;
};

export type TrainingSetItemRow = {
  id: string;
  version_id: string;
  section_id: string | null;
  problem_id: string;
  item_type: "required" | "optional" | "challenge";
  sort_order: number;
  note: string | null;
};

export type TrainingSetPublicationRow = {
  id: string;
  training_set_id: string;
  version_id: string;
  slug: string;
  title: string;
  summary: string | null;
  category: string | null;
  license: "cc-by-nc-sa-4.0" | "cc-by-4.0" | "all-rights-reserved";
  status: "draft" | "pending_review" | "approved" | "rejected" | "withdrawn";
  submitted_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
};

export type TrainingSetFavoriteRow = {
  user_id: string;
  training_set_id: string;
  created_at: string;
};

export type TrainingSetCopyRow = {
  id: string;
  source_set_id: string;
  source_version_id: string;
  target_set_id: string;
  copied_by: string;
  license_snapshot: string;
  created_at: string;
};

export type AssignmentRow = {
  id: string;
  org_id: string;
  created_by: string;
  title: string;
  description: string | null;
  assignment_type: "daily_training" | "special_training" | "intensive_training" | "contest";
  source_training_set_id: string | null;
  source_version_id: string | null;
  start_at: string | null;
  due_at: string | null;
  allow_late: boolean;
  late_until_at: string | null;
  status: "draft" | "published" | "closed" | "archived";
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type AssignmentTargetRow = {
  id: string;
  assignment_id: string;
  target_type: "class" | "student";
  class_id: string | null;
  student_id: string | null;
  target_label: string;
  member_count_snapshot: number | null;
  created_at: string;
};

export type AssignmentRecipientRow = {
  id: string;
  assignment_id: string;
  student_id: string;
  status: "assigned" | "in_progress" | "completed" | "overdue" | "exempt";
  assigned_at: string;
  completed_at: string | null;
  updated_at: string;
};

export type AssignmentRecipientSourceRow = {
  id: string;
  recipient_id: string;
  source_type: "class" | "direct";
  class_id: string | null;
  created_at: string;
};

export type AssignmentSectionRow = {
  id: string;
  assignment_id: string;
  title: string;
  sort_order: number;
  created_at: string;
};

export type AssignmentItemRow = {
  id: string;
  assignment_id: string;
  section_id: string | null;
  problem_id: string;
  platform_key_snapshot: string;
  external_id_snapshot: string;
  title_snapshot: string;
  url_snapshot: string;
  difficulty_snapshot: string | null;
  item_type: "required" | "optional" | "challenge";
  sort_order: number;
  points: number | null;
  created_at: string;
};

export type StudentTaskProgressRow = {
  id: string;
  assignment_id: string;
  student_id: string;
  items_total: number;
  items_accepted: number;
  items_pending_review: number;
  completion_ratio: number;
  last_submission_at: string | null;
  updated_at: string;
};

export type StudentSubmissionRow = {
  id: string;
  org_id: string;
  assignment_id: string;
  assignment_item_id: string;
  student_id: string;
  problem_id: string;
  submission_url: string;
  submission_external_id: string | null;
  self_reported_result: "accepted" | "partial" | "wrong_answer" | "not_submitted";
  status: "pending_review" | "verified" | "rejected" | "superseded";
  current_review_id: string | null;
  submitted_at: string;
  created_at: string;
  updated_at: string;
};

export type CoachReviewRow = {
  id: string;
  submission_id: string;
  reviewer_id: string;
  decision: "verified_accepted" | "verified_partial" | "rejected";
  score: number | null;
  comment: string | null;
  created_at: string;
};

export type ContestConfigRow = {
  id: string;
  assignment_id: string;
  duration_seconds: number;
  scoring_mode: "ioi" | "icpc" | "custom";
  penalty_seconds: number;
  scoreboard_visibility: "public" | "participants" | "coaches" | "hidden";
  freeze_seconds: number;
  rules_md: string | null;
  score_confirmed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ContestScoreEventRow = {
  id: string;
  assignment_id: string;
  student_id: string;
  submission_id: string | null;
  assignment_item_id: string | null;
  event_type: "score" | "penalty" | "freeze" | "confirm" | "adjust";
  score_delta: number;
  penalty_delta: number;
  reason: string | null;
  created_by: string | null;
  created_at: string;
};

export type NotificationRow = {
  id: string;
  user_id: string;
  org_id: string | null;
  type: string;
  title: string;
  body: string | null;
  link_url: string | null;
  read_at: string | null;
  created_at: string;
};

export type AuditLogRow = {
  id: string;
  org_id: string | null;
  actor_id: string | null;
  action: string;
  object_type: string | null;
  object_id: string | null;
  before_summary: Json | null;
  after_summary: Json | null;
  ip_hash: string | null;
  ua_hash: string | null;
  created_at: string;
};

/* -------------------------------------------------------------------------- */
/* views                                                                      */
/* -------------------------------------------------------------------------- */

export type ContestScoreboardRow = {
  assignment_id: string;
  student_id: string;
  display_name: string | null;
  total_score: number;
  total_penalty: number;
  solved_count: number;
  last_event_at: string | null;
};

export type ClassCompletionRow = {
  class_id: string;
  class_name: string;
  assignment_id: string;
  student_count: number;
  completed_count: number;
  completion_ratio: number;
};

/* -------------------------------------------------------------------------- */
/* Database                                                                   */
/* -------------------------------------------------------------------------- */

export type Database = {
  public: {
    Tables: {
      profiles: TableDef<ProfileRow>;
      platform_roles: TableDef<PlatformRoleRow>;
      organizations: TableDef<OrganizationRow>;
      organization_members: TableDef<OrganizationMemberRow>;
      classes: TableDef<ClassRow>;
      class_members: TableDef<ClassMemberRow>;
      invites: TableDef<InviteRow>;
    };
    Views: { [_ in never]: never };
    Functions: {
      create_organization: {
        Args: { p_name: string; p_slug: string; p_description?: string | null };
        Returns: string;
      };
      create_invite: {
        Args: {
          p_org_id: string;
          p_scope: string;
          p_class_id?: string | null;
          p_role: string;
          p_max_uses?: number;
          p_expires_at?: string | null;
        };
        Returns: string;
      };
      redeem_invite: { Args: { p_code: string }; Returns: string };
      change_member_role: {
        Args: { p_org_id: string; p_user_id: string; p_role: string };
        Returns: undefined;
      };
      remove_member: { Args: { p_org_id: string; p_user_id: string }; Returns: undefined };
      transfer_ownership: {
        Args: { p_org_id: string; p_new_owner_id: string };
        Returns: undefined;
      };
      create_class: {
        Args: {
          p_org_id: string;
          p_name: string;
          p_code: string;
          p_description?: string | null;
          p_term?: string | null;
        };
        Returns: string;
      };
      add_class_member: {
        Args: { p_class_id: string; p_user_id: string; p_role: string };
        Returns: undefined;
      };
      remove_class_member: { Args: { p_class_id: string; p_user_id: string }; Returns: undefined };
      is_platform_admin: { Args: Record<string, never>; Returns: boolean };
      get_my_platform_roles: { Args: Record<string, never>; Returns: string[] };
      review_publication: {
        Args: { p_publication_id: string; p_decision: string; p_note?: string | null };
        Returns: undefined;
      };
      set_organization_status: {
        Args: { p_org_id: string; p_status: string };
        Returns: undefined;
      };
      grant_platform_role: {
        Args: { p_user_id: string; p_role: string };
        Returns: undefined;
      };
      revoke_platform_role: {
        Args: { p_user_id: string; p_role: string };
        Returns: undefined;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
  training: {
    Tables: {
      oj_platforms: TableDef<OjPlatformRow>;
      problems: TableDef<ProblemRow>;
      tags: TableDef<TagRow>;
      problem_tags: TableDef<ProblemTagRow>;
      training_sets: TableDef<TrainingSetRow>;
      training_set_versions: TableDef<TrainingSetVersionRow>;
      training_set_sections: TableDef<TrainingSetSectionRow>;
      training_set_items: TableDef<TrainingSetItemRow>;
      training_set_publications: TableDef<TrainingSetPublicationRow>;
      training_set_favorites: TableDef<TrainingSetFavoriteRow>;
      training_set_copies: TableDef<TrainingSetCopyRow>;
      assignments: TableDef<AssignmentRow>;
      assignment_targets: TableDef<AssignmentTargetRow>;
      assignment_recipients: TableDef<AssignmentRecipientRow>;
      assignment_recipient_sources: TableDef<AssignmentRecipientSourceRow>;
      assignment_sections: TableDef<AssignmentSectionRow>;
      assignment_items: TableDef<AssignmentItemRow>;
      student_task_progress: TableDef<StudentTaskProgressRow>;
      student_submissions: TableDef<StudentSubmissionRow>;
      coach_reviews: TableDef<CoachReviewRow>;
      contest_configs: TableDef<ContestConfigRow>;
      contest_score_events: TableDef<ContestScoreEventRow>;
      notifications: TableDef<NotificationRow>;
      audit_logs: TableDef<AuditLogRow>;
    };
    Views: {
      v_contest_scoreboard: { Row: ContestScoreboardRow; Relationships: [] };
      v_class_assignment_completion: { Row: ClassCompletionRow; Relationships: [] };
    };
    Functions: {
      publish_training_set_version: {
        Args: { p_set_id: string; p_note?: string | null };
        Returns: string;
      };
      create_assignment: { Args: { p_payload: Json }; Returns: string };
      publish_assignment: { Args: { p_assignment_id: string }; Returns: undefined };
      close_assignment: { Args: { p_assignment_id: string }; Returns: undefined };
      archive_assignment: { Args: { p_assignment_id: string }; Returns: undefined };
      register_submission: {
        Args: {
          p_assignment_id: string;
          p_item_id: string;
          p_url: string;
          p_external_id?: string | null;
          p_result: string;
          p_submitted_at?: string | null;
        };
        Returns: string;
      };
      review_submission: {
        Args: {
          p_submission_id: string;
          p_decision: string;
          p_score?: number | null;
          p_comment?: string | null;
        };
        Returns: string;
      };
      copy_public_training_set: { Args: { p_publication_id: string }; Returns: string };
      confirm_contest_score: { Args: { p_assignment_id: string }; Returns: undefined };
      freeze_contest: { Args: { p_assignment_id: string; p_frozen: boolean }; Returns: undefined };
      mark_notification_read: { Args: { p_notification_id: string }; Returns: undefined };
      list_marketplace: {
        Args: { p_query?: string | null; p_category?: string | null; p_limit?: number; p_offset?: number };
        Returns: Json;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
  app_private: {
    Tables: { [_ in never]: never };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

/* -------------------------------------------------------------------------- */
/* convenience exports                                                        */
/* -------------------------------------------------------------------------- */

export type PublicTables = Database["public"]["Tables"];
export type TrainingTables = Database["training"]["Tables"];
export type TrainingViews = Database["training"]["Views"];
export type PublicFunctions = Database["public"]["Functions"];
export type TrainingFunctions = Database["training"]["Functions"];

export type Row<T> = T extends { Row: infer R } ? R : never;

export type Profile = PublicTables["profiles"]["Row"];
export type Organization = PublicTables["organizations"]["Row"];
export type OrganizationMember = PublicTables["organization_members"]["Row"];

export type ClassMember = PublicTables["class_members"]["Row"];
export type Invite = PublicTables["invites"]["Row"];

export type OjPlatform = TrainingTables["oj_platforms"]["Row"];
export type Problem = TrainingTables["problems"]["Row"];
export type Tag = TrainingTables["tags"]["Row"];
export type TrainingSet = TrainingTables["training_sets"]["Row"];
export type TrainingSetVersion = TrainingTables["training_set_versions"]["Row"];
export type TrainingSetSection = TrainingTables["training_set_sections"]["Row"];
export type TrainingSetItem = TrainingTables["training_set_items"]["Row"];
export type TrainingSetPublication = TrainingTables["training_set_publications"]["Row"];
export type Assignment = TrainingTables["assignments"]["Row"];
export type AssignmentTarget = TrainingTables["assignment_targets"]["Row"];
export type AssignmentRecipient = TrainingTables["assignment_recipients"]["Row"];
export type AssignmentItem = TrainingTables["assignment_items"]["Row"];
export type AssignmentSection = TrainingTables["assignment_sections"]["Row"];
export type StudentTaskProgress = TrainingTables["student_task_progress"]["Row"];
export type StudentSubmission = TrainingTables["student_submissions"]["Row"];
export type CoachReview = TrainingTables["coach_reviews"]["Row"];
export type ContestConfig = TrainingTables["contest_configs"]["Row"];
export type ContestScoreEvent = TrainingTables["contest_score_events"]["Row"];

export type AuditLog = TrainingTables["audit_logs"]["Row"];

export type OrgRole = OrganizationMember["role"];
export type ClassRole = ClassMember["role"];
export type PlatformRole = PublicTables["platform_roles"]["Row"]["role"];