import { createHash, randomBytes, randomInt } from "node:crypto";
import { now, uid } from "./db.js";
import { HABITS, type Ratings, type Tolerances } from "./matching.js";
import type { Database, Queries } from "./queries.js";

export const PILOT_DEFAULT_AREA = "Hà Đông";
export const PILOT_ALLOWED_AREAS = ["Hà Đông", "Thanh Xuân", "Cầu Giấy"] as const;
export type PilotArea = (typeof PILOT_ALLOWED_AREAS)[number];
export const PILOT_HOUSING_STATUSES = [
  "has_room",
  "need_room",
  "flexible",
] as const;
export type PilotHousingStatus = (typeof PILOT_HOUSING_STATUSES)[number];
export const PILOT_GENDERS = [
  "Nam",
  "Nữ",
  "Khác",
  "Không công khai",
] as const;
export type PilotGender = (typeof PILOT_GENDERS)[number];
export const PILOT_PREFERRED_GENDERS = [
  "Nam",
  "Nữ",
  "Khác",
  "Không quan trọng",
] as const;
export type PilotPreferredGender = (typeof PILOT_PREFERRED_GENDERS)[number];
export const PILOT_DEFAULT_CODE_TTL_DAYS = 30;
const DAY_SECONDS = 86400;
const PILOT_CODE_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

export const PILOT_PUBLIC_NOTICE = {
  purpose:
    "Chương trình thử nghiệm tìm bạn ở ghép tại Hà Nội (ưu tiên Hà Đông). Hồ sơ thử nghiệm của bạn chỉ được nhóm dùng để đối chiếu thủ công sau khi bạn đồng ý hiển thị.",
  data_notice:
    "Hồ sơ thử nghiệm được tách riêng khỏi danh sách khám phá công khai. Bạn có thể xem lại hoặc rút lại sự đồng ý bất cứ lúc nào; thông tin liên hệ (email tài khoản) chỉ được chia sẻ khi cả hai bên đồng ý.",
  disclosure:
    "Nội dung ghép và giải thích tương thích do nhóm chuẩn bị thủ công từ thông tin người dùng tự khai, không phải kết quả đã được xác minh độc lập.",
} as const;

export type PilotConsentStatus = "accepted" | "declined" | "withdrawn";
export type PilotAbVariant = "A" | "B";
export type PilotMatchBucket = "zero" | "one" | "two_or_more";
export type PilotInviteStatus = "pending" | "accepted" | "declined";
export const PILOT_EXPLANATION_UNDERSTANDING_VALUES = [
  "very_clear",
  "somewhat_clear",
  "not_clear",
  "not_applicable",
] as const;
export type PilotExplanationUnderstanding =
  (typeof PILOT_EXPLANATION_UNDERSTANDING_VALUES)[number];
export type PilotEventName =
  | "invite_opened"
  | "consent_accepted"
  | "consent_declined"
  | "consent_withdrawn"
  | "profile_completed"
  | "suggestions_viewed"
  | "invite_sent"
  | "suggestion_skipped"
  | "invite_accepted"
  | "invite_declined";

export interface PilotAccessCodeRow {
  id: string;
  label: string;
  area: string;
  active: number;
  expires: number | null;
  created: number;
}

export interface PilotStatusResponse {
  enrolled: boolean;
  consent_status: "pending" | PilotConsentStatus;
  consent_at: number | null;
  first_accepted_at: number | null;
  withdrawn_at: number | null;
  access_code_id: string | null;
  updated: number | null;
}

export interface PilotInviteCheckResponse {
  valid: true;
  area_default: string;
  purpose: string;
  data_notice: string;
  disclosure: string;
}

export interface PilotConsentedParticipant {
  user_id: string;
  name: string;
  access_code_id: string;
  access_code_label: string;
  area_default: string;
  consent_status: "accepted";
  consent_at: number;
  first_accepted_at: number | null;
  profile_complete: boolean;
  created: number;
  updated: number;
}

export interface PilotProfileInput {
  housing_status: PilotHousingStatus;
  move_in_days: number;
  budget_min: number;
  budget_max: number;
  area: PilotArea;
  habits: Ratings;
  tolerances: Tolerances;
  gender: PilotGender;
  preferred_gender: PilotPreferredGender;
  smoking: boolean;
  no_smoking: boolean;
  pets: boolean;
  no_pets: boolean;
  must_have_note: string;
  school: string;
  bio: string;
}

export interface PilotProfile extends PilotProfileInput {
  user_id: string;
  profile_complete: boolean;
  completed_at: number;
  created: number;
  updated: number;
}

export interface PilotAdminProfile extends PilotProfile {
  name: string;
  access_code_id: string;
  access_code_label: string;
  consent_status: "accepted";
  consent_at: number;
  first_accepted_at: number | null;
}

export interface PilotMatchExplanationInput {
  fit_points: string;
  difference_notes: string;
  suggested_question: string;
  admin_note: string;
  display_order: number;
}

export interface PilotMatchCreateInput extends PilotMatchExplanationInput {
  participant_id: string;
  candidate_id: string;
}

export interface PilotAdminMatch {
  id: string;
  participant_id: string;
  participant_name: string;
  participant_area: PilotArea;
  candidate_id: string;
  candidate_name: string;
  candidate_area: PilotArea;
  fit_points: string;
  difference_notes: string;
  suggested_question: string;
  admin_note: string;
  display_order: number;
  created_by: string | null;
  created: number;
  updated: number;
}

export interface PilotSuggestionCandidate {
  user_id: string;
  name: string;
  housing_status: PilotHousingStatus;
  move_in_days: number;
  budget_min: number;
  budget_max: number;
  area: PilotArea;
  habits: Ratings;
  tolerances: Tolerances;
  gender: PilotGender;
  preferred_gender: PilotPreferredGender;
  smoking: boolean;
  no_smoking: boolean;
  pets: boolean;
  no_pets: boolean;
  must_have_note: string;
  school: string;
  bio: string;
}

export interface PilotSuggestionExplanation {
  fit_points: string;
  difference_notes: string;
  suggested_question: string;
}

export interface PilotSuggestionItem {
  match_id: string;
  candidate: PilotSuggestionCandidate;
  explanation?: PilotSuggestionExplanation;
}

export interface PilotSuggestionsResponse {
  match_bucket: PilotMatchBucket;
  match_count: number;
  ab_eligible: boolean;
  variant: PilotAbVariant | null;
  suggestions: PilotSuggestionItem[];
  disclosure?: string;
}

export interface PilotShortageReason {
  user_id: string;
  name: string;
  area: PilotArea;
  reason: string;
  updated_by: string | null;
  created: number;
  updated: number;
}

export interface PilotDecisionInput {
  match_id: string;
  reason: string;
  explanation_understanding: PilotExplanationUnderstanding | null;
}

export interface PilotInviteRespondInput {
  decision: "accept" | "decline";
  reason: string;
}

export interface PilotSentInvite {
  id: string;
  match_id: string;
  recipient_id: string;
  recipient_name: string;
  recipient_area: PilotArea;
  status: PilotInviteStatus;
  sender_reason: string;
  explanation_understanding: PilotExplanationUnderstanding | null;
  created: number;
  responded_at: number | null;
  updated: number;
  contact_email?: string;
}

export interface PilotReceivedInvite {
  id: string;
  match_id: string;
  sender_id: string;
  sender_name: string;
  sender_area: PilotArea;
  sender_profile: PilotSuggestionCandidate;
  status: PilotInviteStatus;
  recipient_reason: string;
  created: number;
  responded_at: number | null;
  updated: number;
  contact_email?: string;
}

export interface PilotSkipRecord {
  id: string;
  match_id: string;
  candidate_id: string;
  candidate_name: string;
  candidate_area: PilotArea;
  reason: string;
  explanation_understanding: PilotExplanationUnderstanding | null;
  created: number;
  updated: number;
}

export interface PilotCohortRate {
  numerator: number;
  denominator: number;
  rate: number | null;
}

export interface PilotUnderstandingBreakdown {
  very_clear: number;
  somewhat_clear: number;
  not_clear: number;
  not_applicable: number;
  not_answered: number;
}

export interface PilotVariantMetrics {
  assigned_eligible_users: number;
  assigned_not_yet_viewed: number;
  viewed_suggestions_users: number;
  sent_invite_users: number;
  invite_rate: number | null;
}

export interface PilotAdminMetrics {
  snapshot_at: number;
  funnel: {
    event_counts: {
      invite_opened_total: number;
      invite_opened_anonymous: number;
      invite_opened_authenticated: number;
    };
    unique_users_by_event: {
      authenticated_opened_invite: number;
      ever_accepted_consent: number;
      first_profile_completed: number;
      viewed_suggestions: number;
      sent_at_least_one_invite: number;
      ever_withdrawn_consent: number;
    };
    current_consent_snapshot: {
      accepted: number;
      accepted_unbanned: number;
      initial_declined: number;
      withdrawn: number;
    };
    identified_cohort_rates: {
      accepted_to_profile_completed: PilotCohortRate;
      profile_completed_to_suggestions_viewed: PilotCohortRate;
      suggestions_viewed_to_invite_sent: PilotCohortRate;
      accepted_to_invite_sent: PilotCohortRate;
    };
    uncomputable_rates: {
      open_to_consent: {
        rate: null;
        reason: string;
      };
    };
  };
  match_sufficiency: {
    eligible_completed_profiles: number;
    buckets: {
      zero: { count: number; rate: number | null };
      one: { count: number; rate: number | null };
      two_or_more: { count: number; rate: number | null };
    };
    shortage_notes: {
      insufficient_profiles_total: number;
      recorded_notes_count: number;
      unrecorded_count: number;
      privacy_note: string;
    };
  };
  ab_comparison: {
    excluded_below_two_matches: number;
    variants: {
      A: PilotVariantMetrics;
      B: PilotVariantMetrics;
    };
    feedback_summary: {
      invites: {
        total_records: number;
        with_sender_reason_count: number;
        without_sender_reason_count: number;
        responded_count: number;
        with_recipient_reason_count: number;
      };
      skips: {
        total_records: number;
        with_reason_count: number;
        without_reason_count: number;
      };
      explanation_understanding: {
        overall: PilotUnderstandingBreakdown;
        by_variant: {
          A: PilotUnderstandingBreakdown;
          B: PilotUnderstandingBreakdown;
        };
      };
      free_text_privacy_note: string;
    };
    limitations_note: string;
  };
}

export type PilotValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; detail: string };

interface PilotProfileRow {
  user_id: string;
  housing_status: PilotHousingStatus;
  move_in_days: number;
  budget_min: number;
  budget_max: number;
  area: PilotArea;
  habits: string;
  tolerances: string;
  gender: PilotGender;
  preferred_gender: PilotPreferredGender;
  smoking: number;
  no_smoking: number;
  pets: number;
  no_pets: number;
  must_have_note: string;
  school: string;
  bio: string;
  profile_complete: number;
  completed_at: number;
  created: number;
  updated: number;
}

interface PilotAdminProfileRow extends PilotProfileRow {
  name: string;
  access_code_id: string;
  access_code_label: string;
  consent_status: "accepted";
  consent_at: number;
  first_accepted_at: number | null;
}

export type PilotProfileValidationResult =
  | { ok: true; data: PilotProfileInput }
  | { ok: false; detail: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRatingInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 5;
}

function mapPilotProfileRow(row: PilotProfileRow): PilotProfile {
  return {
    user_id: row.user_id,
    housing_status: row.housing_status,
    move_in_days: row.move_in_days,
    budget_min: row.budget_min,
    budget_max: row.budget_max,
    area: row.area,
    habits: JSON.parse(row.habits) as Ratings,
    tolerances: JSON.parse(row.tolerances) as Tolerances,
    gender: row.gender,
    preferred_gender: row.preferred_gender,
    smoking: Boolean(row.smoking),
    no_smoking: Boolean(row.no_smoking),
    pets: Boolean(row.pets),
    no_pets: Boolean(row.no_pets),
    must_have_note: row.must_have_note,
    school: row.school,
    bio: row.bio,
    profile_complete: Boolean(row.profile_complete),
    completed_at: row.completed_at,
    created: row.created,
    updated: row.updated,
  };
}

export function validatePilotProfileInput(
  raw: unknown,
): PilotProfileValidationResult {
  if (!isPlainObject(raw)) {
    return { ok: false, detail: "Dữ liệu hồ sơ phải là một đối tượng JSON." };
  }

  const housingStatus = raw.housing_status;
  if (
    typeof housingStatus !== "string" ||
    !(PILOT_HOUSING_STATUSES as readonly string[]).includes(housingStatus)
  ) {
    return { ok: false, detail: "Tình trạng chỗ ở không hợp lệ." };
  }

  const moveInDays = raw.move_in_days;
  if (
    typeof moveInDays !== "number" ||
    !Number.isSafeInteger(moveInDays) ||
    moveInDays < 0 ||
    moveInDays > 365
  ) {
    return {
      ok: false,
      detail: "Thời điểm dự kiến chuyển vào phải là số nguyên từ 0 đến 365 ngày.",
    };
  }

  const budgetMin = raw.budget_min;
  const budgetMax = raw.budget_max;
  if (
    typeof budgetMin !== "number" ||
    !Number.isSafeInteger(budgetMin) ||
    typeof budgetMax !== "number" ||
    !Number.isSafeInteger(budgetMax) ||
    budgetMin < 300 ||
    budgetMin > budgetMax ||
    budgetMax > 30000
  ) {
    return {
      ok: false,
      detail: "Ngân sách cần là số nguyên từ 300 đến 30000 nghìn đồng/tháng và mức tối thiểu không vượt mức tối đa.",
    };
  }

  const rawArea = raw.area === undefined ? PILOT_DEFAULT_AREA : raw.area;
  if (typeof rawArea !== "string") {
    return { ok: false, detail: "Khu vực chỉ được chọn Hà Đông, Thanh Xuân hoặc Cầu Giấy." };
  }
  const area = rawArea.trim();
  if (!(PILOT_ALLOWED_AREAS as readonly string[]).includes(area)) {
    return { ok: false, detail: "Khu vực chỉ được chọn Hà Đông, Thanh Xuân hoặc Cầu Giấy." };
  }

  if (!isPlainObject(raw.habits)) {
    return { ok: false, detail: "Thói quen sinh hoạt cần đủ bốn tiêu chí." };
  }
  const habitKeys = Object.keys(raw.habits);
  if (
    habitKeys.length !== HABITS.length ||
    !HABITS.every((key) => key in (raw.habits as Record<string, unknown>))
  ) {
    return { ok: false, detail: "Thói quen sinh hoạt cần đủ bốn tiêu chí." };
  }
  const habits = {} as Ratings;
  for (const key of HABITS) {
    const val = raw.habits[key];
    if (!isRatingInt(val)) {
      return { ok: false, detail: `Thói quen ${key} cần là số nguyên từ 1 đến 5.` };
    }
    habits[key] = val;
  }

  if (!isPlainObject(raw.tolerances)) {
    return { ok: false, detail: "Điều kiện chấp nhận cần đủ bốn tiêu chí." };
  }
  const tolKeys = Object.keys(raw.tolerances);
  if (
    tolKeys.length !== HABITS.length ||
    !HABITS.every((key) => key in (raw.tolerances as Record<string, unknown>))
  ) {
    return { ok: false, detail: "Điều kiện chấp nhận cần đủ bốn tiêu chí." };
  }
  const tolerances = {} as Tolerances;
  for (const key of HABITS) {
    const val = raw.tolerances[key];
    if (
      !Array.isArray(val) ||
      val.length !== 2 ||
      !isRatingInt(val[0]) ||
      !isRatingInt(val[1]) ||
      val[0] > val[1]
    ) {
      return { ok: false, detail: `Khoảng chấp nhận ${key} không hợp lệ.` };
    }
    tolerances[key] = [val[0], val[1]];
  }

  const rawGender = raw.gender === undefined ? "Không công khai" : raw.gender;
  if (
    typeof rawGender !== "string" ||
    !(PILOT_GENDERS as readonly string[]).includes(rawGender)
  ) {
    return { ok: false, detail: "Giới tính không hợp lệ." };
  }

  const rawPreferredGender =
    raw.preferred_gender === undefined ? "Không quan trọng" : raw.preferred_gender;
  if (
    typeof rawPreferredGender !== "string" ||
    !(PILOT_PREFERRED_GENDERS as readonly string[]).includes(rawPreferredGender)
  ) {
    return { ok: false, detail: "Tùy chọn giới tính bạn ở ghép không hợp lệ." };
  }

  if (
    typeof raw.smoking !== "boolean" ||
    typeof raw.no_smoking !== "boolean" ||
    typeof raw.pets !== "boolean" ||
    typeof raw.no_pets !== "boolean"
  ) {
    return {
      ok: false,
      detail: "Các điều kiện bắt buộc về hút thuốc và thú cưng phải là giá trị đúng hoặc sai.",
    };
  }
  if (raw.smoking && raw.no_smoking) {
    return {
      ok: false,
      detail: "Bạn không thể vừa hút thuốc vừa loại trừ toàn bộ người hút thuốc.",
    };
  }
  if (raw.pets && raw.no_pets) {
    return {
      ok: false,
      detail: "Bạn không thể vừa nuôi thú cưng vừa loại trừ toàn bộ thú cưng.",
    };
  }

  const rawNote = raw.must_have_note === undefined ? "" : raw.must_have_note;
  if (typeof rawNote !== "string" || [...rawNote.trim()].length > 300) {
    return { ok: false, detail: "Ghi chú điều kiện bắt buộc tối đa 300 ký tự." };
  }
  const rawSchool = raw.school === undefined ? "" : raw.school;
  if (typeof rawSchool !== "string" || [...rawSchool.trim()].length > 120) {
    return { ok: false, detail: "Tên trường học tối đa 120 ký tự." };
  }
  const rawBio = raw.bio === undefined ? "" : raw.bio;
  if (typeof rawBio !== "string" || [...rawBio.trim()].length > 500) {
    return { ok: false, detail: "Giới thiệu ngắn tối đa 500 ký tự." };
  }

  return {
    ok: true,
    data: {
      housing_status: housingStatus as PilotHousingStatus,
      move_in_days: moveInDays,
      budget_min: budgetMin,
      budget_max: budgetMax,
      area: area as PilotArea,
      habits,
      tolerances,
      gender: rawGender as PilotGender,
      preferred_gender: rawPreferredGender as PilotPreferredGender,
      smoking: raw.smoking,
      no_smoking: raw.no_smoking,
      pets: raw.pets,
      no_pets: raw.no_pets,
      must_have_note: rawNote.trim(),
      school: rawSchool.trim(),
      bio: rawBio.trim(),
    },
  };
}

export function validatePilotMatchExplanationInput(
  raw: unknown,
): PilotValidationResult<PilotMatchExplanationInput> {
  if (!isPlainObject(raw)) {
    return { ok: false, detail: "Dữ liệu cặp ghép phải là một đối tượng JSON." };
  }
  const fitPoints = raw.fit_points;
  if (
    typeof fitPoints !== "string" ||
    [...fitPoints.trim()].length < 1 ||
    [...fitPoints.trim()].length > 600
  ) {
    return { ok: false, detail: "Điểm phù hợp cần từ 1 đến 600 ký tự." };
  }
  const differenceNotes = raw.difference_notes;
  if (
    typeof differenceNotes !== "string" ||
    [...differenceNotes.trim()].length < 1 ||
    [...differenceNotes.trim()].length > 600
  ) {
    return {
      ok: false,
      detail: "Điểm khác biệt cần cân nhắc cần từ 1 đến 600 ký tự.",
    };
  }
  const suggestedQuestion = raw.suggested_question;
  if (
    typeof suggestedQuestion !== "string" ||
    [...suggestedQuestion.trim()].length < 1 ||
    [...suggestedQuestion.trim()].length > 400
  ) {
    return { ok: false, detail: "Câu hỏi gợi ý cần từ 1 đến 400 ký tự." };
  }
  const rawAdminNote = raw.admin_note === undefined ? "" : raw.admin_note;
  if (typeof rawAdminNote !== "string" || [...rawAdminNote.trim()].length > 400) {
    return { ok: false, detail: "Ghi chú nội bộ tối đa 400 ký tự." };
  }
  const rawOrder = raw.display_order === undefined ? 1 : raw.display_order;
  if (
    typeof rawOrder !== "number" ||
    !Number.isSafeInteger(rawOrder) ||
    rawOrder < 1 ||
    rawOrder > 20
  ) {
    return { ok: false, detail: "Thứ tự hiển thị phải là số nguyên từ 1 đến 20." };
  }
  return {
    ok: true,
    data: {
      fit_points: fitPoints.trim(),
      difference_notes: differenceNotes.trim(),
      suggested_question: suggestedQuestion.trim(),
      admin_note: rawAdminNote.trim(),
      display_order: rawOrder,
    },
  };
}

export function validatePilotMatchCreateInput(
  raw: unknown,
): PilotValidationResult<PilotMatchCreateInput> {
  if (!isPlainObject(raw)) {
    return { ok: false, detail: "Dữ liệu cặp ghép phải là một đối tượng JSON." };
  }
  const participantId = raw.participant_id;
  const candidateId = raw.candidate_id;
  if (
    typeof participantId !== "string" ||
    participantId.trim().length < 1 ||
    participantId.trim().length > 80 ||
    typeof candidateId !== "string" ||
    candidateId.trim().length < 1 ||
    candidateId.trim().length > 80
  ) {
    return { ok: false, detail: "Cần cung cấp mã người tham gia và mã ứng viên hợp lệ." };
  }
  if (participantId.trim() === candidateId.trim()) {
    return { ok: false, detail: "Không thể ghép một người tham gia với chính họ." };
  }
  const explanation = validatePilotMatchExplanationInput(raw);
  if (!explanation.ok) return explanation;
  return {
    ok: true,
    data: {
      participant_id: participantId.trim(),
      candidate_id: candidateId.trim(),
      ...explanation.data,
    },
  };
}

export function validatePilotDecisionInput(
  raw: unknown,
): PilotValidationResult<PilotDecisionInput> {
  if (!isPlainObject(raw)) {
    return { ok: false, detail: "Dữ liệu gửi lên phải là một đối tượng JSON." };
  }
  const matchId = raw.match_id;
  if (
    typeof matchId !== "string" ||
    matchId.trim().length < 1 ||
    matchId.trim().length > 80
  ) {
    return { ok: false, detail: "Mã gợi ý ghép đôi không hợp lệ." };
  }
  const rawReason = raw.reason === undefined ? "" : raw.reason;
  if (typeof rawReason !== "string" || [...rawReason.trim()].length > 400) {
    return { ok: false, detail: "Lý do tối đa 400 ký tự." };
  }
  let understanding: PilotExplanationUnderstanding | null = null;
  if (
    raw.explanation_understanding !== undefined &&
    raw.explanation_understanding !== null
  ) {
    if (
      typeof raw.explanation_understanding !== "string" ||
      !(PILOT_EXPLANATION_UNDERSTANDING_VALUES as readonly string[]).includes(
        raw.explanation_understanding,
      )
    ) {
      return {
        ok: false,
        detail: "Mức độ hiểu phần giải thích không hợp lệ.",
      };
    }
    understanding =
      raw.explanation_understanding as PilotExplanationUnderstanding;
  }
  return {
    ok: true,
    data: {
      match_id: matchId.trim(),
      reason: rawReason.trim(),
      explanation_understanding: understanding,
    },
  };
}

export function validatePilotInviteRespondInput(
  raw: unknown,
): PilotValidationResult<PilotInviteRespondInput> {
  if (!isPlainObject(raw)) {
    return { ok: false, detail: "Dữ liệu phản hồi phải là một đối tượng JSON." };
  }
  if (raw.decision !== "accept" && raw.decision !== "decline") {
    return {
      ok: false,
      detail: "Quyết định phản hồi phải là accept hoặc decline.",
    };
  }
  const rawReason = raw.reason === undefined ? "" : raw.reason;
  if (typeof rawReason !== "string" || [...rawReason.trim()].length > 400) {
    return { ok: false, detail: "Lý do phản hồi tối đa 400 ký tự." };
  }
  return {
    ok: true,
    data: {
      decision: raw.decision,
      reason: rawReason.trim(),
    },
  };
}

export function hashPilotCode(rawCode: string): string {
  return createHash("sha256").update(rawCode).digest("hex");
}

export function generatePilotCode(): string {
  return randomBytes(24).toString("base64url");
}

export function isValidPilotCodeFormat(rawCode: string): boolean {
  return PILOT_CODE_PATTERN.test(rawCode);
}

export async function findActivePilotCode(
  q: Queries,
  rawCode: string,
  timestamp = now(),
): Promise<PilotAccessCodeRow | undefined> {
  const trimmed = rawCode.trim();
  if (!isValidPilotCodeFormat(trimmed)) return undefined;
  return q.get<PilotAccessCodeRow>(
    `SELECT id, label, area, active, expires, created
     FROM pilot_access_codes
     WHERE code_hash=? AND active=1 AND (expires IS NULL OR expires>?)`,
    hashPilotCode(trimmed),
    timestamp,
  );
}

export async function recordPilotEvent(
  q: Queries,
  params: {
    eventName: PilotEventName;
    userId?: string | null;
    accessCodeId?: string | null;
    metadata?: Record<string, string | number | boolean | null>;
    timestamp?: number;
  },
): Promise<void> {
  await q.run(
    `INSERT INTO pilot_events(id, event_name, user_id, access_code_id, metadata, created)
     VALUES(?,?,?,?,?,?)`,
    uid(),
    params.eventName,
    params.userId ?? null,
    params.accessCodeId ?? null,
    JSON.stringify(params.metadata ?? {}),
    params.timestamp ?? now(),
  );
}

export async function createPilotAccessCode(
  db: Database,
  adminUserId: string,
  options: {
    label?: string;
    area?: PilotArea;
    expiresInDays?: number | null;
  } = {},
) {
  const timestamp = now();
  const id = uid();
  const rawCode = generatePilotCode();
  const codeHash = hashPilotCode(rawCode);
  const label = (options.label ?? "").trim();
  const area: PilotArea = options.area ?? PILOT_DEFAULT_AREA;
  const expires =
    options.expiresInDays === null
      ? null
      : timestamp + (options.expiresInDays ?? PILOT_DEFAULT_CODE_TTL_DAYS) * DAY_SECONDS;

  await db.write(async (tx) => {
    await tx.run(
      `INSERT INTO pilot_access_codes(id, code_hash, label, area, created_by, active, expires, created)
       VALUES(?,?,?,?,?,?,?,?)`,
      id,
      codeHash,
      label,
      area,
      adminUserId,
      1,
      expires,
      timestamp,
    );
  });

  return {
    id,
    code: rawCode,
    label,
    area,
    active: true,
    expires,
    created: timestamp,
  };
}

export async function openPilotInvite(
  db: Database,
  rawCode: string,
  userId?: string | null,
): Promise<PilotInviteCheckResponse | null> {
  const timestamp = now();
  const row = await findActivePilotCode(db, rawCode, timestamp);
  if (!row) return null;

  await recordPilotEvent(db, {
    eventName: "invite_opened",
    userId: userId ?? null,
    accessCodeId: row.id,
    timestamp,
  });

  return {
    valid: true,
    area_default: row.area,
    purpose: PILOT_PUBLIC_NOTICE.purpose,
    data_notice: PILOT_PUBLIC_NOTICE.data_notice,
    disclosure: PILOT_PUBLIC_NOTICE.disclosure,
  };
}

export async function getPilotStatus(
  q: Queries,
  userId: string,
): Promise<PilotStatusResponse> {
  const row = await q.get<{
    access_code_id: string;
    consent_status: PilotConsentStatus;
    consent_at: number;
    first_accepted_at: number | null;
    withdrawn_at: number | null;
    updated: number;
  }>(
    `SELECT access_code_id, consent_status, consent_at, first_accepted_at, withdrawn_at, updated
     FROM pilot_participants
     WHERE user_id=?`,
    userId,
  );
  if (!row) {
    return {
      enrolled: false,
      consent_status: "pending",
      consent_at: null,
      first_accepted_at: null,
      withdrawn_at: null,
      access_code_id: null,
      updated: null,
    };
  }
  return {
    enrolled: true,
    consent_status: row.consent_status,
    consent_at: row.consent_at,
    first_accepted_at: row.first_accepted_at,
    withdrawn_at: row.withdrawn_at,
    access_code_id: row.access_code_id,
    updated: row.updated,
  };
}

export type PilotConsentOutcome =
  | { ok: true; status: PilotStatusResponse }
  | { ok: false; code: "missing_code" | "invalid_code" };

export async function recordPilotConsent(
  db: Database,
  params: {
    userId: string;
    consent: boolean;
    inviteCode?: string;
  },
): Promise<PilotConsentOutcome> {
  const timestamp = now();
  const providedCode = params.inviteCode?.trim();

  return db.write(async (tx) => {
    const existing = await tx.get<{
      access_code_id: string;
      consent_status: PilotConsentStatus;
      consent_at: number;
      first_accepted_at: number | null;
      withdrawn_at: number | null;
      created: number;
      updated: number;
    }>(
      `SELECT access_code_id, consent_status, consent_at, first_accepted_at, withdrawn_at, created, updated
       FROM pilot_participants WHERE user_id=?`,
      params.userId,
    );

    if (!params.consent) {
      if (existing) {
        if (existing.consent_status !== "accepted") {
          return {
            ok: true,
            status: {
              enrolled: true,
              consent_status: existing.consent_status,
              consent_at: existing.consent_at,
              first_accepted_at: existing.first_accepted_at,
              withdrawn_at: existing.withdrawn_at,
              access_code_id: existing.access_code_id,
              updated: existing.updated,
            },
          };
        }

        const preservedFirstAccepted =
          existing.first_accepted_at ?? existing.consent_at;
        await tx.run(
          "DELETE FROM pilot_invites WHERE sender_id=? OR recipient_id=?",
          params.userId,
          params.userId,
        );
        await tx.run(
          "DELETE FROM pilot_skips WHERE user_id=? OR candidate_id=?",
          params.userId,
          params.userId,
        );
        await tx.run(
          "DELETE FROM pilot_profiles WHERE user_id=?",
          params.userId,
        );
        await tx.run(
          `UPDATE pilot_participants
           SET consent_status='withdrawn', consent_at=?, first_accepted_at=?, withdrawn_at=?, updated=?
           WHERE user_id=?`,
          timestamp,
          preservedFirstAccepted,
          timestamp,
          timestamp,
          params.userId,
        );
        await recordPilotEvent(tx, {
          eventName: "consent_withdrawn",
          userId: params.userId,
          accessCodeId: existing.access_code_id,
          metadata: {
            previous_status: "accepted",
            next_status: "withdrawn",
          },
          timestamp,
        });
        return {
          ok: true,
          status: {
            enrolled: true,
            consent_status: "withdrawn",
            consent_at: timestamp,
            first_accepted_at: preservedFirstAccepted,
            withdrawn_at: timestamp,
            access_code_id: existing.access_code_id,
            updated: timestamp,
          },
        };
      }

      if (params.inviteCode === undefined || !providedCode) {
        return { ok: false, code: "missing_code" };
      }
      const codeRow = await findActivePilotCode(tx, providedCode, timestamp);
      if (!codeRow) return { ok: false, code: "invalid_code" };

      await tx.run(
        `INSERT INTO pilot_participants(
           user_id, access_code_id, consent_status, consent_at, first_accepted_at, withdrawn_at, created, updated
         ) VALUES(?,?,?,?,?,?,?,?)`,
        params.userId,
        codeRow.id,
        "declined",
        timestamp,
        null,
        null,
        timestamp,
        timestamp,
      );
      await recordPilotEvent(tx, {
        eventName: "consent_declined",
        userId: params.userId,
        accessCodeId: codeRow.id,
        metadata: {
          previous_status: "pending",
          next_status: "declined",
        },
        timestamp,
      });
      return {
        ok: true,
        status: {
          enrolled: true,
          consent_status: "declined",
          consent_at: timestamp,
          first_accepted_at: null,
          withdrawn_at: null,
          access_code_id: codeRow.id,
          updated: timestamp,
        },
      };
    }

    if (existing && existing.consent_status === "accepted") {
      if (params.inviteCode !== undefined) {
        if (!providedCode) return { ok: false, code: "invalid_code" };
        const codeRow = await findActivePilotCode(tx, providedCode, timestamp);
        if (!codeRow) return { ok: false, code: "invalid_code" };
      }
      return {
        ok: true,
        status: {
          enrolled: true,
          consent_status: "accepted",
          consent_at: existing.consent_at,
          first_accepted_at: existing.first_accepted_at ?? existing.consent_at,
          withdrawn_at: null,
          access_code_id: existing.access_code_id,
          updated: existing.updated,
        },
      };
    }

    let accessCodeId: string;
    if (params.inviteCode !== undefined) {
      if (!providedCode) {
        return { ok: false, code: existing ? "invalid_code" : "missing_code" };
      }
      const codeRow = await findActivePilotCode(tx, providedCode, timestamp);
      if (!codeRow) return { ok: false, code: "invalid_code" };
      accessCodeId = codeRow.id;
    } else if (existing) {
      const linked = await tx.get<{ id: string }>(
        `SELECT id FROM pilot_access_codes
         WHERE id=? AND active=1 AND (expires IS NULL OR expires>?)`,
        existing.access_code_id,
        timestamp,
      );
      if (!linked) return { ok: false, code: "invalid_code" };
      accessCodeId = existing.access_code_id;
    } else {
      return { ok: false, code: "missing_code" };
    }

    const previousStatus = existing ? existing.consent_status : "pending";
    const firstAcceptedAt = existing?.first_accepted_at ?? timestamp;

    if (existing) {
      await tx.run(
        `UPDATE pilot_participants
         SET access_code_id=?, consent_status='accepted', consent_at=?, first_accepted_at=?, withdrawn_at=NULL, updated=?
         WHERE user_id=?`,
        accessCodeId,
        timestamp,
        firstAcceptedAt,
        timestamp,
        params.userId,
      );
    } else {
      await tx.run(
        `INSERT INTO pilot_participants(
           user_id, access_code_id, consent_status, consent_at, first_accepted_at, withdrawn_at, created, updated
         ) VALUES(?,?,?,?,?,?,?,?)`,
        params.userId,
        accessCodeId,
        "accepted",
        timestamp,
        firstAcceptedAt,
        null,
        timestamp,
        timestamp,
      );
    }

    await recordPilotEvent(tx, {
      eventName: "consent_accepted",
      userId: params.userId,
      accessCodeId,
      metadata: {
        previous_status: previousStatus,
        next_status: "accepted",
      },
      timestamp,
    });

    return {
      ok: true,
      status: {
        enrolled: true,
        consent_status: "accepted",
        consent_at: timestamp,
        first_accepted_at: firstAcceptedAt,
        withdrawn_at: null,
        access_code_id: accessCodeId,
        updated: timestamp,
      },
    };
  });
}

export async function listConsentedPilotParticipants(
  q: Queries,
): Promise<PilotConsentedParticipant[]> {
  const rows = await q.all<
    Omit<PilotConsentedParticipant, "profile_complete"> & {
      profile_complete: number | null;
    }
  >(
    `SELECT pp.user_id, u.name, pp.access_code_id, pc.label AS access_code_label,
            pc.area AS area_default, pp.consent_status, pp.consent_at, pp.first_accepted_at,
            COALESCE(pr.profile_complete, 0) AS profile_complete,
            pp.created, pp.updated
     FROM pilot_participants pp
     JOIN users u ON u.id=pp.user_id
     JOIN pilot_access_codes pc ON pc.id=pp.access_code_id
     LEFT JOIN pilot_profiles pr ON pr.user_id=pp.user_id
     WHERE pp.consent_status='accepted' AND u.banned=0
     ORDER BY pp.consent_at DESC, pp.user_id ASC`,
  );
  return rows.map((row) => ({
    ...row,
    profile_complete: Boolean(row.profile_complete),
  }));
}

export type PilotProfileReadResult =
  | { ok: true; profile: PilotProfile | null; profile_complete: boolean }
  | { ok: false; code: "not_consented" };

export async function getOwnPilotProfile(
  q: Queries,
  userId: string,
): Promise<PilotProfileReadResult> {
  const participant = await q.get<{ consent_status: PilotConsentStatus }>(
    "SELECT consent_status FROM pilot_participants WHERE user_id=?",
    userId,
  );
  if (!participant || participant.consent_status !== "accepted") {
    return { ok: false, code: "not_consented" };
  }
  const row = await q.get<PilotProfileRow>(
    `SELECT user_id, housing_status, move_in_days, budget_min, budget_max, area,
            habits, tolerances, gender, preferred_gender, smoking, no_smoking, pets, no_pets,
            must_have_note, school, bio, profile_complete, completed_at, created, updated
     FROM pilot_profiles
     WHERE user_id=?`,
    userId,
  );
  if (!row) {
    return { ok: true, profile: null, profile_complete: false };
  }
  const profile = mapPilotProfileRow(row);
  return { ok: true, profile, profile_complete: profile.profile_complete };
}

export type PilotProfileSaveResult =
  | { ok: true; profile: PilotProfile; profile_complete: boolean }
  | { ok: false; code: "not_consented" };

export async function saveOwnPilotProfile(
  db: Database,
  userId: string,
  input: PilotProfileInput,
): Promise<PilotProfileSaveResult> {
  const timestamp = now();
  return db.write(async (tx) => {
    const participant = await tx.get<{
      consent_status: PilotConsentStatus;
      access_code_id: string;
    }>(
      "SELECT consent_status, access_code_id FROM pilot_participants WHERE user_id=?",
      userId,
    );
    if (!participant || participant.consent_status !== "accepted") {
      return { ok: false, code: "not_consented" };
    }

    const existing = await tx.get<{
      profile_complete: number;
      completed_at: number;
      created: number;
    }>(
      "SELECT profile_complete, completed_at, created FROM pilot_profiles WHERE user_id=?",
      userId,
    );

    const completedAt = existing ? existing.completed_at : timestamp;
    const createdAt = existing ? existing.created : timestamp;

    if (existing) {
      await tx.run(
        `UPDATE pilot_profiles
         SET housing_status=?, move_in_days=?, budget_min=?, budget_max=?, area=?,
             habits=?, tolerances=?, gender=?, preferred_gender=?,
             smoking=?, no_smoking=?, pets=?, no_pets=?,
             must_have_note=?, school=?, bio=?, profile_complete=1, updated=?
         WHERE user_id=?`,
        input.housing_status,
        input.move_in_days,
        input.budget_min,
        input.budget_max,
        input.area,
        JSON.stringify(input.habits),
        JSON.stringify(input.tolerances),
        input.gender,
        input.preferred_gender,
        Number(input.smoking),
        Number(input.no_smoking),
        Number(input.pets),
        Number(input.no_pets),
        input.must_have_note,
        input.school,
        input.bio,
        timestamp,
        userId,
      );
    } else {
      await tx.run(
        `INSERT INTO pilot_profiles(
           user_id, housing_status, move_in_days, budget_min, budget_max, area,
           habits, tolerances, gender, preferred_gender,
           smoking, no_smoking, pets, no_pets,
           must_have_note, school, bio, profile_complete, completed_at, created, updated
         ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        userId,
        input.housing_status,
        input.move_in_days,
        input.budget_min,
        input.budget_max,
        input.area,
        JSON.stringify(input.habits),
        JSON.stringify(input.tolerances),
        input.gender,
        input.preferred_gender,
        Number(input.smoking),
        Number(input.no_smoking),
        Number(input.pets),
        Number(input.no_pets),
        input.must_have_note,
        input.school,
        input.bio,
        1,
        completedAt,
        createdAt,
        timestamp,
      );
    }

    if (!existing || !existing.profile_complete) {
      const alreadyRecorded = await tx.get<{ id: string }>(
        "SELECT id FROM pilot_events WHERE user_id=? AND event_name='profile_completed' LIMIT 1",
        userId,
      );
      if (!alreadyRecorded) {
        await recordPilotEvent(tx, {
          eventName: "profile_completed",
          userId,
          accessCodeId: participant.access_code_id,
          metadata: {},
          timestamp,
        });
      }
    }

    return {
      ok: true,
      profile_complete: true,
      profile: {
        user_id: userId,
        ...input,
        profile_complete: true,
        completed_at: completedAt,
        created: createdAt,
        updated: timestamp,
      },
    };
  });
}

export async function listConsentedPilotProfiles(
  q: Queries,
): Promise<PilotAdminProfile[]> {
  const rows = await q.all<PilotAdminProfileRow>(
    `SELECT pr.user_id, u.name, pp.access_code_id, pc.label AS access_code_label,
            pp.consent_status, pp.consent_at, pp.first_accepted_at,
            pr.housing_status, pr.move_in_days, pr.budget_min, pr.budget_max, pr.area,
            pr.habits, pr.tolerances, pr.gender, pr.preferred_gender,
            pr.smoking, pr.no_smoking, pr.pets, pr.no_pets,
            pr.must_have_note, pr.school, pr.bio, pr.profile_complete,
            pr.completed_at, pr.created, pr.updated
     FROM pilot_profiles pr
     JOIN pilot_participants pp ON pp.user_id=pr.user_id
     JOIN users u ON u.id=pr.user_id
     JOIN pilot_access_codes pc ON pc.id=pp.access_code_id
     WHERE pp.consent_status='accepted' AND u.banned=0 AND pr.profile_complete=1
     ORDER BY pr.updated DESC, pr.user_id ASC`,
  );
  return rows.map((row) => ({
    ...mapPilotProfileRow(row),
    name: row.name,
    access_code_id: row.access_code_id,
    access_code_label: row.access_code_label,
    consent_status: row.consent_status,
    consent_at: row.consent_at,
    first_accepted_at: row.first_accepted_at,
  }));
}

interface EligiblePilotMember {
  user_id: string;
  name: string;
  area: PilotArea;
  profile_created: number;
}

async function findEligiblePilotMember(
  q: Queries,
  userId: string,
): Promise<EligiblePilotMember | undefined> {
  return q.get<EligiblePilotMember>(
    `SELECT u.id AS user_id, u.name, pr.area, pr.created AS profile_created
     FROM users u
     JOIN pilot_participants pp ON pp.user_id=u.id
     JOIN pilot_profiles pr ON pr.user_id=u.id
     WHERE u.id=? AND u.banned=0 AND pp.consent_status='accepted' AND pr.profile_complete=1`,
    userId,
  );
}

export async function listAdminPilotMatches(
  q: Queries,
  participantId?: string,
): Promise<PilotAdminMatch[]> {
  const filter = participantId?.trim();
  const sql = `SELECT m.id, m.participant_id, u1.name AS participant_name, pr1.area AS participant_area,
            m.candidate_id, u2.name AS candidate_name, pr2.area AS candidate_area,
            m.fit_points, m.difference_notes, m.suggested_question, m.admin_note,
            m.display_order, m.created_by, m.created, m.updated
     FROM pilot_matches m
     JOIN users u1 ON u1.id=m.participant_id
     JOIN pilot_participants pp1 ON pp1.user_id=m.participant_id
     JOIN pilot_profiles pr1 ON pr1.user_id=m.participant_id
     JOIN users u2 ON u2.id=m.candidate_id
     JOIN pilot_participants pp2 ON pp2.user_id=m.candidate_id
     JOIN pilot_profiles pr2 ON pr2.user_id=m.candidate_id
     WHERE u1.banned=0 AND pp1.consent_status='accepted' AND pr1.profile_complete=1
       AND u2.banned=0 AND pp2.consent_status='accepted' AND pr2.profile_complete=1
       AND m.created >= pr1.created AND m.created >= pr2.created
       ${filter ? "AND m.participant_id=?" : ""}
     ORDER BY m.participant_id ASC, m.display_order ASC, m.created ASC`;
  return filter
    ? q.all<PilotAdminMatch>(sql, filter)
    : q.all<PilotAdminMatch>(sql);
}

export type PilotMatchCreateOutcome =
  | { ok: true; match: PilotAdminMatch }
  | { ok: false; code: "ineligible_member" | "duplicate_match" };

export async function createAdminPilotMatch(
  db: Database,
  adminUserId: string,
  input: PilotMatchCreateInput,
): Promise<PilotMatchCreateOutcome> {
  const timestamp = now();
  const id = uid();
  return db.write(async (tx) => {
    const participant = await findEligiblePilotMember(tx, input.participant_id);
    const candidate = await findEligiblePilotMember(tx, input.candidate_id);
    if (!participant || !candidate) {
      return { ok: false, code: "ineligible_member" };
    }

    const existing = await tx.get<{ id: string }>(
      "SELECT id FROM pilot_matches WHERE participant_id=? AND candidate_id=?",
      input.participant_id,
      input.candidate_id,
    );
    if (existing) {
      return { ok: false, code: "duplicate_match" };
    }

    await tx.run(
      `INSERT INTO pilot_matches(
         id, participant_id, candidate_id, fit_points, difference_notes,
         suggested_question, admin_note, display_order, created_by, created, updated
       ) VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      input.participant_id,
      input.candidate_id,
      input.fit_points,
      input.difference_notes,
      input.suggested_question,
      input.admin_note,
      input.display_order,
      adminUserId,
      timestamp,
      timestamp,
    );

    return {
      ok: true,
      match: {
        id,
        participant_id: participant.user_id,
        participant_name: participant.name,
        participant_area: participant.area,
        candidate_id: candidate.user_id,
        candidate_name: candidate.name,
        candidate_area: candidate.area,
        fit_points: input.fit_points,
        difference_notes: input.difference_notes,
        suggested_question: input.suggested_question,
        admin_note: input.admin_note,
        display_order: input.display_order,
        created_by: adminUserId,
        created: timestamp,
        updated: timestamp,
      },
    };
  });
}

export type PilotMatchUpdateOutcome =
  | { ok: true; match: PilotAdminMatch }
  | { ok: false; code: "not_found" | "ineligible_member" };

export async function updateAdminPilotMatch(
  db: Database,
  matchId: string,
  input: PilotMatchExplanationInput,
): Promise<PilotMatchUpdateOutcome> {
  const timestamp = now();
  return db.write(async (tx) => {
    const existing = await tx.get<{
      id: string;
      participant_id: string;
      candidate_id: string;
      created_by: string | null;
      created: number;
    }>(
      "SELECT id, participant_id, candidate_id, created_by, created FROM pilot_matches WHERE id=?",
      matchId,
    );
    if (!existing) {
      return { ok: false, code: "not_found" };
    }

    const participant = await findEligiblePilotMember(tx, existing.participant_id);
    const candidate = await findEligiblePilotMember(tx, existing.candidate_id);
    if (
      !participant ||
      !candidate ||
      existing.created < participant.profile_created ||
      existing.created < candidate.profile_created
    ) {
      return { ok: false, code: "ineligible_member" };
    }

    await tx.run(
      `UPDATE pilot_matches
       SET fit_points=?, difference_notes=?, suggested_question=?, admin_note=?, display_order=?, updated=?
       WHERE id=?`,
      input.fit_points,
      input.difference_notes,
      input.suggested_question,
      input.admin_note,
      input.display_order,
      timestamp,
      matchId,
    );

    return {
      ok: true,
      match: {
        id: existing.id,
        participant_id: participant.user_id,
        participant_name: participant.name,
        participant_area: participant.area,
        candidate_id: candidate.user_id,
        candidate_name: candidate.name,
        candidate_area: candidate.area,
        fit_points: input.fit_points,
        difference_notes: input.difference_notes,
        suggested_question: input.suggested_question,
        admin_note: input.admin_note,
        display_order: input.display_order,
        created_by: existing.created_by,
        created: existing.created,
        updated: timestamp,
      },
    };
  });
}

export async function deleteAdminPilotMatch(
  db: Database,
  matchId: string,
): Promise<boolean> {
  return db.write(async (tx) => {
    const result = await tx.run("DELETE FROM pilot_matches WHERE id=?", matchId);
    return Number(result.changes) > 0;
  });
}

interface PilotSuggestionJoinRow {
  match_id: string;
  candidate_id: string;
  candidate_name: string;
  housing_status: PilotHousingStatus;
  move_in_days: number;
  budget_min: number;
  budget_max: number;
  area: PilotArea;
  habits: string;
  tolerances: string;
  gender: PilotGender;
  preferred_gender: PilotPreferredGender;
  smoking: number;
  no_smoking: number;
  pets: number;
  no_pets: number;
  must_have_note: string;
  school: string;
  bio: string;
  fit_points: string;
  difference_notes: string;
  suggested_question: string;
}

export type PilotSuggestionsOutcome =
  | { ok: true; data: PilotSuggestionsResponse }
  | { ok: false; code: "not_consented" | "profile_incomplete" };

export async function getPilotSuggestions(
  db: Database,
  userId: string,
): Promise<PilotSuggestionsOutcome> {
  const timestamp = now();
  return db.write(async (tx) => {
    const participant = await tx.get<{
      consent_status: PilotConsentStatus;
      access_code_id: string;
    }>(
      `SELECT pp.consent_status, pp.access_code_id
       FROM pilot_participants pp
       JOIN users u ON u.id=pp.user_id
       WHERE pp.user_id=? AND u.banned=0`,
      userId,
    );
    if (!participant || participant.consent_status !== "accepted") {
      return { ok: false, code: "not_consented" };
    }

    const ownProfile = await tx.get<{
      profile_complete: number;
      created: number;
    }>(
      "SELECT profile_complete, created FROM pilot_profiles WHERE user_id=?",
      userId,
    );
    if (!ownProfile || !ownProfile.profile_complete) {
      return { ok: false, code: "profile_incomplete" };
    }

    const rows = await tx.all<PilotSuggestionJoinRow>(
      `SELECT m.id AS match_id, m.candidate_id, u2.name AS candidate_name,
              pr2.housing_status, pr2.move_in_days, pr2.budget_min, pr2.budget_max, pr2.area,
              pr2.habits, pr2.tolerances, pr2.gender, pr2.preferred_gender,
              pr2.smoking, pr2.no_smoking, pr2.pets, pr2.no_pets,
              pr2.must_have_note, pr2.school, pr2.bio,
              m.fit_points, m.difference_notes, m.suggested_question
       FROM pilot_matches m
       JOIN users u2 ON u2.id=m.candidate_id
       JOIN pilot_participants pp2 ON pp2.user_id=m.candidate_id
       JOIN pilot_profiles pr2 ON pr2.user_id=m.candidate_id
       WHERE m.participant_id=?
         AND u2.banned=0 AND pp2.consent_status='accepted' AND pr2.profile_complete=1
         AND m.created >= ? AND m.created >= pr2.created
       ORDER BY m.display_order ASC, m.created ASC, m.id ASC`,
      userId,
      ownProfile.created,
    );

    const matchCount = rows.length;
    const matchBucket: PilotMatchBucket =
      matchCount === 0 ? "zero" : matchCount === 1 ? "one" : "two_or_more";
    const abEligible = matchCount >= 2;

    let activeVariant: PilotAbVariant | null = null;
    if (abEligible) {
      const existingAssignment = await tx.get<{ variant: PilotAbVariant }>(
        "SELECT variant FROM pilot_ab_assignments WHERE user_id=?",
        userId,
      );
      if (existingAssignment) {
        activeVariant = existingAssignment.variant;
      } else {
        const counts = await tx.get<{ count_a: number | null; count_b: number | null }>(
          `SELECT
             COALESCE(SUM(CASE WHEN variant='A' THEN 1 ELSE 0 END), 0) AS count_a,
             COALESCE(SUM(CASE WHEN variant='B' THEN 1 ELSE 0 END), 0) AS count_b
           FROM pilot_ab_assignments`,
        );
        const countA = Number(counts?.count_a ?? 0);
        const countB = Number(counts?.count_b ?? 0);
        const chosen: PilotAbVariant =
          countA < countB
            ? "A"
            : countB < countA
              ? "B"
              : randomInt(0, 2) === 0
                ? "A"
                : "B";
        await tx.run(
          "INSERT OR IGNORE INTO pilot_ab_assignments(user_id, variant, assigned_at) VALUES(?,?,?)",
          userId,
          chosen,
          timestamp,
        );
        const committed = await tx.get<{ variant: PilotAbVariant }>(
          "SELECT variant FROM pilot_ab_assignments WHERE user_id=?",
          userId,
        );
        activeVariant = committed?.variant ?? chosen;
      }
    }

    await recordPilotEvent(tx, {
      eventName: "suggestions_viewed",
      userId,
      accessCodeId: participant.access_code_id,
      metadata: {
        match_bucket: matchBucket,
        match_count: matchCount,
        ab_eligible: abEligible,
        variant: activeVariant,
      },
      timestamp,
    });

    const selected = rows.slice(0, 2);
    const includeExplanation = abEligible && activeVariant === "B";
    const suggestions: PilotSuggestionItem[] = selected.map((row) => {
      const item: PilotSuggestionItem = {
        match_id: row.match_id,
        candidate: {
          user_id: row.candidate_id,
          name: row.candidate_name,
          housing_status: row.housing_status,
          move_in_days: row.move_in_days,
          budget_min: row.budget_min,
          budget_max: row.budget_max,
          area: row.area,
          habits: JSON.parse(row.habits) as Ratings,
          tolerances: JSON.parse(row.tolerances) as Tolerances,
          gender: row.gender,
          preferred_gender: row.preferred_gender,
          smoking: Boolean(row.smoking),
          no_smoking: Boolean(row.no_smoking),
          pets: Boolean(row.pets),
          no_pets: Boolean(row.no_pets),
          must_have_note: row.must_have_note,
          school: row.school,
          bio: row.bio,
        },
      };
      if (includeExplanation) {
        item.explanation = {
          fit_points: row.fit_points,
          difference_notes: row.difference_notes,
          suggested_question: row.suggested_question,
        };
      }
      return item;
    });

    const response: PilotSuggestionsResponse = {
      match_bucket: matchBucket,
      match_count: matchCount,
      ab_eligible: abEligible,
      variant: activeVariant,
      suggestions,
    };
    if (includeExplanation) {
      response.disclosure = PILOT_PUBLIC_NOTICE.disclosure;
    }

    return { ok: true, data: response };
  });
}

export type PilotShortageSaveOutcome =
  | { ok: true; shortage_reason: PilotShortageReason }
  | { ok: false; code: "ineligible_member" | "enough_matches" };

export async function upsertAdminPilotShortageReason(
  db: Database,
  adminUserId: string,
  targetUserId: string,
  reason: string,
): Promise<PilotShortageSaveOutcome> {
  const timestamp = now();
  const cleanReason = reason.trim();
  return db.write(async (tx) => {
    const member = await findEligiblePilotMember(tx, targetUserId);
    if (!member) {
      return { ok: false, code: "ineligible_member" };
    }

    const validMatchCount = await tx.count(
      `SELECT COUNT(*)
       FROM pilot_matches m
       JOIN users u2 ON u2.id=m.candidate_id
       JOIN pilot_participants pp2 ON pp2.user_id=m.candidate_id
       JOIN pilot_profiles pr2 ON pr2.user_id=m.candidate_id
       WHERE m.participant_id=?
         AND u2.banned=0 AND pp2.consent_status='accepted' AND pr2.profile_complete=1
         AND m.created >= ? AND m.created >= pr2.created`,
      targetUserId,
      member.profile_created,
    );
    if (validMatchCount >= 2) {
      return { ok: false, code: "enough_matches" };
    }

    const existing = await tx.get<{ created: number }>(
      "SELECT created FROM pilot_shortage_notes WHERE user_id=?",
      targetUserId,
    );
    const createdAt = existing ? existing.created : timestamp;
    if (existing) {
      await tx.run(
        `UPDATE pilot_shortage_notes
         SET reason=?, updated_by=?, updated=?
         WHERE user_id=?`,
        cleanReason,
        adminUserId,
        timestamp,
        targetUserId,
      );
    } else {
      await tx.run(
        `INSERT INTO pilot_shortage_notes(user_id, reason, updated_by, created, updated)
         VALUES(?,?,?,?,?)`,
        targetUserId,
        cleanReason,
        adminUserId,
        createdAt,
        timestamp,
      );
    }

    return {
      ok: true,
      shortage_reason: {
        user_id: member.user_id,
        name: member.name,
        area: member.area,
        reason: cleanReason,
        updated_by: adminUserId,
        created: createdAt,
        updated: timestamp,
      },
    };
  });
}

export async function listAdminPilotShortageReasons(
  q: Queries,
  targetUserId?: string,
): Promise<PilotShortageReason[]> {
  const filter = targetUserId?.trim();
  const sql = `SELECT sn.user_id, u.name, pr.area, sn.reason, sn.updated_by, sn.created, sn.updated
     FROM pilot_shortage_notes sn
     JOIN users u ON u.id=sn.user_id
     JOIN pilot_participants pp ON pp.user_id=sn.user_id
     JOIN pilot_profiles pr ON pr.user_id=sn.user_id
     WHERE u.banned=0 AND pp.consent_status='accepted' AND pr.profile_complete=1
       ${filter ? "AND sn.user_id=?" : ""}
     ORDER BY sn.updated DESC, sn.user_id ASC`;
  return filter
    ? q.all<PilotShortageReason>(sql, filter)
    : q.all<PilotShortageReason>(sql);
}

export async function deleteAdminPilotShortageReason(
  db: Database,
  targetUserId: string,
): Promise<boolean> {
  return db.write(async (tx) => {
    const result = await tx.run(
      "DELETE FROM pilot_shortage_notes WHERE user_id=?",
      targetUserId,
    );
    return Number(result.changes) > 0;
  });
}

interface PilotActiveCaller {
  user_id: string;
  access_code_id: string;
  profile_created: number;
}

type PilotCallerCheck =
  | { ok: true; caller: PilotActiveCaller }
  | { ok: false; code: "not_consented" | "profile_incomplete" };

async function verifyActivePilotCaller(
  q: Queries,
  userId: string,
): Promise<PilotCallerCheck> {
  const participant = await q.get<{
    consent_status: PilotConsentStatus;
    access_code_id: string;
  }>(
    `SELECT pp.consent_status, pp.access_code_id
     FROM pilot_participants pp
     JOIN users u ON u.id=pp.user_id
     WHERE pp.user_id=? AND u.banned=0`,
    userId,
  );
  if (!participant || participant.consent_status !== "accepted") {
    return { ok: false, code: "not_consented" };
  }
  const profile = await q.get<{ profile_complete: number; created: number }>(
    "SELECT profile_complete, created FROM pilot_profiles WHERE user_id=?",
    userId,
  );
  if (!profile || !profile.profile_complete) {
    return { ok: false, code: "profile_incomplete" };
  }
  return {
    ok: true,
    caller: {
      user_id: userId,
      access_code_id: participant.access_code_id,
      profile_created: profile.created,
    },
  };
}

interface ActiveSuggestedMatchRow {
  match_id: string;
  candidate_id: string;
  candidate_name: string;
  candidate_area: PilotArea;
  candidate_email: string;
}

async function listActiveDisplayedSuggestions(
  q: Queries,
  userId: string,
  ownProfileCreated: number,
): Promise<ActiveSuggestedMatchRow[]> {
  return q.all<ActiveSuggestedMatchRow>(
    `SELECT m.id AS match_id, m.candidate_id, u2.name AS candidate_name,
            pr2.area AS candidate_area, u2.email AS candidate_email
     FROM pilot_matches m
     JOIN users u2 ON u2.id=m.candidate_id
     JOIN pilot_participants pp2 ON pp2.user_id=m.candidate_id
     JOIN pilot_profiles pr2 ON pr2.user_id=m.candidate_id
     WHERE m.participant_id=?
       AND u2.banned=0 AND pp2.consent_status='accepted' AND pr2.profile_complete=1
       AND m.created >= ? AND m.created >= pr2.created
     ORDER BY m.display_order ASC, m.created ASC, m.id ASC
     LIMIT 2`,
    userId,
    ownProfileCreated,
  );
}

export type PilotSendInviteOutcome =
  | { ok: true; invite: PilotSentInvite }
  | {
      ok: false;
      code:
        | "not_consented"
        | "profile_incomplete"
        | "not_in_suggestions"
        | "already_skipped";
    };

export async function sendPilotInvite(
  db: Database,
  userId: string,
  input: PilotDecisionInput,
): Promise<PilotSendInviteOutcome> {
  const timestamp = now();
  return db.write(async (tx) => {
    const check = await verifyActivePilotCaller(tx, userId);
    if (!check.ok) return check;
    const { caller } = check;

    const existingInvite = await tx.get<{
      id: string;
      match_id: string;
      recipient_id: string;
      recipient_name: string;
      recipient_area: PilotArea;
      recipient_email: string;
      status: PilotInviteStatus;
      sender_reason: string;
      explanation_understanding: PilotExplanationUnderstanding | null;
      created: number;
      responded_at: number | null;
      updated: number;
    }>(
      `SELECT i.id, i.match_id, i.recipient_id, u2.name AS recipient_name,
              pr2.area AS recipient_area, u2.email AS recipient_email,
              i.status, i.sender_reason, i.explanation_understanding,
              i.created, i.responded_at, i.updated
       FROM pilot_invites i
       JOIN pilot_matches m ON m.id=i.match_id
       JOIN users u2 ON u2.id=i.recipient_id
       JOIN pilot_participants pp2 ON pp2.user_id=i.recipient_id
       JOIN pilot_profiles pr2 ON pr2.user_id=i.recipient_id
       WHERE i.match_id=? AND i.sender_id=?
         AND u2.banned=0 AND pp2.consent_status='accepted' AND pr2.profile_complete=1
         AND m.created >= ? AND m.created >= pr2.created`,
      input.match_id,
      userId,
      caller.profile_created,
    );
    if (existingInvite) {
      const invite: PilotSentInvite = {
        id: existingInvite.id,
        match_id: existingInvite.match_id,
        recipient_id: existingInvite.recipient_id,
        recipient_name: existingInvite.recipient_name,
        recipient_area: existingInvite.recipient_area,
        status: existingInvite.status,
        sender_reason: existingInvite.sender_reason,
        explanation_understanding: existingInvite.explanation_understanding,
        created: existingInvite.created,
        responded_at: existingInvite.responded_at,
        updated: existingInvite.updated,
      };
      if (existingInvite.status === "accepted") {
        invite.contact_email = existingInvite.recipient_email;
      }
      return { ok: true, invite };
    }

    const displayed = await listActiveDisplayedSuggestions(
      tx,
      userId,
      caller.profile_created,
    );
    const target = displayed.find((row) => row.match_id === input.match_id);
    if (!target) {
      return { ok: false, code: "not_in_suggestions" };
    }

    const existingSkip = await tx.get<{ id: string }>(
      "SELECT id FROM pilot_skips WHERE match_id=? AND user_id=?",
      input.match_id,
      userId,
    );
    if (existingSkip) {
      return { ok: false, code: "already_skipped" };
    }

    const id = uid();
    await tx.run(
      `INSERT INTO pilot_invites(
         id, match_id, sender_id, recipient_id, status, sender_reason,
         explanation_understanding, recipient_reason, created, responded_at, updated
       ) VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      target.match_id,
      userId,
      target.candidate_id,
      "pending",
      input.reason,
      input.explanation_understanding,
      "",
      timestamp,
      null,
      timestamp,
    );

    await recordPilotEvent(tx, {
      eventName: "invite_sent",
      userId,
      accessCodeId: caller.access_code_id,
      metadata: {
        invite_id: id,
        match_id: target.match_id,
        status: "pending",
      },
      timestamp,
    });

    return {
      ok: true,
      invite: {
        id,
        match_id: target.match_id,
        recipient_id: target.candidate_id,
        recipient_name: target.candidate_name,
        recipient_area: target.candidate_area,
        status: "pending",
        sender_reason: input.reason,
        explanation_understanding: input.explanation_understanding,
        created: timestamp,
        responded_at: null,
        updated: timestamp,
      },
    };
  });
}

export type PilotSkipOutcome =
  | { ok: true; skip: PilotSkipRecord }
  | {
      ok: false;
      code:
        | "not_consented"
        | "profile_incomplete"
        | "not_in_suggestions"
        | "already_invited";
    };

export async function skipPilotSuggestion(
  db: Database,
  userId: string,
  input: PilotDecisionInput,
): Promise<PilotSkipOutcome> {
  const timestamp = now();
  return db.write(async (tx) => {
    const check = await verifyActivePilotCaller(tx, userId);
    if (!check.ok) return check;
    const { caller } = check;

    const existingSkip = await tx.get<PilotSkipRecord>(
      `SELECT s.id, s.match_id, s.candidate_id, u2.name AS candidate_name,
              pr2.area AS candidate_area, s.reason, s.explanation_understanding,
              s.created, s.updated
       FROM pilot_skips s
       JOIN pilot_matches m ON m.id=s.match_id
       JOIN users u2 ON u2.id=s.candidate_id
       JOIN pilot_participants pp2 ON pp2.user_id=s.candidate_id
       JOIN pilot_profiles pr2 ON pr2.user_id=s.candidate_id
       WHERE s.match_id=? AND s.user_id=?
         AND u2.banned=0 AND pp2.consent_status='accepted' AND pr2.profile_complete=1
         AND m.created >= ? AND m.created >= pr2.created`,
      input.match_id,
      userId,
      caller.profile_created,
    );
    if (existingSkip) {
      return { ok: true, skip: existingSkip };
    }

    const displayed = await listActiveDisplayedSuggestions(
      tx,
      userId,
      caller.profile_created,
    );
    const target = displayed.find((row) => row.match_id === input.match_id);
    if (!target) {
      return { ok: false, code: "not_in_suggestions" };
    }

    const existingInvite = await tx.get<{ id: string }>(
      "SELECT id FROM pilot_invites WHERE match_id=? AND sender_id=?",
      input.match_id,
      userId,
    );
    if (existingInvite) {
      return { ok: false, code: "already_invited" };
    }

    const id = uid();
    await tx.run(
      `INSERT INTO pilot_skips(
         id, match_id, user_id, candidate_id, reason, explanation_understanding, created, updated
       ) VALUES(?,?,?,?,?,?,?,?)`,
      id,
      target.match_id,
      userId,
      target.candidate_id,
      input.reason,
      input.explanation_understanding,
      timestamp,
      timestamp,
    );

    await recordPilotEvent(tx, {
      eventName: "suggestion_skipped",
      userId,
      accessCodeId: caller.access_code_id,
      metadata: {
        skip_id: id,
        match_id: target.match_id,
      },
      timestamp,
    });

    return {
      ok: true,
      skip: {
        id,
        match_id: target.match_id,
        candidate_id: target.candidate_id,
        candidate_name: target.candidate_name,
        candidate_area: target.candidate_area,
        reason: input.reason,
        explanation_understanding: input.explanation_understanding,
        created: timestamp,
        updated: timestamp,
      },
    };
  });
}

export type PilotInvitesListOutcome =
  | {
      ok: true;
      sent: PilotSentInvite[];
      received: PilotReceivedInvite[];
      skips: PilotSkipRecord[];
    }
  | { ok: false; code: "not_consented" | "profile_incomplete" };

export async function listOwnPilotInvites(
  q: Queries,
  userId: string,
): Promise<PilotInvitesListOutcome> {
  const check = await verifyActivePilotCaller(q, userId);
  if (!check.ok) return check;
  const { caller } = check;

  const sentRows = await q.all<{
    id: string;
    match_id: string;
    recipient_id: string;
    recipient_name: string;
    recipient_area: PilotArea;
    recipient_email: string;
    status: PilotInviteStatus;
    sender_reason: string;
    explanation_understanding: PilotExplanationUnderstanding | null;
    created: number;
    responded_at: number | null;
    updated: number;
  }>(
    `SELECT i.id, i.match_id, i.recipient_id, u2.name AS recipient_name,
            pr2.area AS recipient_area, u2.email AS recipient_email,
            i.status, i.sender_reason, i.explanation_understanding,
            i.created, i.responded_at, i.updated
     FROM pilot_invites i
     JOIN pilot_matches m ON m.id=i.match_id
     JOIN users u2 ON u2.id=i.recipient_id
     JOIN pilot_participants pp2 ON pp2.user_id=i.recipient_id
     JOIN pilot_profiles pr2 ON pr2.user_id=i.recipient_id
     WHERE i.sender_id=?
       AND u2.banned=0 AND pp2.consent_status='accepted' AND pr2.profile_complete=1
       AND m.created >= ? AND m.created >= pr2.created
     ORDER BY i.created DESC, i.id ASC`,
    userId,
    caller.profile_created,
  );

  const sent: PilotSentInvite[] = sentRows.map((row) => {
    const item: PilotSentInvite = {
      id: row.id,
      match_id: row.match_id,
      recipient_id: row.recipient_id,
      recipient_name: row.recipient_name,
      recipient_area: row.recipient_area,
      status: row.status,
      sender_reason: row.sender_reason,
      explanation_understanding: row.explanation_understanding,
      created: row.created,
      responded_at: row.responded_at,
      updated: row.updated,
    };
    if (row.status === "accepted") {
      item.contact_email = row.recipient_email;
    }
    return item;
  });

  const receivedRows = await q.all<{
    id: string;
    match_id: string;
    sender_id: string;
    sender_name: string;
    sender_email: string;
    housing_status: PilotHousingStatus;
    move_in_days: number;
    budget_min: number;
    budget_max: number;
    area: PilotArea;
    habits: string;
    tolerances: string;
    gender: PilotGender;
    preferred_gender: PilotPreferredGender;
    smoking: number;
    no_smoking: number;
    pets: number;
    no_pets: number;
    must_have_note: string;
    school: string;
    bio: string;
    status: PilotInviteStatus;
    recipient_reason: string;
    created: number;
    responded_at: number | null;
    updated: number;
  }>(
    `SELECT i.id, i.match_id, i.sender_id, u1.name AS sender_name, u1.email AS sender_email,
            pr1.housing_status, pr1.move_in_days, pr1.budget_min, pr1.budget_max, pr1.area,
            pr1.habits, pr1.tolerances, pr1.gender, pr1.preferred_gender,
            pr1.smoking, pr1.no_smoking, pr1.pets, pr1.no_pets,
            pr1.must_have_note, pr1.school, pr1.bio,
            i.status, i.recipient_reason, i.created, i.responded_at, i.updated
     FROM pilot_invites i
     JOIN pilot_matches m ON m.id=i.match_id
     JOIN users u1 ON u1.id=i.sender_id
     JOIN pilot_participants pp1 ON pp1.user_id=i.sender_id
     JOIN pilot_profiles pr1 ON pr1.user_id=i.sender_id
     WHERE i.recipient_id=?
       AND u1.banned=0 AND pp1.consent_status='accepted' AND pr1.profile_complete=1
       AND m.created >= pr1.created AND m.created >= ?
     ORDER BY i.created DESC, i.id ASC`,
    userId,
    caller.profile_created,
  );

  const received: PilotReceivedInvite[] = receivedRows.map((row) => {
    const item: PilotReceivedInvite = {
      id: row.id,
      match_id: row.match_id,
      sender_id: row.sender_id,
      sender_name: row.sender_name,
      sender_area: row.area,
      sender_profile: {
        user_id: row.sender_id,
        name: row.sender_name,
        housing_status: row.housing_status,
        move_in_days: row.move_in_days,
        budget_min: row.budget_min,
        budget_max: row.budget_max,
        area: row.area,
        habits: JSON.parse(row.habits) as Ratings,
        tolerances: JSON.parse(row.tolerances) as Tolerances,
        gender: row.gender,
        preferred_gender: row.preferred_gender,
        smoking: Boolean(row.smoking),
        no_smoking: Boolean(row.no_smoking),
        pets: Boolean(row.pets),
        no_pets: Boolean(row.no_pets),
        must_have_note: row.must_have_note,
        school: row.school,
        bio: row.bio,
      },
      status: row.status,
      recipient_reason: row.recipient_reason,
      created: row.created,
      responded_at: row.responded_at,
      updated: row.updated,
    };
    if (row.status === "accepted") {
      item.contact_email = row.sender_email;
    }
    return item;
  });

  const skips = await q.all<PilotSkipRecord>(
    `SELECT s.id, s.match_id, s.candidate_id, u2.name AS candidate_name,
            pr2.area AS candidate_area, s.reason, s.explanation_understanding,
            s.created, s.updated
     FROM pilot_skips s
     JOIN pilot_matches m ON m.id=s.match_id
     JOIN users u2 ON u2.id=s.candidate_id
     JOIN pilot_participants pp2 ON pp2.user_id=s.candidate_id
     JOIN pilot_profiles pr2 ON pr2.user_id=s.candidate_id
     WHERE s.user_id=?
       AND u2.banned=0 AND pp2.consent_status='accepted' AND pr2.profile_complete=1
       AND m.created >= ? AND m.created >= pr2.created
     ORDER BY s.created DESC, s.id ASC`,
    userId,
    caller.profile_created,
  );

  return { ok: true, sent, received, skips };
}

export type PilotRespondInviteOutcome =
  | { ok: true; invite: PilotReceivedInvite }
  | {
      ok: false;
      code:
        | "not_consented"
        | "profile_incomplete"
        | "not_found"
        | "forbidden"
        | "ineligible_pair"
        | "already_finalized";
    };

export async function respondToPilotInvite(
  db: Database,
  userId: string,
  inviteId: string,
  input: PilotInviteRespondInput,
): Promise<PilotRespondInviteOutcome> {
  const timestamp = now();
  const nextStatus: PilotInviteStatus =
    input.decision === "accept" ? "accepted" : "declined";
  return db.write(async (tx) => {
    const check = await verifyActivePilotCaller(tx, userId);
    if (!check.ok) return check;
    const { caller } = check;

    const existing = await tx.get<{
      id: string;
      match_id: string;
      sender_id: string;
      recipient_id: string;
      status: PilotInviteStatus;
      recipient_reason: string;
      created: number;
      responded_at: number | null;
      updated: number;
    }>(
      `SELECT id, match_id, sender_id, recipient_id, status, recipient_reason, created, responded_at, updated
       FROM pilot_invites WHERE id=?`,
      inviteId,
    );
    if (!existing) return { ok: false, code: "not_found" };
    if (existing.recipient_id !== userId) return { ok: false, code: "forbidden" };

    const senderRow = await tx.get<{
      sender_name: string;
      sender_email: string;
      housing_status: PilotHousingStatus;
      move_in_days: number;
      budget_min: number;
      budget_max: number;
      area: PilotArea;
      habits: string;
      tolerances: string;
      gender: PilotGender;
      preferred_gender: PilotPreferredGender;
      smoking: number;
      no_smoking: number;
      pets: number;
      no_pets: number;
      must_have_note: string;
      school: string;
      bio: string;
      profile_created: number;
      match_created: number;
    }>(
      `SELECT u1.name AS sender_name, u1.email AS sender_email,
              pr1.housing_status, pr1.move_in_days, pr1.budget_min, pr1.budget_max, pr1.area,
              pr1.habits, pr1.tolerances, pr1.gender, pr1.preferred_gender,
              pr1.smoking, pr1.no_smoking, pr1.pets, pr1.no_pets,
              pr1.must_have_note, pr1.school, pr1.bio,
              pr1.created AS profile_created, m.created AS match_created
       FROM pilot_matches m
       JOIN users u1 ON u1.id=m.participant_id
       JOIN pilot_participants pp1 ON pp1.user_id=m.participant_id
       JOIN pilot_profiles pr1 ON pr1.user_id=m.participant_id
       WHERE m.id=? AND m.participant_id=? AND m.candidate_id=?
         AND u1.banned=0 AND pp1.consent_status='accepted' AND pr1.profile_complete=1`,
      existing.match_id,
      existing.sender_id,
      existing.recipient_id,
    );
    if (
      !senderRow ||
      senderRow.match_created < senderRow.profile_created ||
      senderRow.match_created < caller.profile_created
    ) {
      return { ok: false, code: "ineligible_pair" };
    }

    const buildReceived = (
      status: PilotInviteStatus,
      recipientReason: string,
      respondedAt: number | null,
      updated: number,
    ): PilotReceivedInvite => {
      const item: PilotReceivedInvite = {
        id: existing.id,
        match_id: existing.match_id,
        sender_id: existing.sender_id,
        sender_name: senderRow.sender_name,
        sender_area: senderRow.area,
        sender_profile: {
          user_id: existing.sender_id,
          name: senderRow.sender_name,
          housing_status: senderRow.housing_status,
          move_in_days: senderRow.move_in_days,
          budget_min: senderRow.budget_min,
          budget_max: senderRow.budget_max,
          area: senderRow.area,
          habits: JSON.parse(senderRow.habits) as Ratings,
          tolerances: JSON.parse(senderRow.tolerances) as Tolerances,
          gender: senderRow.gender,
          preferred_gender: senderRow.preferred_gender,
          smoking: Boolean(senderRow.smoking),
          no_smoking: Boolean(senderRow.no_smoking),
          pets: Boolean(senderRow.pets),
          no_pets: Boolean(senderRow.no_pets),
          must_have_note: senderRow.must_have_note,
          school: senderRow.school,
          bio: senderRow.bio,
        },
        status,
        recipient_reason: recipientReason,
        created: existing.created,
        responded_at: respondedAt,
        updated,
      };
      if (status === "accepted") {
        item.contact_email = senderRow.sender_email;
      }
      return item;
    };

    if (existing.status !== "pending") {
      if (existing.status === nextStatus) {
        return {
          ok: true,
          invite: buildReceived(
            existing.status,
            existing.recipient_reason,
            existing.responded_at,
            existing.updated,
          ),
        };
      }
      return { ok: false, code: "already_finalized" };
    }

    await tx.run(
      `UPDATE pilot_invites
       SET status=?, recipient_reason=?, responded_at=?, updated=?
       WHERE id=?`,
      nextStatus,
      input.reason,
      timestamp,
      timestamp,
      existing.id,
    );

    await recordPilotEvent(tx, {
      eventName: nextStatus === "accepted" ? "invite_accepted" : "invite_declined",
      userId,
      accessCodeId: caller.access_code_id,
      metadata: {
        invite_id: existing.id,
        match_id: existing.match_id,
        status: nextStatus,
      },
      timestamp,
    });

    return {
      ok: true,
      invite: buildReceived(nextStatus, input.reason, timestamp, timestamp),
    };
  });
}

function roundRate(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.round((numerator / denominator) * 10000) / 10000;
}

function emptyUnderstandingBreakdown(): PilotUnderstandingBreakdown {
  return {
    very_clear: 0,
    somewhat_clear: 0,
    not_clear: 0,
    not_applicable: 0,
    not_answered: 0,
  };
}

function addUnderstandingCount(
  target: PilotUnderstandingBreakdown,
  value: PilotExplanationUnderstanding | null,
): void {
  if (value === null) {
    target.not_answered++;
    return;
  }
  target[value]++;
}

function intersectCount(base: Set<string>, other: Set<string>): number {
  let count = 0;
  for (const id of base) {
    if (other.has(id)) count++;
  }
  return count;
}

export async function getAdminPilotMetrics(
  q: Queries,
): Promise<PilotAdminMetrics> {
  const snapshotAt = now();

  // 1) Funnel — event-based counts & identified unique-user sets from pilot_events
  const eventRows = await q.all<{
    event_name: string;
    user_id: string | null;
    metadata: string;
  }>("SELECT event_name, user_id, metadata FROM pilot_events");

  let inviteOpenedTotal = 0;
  let inviteOpenedAnonymous = 0;
  let inviteOpenedAuthenticated = 0;
  const authOpenedUsers = new Set<string>();
  const everAcceptedUsers = new Set<string>();
  const firstCompletedUsers = new Set<string>();
  const viewedSuggestionsUsers = new Set<string>();
  const sentInviteEventUsers = new Set<string>();
  const everWithdrawnUsers = new Set<string>();
  const viewedAbByVariant: Record<PilotAbVariant, Set<string>> = {
    A: new Set<string>(),
    B: new Set<string>(),
  };

  for (const row of eventRows) {
    switch (row.event_name) {
      case "invite_opened":
        inviteOpenedTotal++;
        if (row.user_id) {
          inviteOpenedAuthenticated++;
          authOpenedUsers.add(row.user_id);
        } else {
          inviteOpenedAnonymous++;
        }
        break;
      case "consent_accepted":
        if (row.user_id) everAcceptedUsers.add(row.user_id);
        break;
      case "profile_completed":
        if (row.user_id) firstCompletedUsers.add(row.user_id);
        break;
      case "suggestions_viewed":
        if (row.user_id) {
          viewedSuggestionsUsers.add(row.user_id);
          try {
            const meta = JSON.parse(row.metadata) as Record<string, unknown>;
            if (
              meta.ab_eligible === true &&
              (meta.variant === "A" || meta.variant === "B")
            ) {
              viewedAbByVariant[meta.variant].add(row.user_id);
            }
          } catch {}
        }
        break;
      case "invite_sent":
        if (row.user_id) sentInviteEventUsers.add(row.user_id);
        break;
      case "consent_withdrawn":
        if (row.user_id) everWithdrawnUsers.add(row.user_id);
        break;
    }
  }

  const consentRows = await q.all<{
    consent_status: PilotConsentStatus;
    banned: number;
  }>(
    `SELECT pp.consent_status, u.banned
     FROM pilot_participants pp
     JOIN users u ON u.id=pp.user_id`,
  );
  let currentAccepted = 0;
  let currentAcceptedUnbanned = 0;
  let currentInitialDeclined = 0;
  let currentWithdrawn = 0;
  for (const row of consentRows) {
    if (row.consent_status === "accepted") {
      currentAccepted++;
      if (!row.banned) currentAcceptedUnbanned++;
    } else if (row.consent_status === "declined") {
      currentInitialDeclined++;
    } else if (row.consent_status === "withdrawn") {
      currentWithdrawn++;
    }
  }

  const accToProfNum = intersectCount(everAcceptedUsers, firstCompletedUsers);
  const profToViewNum = intersectCount(firstCompletedUsers, viewedSuggestionsUsers);
  const viewToSendNum = intersectCount(viewedSuggestionsUsers, sentInviteEventUsers);
  const accToSendNum = intersectCount(everAcceptedUsers, sentInviteEventUsers);

  // 2) Match sufficiency snapshot — active eligible completed profiles at query time
  const eligibleProfileRows = await q.all<{
    user_id: string;
    valid_match_count: number;
    has_shortage_note: number;
    ab_variant: PilotAbVariant | null;
  }>(
    `SELECT pr.user_id,
       (SELECT COUNT(*)
        FROM pilot_matches m
        JOIN users u2 ON u2.id=m.candidate_id
        JOIN pilot_participants pp2 ON pp2.user_id=m.candidate_id
        JOIN pilot_profiles pr2 ON pr2.user_id=m.candidate_id
        WHERE m.participant_id=pr.user_id
          AND u2.banned=0 AND pp2.consent_status='accepted' AND pr2.profile_complete=1
          AND m.created >= pr.created AND m.created >= pr2.created) AS valid_match_count,
       CASE WHEN EXISTS(
         SELECT 1 FROM pilot_shortage_notes sn WHERE sn.user_id=pr.user_id
       ) THEN 1 ELSE 0 END AS has_shortage_note,
       ab.variant AS ab_variant
     FROM pilot_profiles pr
     JOIN pilot_participants pp ON pp.user_id=pr.user_id
     JOIN users u ON u.id=pr.user_id
     LEFT JOIN pilot_ab_assignments ab ON ab.user_id=pr.user_id
     WHERE u.banned=0 AND pp.consent_status='accepted' AND pr.profile_complete=1`,
  );

  let bucketZero = 0;
  let bucketOne = 0;
  let bucketTwoOrMore = 0;
  let recordedShortageNotes = 0;
  let excludedBelowTwoAssigned = 0;
  const abAssignedEligible: Record<PilotAbVariant, Set<string>> = {
    A: new Set<string>(),
    B: new Set<string>(),
  };

  for (const row of eligibleProfileRows) {
    const count = Number(row.valid_match_count ?? 0);
    if (count === 0) {
      bucketZero++;
      if (row.has_shortage_note) recordedShortageNotes++;
      if (row.ab_variant) excludedBelowTwoAssigned++;
    } else if (count === 1) {
      bucketOne++;
      if (row.has_shortage_note) recordedShortageNotes++;
      if (row.ab_variant) excludedBelowTwoAssigned++;
    } else {
      bucketTwoOrMore++;
      if (row.ab_variant === "A" || row.ab_variant === "B") {
        abAssignedEligible[row.ab_variant].add(row.user_id);
      }
    }
  }

  const eligibleCompletedTotal = eligibleProfileRows.length;
  const insufficientTotal = bucketZero + bucketOne;

  // 3) A/B comparison & feedback summary (no free-text returned, no emails)
  const activeInviteRows = await q.all<{
    sender_id: string;
    status: PilotInviteStatus;
    sender_reason: string;
    recipient_reason: string;
    explanation_understanding: PilotExplanationUnderstanding | null;
  }>(
    `SELECT i.sender_id, i.status, i.sender_reason, i.recipient_reason, i.explanation_understanding
     FROM pilot_invites i
     JOIN pilot_matches m ON m.id=i.match_id
     JOIN users u1 ON u1.id=i.sender_id
     JOIN pilot_participants pp1 ON pp1.user_id=i.sender_id
     JOIN pilot_profiles pr1 ON pr1.user_id=i.sender_id
     JOIN users u2 ON u2.id=i.recipient_id
     JOIN pilot_participants pp2 ON pp2.user_id=i.recipient_id
     JOIN pilot_profiles pr2 ON pr2.user_id=i.recipient_id
     WHERE u1.banned=0 AND pp1.consent_status='accepted' AND pr1.profile_complete=1
       AND u2.banned=0 AND pp2.consent_status='accepted' AND pr2.profile_complete=1
       AND m.created >= pr1.created AND m.created >= pr2.created`,
  );

  const activeSkipRows = await q.all<{
    user_id: string;
    reason: string;
    explanation_understanding: PilotExplanationUnderstanding | null;
  }>(
    `SELECT s.user_id, s.reason, s.explanation_understanding
     FROM pilot_skips s
     JOIN pilot_matches m ON m.id=s.match_id
     JOIN users u1 ON u1.id=s.user_id
     JOIN pilot_participants pp1 ON pp1.user_id=s.user_id
     JOIN pilot_profiles pr1 ON pr1.user_id=s.user_id
     JOIN users u2 ON u2.id=s.candidate_id
     JOIN pilot_participants pp2 ON pp2.user_id=s.candidate_id
     JOIN pilot_profiles pr2 ON pr2.user_id=s.candidate_id
     WHERE u1.banned=0 AND pp1.consent_status='accepted' AND pr1.profile_complete=1
       AND u2.banned=0 AND pp2.consent_status='accepted' AND pr2.profile_complete=1
       AND m.created >= pr1.created AND m.created >= pr2.created`,
  );

  const activeSenders = new Set<string>();
  const understandingOverall = emptyUnderstandingBreakdown();
  const understandingByVariant: Record<PilotAbVariant, PilotUnderstandingBreakdown> = {
    A: emptyUnderstandingBreakdown(),
    B: emptyUnderstandingBreakdown(),
  };

  const abViewedDenominator: Record<PilotAbVariant, Set<string>> = {
    A: new Set<string>(),
    B: new Set<string>(),
  };
  for (const variant of ["A", "B"] as const) {
    for (const uidVal of abAssignedEligible[variant]) {
      if (viewedAbByVariant[variant].has(uidVal)) {
        abViewedDenominator[variant].add(uidVal);
      }
    }
  }

  let invitesWithSenderReason = 0;
  let invitesWithoutSenderReason = 0;
  let invitesResponded = 0;
  let invitesWithRecipientReason = 0;
  for (const row of activeInviteRows) {
    activeSenders.add(row.sender_id);
    if (row.sender_reason.trim().length > 0) invitesWithSenderReason++;
    else invitesWithoutSenderReason++;
    if (row.status === "accepted" || row.status === "declined") {
      invitesResponded++;
      if (row.recipient_reason.trim().length > 0) invitesWithRecipientReason++;
    }
    addUnderstandingCount(understandingOverall, row.explanation_understanding);
    if (abViewedDenominator.A.has(row.sender_id)) {
      addUnderstandingCount(understandingByVariant.A, row.explanation_understanding);
    } else if (abViewedDenominator.B.has(row.sender_id)) {
      addUnderstandingCount(understandingByVariant.B, row.explanation_understanding);
    }
  }

  let skipsWithReason = 0;
  let skipsWithoutReason = 0;
  for (const row of activeSkipRows) {
    if (row.reason.trim().length > 0) skipsWithReason++;
    else skipsWithoutReason++;
    addUnderstandingCount(understandingOverall, row.explanation_understanding);
    if (abViewedDenominator.A.has(row.user_id)) {
      addUnderstandingCount(understandingByVariant.A, row.explanation_understanding);
    } else if (abViewedDenominator.B.has(row.user_id)) {
      addUnderstandingCount(understandingByVariant.B, row.explanation_understanding);
    }
  }

  function buildVariantMetrics(variant: PilotAbVariant): PilotVariantMetrics {
    const assignedCount = abAssignedEligible[variant].size;
    const viewedSet = abViewedDenominator[variant];
    const viewedCount = viewedSet.size;
    const notViewedCount = assignedCount - viewedCount;
    const sentUsers = intersectCount(viewedSet, activeSenders);
    return {
      assigned_eligible_users: assignedCount,
      assigned_not_yet_viewed: notViewedCount,
      viewed_suggestions_users: viewedCount,
      sent_invite_users: sentUsers,
      invite_rate: roundRate(sentUsers, viewedCount),
    };
  }

  return {
    snapshot_at: snapshotAt,
    funnel: {
      event_counts: {
        invite_opened_total: inviteOpenedTotal,
        invite_opened_anonymous: inviteOpenedAnonymous,
        invite_opened_authenticated: inviteOpenedAuthenticated,
      },
      unique_users_by_event: {
        authenticated_opened_invite: authOpenedUsers.size,
        ever_accepted_consent: everAcceptedUsers.size,
        first_profile_completed: firstCompletedUsers.size,
        viewed_suggestions: viewedSuggestionsUsers.size,
        sent_at_least_one_invite: sentInviteEventUsers.size,
        ever_withdrawn_consent: everWithdrawnUsers.size,
      },
      current_consent_snapshot: {
        accepted: currentAccepted,
        accepted_unbanned: currentAcceptedUnbanned,
        initial_declined: currentInitialDeclined,
        withdrawn: currentWithdrawn,
      },
      identified_cohort_rates: {
        accepted_to_profile_completed: {
          numerator: accToProfNum,
          denominator: everAcceptedUsers.size,
          rate: roundRate(accToProfNum, everAcceptedUsers.size),
        },
        profile_completed_to_suggestions_viewed: {
          numerator: profToViewNum,
          denominator: firstCompletedUsers.size,
          rate: roundRate(profToViewNum, firstCompletedUsers.size),
        },
        suggestions_viewed_to_invite_sent: {
          numerator: viewToSendNum,
          denominator: viewedSuggestionsUsers.size,
          rate: roundRate(viewToSendNum, viewedSuggestionsUsers.size),
        },
        accepted_to_invite_sent: {
          numerator: accToSendNum,
          denominator: everAcceptedUsers.size,
          rate: roundRate(accToSendNum, everAcceptedUsers.size),
        },
      },
      uncomputable_rates: {
        open_to_consent: {
          rate: null,
          reason:
            "Không thể tính tỷ lệ người-mở sang người-đồng-ý vì các lượt mở liên kết ở trạng thái ẩn danh không gắn định danh người dùng và hệ thống không theo dõi IP hay dấu vân tay thiết bị.",
        },
      },
    },
    match_sufficiency: {
      eligible_completed_profiles: eligibleCompletedTotal,
      buckets: {
        zero: {
          count: bucketZero,
          rate: roundRate(bucketZero, eligibleCompletedTotal),
        },
        one: {
          count: bucketOne,
          rate: roundRate(bucketOne, eligibleCompletedTotal),
        },
        two_or_more: {
          count: bucketTwoOrMore,
          rate: roundRate(bucketTwoOrMore, eligibleCompletedTotal),
        },
      },
      shortage_notes: {
        insufficient_profiles_total: insufficientTotal,
        recorded_notes_count: recordedShortageNotes,
        unrecorded_count: insufficientTotal - recordedShortageNotes,
        privacy_note:
          "Lý do thiếu lựa chọn lưu dưới dạng văn bản tự do của quản trị viên nên API chỉ trả số lượng ghi chú đã có và chưa ghi, không trả nguyên văn hay tự suy diễn.",
      },
    },
    ab_comparison: {
      excluded_below_two_matches: excludedBelowTwoAssigned,
      variants: {
        A: buildVariantMetrics("A"),
        B: buildVariantMetrics("B"),
      },
      feedback_summary: {
        invites: {
          total_records: activeInviteRows.length,
          with_sender_reason_count: invitesWithSenderReason,
          without_sender_reason_count: invitesWithoutSenderReason,
          responded_count: invitesResponded,
          with_recipient_reason_count: invitesWithRecipientReason,
        },
        skips: {
          total_records: activeSkipRows.length,
          with_reason_count: skipsWithReason,
          without_reason_count: skipsWithoutReason,
        },
        explanation_understanding: {
          overall: understandingOverall,
          by_variant: understandingByVariant,
        },
        free_text_privacy_note:
          "Các lý do gửi, bỏ qua và phản hồi được lưu dưới dạng văn bản tự do nên API chỉ tổng hợp số bản ghi có hoặc không có lý do; không trả nguyên văn và không tự tạo phân loại.",
      },
      limitations_note:
        "Ảnh chụp dữ liệu tại thời điểm truy vấn với cỡ mẫu nhỏ; số liệu chỉ phục vụ theo dõi mô tả, không đặt ngưỡng thành công và không đưa ra kết luận thống kê giữa phiên bản A và B.",
    },
  };
}
