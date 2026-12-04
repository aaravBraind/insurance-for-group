/**
 * "Raise a request" (Braind dashboard-ticketing, 5 Dec 2026): anyone signed in
 * sends a bug, change or idea, with screenshots and the page it was on. It is
 * saved in public.support_requests (migrations/ifg_support_requests.sql) and
 * posted to #int-insuranceforgroup-ivy as "InsuranceForGroup requests" through
 * n8n's Slack bot. Admins see and close every ticket under Settings → Requests.
 *
 * Same form as Braind's other dashboards (Sound Ivy, TrueDoc), so every ticket
 * is triaged the same way. IFG has no sign-off step.
 *
 * Pure: no Supabase import, so support_requests/test-raise-request.mjs can run
 * it. The calls to the n8n workflows are in ./supportRequestsApi.ts.
 */

export type RequestType = "bug" | "change" | "idea";
export type Urgency = "today" | "week" | "whenever";
export type RequestStatus = "open" | "fixed" | "wont_do";

export const TYPE_LABEL: Record<RequestType, string> = {
  bug: "Something's wrong",
  change: "Change something",
  idea: "New idea",
};

export const URGENCY_LABEL: Record<Urgency, string> = {
  today: "Today",
  week: "This week",
  whenever: "When possible",
};

/** `wont_do` is the stored value; people see "Not planned". */
export const STATUS_LABEL: Record<RequestStatus, string> = {
  open: "Open",
  fixed: "Fixed",
  wont_do: "Not planned",
};

export interface RequestForm {
  type: RequestType | null;
  problem: string;
  wanted: string;
  example: string;
  urgency: Urgency | null;
  files: File[];
  /** Send the page it was raised from. On by default. */
  onThisPage: boolean;
}

export const emptyForm = (): RequestForm => ({
  type: null,
  problem: "",
  wanted: "",
  example: "",
  urgency: null,
  files: [],
  onThisPage: true,
});

export const MAX = { problem: 2000, wanted: 2000, example: 500, imageBytes: 5 * 1024 * 1024, images: 5 } as const;
export const IMAGE_TYPES: readonly string[] = ["image/png", "image/jpeg", "image/webp"];

/** Why an image can't be attached, or null when it can. */
export function imageProblem(file: { type: string; size: number }): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return "Screenshots must be PNG, JPG or WebP images.";
  if (file.size === 0) return "That screenshot is empty.";
  if (file.size > MAX.imageBytes) return "Each screenshot must be 5 MB or smaller.";
  return null;
}

/** The first problem with the form in plain words, or null when it can be sent. */
export function checkForm(f: RequestForm): string | null {
  const problem = f.problem.trim();
  const wanted = f.wanted.trim();
  if (!f.type) return "Choose what kind of request it is.";
  if (!problem) return "Describe the problem.";
  if (problem.length > MAX.problem) return `"What's the problem?" is too long (max ${MAX.problem} characters).`;
  if (!wanted) return "Say what should happen instead.";
  if (wanted.length > MAX.wanted) return `"What should happen instead?" is too long (max ${MAX.wanted} characters).`;
  if (f.example.trim().length > MAX.example) return `"Example" is too long (max ${MAX.example} characters).`;
  if (f.files.length > MAX.images) return `Attach at most ${MAX.images} screenshots.`;
  for (const file of f.files) {
    const p = imageProblem(file);
    if (p) return p;
  }
  if (!f.urgency) return "Choose how urgent it is.";
  return null;
}

/** A pasted image arrives as "image.png"; give it a name that says when. */
export function pastedImageName(type: string, index: number, now = new Date()): string {
  const sub = type.split("/")[1];
  const ext = sub === "jpeg" ? "jpg" : sub || "png";
  const stamp = now.toISOString().slice(0, 19).replace(/[:T]/g, "-");
  return `screenshot-${stamp}${index ? `-${index + 1}` : ""}.${ext}`;
}

/**
 * The name shown for a signed-in person: their full name, else their name,
 * else one made from the email ("martin.smith@x" → "Martin Smith"). The n8n
 * workflows use the same rule (support_requests/support_requests.js), so the
 * form's "Sent as" and an admin's "Fixed by" match what Slack says.
 */
export function userDisplayName(
  user: { email?: string | null; user_metadata?: Record<string, unknown> | null } | null | undefined,
): string {
  const meta = user?.user_metadata ?? {};
  for (const key of ["full_name", "name"]) {
    const v = meta[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return (user?.email ?? "")
    .split("@")[0]
    .split(/[._-]/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

/** The toggle's label: errors happen on a page; changes and ideas are about one. */
export const onThisPageLabel = (type: RequestType | null) =>
  type === "bug" || !type ? "The error was on this page" : "It's about this page";

/** A fresh id for one form, so a retry or double click never makes two tickets. */
export const newRequestId = (): string => crypto.randomUUID();

/** A row of public.support_requests, as the Requests page reads it. */
export interface SupportRequest {
  id: number;
  created_at: string;
  created_by: string;
  reporter_name: string | null;
  reporter_email: string | null;
  type: RequestType;
  problem: string;
  wanted: string;
  example: string | null;
  urgency: Urgency;
  signed_off: "yes" | "no" | null;
  page_path: string | null;
  page_title: string | null;
  screenshots: string[];
  slack_ts: string | null;
  slack_url: string | null;
  slack_error: string | null;
  status: RequestStatus;
  status_changed_at: string | null;
  status_changed_by: string | null;
  status_source: "app" | "slack" | null;
}

/**
 * Who last changed the status, as the Requests page says it. A change made in
 * Slack is the Braind team's; a Slack handle means nothing to IFG.
 */
export function statusChangeText(r: Pick<SupportRequest, "status" | "status_changed_at" | "status_changed_by" | "status_source">): string | null {
  if (!r.status_changed_at) return null;
  const what = r.status === "open" ? "Reopened" : STATUS_LABEL[r.status];
  const by =
    r.status_source === "slack" ? " by the Braind team" : r.status_changed_by ? ` by ${r.status_changed_by}` : "";
  return `${what}${by}`;
}

/** Counts per filter for the Requests page. */
export function countByStatus(items: Pick<SupportRequest, "status">[]): Record<RequestStatus | "all", number> {
  const c = { open: 0, fixed: 0, wont_do: 0, all: items.length };
  for (const r of items) c[r.status] += 1;
  return c;
}
