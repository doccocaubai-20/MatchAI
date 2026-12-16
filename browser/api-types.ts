import type { LifestyleAnswers, LifestyleComparison } from "./cohabitation.js";

export type Habit = "sleep" | "clean" | "guests" | "pets";
export type RoomListingKind = "has-room" | "seek-together";
export type RoomListingType = "roommate" | "full-room" | "sublease";
export interface RoomListingSpecs {
  listing_type: RoomListingType;
  deposit: number | null;
  electric_price: string;
  water_price: string;
  service_fee: number | null;
  area_m2: number | null;
  room_style: string;
  private_bathroom: boolean | null;
  amenities: string[];
  house_rules: string[];
}
export type PassCategory = "furniture" | "appliance" | "kitchen" | "study" | "decor" | "other";
export type PassCondition = "like-new" | "good" | "used" | "free";
export type PassStatus = "available" | "reserved" | "sold";
export interface PassInquiry {
  id: string;
  item_id: string;
  sender_id: string;
  sender_name: string;
  message: string;
  created: number;
  risk?: RiskInfo;
}
export interface PassItem {
  id: string;
  user_id?: string;
  title: string;
  category: PassCategory;
  condition: PassCondition;
  price: number;
  original_price: number | null;
  area: string;
  pickup_note: string;
  description: string;
  author: string;
  author_verified?: boolean;
  status: PassStatus;
  created: number;
  updated: number;
  risk?: RiskInfo;
  inquiry_count?: number;
  inquiries?: PassInquiry[];
  my_inquiries?: PassInquiry[];
  photos?: string[];
}
export interface RiskInfo {
  level: "low" | "medium" | "high";
  reasons: string[];
}
export interface RoomListing {
  id: string;
  kind: RoomListingKind;
  title: string;
  area: string;
  price: number;
  slots: number;
  move_in: string;
  description: string;
  author: string;
  open: boolean;
  updated: number;
  risk?: RiskInfo;
  specs?: RoomListingSpecs;
  estimated_monthly_total?: number;
  missing_to_ask?: string[];
  photos?: string[];
}
type Ratings = Record<Habit, number>;
export type Plan = "basic" | "advance" | "premium" | "landlord";

interface Dated {
  created: number;
}
interface Identified extends Dated {
  id: string;
}
interface Budget {
  budget_min: number;
  budget_max: number;
}
interface Person extends Budget {
  name: string;
  age: number;
  area: string;
  school: string;
  hometown: string;
  gender: string;
  move_days: number;
  bio: string;
  habits: Ratings;
  updated: number;
}
export interface Profile extends Person {
  preferred_gender: string;
  smoking: boolean;
  no_smoking: boolean;
  pets: boolean;
  no_pets: boolean;
  active: boolean;
  confirmed: number;
  profile_complete: boolean;
  tolerances: Record<Habit, [number, number]>;
  weights: Ratings;
}
export interface Match extends Person {
  id: string;
  student_verified: boolean;
  saved: boolean;
  lifestyle: LifestyleComparison;
  match: {
    score: number;
    eligible: boolean;
    acceptance: number;
    you_accept: number;
    other_accept: number;
    parts: {
      acceptance: number;
      habits: number;
      budget: number;
      move: number;
      lifestyle: number | null;
      school: number | null;
      hometown: number | null;
    };
    detail_you: {
      key: Habit;
      habit: number;
      accept: [number, number];
      score: number;
    }[];
    reasons: string[];
  };
}
interface Limits {
  plan: Plan;
  limit: number;
  used: number;
  remaining: number;
  reset_at: number;
}
export interface Me {
  user: {
    id: string;
    name: string;
    email: string;
    is_admin: number;
    credits: number;
    referral_code: string;
  };
  profile: Profile;
  auth: { google: boolean; password: boolean };
  lifestyle_answers: LifestyleAnswers;
  pending_invites: number;
  messages: number;
  limits: Limits;
}
interface Pair {
  from_id: string;
  to_id: string;
  from_name: string;
  to_name: string;
}
interface Invite extends Identified, Pair {
  listing_title?: string | null;
  status: "pending" | "accepted" | "declined" | "expired" | "cancelled";
  unread: number;
  meeting_waiting: number;
}
export interface Meeting {
  id: string;
  proposer_id: string;
  starts_at: number;
  location: string;
  note: string;
  status: "pending" | "confirmed" | "declined" | "cancelled" | "expired";
}
export interface MoveInStatus {
  mine: string | null;
  other: string | null;
  confirmed: boolean;
  date: string | null;
  checkin7: string | null;
  checkin30: string | null;
}

export type InviteDeclineReasonCode =
  | "sleep"
  | "clean"
  | "guests"
  | "pets"
  | "noise"
  | "budget"
  | "area"
  | "move_time"
  | "found_someone"
  | "not_feeling"
  | "other";

export interface InviteDeclineReasonStat {
  code: string;
  label: string;
  count: number;
}

export interface InviteFeedbackStats {
  total: number;
  reasons: InviteDeclineReasonStat[];
  enough: boolean;
}


export interface House extends Identified, Pair {
  name: string;
}
interface Expense extends Identified {
  title: string;
  payer_id: string;
  author_id: string;
  amount: number;
}
interface Agreement extends Dated {
  title: string;
}
interface Reward extends Identified {
  referred_name: string;
  referrer_name: string;
  amount: number;
  status: string;
}
interface PlanRequest extends Identified {
  name: string;
  email: string;
  plan: Plan;
  note: string;
  status: string;
  credit_to_apply: number;
}
export interface SimulationItem {
  id: string;
  topic: string;
  situation: string;
  options: string[];
}
export interface SimulationAnswerItem {
  option_idx: number;
  note?: string;
}
export interface SimulationMediationResult {
  agreed: string[];
  differences: Array<{ topic: string; summary: string }>;
  compromises: Array<{ topic: string; proposal: string }>;
}

export interface AgreementClause {
  topic: string;
  clause: string;
  detail: string;
  source?: "model" | "preset" | "user";
}

export interface AgreementDocDto {
  id: string;
  invite_id: string;
  clauses: AgreementClause[];
  version: number;
  source: string;
  created: number;
  updated: number;
}

export interface AgreementState {
  doc: AgreementDocDto | null;
  clauses: AgreementClause[];
  version: number;
  my_signature: boolean;
  my_signed_at: number | null;
  other_signature: boolean;
  other_signed_at: number | null;
  other_name: string;
  is_effective: boolean;
  can_generate: boolean;
}

export interface SimulationState {
  simulation: {
    id: string;
    invite_id: string;
    status: "open" | "mediating" | "completed";
    items: SimulationItem[];
    result: SimulationMediationResult | null;
    source: "model" | "rules" | null;
    created: number;
  } | null;
  count: number;
  can_start: boolean;
  can_redo: boolean;
  my_answer: SimulationAnswerItem[] | null;
  other_answered: boolean;
  other_name: string;
  other_answer?: SimulationAnswerItem[] | null;
}
interface Ticket extends Identified {
  name: string;
  user_name: string;
  title: string;
  category: string;
  body: string;
  status: string;
}
export type VerificationDocumentType = "student_card" | "enrollment_certificate" | "citizen_id";

export interface ApiResponses {
  "/assistant/chat": AssistantResponse;
  "/assistant/confirm-listing": { id: string; already_processed?: boolean };
  "/assistant/confirm-message": {
    ok: true;
    message: string;
    message_id: string;
    invite_id: string;
    already_processed?: boolean;
  };
  "/assistant/confirm-invite": {
    ok: true;
    message: string;
    recipient_id: string;
    invite_id?: string;
    already_processed?: boolean;
  };
  "/me": Me;
  "/activity": { incoming: number; unread: number; meetings: number };
  "/student-verification": {
    request:
      | (Identified & {
          name: string;
          school: string;
          document_type: VerificationDocumentType;
          status: "pending" | "approved" | "rejected" | "expired";
          reviewed: number | null;
        })
      | null;
    profile_matches: boolean;
  };
  "/admin/student-verifications": {
    requests: (Identified & {
      name: string;
      school: string;
      document_type: VerificationDocumentType;
      profile_matches: number;
    })[];
  };
  "/discover": { profiles: Match[]; total: number; what_if?: DiscoverWhatIfOption[] };
  "/invites": { invites: Invite[] };
  "/messages": {
    messages: (Identified & {
      sender_id: string;
      body: string;
      risk?: RiskInfo;
    })[];
    can_message: boolean;
    meetings: Meeting[];
    lifestyle?: LifestyleComparison;
  };
  "/simulation": SimulationState;
  "/agreement": AgreementState;
  "/households": { houses: House[] };
  "/household": {
    house: House;
    expenses: Expense[];
    agreements: Agreement[];
    other_id: string;
    total: number;
    balance: number;
    move_in: MoveInStatus;
    checkins?: HouseholdCheckinDto[];
  };
  "/referrals": {
    code: string;
    credits: number;
    rewards: Reward[];
    ledger: (Dated & { amount: number; reason: string })[];
  };
  "/plans": { requests: PlanRequest[] };
  "/support": { tickets: Ticket[] };
  "/ticket": {
    ticket: Ticket;
    replies: (Dated & { sender_name: string; body: string })[];
  };
  "/admin/overview": {
    stats: Record<string, number>;
    plans: PlanRequest[];
    rewards: Reward[];
    tickets: Ticket[];
    reports: (Identified & {
      reason: string;
      reporter_name: string;
      reported_name: string;
      reported_id: string;
      reported_is_admin: number;
      reported_banned: number;
    })[];
    risks: (Identified & {
      kind: "listing" | "message" | "profile";
      ref_id: string;
      level: "low" | "medium" | "high";
      reasons: string[];
      source: string;
      reviewed: number;
      content_preview?: string;
      author_name?: string;
    })[];
  };
  "/admin/users": {
    users: (Identified & {
      name: string;
      email: string;
      is_admin: number;
      banned: number;
      plan: Plan;
      profile_complete: number;
      profile_visible: number;
      student_verified: number;
    })[];
    total: number;
    page: number;
    page_size: number;
  };
  "/admin/invite-feedback-stats": InviteFeedbackStats;
  "/ai/extract-profile": ExtractedProfileResponse;
  "/pass-items": { items: PassItem[]; has_more: boolean };
  "/pass-items/mine": { items: PassItem[] };
  "/pass-item": { item: PassItem; is_owner: boolean };
  "/ai/pass-helper": {
    suggested_min: number;
    suggested_max: number;
    description: string;
    tip: string;
    source: "model" | "rules";
  };
  "/ai/smart-search": SmartSearchResponse;
  "/ai/contract-scan": ContractScanResponse;
  "/ai/vision-listing": VisionListingDraftDto;
  "/ai/vision-pass": VisionPassDraftDto;
  "/households/direct-invite": { code: string; url: string; expires: number };
  "/households/checkins": { checkins: HouseholdCheckinDto[] };
}

export interface DiscoverWhatIfOption {
  id: string;
  label: string;
  added_count: number;
  action: {
    type: "filter" | "profile_nudge";
    area?: string;
    max_budget?: number;
    field?: string;
  };
}

export interface SmartSearchResponse {
  filters: {
    area?: string;
    max_budget?: number;
    max_price?: number;
    listing_type?: RoomListingType | "";
    category?: PassCategory | "";
    free_only?: boolean;
    verified?: boolean;
    q?: string;
  };
  chips: string[];
  summary: string;
}

export interface ContractFlagDto {
  level: "high" | "medium" | "ok";
  title: string;
  detail: string;
  ask: string;
}

export interface ContractScanResponse {
  overall_level: "safe" | "caution" | "warning";
  summary: string;
  flags: ContractFlagDto[];
  questions: string[];
  removed_pii: string[];
  source: "model" | "rules";
}

export interface VisionListingDraftDto {
  title: string;
  room_style: string;
  amenities: string[];
  description: string;
  tip: string;
  source: "model" | "rules";
}

export interface VisionPassDraftDto {
  title: string;
  category: PassCategory;
  condition: PassCondition;
  suggested_min: number;
  suggested_max: number;
  description: string;
  tip: string;
  source: "model" | "rules";
}

export type CheckinKind = "day7" | "day30" | "change";

export interface CheckinProposalDto {
  topic: string;
  clause: string;
  detail: string;
}

export interface HouseholdCheckinDto {
  id: string;
  kind: CheckinKind;
  status: "open" | "resolved";
  trigger_note: string;
  my_answer: { mood: number; issues: string[]; note: string } | null;
  other_answered: boolean;
  summary: string | null;
  proposals: CheckinProposalDto[];
  created: number;
  updated: number;
}

export interface ExtractedHabits {
  sleep?: number | null;
  clean?: number | null;
  guests?: number | null;
  pets?: number | null;
}

export interface ExtractedTolerances {
  sleep?: [number, number] | null;
  clean?: [number, number] | null;
  guests?: [number, number] | null;
  pets?: [number, number] | null;
}

export interface ExtractedProfileDraft {
  area: "Hà Đông" | "Thanh Xuân" | "Cầu Giấy" | null;
  budget_min: number | null;
  budget_max: number | null;
  move_days: number | null;
  smoking: boolean | null;
  no_smoking: boolean | null;
  pets: boolean | null;
  no_pets: boolean | null;
  habits: ExtractedHabits | null;
  tolerances: ExtractedTolerances | null;
}

export interface ExtractedProfileResponse {
  draft: ExtractedProfileDraft;
  evidence: Record<string, string>;
  removed: string[];
  source: "model" | "rules";
}


export interface AssistantSource {
  title: string;
  source: string;
  url: string;
}

export interface AssistantSearchResultItem {
  index: number;
  id: string;
  name: string;
  age: number;
  school: string;
  area: string;
  budget_min: number;
  budget_max: number;
  score: number;
  student_verified: boolean;
  saved: boolean;
  bio: string;
}

export interface AssistantInvitePreview {
  confirmation_token: string;
  recipient_id: string;
  recipient_name: string;
  cost: number;
  remaining_after: number;
  expires_at: number;
}

export interface AssistantMessageDraft {
  confirmation_token: string;
  invite_id: string;
  recipient_name: string;
  body: string;
  source: "model" | "rules";
  expires_at: number;
}

export type ListingDraftFields = Pick<RoomListing, "kind" | "title" | "area" | "price" | "slots" | "move_in" | "description">;

export interface AssistantListingDraft {
  confirmation_token: string;
  fields: Partial<ListingDraftFields>;
  replaces_existing: boolean;
  source: "model" | "rules";
}

export type AssistantResponse =
  | { type: "listing_draft"; text: string; draft: AssistantListingDraft }
  | {
      type: "message_recipients";
      text: string;
      recipients: Array<{ invite_id: string; name: string; created: number; listing_title: string | null }>;
      prompt: string;
    }
  | { type: "message_draft"; text: string; draft: AssistantMessageDraft }
  | {
      type: "answer";
      text: string;
      sources: AssistantSource[];
      source: "model" | "rules";
      privacy_filtered?: boolean;
    }
  | {
      type: "quota";
      text: string;
      quota: {
        plan: string;
        limit: number;
        used: number;
        remaining: number;
        reset_at: number;
      };
    }
  | {
      type: "search_results";
      text: string;
      filters: {
        area?: string;
        max_budget?: number;
        q?: string;
        hometown?: string;
        verified?: boolean;
        sort?: "newest";
      };
      search_token?: string;
      saved_profile?: { id: string; name: string };
      unsupported_criteria?: string[];
      profiles: AssistantSearchResultItem[];
    }
  | {
      type: "save_result";
      text: string;
      saved_profile: {
        id: string;
        name: string;
      };
    }
  | {
      type: "invite_preview";
      text: string;
      preview: AssistantInvitePreview;
    }
  | {
      type: "ask_clarification";
      text: string;
    }
  | {
      type: "login_required";
      text: string;
      needs_login: true;
    }
  | {
      type: "error";
      text: string;
    };

export type PilotArea = "Hà Đông" | "Thanh Xuân" | "Cầu Giấy";
export type PilotHousingStatus = "has_room" | "need_room" | "flexible";
export type PilotConsentStatus = "pending" | "accepted" | "declined" | "withdrawn";
export type PilotUnderstanding =
  | "very_clear"
  | "somewhat_clear"
  | "not_clear"
  | "not_applicable";

export interface PilotInviteCheckDto {
  valid: true;
  area_default: PilotArea | string;
  purpose: string;
  data_notice: string;
  disclosure: string;
}

export interface PilotStatusDto {
  enrolled: boolean;
  consent_status: PilotConsentStatus;
  consent_at: number | null;
  first_accepted_at: number | null;
  withdrawn_at: number | null;
  access_code_id: string | null;
  updated: number | null;
}

export interface PilotProfileDto {
  user_id: string;
  housing_status: PilotHousingStatus;
  move_in_days: number;
  budget_min: number;
  budget_max: number;
  area: PilotArea;
  habits: Record<Habit, number>;
  tolerances: Record<Habit, [number, number]>;
  gender: "Nam" | "Nữ" | "Khác" | "Không công khai";
  preferred_gender: "Nam" | "Nữ" | "Khác" | "Không quan trọng";
  smoking: boolean;
  no_smoking: boolean;
  pets: boolean;
  no_pets: boolean;
  must_have_note: string;
  school: string;
  bio: string;
  profile_complete: boolean;
  completed_at: number;
  created: number;
  updated: number;
}

export interface PilotProfileResponseDto {
  profile: PilotProfileDto | null;
  profile_complete: boolean;
}

export interface PilotSuggestionCandidateDto {
  user_id: string;
  name: string;
  housing_status: PilotHousingStatus;
  move_in_days: number;
  budget_min: number;
  budget_max: number;
  area: PilotArea;
  habits: Record<Habit, number>;
  tolerances: Record<Habit, [number, number]>;
  gender: string;
  preferred_gender: string;
  smoking: boolean;
  no_smoking: boolean;
  pets: boolean;
  no_pets: boolean;
  must_have_note: string;
  school: string;
  bio: string;
}

export interface PilotSuggestionItemDto {
  match_id: string;
  candidate: PilotSuggestionCandidateDto;
  explanation?: {
    fit_points: string;
    difference_notes: string;
    suggested_question: string;
  };
}

export interface PilotSuggestionsDto {
  match_bucket: "zero" | "one" | "two_or_more";
  match_count: number;
  ab_eligible: boolean;
  variant: "A" | "B" | null;
  suggestions: PilotSuggestionItemDto[];
  disclosure?: string;
}

export interface PilotSentInviteDto {
  id: string;
  match_id: string;
  recipient_id: string;
  recipient_name: string;
  recipient_area: PilotArea;
  status: "pending" | "accepted" | "declined";
  sender_reason: string;
  explanation_understanding: PilotUnderstanding | null;
  created: number;
  responded_at: number | null;
  updated: number;
  contact_email?: string;
}

export interface PilotReceivedInviteDto {
  id: string;
  match_id: string;
  sender_id: string;
  sender_name: string;
  sender_area: PilotArea;
  sender_profile: PilotSuggestionCandidateDto;
  status: "pending" | "accepted" | "declined";
  recipient_reason: string;
  created: number;
  responded_at: number | null;
  updated: number;
  contact_email?: string;
}

export interface PilotSkipDto {
  id: string;
  match_id: string;
  candidate_id: string;
  candidate_name: string;
  candidate_area: PilotArea;
  reason: string;
  explanation_understanding: PilotUnderstanding | null;
  created: number;
  updated: number;
}

export interface PilotInvitesBoxDto {
  sent: PilotSentInviteDto[];
  received: PilotReceivedInviteDto[];
  skips: PilotSkipDto[];
}

export interface PilotAdminCreatedCodeDto {
  id: string;
  code: string;
  label: string;
  area: PilotArea;
  active: boolean;
  expires: number | null;
  created: number;
}

export interface PilotAdminParticipantDto {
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

export interface PilotAdminProfileDto extends PilotProfileDto {
  name: string;
  access_code_id: string;
  access_code_label: string;
  consent_status: "accepted";
  consent_at: number;
  first_accepted_at: number | null;
}

export interface PilotAdminMatchDto {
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

export interface PilotAdminShortageReasonDto {
  user_id: string;
  name: string;
  area: PilotArea;
  reason: string;
  updated_by: string | null;
  created: number;
  updated: number;
}

export interface PilotCohortRateDto {
  numerator: number;
  denominator: number;
  rate: number | null;
}

export interface PilotUnderstandingBreakdownDto {
  very_clear: number;
  somewhat_clear: number;
  not_clear: number;
  not_applicable: number;
  not_answered: number;
}

export interface PilotAdminMetricsDto {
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
      accepted_to_profile_completed: PilotCohortRateDto;
      profile_completed_to_suggestions_viewed: PilotCohortRateDto;
      suggestions_viewed_to_invite_sent: PilotCohortRateDto;
      accepted_to_invite_sent: PilotCohortRateDto;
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
    variants: Record<
      "A" | "B",
      {
        assigned_eligible_users: number;
        assigned_not_yet_viewed: number;
        viewed_suggestions_users: number;
        sent_invite_users: number;
        invite_rate: number | null;
      }
    >;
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
        overall: PilotUnderstandingBreakdownDto;
        by_variant: Record<"A" | "B", PilotUnderstandingBreakdownDto>;
      };
      free_text_privacy_note: string;
    };
    limitations_note: string;
  };
}
