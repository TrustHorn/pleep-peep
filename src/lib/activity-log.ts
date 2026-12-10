export type ActivityAction =
  | "project_created"
  | "competitor_added"
  | "competitor_removed"
  | "calendar_scheduled"
  | "calendar_approved"
  | "script_generated"
  | "note_added"
  | "report_exported"
  | "member_invited"
  | "member_joined"
  | "member_removed"
  | "invite_cancelled"
  | "role_changed"
  | "workspace_created"
  | "workspace_renamed"
  | "content_status"
  | "content_rejected"
  | "project_updated"
  | "report_saved"
  | "post_added"
  | "posts_imported"
  | "comments_analyzed"
  | "ai_generated";

export type ActivityEntry = {
  id: string;
  time: string;
  date: string;
  author: string;
  authorRole: string;
  action: ActivityAction;
  title: string;
  details?: string;
  targetLink?: string;
};

export const initialActivities: ActivityEntry[] = [];
