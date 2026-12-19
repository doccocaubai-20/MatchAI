import type {
  ApiResponses,
  Habit,
  House,
  Match,
  PassCategory,
  PassCondition,
  PassItem,
  PassStatus,
  Plan,
  Profile,
  RoomListing,
  RoomListingSpecs,
  RoomListingType,
  ExtractedProfileResponse,
  SimulationItem,
  SimulationAnswerItem,
  SimulationMediationResult,
  SimulationState,
  AgreementClause,
  AgreementDocDto,
  AgreementState,
  AssistantSource,
  AssistantSearchResultItem,
  AssistantInvitePreview,
  AssistantMessageDraft,
  AssistantListingDraft,
  VerificationDocumentType,
  ContractScanResponse,
  DiscoverWhatIfOption,
  HouseholdCheckinDto,
} from "./api-types.js";
import {
  buildAdaptiveFlow,
  checkProfileConsistency,
  scenarioGroups,
  scenarios,
  type AdaptiveCard,
  type LifestyleAnswers,
} from "./cohabitation.js";
import { SCHOOL_CAMPUSES, HOMETOWNS, FORMER_HOMETOWNS, NO_SCHOOL, OTHER_SCHOOL, catalogSchool, catalogHometown, schoolCampus } from "./profile-catalog.js";
import { SCORE_WEIGHTS, roundEven } from "./match-score.js";
import {
  landingState,
  renderLandingPage,
  renderPrivacyPage,
  bindLandingBehaviors,
  cleanupLandingEffects,
} from "./landing.js";
import {
  DISCOVER_BUDGET_PRESETS,
  DISCOVER_QUICK_CHIPS,
  LISTING_BUDGET_PRESETS,
  LISTING_QUICK_CHIPS,
  PASS_BUDGET_PRESETS,
  PASS_QUICK_CHIPS,
  formatCompactPriceVnd,
  nearestUniversityForListing,
} from "./hanoi-places.js";
import {
  destroyListingsMap,
  mountListingsMap,
  renderDetailCostExtras,
  renderInteractivePhotoGallery,
  renderListingsMapSection,
  renderNearbyPassStrip,
  renderQuickFinderModal,
  resetQuickFinder,
  uxState,
  type QuickFinderGoal,
} from "./ux-enhancements.js";

type PublicView = "landing" | "auth" | "privacy";
type AuthMode = "login" | "register" | "forgot" | "reset";

const PUBLIC_ALIAS_PATHS = new Set([
  "/dang-nhap",
  "/login",
  "/dang-ky",
  "/register",
  "/quen-mat-khau",
  "/forgot-password",
  "/dat-lai-mat-khau",
  "/reset-password",
  "/quyen-rieng-tu",
  "/privacy",
  "/tin-o-ghep",
  "/pass-do",
]);

function resolvePublicRouteFromUrl(): {
  view: PublicView;
  mode: AuthMode;
  resetToken: string;
} {
  const url = new URL(location.href);
  const path = url.pathname.replace(/\/+$/, "").toLowerCase();
  const params = url.searchParams;
  const resetToken =
    params.get("token")?.trim() ||
    params.get("reset_token")?.trim() ||
    "";
  if (
    params.get("quyen-rieng-tu") === "1" ||
    path === "/quyen-rieng-tu" ||
    path === "/privacy"
  ) {
    return { view: "privacy", mode: "login", resetToken: "" };
  }
  if (
    params.get("auth") === "reset" ||
    params.has("reset_token") ||
    path === "/dat-lai-mat-khau" ||
    path === "/reset-password"
  ) {
    return { view: "auth", mode: "reset", resetToken };
  }
  if (
    params.get("auth") === "forgot" ||
    path === "/quen-mat-khau" ||
    path === "/forgot-password"
  ) {
    return { view: "auth", mode: "forgot", resetToken: "" };
  }
  if (
    params.get("register") === "1" ||
    params.get("auth") === "register" ||
    path === "/dang-ky" ||
    path === "/register"
  ) {
    return { view: "auth", mode: "register", resetToken: "" };
  }
  if (
    params.get("auth") === "login" ||
    path === "/dang-nhap" ||
    path === "/login"
  ) {
    return { view: "auth", mode: "login", resetToken: "" };
  }
  return { view: "landing", mode: "login", resetToken: "" };
}

const initialPublicRoute = resolvePublicRouteFromUrl();

const $ = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector);
const esc = (x: unknown) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const fmt = (n: number) => Number(n || 0).toLocaleString("vi-VN");
const money = (n: number) => fmt(n) + "đ";
const date = (t: number) =>
  new Date(t * 1000).toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
const ago = (t: number) => {
  let h = Math.max(0, Math.floor((Date.now() / 1000 - t) / 3600));
  return h < 1
    ? "Vừa cập nhật"
    : h < 24
      ? `${h} giờ trước`
      : `${Math.floor(h / 24)} ngày trước`;
};
const titlemap = {
  home: "Tổng quan",
  setup: "Thiết lập hồ sơ",
  discover: "Khám phá",
  listings: "Tìm trọ và ở ghép",
  "listing-detail": "Chi tiết phòng",
  "my-listing": "Tin phòng của tôi",
  "pass-market": "Chợ Pass đồ",
  "pass-detail": "Chi tiết món đồ",
  "my-pass": "Đồ pass của tôi",
  "contract-scan": "Soi hợp đồng thuê trọ",
  saved: "Hồ sơ đã lưu",
  inbox: "Tin nhắn",
  house: "Nhà chung",
  referral: "Giới thiệu bạn bè",
  plans: "Gói dịch vụ",
  support: "Trung tâm hỗ trợ",
  ticket: "Hỗ trợ chi tiết",
  chat: "Trò chuyện",
  "house-detail": "Nhà chung",
  profile: "Hồ sơ cá nhân",
  settings: "Cài đặt",
  admin: "Quản trị",
};
type Page = keyof typeof titlemap;
const traits: {
  k: Habit;
  name: string;
  question: string;
  options: readonly string[];
}[] = [
  {
    k: "sleep",
    name: "Giờ giấc sinh hoạt",
    question: "Trong 4 tuần qua, ngày thường bạn hay đi ngủ vào khung giờ nào?",
    options: ["Trước 22 giờ", "22 giờ đến trước 23 giờ", "23 giờ đến trước 0 giờ", "0 giờ đến trước 1 giờ", "Từ 1 giờ trở đi"],
  },
  {
    k: "clean",
    name: "Nhịp dọn dẹp bếp và đồ dùng",
    question: "Mấy lần nấu ăn gần đây, thực tế bạn thường rửa dọn vào lúc nào?",
    options: ["Để vài hôm khi rảnh hoặc cần dùng lại mới dọn", "Thường gom dọn sau khoảng 2 ngày", "Để qua đêm rồi dọn vào sáng hôm sau", "Dọn gọn vào cuối buổi tối cùng ngày", "Rửa dọn ngay sau khi ăn xong"],
  },
  {
    k: "guests",
    name: "Tần suất có khách",
    question: "Nhìn lại tháng vừa qua, bạn thường mời bạn bè hoặc người thân đến nhà bao lâu một lần?",
    options: ["Hầu như không mời", "Khoảng một lần mỗi tháng", "Khoảng hai đến ba lần mỗi tháng", "Khoảng một lần mỗi tuần", "Vài lần mỗi tuần trở lên"],
  },
  {
    k: "pets",
    name: "Sinh hoạt với thú cưng",
    question: "Thú cưng xuất hiện trong sinh hoạt ở nhà của bạn thường xuyên đến mức nào?",
    options: ["Không có thú cưng ở nhà", "Hiếm khi, chẳng hạn có khách mang đến", "Thỉnh thoảng trông giúp thú cưng", "Thú cưng ở nhà vài ngày mỗi tuần", "Thú cưng sống cùng nhà hằng ngày"],
  },
];
function svg(d: string, size = 19): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle">${d}</svg>`;
}

const BRAND_MARK_SVG =
  '<path d="M3 10.5 12 3l9 7.5"/><path d="M6.5 21v-5.5a2.75 2.75 0 0 1 5.5 0V21" stroke="#8be3bd"/><path d="M12 21v-5.5a2.75 2.75 0 0 1 5.5 0V21" stroke="#f0b34b"/>';

const svgPaths: Record<string, string> = {
  home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  discover: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  listings: '<rect width="16" height="20" x="4" y="2" rx="2" ry="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M8 10h.01"/><path d="M16 10h.01"/><path d="M8 14h.01"/><path d="M16 14h.01"/>',
  passBag: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  saved: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  inbox: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  house: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  referral: '<polyline points="20 12 20 22 4 22 4 12"/><rect width="20" height="5" x="2" y="7"/><line x1="12" x2="12" y1="22" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/>',
  plans: '<rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/>',
  support: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" x2="12.01" y1="17" y2="17"/>',
  profile: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
  admin: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  spark: '<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>',
  more: '<circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/><circle cx="5" cy="12" r="1.5"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  menu: '<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  send: '<line x1="22" x2="11" y1="2" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  filter: '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
  arrowRight: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  checkCircle: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
  sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
  bookmarkFilled: '<path fill="currentColor" d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
  info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  scale: '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>',
  swap: '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" x2="12" y1="2" y2="15"/>',
  loader: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  assistantPerson: '<circle cx="12" cy="9" r="3.4" fill="rgba(255,255,255,0.2)"/><path d="M5.5 20.8c.8-3.3 3.4-4.8 6.5-4.8s5.7 1.5 6.5 4.8"/><path d="M5.5 11.2v-.7a6.5 6.5 0 0 1 13 0v.7"/><rect x="3.5" y="10.4" width="2" height="3.6" rx="1" fill="currentColor"/><rect x="18.5" y="10.4" width="2" height="3.6" rx="1" fill="currentColor"/><path d="M19.2 14c0 1.2-1.2 1.8-3.2 1.9"/>'
};

const icons = {
  home: svg(svgPaths.home),
  discover: svg(svgPaths.discover),
  saved: svg(svgPaths.saved),
  inbox: svg(svgPaths.inbox),
  house: svg(svgPaths.house),
  referral: svg(svgPaths.referral),
  plans: svg(svgPaths.plans),
  support: svg(svgPaths.support),
  profile: svg(svgPaths.profile),
  settings: svg(svgPaths.settings),
  admin: svg(svgPaths.admin),
};
const conversationStarters = [
  {
    label: "Ngân sách",
    text: "Bạn dự kiến chi bao nhiêu mỗi tháng, tính cả tiền phòng và điện nước?",
  },
  {
    label: "Lịch sinh hoạt",
    text: "Bạn thường về nhà và đi ngủ lúc mấy giờ? Có điều gì bạn muốn thống nhất trước khi ở chung không?",
  },
  {
    label: "Thời điểm chuyển",
    text: "Bạn muốn chuyển vào khoảng ngày nào? Bạn đã có phòng hay muốn cùng tìm phòng?",
  },
] as const;
const adminSections = {
  users: "Người dùng",
  student: "Xác minh giấy tờ",
  risks: "Cảnh báo rủi ro",
  tickets: "Hỗ trợ",
  reports: "Báo cáo",
  plans: "Nâng cấp",
  rewards: "Giới thiệu",
  results: "Kết quả",
} as const;
type AdminSection = keyof typeof adminSections;
const inviteDeclineReasons: Record<string, string> = {
  sleep: "Giờ giấc sinh hoạt",
  clean: "Mức độ sạch sẽ, dọn dẹp",
  guests: "Dẫn bạn bè/khách về phòng",
  pets: "Nuôi thú cưng",
  noise: "Tiếng ồn / không gian yên tĩnh",
  budget: "Ngân sách không phù hợp",
  area: "Khu vực không thuận tiện",
  move_time: "Thời gian chuyển vào không khớp",
  found_someone: "Đã tìm được người ở ghép",
  not_feeling: "Chưa thấy phù hợp",
  other: "Lý do khác",
};
const assistanceTitles = {
  bio: "Viết lời giới thiệu",
  match: "Giải thích độ phù hợp",
  starter: "Soạn lời mở đầu",
  questions: "Chuẩn bị trước khi xem phòng",
} as const;
type AssistanceTask = keyof typeof assistanceTitles;
type AiResult = { text: string; source: "model" | "rules" };
type AiDraft = {
  task: AssistanceTask;
  pending: boolean;
  result?: AiResult;
  error?: string;
};

interface HistoryEntry {
  appPage: Page;
  listingId?: string | null;
  passId?: string | null;
  chatId?: string | null;
  houseId?: string | null;
  ticketId?: string | null;
  setupRecheck?: boolean;
  profileTab?: ViewState["profileTab"];
}

interface ListingFormDraft {
  spec_listing_type: RoomListingType;
  kind: "has-room" | "seek-together" | "";
  title: string;
  area: string;
  price: string;
  slots: string;
  move_in: string;
  description: string;
  publish: boolean;
  spec_deposit: string;
  spec_service_fee: string;
  spec_electric_price: string;
  spec_water_price: string;
  spec_room_style: string;
  spec_area_m2: string;
  spec_private_bathroom: string;
  amenities: string[];
  house_rules: string[];
}

interface PassFormDraft {
  title: string;
  category: string;
  condition: string;
  original_price: string;
  price: string;
  months_used: string;
  area: string;
  pickup_note: string;
  description: string;
}

interface ViewState {
  me: ApiResponses["/me"] | null;
  page: Page;
  area: string;
  search: string;
  hometownFilter: string;
  maxBudget: number;
  showOther: boolean;
  verifiedOnly: boolean;
  discoverSort: "match" | "newest";
  discover: ApiResponses["/discover"] | null;
  recommendations: ApiResponses["/discover"] | null;
  compareIds: Set<string>;
  setupStep: number;
  setupError: string;
  setupRecheck: boolean;
  setupMode: "full";
  vrangeExpanded: Partial<Record<Habit, boolean>>;
  pageHistory: HistoryEntry[];
  listingDraft: ListingFormDraft | null;
  listingDraftDirty: boolean;
  listingOptionalOpen: boolean;
  listingPhotoOpen: boolean;
  passDraft: PassFormDraft | null;
  passDraftDirty: boolean;
  passOptionalOpen: boolean;
  passPhotoOpen: boolean;
  savedProfiles: ApiResponses["/discover"] | null;
  invites: ApiResponses["/invites"] | null;
  inboxFilter: "all" | "attention" | "accepted";
  activity: ApiResponses["/activity"] | null;
  houses: House[];
  houseId: string | null;
  house: ApiResponses["/household"] | null;
  chat: ApiResponses["/messages"] | null;
  chatId: string | null;
  chatDrafts: Map<string, string>;
  viewingQuestions: Map<string, AiResult>;
  sendingChats: Set<string>;
  simulation: SimulationState | null;
  simStarting: boolean;
  simSubmitting: boolean;
  simDraftAnswers: Record<number, number>;
  simDraftNotes: Record<number, string>;
  agreement: AgreementState | null;
  agreementGenerating: boolean;
  agreementSigning: boolean;
  agreementEditingIdx: number | null;
  agreementAdding: boolean;
  referrals: ApiResponses["/referrals"] | null;
  plans: ApiResponses["/plans"] | null;
  admin: ApiResponses["/admin/overview"] | null;
  adminUsers: ApiResponses["/admin/users"] | null;
  inviteFeedbackStats: ApiResponses["/admin/invite-feedback-stats"] | null;
  adminSection: AdminSection;
  adminUserFilter: { q: string; status: string; page: number };
  verification: ApiResponses["/student-verification"] | null;
  verificationQueue: ApiResponses["/admin/student-verifications"] | null;
  support: ApiResponses["/support"] | null;
  ticket: ApiResponses["/ticket"] | null;
  ticketId: string | null;
  dialog: { type: string; id?: string; plan?: Plan; ai?: AiDraft; reasons?: string[] } | null;
  publicView: PublicView;
  loginMode: AuthMode;
  resetToken: string;
  forgotNotice: string;
  forgotDelivery: "email" | "console" | "unavailable" | "";
  resetStatusMessage: string;
  resetStatusError: boolean;
  authNotice: string;
  googleEnabled: boolean;
  mobile: boolean;
  profileDraft: Profile | null;
  lifestyleDraft: LifestyleAnswers;
  busy: boolean;
  listingId: string | null;
  listingReturn: string | null;
  listingDetail: RoomListing | null;
  listingResults: { listings: RoomListing[]; has_more: boolean } | null;
  homeListings: RoomListing[] | null;
  listingFilters: { kind: string; listing_type: string; q: string; max_price: string; offset: number };
  myListing: RoomListing | null;
  listingLoading: boolean;
  listingError: string;
  passId: string | null;
  passReturn: string | null;
  passDetail: { item: PassItem; is_owner: boolean } | null;
  passResults: { items: PassItem[]; has_more: boolean } | null;
  myPassItems: PassItem[] | null;
  passFilters: { category: string; condition: string; area: string; q: string; max_price: string; free_only: boolean; offset: number };
  passLoading: boolean;
  passError: string;
  passHelperLoading: boolean;
  passHelperResult: ApiResponses["/ai/pass-helper"] | null;
  aiExtractText: string;
  aiExtractConsent: boolean;
  aiExtractLoading: boolean;
  aiExtractError: string;
  aiExtractRemoved: string[];
  aiExtractSource: "model" | "rules" | null;
  aiExtracted: ExtractedProfileResponse | null;
  profileTab: "basics" | "habits" | "lifestyle" | "verification";
  studentCardPreview: string | null;
  smartSearchQuery: Record<"discover" | "listings" | "pass", string>;
  smartSearchChips: Record<"discover" | "listings" | "pass", string[]>;
  smartSearchLoading: boolean;
  contractText: string;
  contractLoading: boolean;
  contractResult: ContractScanResponse | null;
  visionLoading: boolean;
  photoUploading: boolean;
  directInvite: { code: string; url: string; expires: number } | null;
  pendingJoinCode: string | null;
  checkinSubmitting: boolean;
}
const S: ViewState = {
  me: null,
  page: "home",
  area: "",
  search: "",
  hometownFilter: "",
  maxBudget: 0,
  showOther: false,
  verifiedOnly: false,
  discoverSort: "match",
  discover: null,
  recommendations: null,
  homeListings: null,
  compareIds: new Set(),
  setupStep: 0,
  setupError: "",
  setupRecheck: false,
  setupMode: "full",
  vrangeExpanded: {},
  pageHistory: [],
  listingDraft: null,
  listingDraftDirty: false,
  listingOptionalOpen: false,
  listingPhotoOpen: false,
  passDraft: null,
  passDraftDirty: false,
  passOptionalOpen: false,
  passPhotoOpen: false,
  savedProfiles: null,
  invites: null,
  inboxFilter: "all",
  activity: null,
  houses: [],
  houseId: null,
  house: null,
  chat: null,
  chatId: null,
  chatDrafts: new Map(),
  viewingQuestions: new Map(),
  sendingChats: new Set(),
  simulation: null,
  simStarting: false,
  simSubmitting: false,
  simDraftAnswers: {},
  simDraftNotes: {},
  agreement: null,
  agreementGenerating: false,
  agreementSigning: false,
  agreementEditingIdx: null,
  agreementAdding: false,
  referrals: null,
  plans: null,
  admin: null,
  adminUsers: null,
  inviteFeedbackStats: null,
  adminSection: "users",
  adminUserFilter: { q: "", status: "all", page: 1 },
  verification: null,
  verificationQueue: null,
  support: null,
  ticket: null,
  ticketId: null,
  dialog: null,
  publicView: initialPublicRoute.view,
  loginMode: initialPublicRoute.mode,
  resetToken: initialPublicRoute.resetToken,
  forgotNotice: "",
  forgotDelivery: "",
  resetStatusMessage: "",
  resetStatusError: false,
  authNotice: "",
  googleEnabled: false,
  mobile: false,
  profileDraft: null,
  lifestyleDraft: {},
  busy: false,
  listingId: null,
  listingReturn: null,
  listingDetail: null,
  listingResults: null,
  listingFilters: { kind: "", listing_type: "", q: "", max_price: "", offset: 0 },
  myListing: null,
  listingLoading: false,
  listingError: "",
  passId: null,
  passReturn: null,
  passDetail: null,
  passResults: null,
  myPassItems: null,
  passFilters: { category: "", condition: "", area: "", q: "", max_price: "", free_only: false, offset: 0 },
  passLoading: false,
  passError: "",
  passHelperLoading: false,
  passHelperResult: null,
  aiExtractText: "",
  aiExtractConsent: true,
  aiExtractLoading: false,
  aiExtractError: "",
  aiExtractRemoved: [],
  aiExtractSource: null,
  aiExtracted: null,
  profileTab: "basics",
  studentCardPreview: null,
  smartSearchQuery: { discover: "", listings: "", pass: "" },
  smartSearchChips: { discover: [], listings: [], pass: [] },
  smartSearchLoading: false,
  contractText: "",
  contractLoading: false,
  contractResult: null,
  visionLoading: false,
  photoUploading: false,
  directInvite: null,
  pendingJoinCode: null,
  checkinSubmitting: false,
};
const root = $("#root");
let discoverRequest = 0;
async function api<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let response;
  try {
    response = await fetch("/api" + path, {
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      ...options,
    });
  } catch (e) {
    throw Error(
      "Không kết nối được máy chủ. Vui lòng mở website thông qua chương trình chạy máy chủ, không mở file HTML trực tiếp.",
    );
  }
  let body;
  try {
    body = await response.json();
  } catch {
    body = {};
  }
  if (!response.ok) {
    const msg = Array.isArray(body.detail)
      ? body.detail.map((x: { msg: string }) => x.msg).join("; ")
      : body.detail || "Yêu cầu không thành công.";
    if (response.status === 401 && S.me) {
      S.me = null;
      S.chatDrafts.clear();
      S.viewingQuestions.clear();
      render();
    }
    throw Error(msg);
  }
  return body;
}
const send = <T = unknown>(path: string, data: object = {}, method = "POST") =>
  api<T>(path, { method, body: JSON.stringify(data) });
function notify(txt: string, bad = false) {
  $("#toast").innerHTML =
    `<div class="notification ${bad ? "bad" : ""}">${esc(txt)} <button aria-label="Đóng" onclick="document.querySelector('#toast').innerHTML=''">${svg(svgPaths.close, 14)}</button></div>`;
  setTimeout(() => {
    let t = $("#toast");
    if (t) t.innerHTML = "";
  }, 5500);
}
function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function nextMonthFirstIso(): string {
  const d = new Date();
  const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  const y = next.getFullYear();
  const m = String(next.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01`;
}

function plusDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function draftStorageKey(kind: "setup" | "listing" | "pass"): string | null {
  const uid = S.me?.user?.id;
  return uid ? `rm_draft_${kind}_${uid}` : null;
}

function readStorageJson<T>(key: string | null): T | null {
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeStorageJson(key: string | null, value: unknown) {
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or private mode storage failures.
  }
}

function removeStorageKey(key: string | null) {
  if (!key) return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore private mode storage failures.
  }
}

function persistSetupDraft() {
  if (!S.me || S.me.profile.profile_complete || !S.profileDraft) return;
  writeStorageJson(draftStorageKey("setup"), {
    profileDraft: S.profileDraft,
    lifestyleDraft: S.lifestyleDraft,
    setupStep: S.setupStep,
    setupMode: S.setupMode,
    savedAt: Date.now(),
  });
}

function restoreSetupDraft() {
  if (!S.me || S.me.profile.profile_complete) return;
  const saved = readStorageJson<{
    profileDraft?: Profile;
    lifestyleDraft?: LifestyleAnswers;
    setupStep?: number;
    setupMode?: "quick" | "full";
  }>(draftStorageKey("setup"));
  if (!saved) return;
  if (saved.profileDraft) S.profileDraft = saved.profileDraft;
  if (saved.lifestyleDraft) S.lifestyleDraft = saved.lifestyleDraft;
  if (typeof saved.setupStep === "number" && saved.setupStep >= 0) {
    S.setupStep = Math.min(5, Math.floor(saved.setupStep));
  }
  S.setupMode = "full";
}

function clearSetupDraft() {
  removeStorageKey(draftStorageKey("setup"));
}

function extractListingFormDraft(form: HTMLFormElement): ListingFormDraft {
  const data = formValues(form);
  const amenities = Array.from(
    form.querySelectorAll<HTMLInputElement>('input[name="spec_amenity"]:checked'),
  ).map((el) => el.value);
  const house_rules = Array.from(
    form.querySelectorAll<HTMLInputElement>('input[name="spec_rule"]:checked'),
  ).map((el) => el.value);
  const lt = data.spec_listing_type;
  const spec_listing_type: RoomListingType =
    lt === "full-room" || lt === "sublease" || lt === "roommate" ? lt : "roommate";
  const kind: ListingFormDraft["kind"] =
    data.kind === "has-room" || data.kind === "seek-together" ? data.kind : "";
  return {
    spec_listing_type,
    kind,
    title: data.title ?? "",
    area: data.area ?? "",
    price: data.price ?? "",
    slots: data.slots ?? "1",
    move_in: data.move_in ?? "",
    description: data.description ?? "",
    publish: Boolean(data.publish),
    spec_deposit: data.spec_deposit ?? "",
    spec_service_fee: data.spec_service_fee ?? "",
    spec_electric_price: data.spec_electric_price ?? "",
    spec_water_price: data.spec_water_price ?? "",
    spec_room_style: data.spec_room_style ?? "",
    spec_area_m2: data.spec_area_m2 ?? "",
    spec_private_bathroom: data.spec_private_bathroom ?? "",
    amenities,
    house_rules,
  };
}

function saveListingDraftFromForm(form: HTMLFormElement, markDirty = true) {
  const draft = extractListingFormDraft(form);
  S.listingDraft = draft;
  if (markDirty) S.listingDraftDirty = true;
  writeStorageJson(draftStorageKey("listing"), draft);
}

function readListingDraftStorage(): ListingFormDraft | null {
  return readStorageJson<ListingFormDraft>(draftStorageKey("listing"));
}

function clearListingDraft() {
  S.listingDraft = null;
  S.listingDraftDirty = false;
  removeStorageKey(draftStorageKey("listing"));
}

function extractPassFormDraft(form: HTMLFormElement): PassFormDraft {
  const data = formValues(form);
  return {
    title: data.title ?? "",
    category: data.category ?? "other",
    condition: data.condition ?? "good",
    original_price: data.original_price ?? "",
    price: data.price ?? "",
    months_used: data.months_used ?? "",
    area: data.area ?? "",
    pickup_note: data.pickup_note ?? "",
    description: data.description ?? "",
  };
}

function savePassDraftFromForm(form: HTMLFormElement, markDirty = true) {
  const draft = extractPassFormDraft(form);
  S.passDraft = draft;
  if (markDirty) S.passDraftDirty = true;
  writeStorageJson(draftStorageKey("pass"), draft);
}

function readPassDraftStorage(): PassFormDraft | null {
  return readStorageJson<PassFormDraft>(draftStorageKey("pass"));
}

function clearPassDraft() {
  S.passDraft = null;
  S.passDraftDirty = false;
  removeStorageKey(draftStorageKey("pass"));
}

function countListingOptionalFilled(d: {
  spec_deposit?: string | number | null;
  spec_service_fee?: string | number | null;
  spec_electric_price?: string | null;
  spec_water_price?: string | null;
  spec_room_style?: string | null;
  spec_area_m2?: string | number | null;
  spec_private_bathroom?: string | boolean | null;
  amenities?: string[];
  house_rules?: string[];
}): number {
  let n = 0;
  if (d.spec_deposit !== "" && d.spec_deposit != null) n++;
  if (d.spec_service_fee !== "" && d.spec_service_fee != null) n++;
  if (String(d.spec_electric_price || "").trim()) n++;
  if (String(d.spec_water_price || "").trim()) n++;
  if (String(d.spec_room_style || "").trim()) n++;
  if (d.spec_area_m2 !== "" && d.spec_area_m2 != null) n++;
  if (d.spec_private_bathroom !== "" && d.spec_private_bathroom != null) n++;
  if (d.amenities?.length) n++;
  if (d.house_rules?.length) n++;
  return n;
}

function syncListingLiveMeta(form: HTMLFormElement) {
  const d = extractListingFormDraft(form);
  const priceEl = $("#listing-price-preview");
  if (priceEl) {
    const val = Number(d.price);
    priceEl.textContent = Number.isFinite(val) && val > 0 ? `${money(val)}/tháng` : "Nhập số tiền (ví dụ 2500000)";
  }
  const descEl = $("#listing-desc-count");
  if (descEl) {
    const len = d.description.trim().length;
    descEl.textContent = len >= 15 ? `✓ Đủ mô tả (${len}/1200 ký tự)` : `${len}/15 ký tự tối thiểu`;
    descEl.classList.toggle("is-ok", len >= 15);
  }
  const optEl = $("#listing-optional-count");
  if (optEl) {
    const count = countListingOptionalFilled(d);
    optEl.textContent = count > 0 ? `Đã điền ${count} mục` : "Tùy chọn · Điền sau cũng được";
    optEl.className = `chip ${count > 0 ? "accepted" : ""}`;
  }
  const badge = $("#listing-draft-badge");
  if (badge) {
    badge.textContent = "Đã lưu nháp tự động";
    badge.hidden = false;
  }
}

function syncPassLiveMeta(form: HTMLFormElement) {
  const d = extractPassFormDraft(form);
  const priceEl = $("#pass-price-preview");
  if (priceEl) {
    const val = Number(d.price);
    if (d.condition === "free" || (d.price !== "" && val === 0)) {
      priceEl.textContent = "Tặng miễn phí (0đ)";
    } else if (Number.isFinite(val) && val > 0) {
      priceEl.textContent = money(val);
    } else {
      priceEl.textContent = "Để 0 nếu muốn tặng miễn phí";
    }
  }
  const descEl = $("#pass-desc-count");
  if (descEl) {
    const len = d.description.trim().length;
    descEl.textContent = len >= 10 ? `✓ Đủ mô tả (${len}/1000 ký tự)` : `${len}/10 ký tự tối thiểu`;
    descEl.classList.toggle("is-ok", len >= 10);
  }
  const badge = $("#pass-draft-badge");
  if (badge) {
    badge.textContent = "Đã lưu nháp tự động";
    badge.hidden = false;
  }
}

function currentHistoryEntry(): HistoryEntry {
  return {
    appPage: S.page,
    listingId: S.listingId,
    passId: S.passId,
    chatId: S.chatId,
    houseId: S.houseId,
    ticketId: S.ticketId,
    setupRecheck: S.setupRecheck,
    profileTab: S.profileTab,
  };
}

function buildPageUrl(page: Page): URL {
  const url = new URL(location.href);
  const path = url.pathname.replace(/\/+$/, "").toLowerCase();
  if (PUBLIC_ALIAS_PATHS.has(path)) url.pathname = "/";
  const value = page === "listings" ? "all" : page === "listing-detail" ? S.listingId : null;
  if (value) url.searchParams.set("tin", value);
  else url.searchParams.delete("tin");
  const passVal = page === "pass-market" ? "all" : page === "pass-detail" ? S.passId : null;
  if (passVal) url.searchParams.set("pass-do", passVal);
  else url.searchParams.delete("pass-do");
  url.searchParams.delete("auth");
  url.searchParams.delete("register");
  url.searchParams.delete("quyen-rieng-tu");
  if (page === "listings" || page === "listing-detail" || page === "pass-market" || page === "pass-detail") {
    url.hash = "";
  } else {
    url.hash = page === "home" ? "" : `#${page}`;
  }
  return url;
}

function restoreHistoryEntry(entry: Partial<HistoryEntry>) {
  if (entry.listingId !== undefined) S.listingId = entry.listingId;
  if (entry.passId !== undefined) S.passId = entry.passId;
  if (entry.chatId !== undefined) S.chatId = entry.chatId;
  if (entry.houseId !== undefined) S.houseId = entry.houseId;
  if (entry.ticketId !== undefined) S.ticketId = entry.ticketId;
  if (entry.setupRecheck !== undefined) S.setupRecheck = Boolean(entry.setupRecheck);
  if (entry.profileTab) S.profileTab = entry.profileTab;
}

function setPage(page: Page, syncUrl = true) {
  if (S.me && page === "profile" && !S.me.profile.profile_complete) page = "setup";
  if (S.me && page === "setup" && S.me.profile.profile_complete && !S.setupRecheck) page = "profile";
  const prevPage = S.page;
  const prevEntry = currentHistoryEntry();
  if (prevPage === "setup" && page !== "setup") {
    const form = $<HTMLFormElement>("#setup-form");
    if (form) copySetupFields(formValues(form));
    persistSetupDraft();
    S.setupRecheck = false;
  }
  if (prevPage === "my-listing" && page !== "my-listing") {
    const form = $<HTMLFormElement>("#listing-form");
    if (form) saveListingDraftFromForm(form);
    if (S.listingDraftDirty) {
      notify("Đã tự động lưu nháp tin phòng — bạn có thể quay lại điền tiếp bất cứ lúc nào.");
    }
  }
  if (prevPage === "my-pass" && page !== "my-pass") {
    const form = $<HTMLFormElement>("#pass-create-form");
    if (form) savePassDraftFromForm(form);
    if (S.passDraftDirty) {
      notify("Đã tự động lưu nháp tin pass — bạn có thể quay lại điền tiếp bất cứ lúc nào.");
    }
  }
  if (prevPage === "profile" && page !== "profile") {
    copyProfileDraftFromForm();
  }
  if (prevPage !== page) S.compareIds.clear();
  landingState.mobileMenuOpen = false;
  if (syncUrl && (prevPage !== page || prevEntry.listingId !== S.listingId || prevEntry.passId !== S.passId || prevEntry.chatId !== S.chatId || prevEntry.houseId !== S.houseId || prevEntry.ticketId !== S.ticketId)) {
    S.pageHistory.push(prevEntry);
    if (S.pageHistory.length > 40) S.pageHistory.shift();
  }
  S.page = page;
  if (syncUrl) {
    const before = location.href;
    const url = buildPageUrl(page);
    if (url.href !== before || prevPage !== page) {
      history.pushState(currentHistoryEntry(), "", url);
    }
  }
  S.mobile = false;
  S.dialog = null;
  if (page === "profile") S.verification = null;
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
  return loadPage(page);
}

function contextBackBar(
  parentLabel: string,
  currentLabel: string,
  fallbackPage: Page,
  extraRight = "",
) {
  return `<div class="ux-context-bar">
    <div class="ux-context-left">
      <button type="button" class="ux-back-btn" data-action="go-back" data-value="${fallbackPage}">← Quay lại</button>
      <span class="ux-crumb-sep" aria-hidden="true">/</span>
      <span class="ux-crumb-parent">${esc(parentLabel)}</span>
      <span class="ux-crumb-sep" aria-hidden="true">/</span>
      <strong class="ux-crumb-current">${esc(currentLabel)}</strong>
    </div>
    ${extraRight ? `<div class="ux-context-right">${extraRight}</div>` : ""}
  </div>`;
}
function button(
  action: string,
  label: string,
  klass = "btn btn-primary",
  attrs = "",
) {
  return `<button type="button" class="${klass}" data-action="${action}" ${attrs}>${label}</button>`;
}
function nav(page: string, label: string, icon: string, extra = "") {
  return `<button class="navbtn ${S.page === page ? "active" : ""}" data-page="${page}"><span class="nav-ico">${icon}</span><span>${label}</span>${extra}</button>`;
}
function skeletonCards(count = 4, gridClass = "") {
  return `<div class="card-grid ${gridClass}">${Array.from({ length: count }, () => `<article class="person-card skeleton-card" aria-hidden="true">
    <div class="person-topline">
      <div class="skeleton-box skeleton-avatar"></div>
      <div style="flex:1;display:flex;flex-direction:column;gap:6px"><div class="skeleton-box skeleton-line tall"></div><div class="skeleton-box skeleton-line short"></div></div>
    </div>
    <div class="skeleton-box" style="height:44px"></div>
    <div class="skeleton-pill-row"><div class="skeleton-box skeleton-pill"></div><div class="skeleton-box skeleton-pill"></div></div>
    <div class="skeleton-box skeleton-line"></div>
    <div class="skeleton-box skeleton-line short"></div>
    <div class="skeleton-box" style="height:38px;margin-top:auto"></div>
  </article>`).join("")}</div>`;
}
function cleanPersonName(name: string) {
  return String(name || "")
    .replace(/^\[Demo\]\s*/i, "")
    .replace(/\s*\(demo\)\s*$/i, "")
    .trim() || String(name || "");
}
function isDemoName(name: string) {
  return /^\[Demo\]\s*/i.test(name) || /\(demo\)\s*$/i.test(name);
}
function formatPersonName(name: string) {
  const clean = cleanPersonName(name);
  return `<span class="person-name-text">${esc(clean)}</span>${isDemoName(name) ? `<span class="demo-tag" title="Hồ sơ mẫu minh họa">Mẫu</span>` : ""}`;
}
function scoreRingSvg(score: number, personId = "") {
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  const tier = clamped >= 84 ? "high" : clamped >= 70 ? "mid" : "low";
  const tip = "Điểm tổng hợp kết hợp nếp sống hai chiều với ngân sách, ngày chuyển, tình huống sống chung, trường và quê quán — bấm để xem chi tiết từng mục";
  const inner = `<span class="score-pill-num"><strong>${clamped}</strong><small>%</small></span><span class="score-pill-sub">Hợp nhau</span>`;
  return personId
    ? `<button type="button" class="score-pill ${tier}" data-action="view-person" data-id="${esc(personId)}" title="${tip}" aria-label="Độ phù hợp tổng hợp ${clamped} trên 100 — xem chi tiết">${inner}</button>`
    : `<div class="score-pill ${tier}" title="${tip}" aria-label="Độ phù hợp tổng hợp ${clamped} trên 100">${inner}</div>`;
}
function hdr(
  _kicker: string,
  heading: string,
  subtitle = "",
  action = "",
  scene?: "listings" | "discover" | "pass" | "house" | "inbox",
  tag?: string,
) {
  if (scene) {
    return `<section class="intro page-hero-banner scene-${scene}"><div>${tag ? `<span class="hero-scene-tag"><span class="hero-scene-dot" aria-hidden="true"></span>${esc(tag)}</span>` : ""}<h1>${heading}</h1>${subtitle ? `<p>${subtitle}</p>` : ""}</div>${action ? `<div class="intro-actions">${action}</div>` : ""}</section>`;
  }
  return `<div class="intro"><div><h1>${heading}</h1>${subtitle ? `<p>${subtitle}</p>` : ""}</div>${action ? `<div class="intro-actions">${action}</div>` : ""}</div>`;
}
function badge(s: ApiResponses["/invites"]["invites"][number]["status"]) {
  return `<span class="chip ${esc(s)}">${{ pending: "Đang chờ", accepted: "Đã đồng ý", declined: "Đã từ chối", expired: "Quá hạn", cancelled: "Đã hủy" }[s] || esc(s)}</span>`;
}
function initials(n: string) {
  const clean = String(n || "B").replace(/\[Demo\]|\(demo\)/gi, "").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (!parts.length) return "B";
  return parts
    .slice(-2)
    .map((z) => z[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}
function avatar(name: string, variant = "") {
  return `<div class="initial-avatar ${variant}">${esc(initials(name))}</div>`;
}
function dataEmpty(icon: string, h: string, p: string, action = "") {
  return `<div class="empty"><div class="empty-symbol">${icon}</div><h3>${h}</h3><p>${p}</p>${action}</div>`;
}
function visualEmpty(opts: {
  image: string;
  badge: string;
  title: string;
  desc: string;
  pills?: string[];
  actions?: string;
}) {
  const pillsHtml = opts.pills?.length
    ? `<div class="empty-visual-pills">${opts.pills.map((x) => `<span class="empty-visual-pill">${esc(x)}</span>`).join("")}</div>`
    : "";
  const actionsHtml = opts.actions ? `<div class="empty-visual-actions">${opts.actions}</div>` : "";
  return `<section class="empty-visual">
    <div class="empty-visual-media" style="background-image:url('${esc(opts.image)}')">
      <span class="empty-visual-badge">${esc(opts.badge)}</span>
    </div>
    <div class="empty-visual-body">
      <h3>${opts.title}</h3>
      <p>${opts.desc}</p>
      ${pillsHtml}
      ${actionsHtml}
    </div>
  </section>`;
}
function foot() {
  return `<div class="page-foot">RoommateMatch · Điểm tương thích giúp bạn chọn người để trò chuyện. Hẹn gặp ở nơi công cộng và kiểm tra thông tin trước khi đặt cọc.</div>`;
}
function publicBanner() {
  return "";
}
function mobileNavigation() {
  const unread = (S.activity?.incoming ?? 0) + (S.activity?.unread ?? 0) + (S.activity?.meetings ?? 0);
  const tabs = [
    ["home", icons.home, "Tổng quan"],
    ["discover", icons.discover, "Tìm bạn"],
    ["listings", svg(svgPaths.listings), "Tìm trọ"],
    ["pass-market", svg(svgPaths.passBag), "Pass đồ"],
    ["inbox", icons.inbox, "Tin nhắn"],
  ] as const;
  const current =
    S.page === "chat" ? "inbox"
    : S.page === "listing-detail" || S.page === "my-listing" ? "listings"
    : S.page === "pass-detail" || S.page === "my-pass" ? "pass-market"
    : S.page;
  return `<nav class="mobile-navigation" aria-label="Điều hướng chính">${tabs.map(([page, icon, label]) =>
    `<button type="button" data-page="${page}" ${current === page ? 'aria-current="page"' : ""}><span class="mobile-nav-ico" aria-hidden="true">${icon}${page === "inbox" && unread > 0 ? '<span class="mobile-nav-dot"></span>' : ""}</span><span>${label}</span></button>`).join("")}</nav>`;
}
function publicMobileNavigation() {
  const activeListings = S.page === "listings" || S.page === "listing-detail";
  const activePass = S.page === "pass-market" || S.page === "pass-detail";
  return `<nav class="mobile-navigation is-public-4" aria-label="Điều hướng nhanh">
    <button type="button" data-action="go-landing"><span class="mobile-nav-ico" aria-hidden="true">${icons.home}</span><span>Trang chủ</span></button>
    <button type="button" data-page="listings" ${activeListings ? 'aria-current="page"' : ""}><span class="mobile-nav-ico" aria-hidden="true">${svg(svgPaths.listings)}</span><span>Tìm trọ</span></button>
    <button type="button" data-page="pass-market" ${activePass ? 'aria-current="page"' : ""}><span class="mobile-nav-ico" aria-hidden="true">${svg(svgPaths.passBag)}</span><span>Chợ Pass</span></button>
    <button type="button" data-action="listing-auth"><span class="mobile-nav-ico" aria-hidden="true">${icons.profile}</span><span>Đăng nhập</span></button>
  </nav>`;
}
function authRightContent() {
  if (S.loginMode === "forgot") {
    const devHint =
      S.forgotDelivery === "console"
        ? " Liên kết đặt lại đã được tạo thành công."
        : S.forgotDelivery === "email"
          ? " Hãy kiểm tra hộp thư đến hoặc thư rác trong vài phút."
          : "";
    return `<h2>Quên mật khẩu</h2>
      <p class="muted" style="margin-bottom:20px">Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu có hiệu lực trong 30 phút.</p>
      ${S.forgotNotice ? `<div class="auth-notice info" role="status">
        <div>${esc(S.forgotNotice)}${esc(devHint)}</div>
        <div style="margin-top:10px">
          <button type="button" class="auth-inline-link" data-action="auth-mode" data-value="reset">Đã có mã xác nhận? Nhập mật khẩu mới</button>
        </div>
      </div>` : ""}
      <form id="forgot-password-form">
        <div class="field"><label for="forgot-email">Email đã đăng ký</label><input id="forgot-email" type="email" name="email" required autocomplete="email" placeholder="ban@example.com"></div>
        <button class="btn btn-primary full" style="margin-top:14px" type="submit">Gửi yêu cầu đặt lại mật khẩu</button>
      </form>
      <div class="form-switch" style="margin-top:18px">
        <button type="button" data-action="auth-mode" data-value="reset">Đã có liên kết / mã xác nhận?</button>
      </div>
      <div class="form-switch" style="margin-top:10px">
        <button type="button" data-action="auth-mode" data-value="login">← Quay lại đăng nhập</button>
      </div>`;
  }

  if (S.loginMode === "reset") {
    return `<h2>Đặt lại mật khẩu mới</h2>
      <p class="muted" style="margin-bottom:20px">Nhập mật khẩu mới đủ mạnh và xác nhận lại để hoàn tất đặt lại mật khẩu.</p>
      ${S.resetStatusMessage ? `<div class="auth-notice ${S.resetStatusError ? "warn" : "info"}" role="status">
        <div>${esc(S.resetStatusMessage)}</div>
        ${S.resetStatusError ? `<div style="margin-top:8px"><button type="button" class="auth-inline-link" data-action="auth-mode" data-value="forgot">Yêu cầu liên kết mới</button></div>` : ""}
      </div>` : ""}
      <form id="reset-password-form">
        ${S.resetToken && !S.resetStatusError
          ? `<input type="hidden" name="token" value="${esc(S.resetToken)}">
             <div class="auth-token-box">
               <span>✓ Đã nhận liên kết đặt lại mật khẩu</span>
               <button type="button" class="auth-inline-link" data-action="clear-reset-token">Nhập mã khác</button>
             </div>`
          : `<div class="field"><label for="reset-token">Mã đặt lại mật khẩu</label><input id="reset-token" name="token" required minlength="16" maxlength="256" placeholder="Dán mã từ liên kết đặt lại trong email / console"></div>`}
        <div class="field">
          <label for="reset-new-password">Mật khẩu mới</label>
          <input id="reset-new-password" type="password" name="password" minlength="10" maxlength="150" required autocomplete="new-password" placeholder="Tối thiểu 10 ký tự, gồm chữ và số">
        </div>
        <div class="field">
          <label for="reset-confirm-password">Xác nhận mật khẩu mới</label>
          <input id="reset-confirm-password" type="password" name="confirm_password" minlength="10" maxlength="150" required autocomplete="new-password" placeholder="Nhập lại mật khẩu mới giống ở trên">
          <div id="reset-match-hint" class="auth-match-hint" aria-live="polite"></div>
        </div>
        <button class="btn btn-primary full" style="margin-top:14px" type="submit">Xác nhận đặt lại mật khẩu</button>
      </form>
      <div class="form-switch" style="margin-top:18px">
        <button type="button" data-action="auth-mode" data-value="forgot">Gửi lại liên kết khác</button>
      </div>
      <div class="form-switch" style="margin-top:10px">
        <button type="button" data-action="auth-mode" data-value="login">← Quay lại đăng nhập</button>
      </div>`;
  }

  const reg = S.loginMode === "register";
  return `<h2>${reg ? "Tạo tài khoản" : "Đăng nhập"}</h2>
    <p class="muted" style="margin-bottom:20px">${reg ? "Tạo hồ sơ để tìm bạn ở ghép phù hợp với lịch sinh hoạt và ngân sách của bạn." : "Mừng bạn trở lại. Tiếp tục hành trình tìm đúng bạn cùng phòng."}</p>
    ${!reg && S.authNotice ? `<div class="auth-notice success" role="status">${esc(S.authNotice)}</div>` : ""}
    <form id="auth-form">
      ${reg ? `<div class="field"><label for="auth-name">Họ và tên hiển thị</label><input id="auth-name" name="name" required minlength="2" maxlength="60" placeholder="Nguyễn Minh Anh" autocomplete="name"></div>` : ""}
      <div class="field"><label for="auth-email">Email</label><input id="auth-email" type="email" name="email" required autocomplete="email" placeholder="ban@example.com"></div>
      <div class="field">
        <div class="auth-field-head">
          <label for="auth-password">Mật khẩu</label>
          ${!reg ? `<button type="button" class="auth-inline-link" data-action="auth-mode" data-value="forgot">Quên mật khẩu?</button>` : ""}
        </div>
        <input id="auth-password" type="password" name="password" minlength="${reg ? "10" : "1"}" required autocomplete="${reg ? "new-password" : "current-password"}" placeholder="${reg ? "Tối thiểu 10 ký tự, gồm chữ và số" : "Nhập mật khẩu của bạn"}">
      </div>
      ${reg ? `<div class="field">
        <label for="register-confirm-password">Xác nhận mật khẩu</label>
        <input id="register-confirm-password" type="password" name="confirm_password" minlength="10" maxlength="150" required autocomplete="new-password" placeholder="Nhập lại mật khẩu giống ở trên">
        <div id="register-match-hint" class="auth-match-hint" aria-live="polite"></div>
      </div>
      <details class="auth-optional-details">
        <summary>Có mã giới thiệu? (không bắt buộc)</summary>
        <div class="field" style="margin-top:8px"><input name="referral" placeholder="RMXXXXXXXX" maxlength="20" aria-label="Mã giới thiệu"></div>
      </details>
      <label class="consent-check-label" style="margin:10px 0 4px"><input type="checkbox" name="adult" required><span>Tôi xác nhận mình từ 18 tuổi trở lên</span></label>` : ""}
      <button class="btn btn-primary full" style="margin-top:14px" type="submit">${reg ? "Tạo tài khoản và bắt đầu" : "Đăng nhập"}</button>
      ${S.googleEnabled ? `<div class="auth-divider"><span>hoặc</span></div>${button("auth-google", "Tiếp tục với Google", "btn btn-outline full google-action")}` : ""}
    </form>
    <div class="form-switch" style="margin-top:18px"><a href="/?tin=all" data-page="listings" style="color:var(--brand);font-weight:650">Tìm trọ và ở ghép</a> · <a href="/?pass-do=all" data-page="pass-market" style="color:var(--brand);font-weight:650">Chợ Pass đồ</a></div>
    <div class="form-switch" style="margin-top:10px">${reg ? "Đã có tài khoản?" : "Chưa có tài khoản?"} <button type="button" data-action="auth-mode" data-value="${reg ? "login" : "register"}" style="color:var(--brand);font-weight:750">${reg ? "Đăng nhập" : "Đăng ký miễn phí"}</button></div>
    <p class="fineprint" style="margin-top:24px;text-align:center">Bạn có thể tạm ẩn hồ sơ ở Hồ sơ của tôi hoặc xóa tài khoản trong Cài đặt.</p>`;
}

function auth() {
  return `<div class="auth-screen">
    <section class="auth-art">
      <a class="brand-line" href="/" data-action="go-landing" style="color:inherit;text-decoration:none">
        <span class="brand-symbol">${svg(BRAND_MARK_SVG, 22)}</span>
        <span>Roommate<span style="color:#7ef3ca">Match</span></span>
      </a>
      <div style="margin:36px 0">
        <h1>Tìm đúng người.<br>Ở cùng an tâm.</h1>
        <p style="margin-top:16px;color:#d2ebe2">Sàng lọc bạn ở ghép theo nhịp sinh hoạt, ngân sách và ranh giới hai chiều. Trò chuyện rõ ràng trước khi dọn vào sống chung.</p>
        <div class="auth-pillars">
          <div class="auth-pillar">${svg(svgPaths.checkCircle, 16)}<span>Tương thích thói quen 2 chiều</span></div>
          <div class="auth-pillar">${svg(svgPaths.shield, 16)}<span>Xác minh giấy tờ tùy chọn</span></div>
          <div class="auth-pillar">${svg(svgPaths.wallet, 16)}<span>Góc sống chung và chia chi phí 50/50</span></div>
        </div>
      </div>
      <div class="auth-quote">
        <b>“Một căn phòng tốt bắt đầu từ người bạn cùng phòng phù hợp.”</b>
        <p style="margin:10px 0 0;font-size:12px;color:#cbe7de">Kết nối có cân nhắc thay vì nhắn tin ngẫu nhiên trong hội nhóm.</p>
      </div>
    </section>
    <section class="auth-right">
      <div class="auth-card">
        <div style="margin-bottom:14px"><a href="/" data-action="go-landing" style="color:var(--brand);font-size:13px;font-weight:650;text-decoration:none">← Về trang giới thiệu</a></div>
        ${authRightContent()}
      </div>
    </section>
  </div>`;
}
async function startGoogle(intent: "login" | "register" | "link" | "delete", values = {}) {
  if (S.busy) return;
  S.busy = true;
  try {
    const { url } = await send<{ url: string }>("/auth/google", { intent, ...values });
    if (S.listingReturn) sessionStorage.setItem("roommate-listing-return", S.listingReturn);
    location.assign(url);
  } finally {
    S.busy = false;
  }
}

function googleAccountAction() {
  if (S.me.auth?.google) return '<span class="chip accepted">✓ Đã kết nối Google</span>';
  return S.googleEnabled
    ? button("link-google", "Liên kết tài khoản Google", "btn btn-outline btn-sm")
    : "";
}

function topbarUserMenu(u: { email?: string; avatar_url?: string; picture?: string }, avatarName: string) {
  const googleAvatar = u.avatar_url || u.picture || null;
  const avatarVisual = googleAvatar
    ? `<img src="${googleAvatar}" alt="${esc(avatarName)}" class="user-avatar-circle" style="width:36px;height:36px;border-radius:50%;object-fit:cover;display:block;">`
    : `<div class="user-avatar-circle">${esc(initials(avatarName))}</div>`;

  return `<details class="user-menu-dropdown">
    <summary class="user-avatar-trigger" aria-label="Menu tài khoản" title="${esc(avatarName)}">
      ${avatarVisual}
    </summary>
    <div class="user-menu-popover">
      <div class="user-menu-header">
        <div class="user-menu-name">${esc(avatarName)}</div>
        <div class="user-menu-email">${esc(u.email || "")}</div>
      </div>
      <div class="user-menu-divider"></div>
      <a href="#home" class="user-menu-item" data-page="home">
        ${svg(svgPaths.home, 16)}
        <span>Tổng quan</span>
      </a>
      <a href="#profile" class="user-menu-item" data-page="profile">
        ${svg(svgPaths.profile, 16)}
        <span>Hồ sơ của tôi</span>
      </a>
      <a href="#saved" class="user-menu-item" data-page="saved">
        ${svg(svgPaths.bookmark, 16)}
        <span>Hồ sơ đã lưu</span>
      </a>
      <a href="#contract-scan" class="user-menu-item" data-page="contract-scan">
        ${svg(svgPaths.checkCircle, 16)}
        <span>Soi hợp đồng thuê trọ</span>
      </a>
      <a href="#settings" class="user-menu-item" data-page="settings">
        ${svg(svgPaths.settings, 16)}
        <span>Cài đặt</span>
      </a>
      <div class="user-menu-divider"></div>
      <a href="#referral" class="user-menu-item" data-page="referral">
        ${svg(svgPaths.referral, 16)}
        <span>Giới thiệu bạn bè</span>
      </a>
      <a href="#plans" class="user-menu-item" data-page="plans">
        ${svg(svgPaths.plans, 16)}
        <span>Gói dịch vụ</span>
      </a>
      <a href="#support" class="user-menu-item" data-page="support">
        ${svg(svgPaths.support, 16)}
        <span>Hỗ trợ</span>
      </a>
      ${S.me?.user.is_admin ? `<a href="#admin" class="user-menu-item" data-page="admin">${svg(svgPaths.shield, 16)}<span>Quản trị</span></a>` : ""}
      <div class="user-menu-divider"></div>
      <button type="button" class="user-menu-item user-menu-logout" data-action="logout">
        ${svg(svgPaths.logout, 16)}
        <span>Đăng xuất</span>
      </button>
    </div>
  </details>`;
}

function topnavBtn(page: Page, label: string, activeSet: Page[], badge = "", flagship = false) {
  const isActive = activeSet.includes(S.page);
  return `<button type="button" class="topnav-btn ${flagship ? "is-flagship " : ""}${isActive ? "active" : ""}" data-page="${page}">${label}${badge}</button>`;
}

function chrome(content: string) {
  let u = S.me.user,
    avatarName = u.name;
  const hideMobileNav = S.page === "setup";
  return `<div class="layout"><div class="sidebar-scrim ${S.mobile ? "open" : ""}" data-action="close-mobile-menu"></div><aside class="sidebar ${S.mobile ? "open" : ""}"><div class="brand" data-page="home"><span class="brand-symbol">${svg(BRAND_MARK_SVG, 19)}</span><div><div class="brandname">Roommate<span>Match</span></div><div class="brandsub">Ở ghép hợp nếp sống</div></div></div><nav class="nav">${nav("home", "Tổng quan", icons.home)}${nav("discover", "Tìm bạn ở ghép", icons.discover)}${nav("listings", "Tìm trọ và ở ghép", svg(svgPaths.listings))}${nav("pass-market", "Chợ Pass đồ", svg(svgPaths.passBag))}${nav("contract-scan", "Soi hợp đồng thuê trọ", svg(svgPaths.checkCircle))}${nav("saved", "Hồ sơ đã lưu", icons.saved)}${nav("inbox", "Tin nhắn", icons.inbox, activityBadge("nav-badge"))}${nav("house", "Nhà chung", icons.house)}${nav("profile", "Hồ sơ của tôi", icons.profile)}${nav("settings", "Cài đặt", icons.settings)}${u.is_admin ? nav("admin", "Quản trị", icons.admin) : ""}</nav></aside><main class="main"><header class="topbar"><div class="topbar-inner"><div class="toolbar-side"><button class="iconbtn top-menu" data-action="menu" aria-label="Mở menu">${svg(svgPaths.menu, 18)}</button><a class="topbar-brand" href="#home" data-page="home"><span class="brand-symbol">${svg(BRAND_MARK_SVG, 18)}</span><div class="brandname">Roommate<span>Match</span></div></a></div><nav class="topnav" aria-label="Điều hướng chính">${topnavBtn("discover", "Tìm bạn", ["discover", "saved"], "", true)}${topnavBtn("listings", "Tìm trọ", ["listings", "listing-detail", "my-listing"])}${topnavBtn("pass-market", "Chợ Pass", ["pass-market", "pass-detail", "my-pass"])}${topnavBtn("inbox", "Tin nhắn", ["inbox", "chat"], activityBadge("nav-badge"))}${topnavBtn("house", "Nhà chung", ["house", "house-detail"])}</nav><div class="toolbar-side"><details class="quick-post-dropdown"><summary class="btn btn-primary btn-sm">+ Đăng tin</summary><div class="quick-post-popover"><button type="button" class="quick-post-item" data-action="manage-listing">${svg(svgPaths.listings, 15)}<span>Đăng tin phòng / ở ghép</span></button><button type="button" class="quick-post-item" data-action="manage-pass">${svg(svgPaths.passBag, 15)}<span>Đăng món đồ Pass</span></button><button type="button" class="quick-post-item" data-page="contract-scan">${svg(svgPaths.checkCircle, 15)}<span>Soi hợp đồng thuê trọ</span></button></div></details><button class="iconbtn activity-button" data-action="go-activity" aria-label="Tin nhắn và kết nối" title="Tin nhắn và kết nối">${svg(svgPaths.inbox, 18)}${activityBadge()}</button>${topbarUserMenu(u, avatarName)}</div></div></header><div class="pageview${hideMobileNav ? " is-setup-page" : ""}">${S.page === "home" || S.page === "setup" ? "" : publicBanner()}${content}${foot()}</div></main>${hideMobileNav ? "" : mobileNavigation()}</div>${S.dialog ? dialogMarkup() : ""}`;
}
function homePage() {
  const { profile, user, limits } = S.me;
  const results = S.recommendations;
  const expired = profile.confirmed <= Date.now() / 1000 - 72 * 3600;
  const incoming = S.activity?.incoming ?? 0;
  const unread = S.activity?.unread ?? 0;
  const meetings = S.activity?.meetings ?? 0;
  const activeCount = incoming + unread + meetings;

  const cleanName = user.name.replace(/\s*\(demo\)/gi, "").trim() || user.name;
  const featuredListing = S.homeListings?.[0] ?? null;

  const statusChipHtml = !profile.profile_complete
    ? `<button type="button" class="home-status-pill is-warn" data-action="go-profile">Chưa hoàn thiện hồ sơ</button>`
    : !profile.active || expired
      ? `<button type="button" class="home-status-pill is-warn" data-action="renew">${svg(svgPaths.check, 13)} ${!profile.active ? "Đang tạm ẩn · Bật lại" : "Hết 72h · Xác nhận lại"}</button>`
      : `<button type="button" class="home-status-pill is-ok" data-action="renew" title="Bấm để làm mới 72 giờ hiển thị"><span class="live-dot"></span>Đang hiển thị</button>`;

  const topActionHtml = !profile.profile_complete
    ? button("go-profile", "Hoàn thiện hồ sơ", "btn btn-primary btn-sm")
    : button("go-discover", "Mở Tìm bạn →", "btn btn-primary btn-sm");

  const roommateSection = !profile.profile_complete
    ? visualEmpty({
        image: "/static/media/hero-morning.webp",
        badge: "Bước đầu tìm bạn ở ghép",
        title: "Hoàn thiện hồ sơ 6 bước để xem bạn hợp nhịp nhất",
        desc: "Chọn khu vực, ngân sách, giờ ngủ, dọn dẹp và ranh giới sống chung — hệ thống tự so khớp hai chiều và chỉ rõ điểm cần bàn trước khi ở.",
        pills: ["So khớp hai chiều", "Biết điểm lệch trước khi dọn vào", "6 bước gọn gàng"],
        actions: button("go-profile", "Bắt đầu thiết lập hồ sơ"),
      })
    : `<section class="home-matches-section">
        <div class="sectionline" style="margin-top:0">
          <div>
            <h2>Bạn ở ghép hợp nhịp nhất</h2>
            <small class="muted">${results ? `Có ${results.total} hồ sơ phù hợp theo nếp sống của bạn` : "Đang tìm người hợp nếp sống…"}</small>
          </div>
          ${button("go-discover", "Xem tất cả →", "mini-action")}
        </div>
        ${!results
          ? skeletonCards(4, "home-cards-grid")
          : results.profiles.length
            ? `<div class="card-grid home-cards-grid">${results.profiles.slice(0, 4).map(personCard).join("")}</div>`
            : visualEmpty({
                image: "/static/media/bg-morning-apartment.webp",
                badge: "Đang mở rộng tìm kiếm",
                title: "Chưa có bạn ở ghép khớp toàn bộ điều kiện",
                desc: "Thử nới nhẹ khu vực hoặc ngân sách để xem thêm những bạn gần nhất cùng lý do cần trao đổi thêm.",
                pills: ["Không bị giới hạn khu vực", "Thấy rõ điểm cần bàn"],
                actions: button("show-other-profiles", "Xem hồ sơ khác", "btn btn-primary"),
              })}
      </section>`;

  const companionHtml = `<section class="home-companion-section">
      <div class="sectionline"><h2>Đi kèm cho hành trình chuyển trọ</h2></div>
      <div class="home-companion-grid">
        <article class="home-companion-card">
          <div class="home-companion-head">
            <span class="home-companion-ico">${svg(svgPaths.listings, 16)}</span>
            <strong>Tìm phòng trọ</strong>
          </div>
          <p>${featuredListing
            ? `${esc(featuredListing.title)} · ${formatCompactPriceVnd(featuredListing.price)}/tháng (${esc(featuredListing.area)})`
            : "Bảng tin rõ tiền điện nước, cọc và các mục cần hỏi chủ nhà."}</p>
          <a class="home-companion-link" href="/?tin=all" data-page="listings">Xem bảng tin phòng →</a>
        </article>
        <article class="home-companion-card">
          <div class="home-companion-head">
            <span class="home-companion-ico">${svg(svgPaths.passBag, 16)}</span>
            <strong>Chợ Pass đồ</strong>
          </div>
          <p>Bàn học, tủ lạnh mini, quạt và đồ tặng 0đ từ sinh viên quanh Hà Đông, Thanh Xuân, Cầu Giấy.</p>
          <a class="home-companion-link" href="/?pass-do=all" data-page="pass-market">Dạo Chợ Pass →</a>
        </article>
        <article class="home-companion-card">
          <div class="home-companion-head">
            <span class="home-companion-ico">${svg(svgPaths.house, 16)}</span>
            <strong>Nhà chung</strong>
          </div>
          <p>Lưu thỏa thuận sống chung, chia đều hóa đơn 50/50 và check-in hòa giải khi đã dọn vào.</p>
          <a class="home-companion-link" href="#house" data-page="house">Mở Nhà chung →</a>
        </article>
      </div>
    </section>`;

  return `<section class="home-welcome-strip">
      <div class="home-welcome-copy">
        <h1>Chào ${esc(cleanName)}</h1>
        <div class="home-status-row">
          ${statusChipHtml}
          <span class="home-meta-pill tabular">Còn <b>${limits.remaining}/${limits.limit}</b> lượt mời</span>
          <button type="button" class="home-meta-pill is-link" data-page="inbox">${activeCount ? `<b>${incoming}</b> lời mời · <b>${unread}</b> chưa đọc · <b>${meetings}</b> lịch hẹn` : "Hộp thư trống"}</button>
        </div>
      </div>
      <div class="home-welcome-actions">${topActionHtml}${profile.profile_complete ? button("go-profile", "Hồ sơ", "btn btn-outline btn-sm") : ""}</div>
    </section>
    ${roommateSection}
    ${companionHtml}`;
}

const listingKinds = { "has-room": "Đã có phòng", "seek-together": "Tìm người cùng thuê" } as const;
const listingTypeLabels: Record<RoomListingType, string> = {
  roommate: "Tìm bạn ở ghép",
  "full-room": "Thuê nguyên phòng",
  sublease: "Sang nhượng phòng",
};
const roomStyleOptions = [
  "Phòng trọ khép kín",
  "Chung cư mini",
  "Căn hộ chung cư",
  "Nhà nguyên căn",
  "KTX / Sleepbox",
] as const;
const roomAmenityOptions = [
  "Điều hòa",
  "Nóng lạnh",
  "Máy giặt",
  "Tủ lạnh",
  "Bếp nấu ăn",
  "Ban công / Cửa sổ",
  "Thang máy",
  "Chỗ để xe",
  "Khóa vân tay",
] as const;
const roomRuleOptions = [
  "Giờ giấc tự do",
  "Không chung chủ",
  "Nấu ăn tự do",
  "Được nuôi thú cưng",
  "Hạn chế khách qua đêm",
] as const;
const passCategoryLabels: Record<PassCategory, string> = {
  furniture: "Nội thất (bàn, ghế, tủ)",
  appliance: "Điện lạnh và quạt",
  kitchen: "Đồ bếp",
  study: "Học tập và làm việc",
  decor: "Chăn ga và đồ phòng",
  other: "Đồ dùng khác",
};
const passConditionLabels: Record<PassCondition, string> = {
  "like-new": "Như mới (>90%)",
  good: "Còn tốt (75–90%)",
  used: "Đã dùng, chạy ổn",
  free: "Tặng miễn phí",
};
const passStatusLabels: Record<PassStatus, string> = {
  available: "Còn đồ",
  reserved: "Đang giữ gạch",
  sold: "Đã pass xong",
};
const listingLink = (id: string) => `/?tin=${encodeURIComponent(id)}`;
const passItemLink = (id: string) => `/?pass-do=${encodeURIComponent(id)}`;
const listingDate = (value: string) => value.split("-").reverse().join("/");

function publicListingsShell(content: string) {
  return `<main class="public-listings"><header class="public-listings-header">
    <a class="brand-line" href="/" data-action="go-landing"><span class="brand-symbol">${svg(BRAND_MARK_SVG, 19)}</span><span class="brandname">Roommate<span>Match</span></span></a>
    <nav style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
      <a href="/?tin=all" data-page="listings" style="font-size:13.5px;font-weight:600;color:${S.page === "listings" || S.page === "listing-detail" ? "var(--forest)" : "var(--text-muted)"}">Tìm trọ và ở ghép</a>
      <a href="/?pass-do=all" data-page="pass-market" style="font-size:13.5px;font-weight:600;color:${S.page === "pass-market" || S.page === "pass-detail" ? "var(--forest)" : "var(--text-muted)"}">Chợ Pass đồ</a>
      <a href="/?register=1" data-action="go-register" class="btn btn-primary btn-sm" style="text-decoration:none">Tạo hồ sơ</a>
      ${button("listing-auth", "Đăng nhập", "btn btn-outline btn-sm")}
    </nav>
    </header>${content}${foot()}</main>${publicMobileNavigation()}`;
}

function smartSearchBarHtml(scope: "discover" | "listings" | "pass", placeholder: string) {
  const q = S.smartSearchQuery[scope] || "";
  const chips = S.smartSearchChips[scope] || [];
  return `<div class="smart-search-wrap">
    <form id="smart-search-${scope}" class="smart-search-bar" data-scope="${scope}">
      ${svg(svgPaths.search, 16)}
      <input type="search" name="query" maxlength="180" value="${esc(q)}" placeholder="${esc(placeholder)}" aria-label="Tìm kiếm tự nhiên">
      <button type="submit" class="btn btn-primary btn-sm" ${S.smartSearchLoading ? "disabled" : ""}>${S.smartSearchLoading ? "Đang lọc..." : "Tìm nhanh"}</button>
    </form>
    ${chips.length ? `<div class="smart-chips">
      ${chips.map((c) => `<span class="smart-chip">${esc(c)}</span>`).join("")}
      <button type="button" class="btn btn-ghost btn-sm" data-action="smart-search-clear" data-id="${scope}">Xóa lọc nhanh</button>
    </div>` : ""}
  </div>`;
}

function photoGalleryHtml(photos?: string[], canDelete = false) {
  if (!photos?.length) return "";
  return `<div class="photo-gallery">${photos
    .map((url) => {
      const pid = url.split("/").pop() || "";
      return `<div class="photo-thumb-wrap">
        <img src="${esc(url)}" alt="Ảnh thực tế" loading="lazy">
        ${canDelete ? `<button type="button" class="photo-del-btn" data-action="delete-media-photo" data-id="${esc(pid)}" aria-label="Xóa ảnh">×</button>` : ""}
      </div>`;
    })
    .join("")}</div>`;
}

function listingFacts(item: RoomListing) {
  const lt = item.specs?.listing_type ?? "roommate";
  const priceLabel = lt === "full-room" ? "Tiền phòng/tháng" : "Chi phí mỗi người";
  return `<dl class="listing-facts">
    <div><dt>${priceLabel}</dt><dd>${money(item.price)} <span class="fsmall muted" style="font-weight:500">/ tháng</span></dd></div>
    <div><dt>Khu vực</dt><dd>${esc(item.area)}</dd></div>
    <div><dt>${lt === "full-room" ? "Diện tích / Kiểu" : "Số chỗ cần tìm"}</dt><dd>${lt === "full-room" ? esc(item.specs?.area_m2 ? `${item.specs.area_m2} m² · ${item.specs.room_style || "Phòng trọ"}` : (item.specs?.room_style || `${item.slots} người`)) : `${item.slots} người`}</dd></div>
    <div><dt>Dự kiến vào ở</dt><dd>${esc(listingDate(item.move_in))}</dd></div>
    </dl>`;
}

function listingsPage() {
  const filters = S.listingFilters;
  const results = S.listingResults;
  const typeTabs: Array<[string, string]> = [
    ["", "Tất cả"],
    ["roommate", "Tìm bạn ở ghép"],
    ["full-room", "Thuê nguyên phòng"],
    ["sublease", "Sang nhượng phòng"],
  ];
  const activeFilterCount = [filters.q, filters.kind, filters.max_price, filters.listing_type].filter(Boolean).length;
  const sheetOpen = uxState.filterSheetOpen === "listings";
  return `${hdr("TÌM TRỌ VÀ Ở GHÉP", "Phòng trọ, ở ghép và sang nhượng", "Rõ tiền phòng, cọc, điện nước và danh sách mục cần hỏi trước khi xem.",
      `<div class="connection-actions"><a class="btn btn-outline btn-sm" href="#contract-scan" data-page="contract-scan">Soi hợp đồng thuê trọ</a>${button("manage-listing", "Đăng tin phòng")}</div>`, "listings", "Hà Đông · Thanh Xuân · Cầu Giấy")}
    ${smartSearchBarHtml("listings", "VD: Mỗ Lao dưới 2tr5, điều hòa...")}
    <div class="ux-chip-strip" role="group" aria-label="Lọc nhanh theo trường và nhu cầu">
      ${LISTING_QUICK_CHIPS.map((ch, idx) => {
        const active =
          (ch.query && filters.q.toLowerCase() === ch.query.toLowerCase()) ||
          (ch.maxPrice && filters.max_price === ch.maxPrice);
        return `<button type="button" class="ux-chip-btn ${active ? "is-active" : ""}" data-action="ux-listing-chip" data-id="${idx}">${esc(ch.label)}</button>`;
      }).join("")}
    </div>
    <div class="ux-toolbar-row">
      <div class="listing-type-tabs" role="tablist" aria-label="Phân loại tin phòng">
        ${typeTabs
          .map(
            ([val, label]) =>
              `<button type="button" class="btn ${filters.listing_type === val ? "btn-primary" : "btn-outline"} btn-sm" data-action="filter-listing-type" data-status="${val}">${label}</button>`,
          )
          .join("")}
      </div>
      <div class="ux-toolbar-actions">
        <button type="button" class="btn btn-outline btn-sm ux-mobile-filter-btn" data-action="ux-open-sheet" data-id="listings">${svg(svgPaths.filter, 14)} Bộ lọc${activeFilterCount ? ` (${activeFilterCount})` : ""}</button>
        <div class="ux-view-toggle" role="group" aria-label="Chế độ hiển thị">
          <button type="button" class="ux-view-btn ${uxState.listingsViewMode === "list" ? "is-active" : ""}" data-action="ux-listing-view" data-value="list">Danh sách</button>
          <button type="button" class="ux-view-btn ${uxState.listingsViewMode === "map" ? "is-active" : ""}" data-action="ux-listing-view" data-value="map">Bản đồ</button>
        </div>
      </div>
    </div>
    ${sheetOpen ? `<div class="ux-sheet-scrim" data-action="ux-close-sheet"></div>` : ""}
    <div class="ux-filter-sheet ${sheetOpen ? "is-open" : ""}">
      <div class="ux-sheet-head">
        <strong>Bộ lọc phòng trọ</strong>
        <button type="button" class="ux-icon-close" data-action="ux-close-sheet" aria-label="Đóng bộ lọc">×</button>
      </div>
      <form id="listing-filters" class="panel filter-bar-panel listing-filters-wrap">
        <div class="listing-filters">
          <label class="field"><span>Tìm theo trường, phường cũ/mới hoặc từ khóa</span><input type="search" name="q" value="${esc(filters.q)}" maxlength="100" placeholder="Ví dụ: Mỗ Lao, Đại Mỗ, PTIT, Triều Khúc"></label>
          <label class="field"><span>Trạng thái phòng</span><select name="kind"><option value="">Tất cả</option>
          ${Object.entries(listingKinds).map(([key, label]) => `<option value="${key}" ${filters.kind === key ? "selected" : ""}>${label}</option>`).join("")}</select></label>
          <label class="field"><span>Tối đa (đ/tháng)</span><input type="number" min="0" max="30000000" step="100000" name="max_price" value="${esc(filters.max_price)}" placeholder="Không giới hạn"></label>
          <button class="btn btn-primary" type="submit">${svg(svgPaths.search, 16)} Áp dụng lọc</button>
        </div>
        <div class="ux-budget-pills" role="group" aria-label="Mốc ngân sách nhanh">
          <span class="ux-budget-label">Mốc giá:</span>
          ${LISTING_BUDGET_PRESETS.map(
            (b) => `<button type="button" class="ux-budget-pill ${filters.max_price === b.value ? "is-active" : ""}" data-action="ux-listing-budget" data-value="${esc(b.value)}">${esc(b.label)}</button>`,
          ).join("")}
        </div>
      </form>
    </div>
    ${uxState.listingsViewMode === "list" ? `<div class="visual-shortcut-grid" role="group" aria-label="Khám phá theo khu vực Hà Nội">
      ${[
        { query: "Hà Đông", img: "/static/media/bg-golden-terrace.webp", title: "Hà Đông", sub: "Gần PTIT, ĐH Kiến Trúc, Mộ Lao" },
        { query: "Thanh Xuân", img: "/static/media/bg-morning-apartment.webp", title: "Thanh Xuân", sub: "Triều Khúc, ĐH Hà Nội, Nguyễn Trãi" },
        { query: "Cầu Giấy", img: "/static/media/closing-space.webp", title: "Cầu Giấy", sub: "ĐH Quốc Gia, Duy Tân, Xuân Thủy" },
      ].map((card) => {
        const active = filters.q.toLowerCase() === card.query.toLowerCase();
        return `<button type="button" class="visual-shortcut-card ${active ? "is-active" : ""}" style="background-image:url('${card.img}')" data-action="ux-area-shortcut" data-value="${esc(card.query)}">
          <strong>${esc(card.title)}</strong>
          <span>${esc(card.sub)}</span>
        </button>`;
      }).join("")}
    </div>` : ""}
    ${S.listingError ? dataEmpty(svg(svgPaths.alert, 24), "Chưa tải được tin", esc(S.listingError), button("reload-listings", "Thử lại", "btn btn-outline"))
      : S.listingLoading || !results ? skeletonCards(4)
      : uxState.listingsViewMode === "map" ? renderListingsMapSection(results.listings, listingLink)
      : results.listings.length ? `<div class="card-grid listing-grid">${results.listings.map((item) => {
        const lt = item.specs?.listing_type ?? "roommate";
        const missingCount = item.missing_to_ask?.length ?? 0;
        const est = item.estimated_monthly_total ?? item.price;
        const near = nearestUniversityForListing(item.id, item.area, item.title);
        return `<article class="panel listing-card ux-listing-card">
          <a href="${listingLink(item.id)}" data-action="view-listing" data-id="${esc(item.id)}" class="ux-card-thumb ${item.photos?.[0] ? "" : "is-editorial is-listing"}">
            ${item.photos?.[0]
              ? `<img src="${esc(item.photos[0])}" alt="${esc(item.title)}" loading="lazy">`
              : `<div class="ux-thumb-editorial">
                  <span class="ux-thumb-editorial-ico" aria-hidden="true">${svg(svgPaths.home, 22)}</span>
                  <strong>${esc(item.area)}</strong>
                  <small>${esc(listingTypeLabels[lt])}</small>
                </div>`}
            <span class="ux-thumb-status ${item.kind === "has-room" ? "is-open" : ""}">${listingKinds[item.kind]}</span>
          </a>
          <div class="ux-card-body">
            <div class="ux-card-badges">
              <span class="chip ${lt === "sublease" ? "pending" : lt === "full-room" ? "accepted" : ""}">${listingTypeLabels[lt]}</span>
              ${item.specs?.area_m2 ? `<span class="tiny-tag">${item.specs.area_m2} m²</span>` : ""}
              <span class="ux-dist-tag">${esc(near.label)}</span>
            </div>
            <h2><a href="${listingLink(item.id)}" data-action="view-listing" data-id="${esc(item.id)}">${esc(item.title)}</a></h2>
            <div class="ux-card-price-row">
              <strong class="ux-card-price">${formatCompactPriceVnd(est)}<span>/tháng</span></strong>
              <span class="ux-card-area">${esc(item.area)} · Vào ${esc(listingDate(item.move_in))}</span>
            </div>
            ${listingFacts(item)}
            <div class="ux-card-foot">
              ${missingCount ? `<span class="chip tag-warning">Còn ${missingCount} mục cần hỏi</span>` : `<span class="chip accepted">Đủ thông tin phí</span>`}
              <a class="btn btn-outline btn-sm" href="${listingLink(item.id)}" data-action="view-listing" data-id="${esc(item.id)}">Xem chi tiết</a>
            </div>
          </div>
        </article>`;
      }).join("")}</div>` : visualEmpty({
        image: "/static/media/bg-golden-terrace.webp",
        badge: "Bảng tin phòng trọ Hà Nội",
        title: "Chưa có tin phòng nào khớp bộ lọc",
        desc: "Thử nới mức giá hoặc chọn một khu vực ở phía trên. Nếu bạn đang có chỗ trống, đăng tin ngay để sinh viên quanh khu nhìn thấy.",
        pills: ["Rõ tiền điện nước", "Ước tính chia đầu người", "Bản đồ quanh trường"],
        actions: `${button("manage-listing", "Đăng tin phòng đầu tiên")}${activeFilterCount ? button("ux-reset-listings", "Xem tất cả tin", "btn btn-outline") : ""}`,
      })}
    ${results && !S.listingLoading && !S.listingError && uxState.listingsViewMode === "list" && (filters.offset || results.has_more) ? `<div class="connection-actions listing-pagination">
      ${filters.offset ? button("listing-page", "← Trang trước", "btn btn-outline", 'data-id="-1"') : ""}
      ${results.has_more ? button("listing-page", "Trang tiếp →", "btn btn-outline", 'data-id="1"') : ""}</div>` : ""}`;
}

function listingDetailPage() {
  const back = '<a class="btn btn-outline" href="/?tin=all" data-page="listings">← Tất cả tin phòng</a>';
  const ctx = contextBackBar("Tìm trọ", "Chi tiết phòng", "listings");
  const item = S.listingDetail;
  if (S.listingError) return ctx + back + dataEmpty(svg(svgPaths.home, 24), "Không thể mở tin", esc(S.listingError));
  if (!item) return ctx + back + `<p role="status">${svg(svgPaths.loader, 15)} Đang mở tin…</p>`;
  const own = S.myListing?.id === item.id;
  const specs = item.specs;
  const lt = specs?.listing_type ?? "roommate";
  const missing = item.missing_to_ask ?? [];
  const estTotal = item.estimated_monthly_total ?? item.price;
  const warningBanner = (item.risk && (item.risk.level === "medium" || item.risk.level === "high"))
    ? `<div class="alert" style="margin:16px 0;font-size:13px;display:flex;align-items:center;gap:10px">
        ${svg(svgPaths.alert, 16)} <div><strong>Lưu ý an toàn:</strong> ${esc(item.risk.reasons.join(", "))}. Tuyệt đối không chuyển tiền cọc trước khi xem phòng và gặp trực tiếp.</div>
      </div>`
    : "";

  const specsSection = `<div class="room-cost-card">
    <div class="room-cost-head">
      <div>
        <span class="fsmall muted">Tổng chi phí dự kiến mỗi tháng (chưa tính điện/nước theo số)</span>
        <div class="room-cost-total">${money(estTotal)}<span class="fsmall muted" style="font-weight:500">/tháng</span></div>
      </div>
      <span class="chip">${listingTypeLabels[lt]}</span>
    </div>
    <div class="spec-grid">
      <div class="spec-cell"><span>Tiền cọc</span><b>${specs?.deposit != null ? money(specs.deposit) : "Chưa ghi rõ"}</b></div>
      <div class="spec-cell"><span>Giá điện</span><b>${esc(specs?.electric_price || "Chưa ghi rõ")}</b></div>
      <div class="spec-cell"><span>Tiền nước</span><b>${esc(specs?.water_price || "Chưa ghi rõ")}</b></div>
      <div class="spec-cell"><span>Phí dịch vụ / mạng</span><b>${specs?.service_fee != null ? money(specs.service_fee) + "/tháng" : "Chưa ghi rõ"}</b></div>
      <div class="spec-cell"><span>Kiểu phòng và diện tích</span><b>${esc([specs?.room_style, specs?.area_m2 ? `${specs.area_m2} m²` : ""].filter(Boolean).join(" · ") || "Chưa ghi rõ")}</b></div>
      <div class="spec-cell"><span>Nhà vệ sinh</span><b>${specs?.private_bathroom === true ? "Khép kín riêng" : specs?.private_bathroom === false ? "Dùng chung" : "Chưa ghi rõ"}</b></div>
    </div>
    ${specs?.amenities?.length ? `<div style="margin-top:12px"><span class="fsmall muted">Tiện nghi có sẵn</span><div class="amenity-tags">${specs.amenities.map((a) => `<span class="tiny-tag">${esc(a)}</span>`).join("")}</div></div>` : ""}
    ${specs?.house_rules?.length ? `<div style="margin-top:10px"><span class="fsmall muted">Quy định nhà</span><div class="amenity-tags">${specs.house_rules.map((r) => `<span class="chip">${esc(r)}</span>`).join("")}</div></div>` : ""}
    ${missing.length ? `<div class="room-missing-box">
      <strong>Mục chưa ghi rõ — nhớ hỏi trước khi hẹn xem phòng (${missing.length})</strong>
      <div class="amenity-tags">${missing.map((m) => `<span class="chip tag-warning">${esc(m)}</span>`).join("")}</div>
      <div style="margin-top:10px">${button("copy-missing-questions", "Sao chép câu hỏi gửi chủ tin", "btn btn-outline btn-sm")}</div>
    </div>` : ""}
  </div>`;

  return `${ctx}${hdr(`${listingTypeLabels[lt]} · ${listingKinds[item.kind]}`, esc(item.title), "Đăng bởi " + esc(cleanPersonName(item.author)), back)}
    ${warningBanner}
    <section class="panel listing-detail-panel">${renderInteractivePhotoGallery(item.photos, item.title)}${renderDetailCostExtras(item, money)}${listingFacts(item)}${specsSection}<h2>Mô tả chi tiết</h2>
      <p class="listing-description">${esc(item.description)}</p>
      <p class="fsmall muted">Cập nhật ${date(item.updated)}</p>
      <div class="connection-actions">${button("share-listing", "Sao chép link", "btn btn-outline")}
      ${own ? button("manage-listing", "Sửa tin") : S.me
        ? button("invite-listing", S.me.profile.profile_complete ? "Gửi lời mời kết nối" : "Hoàn tất hồ sơ để kết nối")
        : button("listing-auth", "Đăng nhập để kết nối")}
      ${S.me && !own ? button("report-listing", "Báo cáo tin", "btn btn-outline btn-sm") : ""}</div></section>
    ${renderNearbyPassStrip(uxState.nearbyPassItems, item.area, money, passItemLink)}`;
}

function myListingPage() {
  if (S.listingError) return contextBackBar("Tìm trọ", "Đăng tin phòng", "listings") + dataEmpty(svg(svgPaths.alert, 24), "Chưa tải được tin", esc(S.listingError), button("reload-listings", "Thử lại", "btn btn-outline"));
  if (S.listingLoading) return contextBackBar("Tìm trọ", "Đăng tin phòng", "listings") + `<p role="status">${svg(svgPaths.loader, 15)} Đang tải tin của bạn…</p>`;
  if (!S.me.profile.profile_complete) return contextBackBar("Tìm trọ", "Đăng tin phòng", "listings") + dataEmpty(svg(svgPaths.home, 24), "Hoàn tất hồ sơ trước khi đăng", "Sau khi lưu hồ sơ, bạn có thể đăng tin tìm bạn ở ghép, tìm phòng hoặc sang nhượng.", button("setup-listing", "Thiết lập hồ sơ"));
  const editor = assistantState.listingEditor;
  const current = S.myListing;
  if (!editor && !S.listingDraft) {
    const stored = readListingDraftStorage();
    if (stored) {
      S.listingDraft = stored;
      S.listingDraftDirty = true;
    }
  }
  const draft = editor ? null : S.listingDraft;
  const item = editor?.fields ?? current;
  const specs: RoomListingSpecs | undefined = editor ? undefined : current?.specs;

  const listingTypeVal: RoomListingType = draft?.spec_listing_type ?? specs?.listing_type ?? "roommate";
  const kindVal: "has-room" | "seek-together" =
    (draft?.kind === "has-room" || draft?.kind === "seek-together" ? draft.kind : undefined) ??
    (item?.kind === "has-room" || item?.kind === "seek-together" ? item.kind : undefined) ??
    "has-room";
  const titleVal = draft ? draft.title : (item?.title ?? "");
  const areaVal = draft ? draft.area : (item?.area ?? (editor ? "" : S.me.profile.area));
  const priceVal = draft ? draft.price : (item?.price != null ? String(item.price) : "");
  const slotsVal = draft ? draft.slots : (item?.slots != null ? String(item.slots) : "1");
  const moveInVal = draft ? draft.move_in : (item?.move_in || todayIso());
  const descVal = draft ? draft.description : (item?.description ?? "");
  const publishChecked = draft ? draft.publish : false;

  const depositVal = draft ? draft.spec_deposit : (specs?.deposit != null ? String(specs.deposit) : "");
  const serviceFeeVal = draft ? draft.spec_service_fee : (specs?.service_fee != null ? String(specs.service_fee) : "");
  const electricVal = draft ? draft.spec_electric_price : (specs?.electric_price ?? "");
  const waterVal = draft ? draft.spec_water_price : (specs?.water_price ?? "");
  const roomStyleVal = draft ? draft.spec_room_style : (specs?.room_style ?? "");
  const areaM2Val = draft ? draft.spec_area_m2 : (specs?.area_m2 != null ? String(specs.area_m2) : "");
  const privBathVal = draft
    ? draft.spec_private_bathroom
    : specs?.private_bathroom === true
      ? "1"
      : specs?.private_bathroom === false
        ? "0"
        : "";
  const selectedAmenities = new Set(draft ? draft.amenities : (specs?.amenities ?? []));
  const selectedRules = new Set(draft ? draft.house_rules : (specs?.house_rules ?? []));

  const optionalCount = countListingOptionalFilled({
    spec_deposit: depositVal,
    spec_service_fee: serviceFeeVal,
    spec_electric_price: electricVal,
    spec_water_price: waterVal,
    spec_room_style: roomStyleVal,
    spec_area_m2: areaM2Val,
    spec_private_bathroom: privBathVal,
    amenities: Array.from(selectedAmenities),
    house_rules: Array.from(selectedRules),
  });
  const optionalOpen = S.listingOptionalOpen || (optionalCount > 0 && Boolean(current));
  const photoOpen = S.listingPhotoOpen || Boolean(current?.photos?.length);

  const goalPresets: Array<{ kind: "has-room" | "seek-together"; type: RoomListingType; label: string; sub: string }> = [
    { kind: "has-room", type: "roommate", label: "Đã có phòng · Tìm bạn ở ghép", sub: "Bạn đang giữ phòng và tìm người chia tiền" },
    { kind: "seek-together", type: "roommate", label: "Cùng đi tìm phòng", sub: "Hai người ghép trước rồi cùng đi xem phòng" },
    { kind: "has-room", type: "sublease", label: "Sang nhượng phòng", sub: "Chuyển trọ sớm và nhượng lại phòng đang ở" },
    { kind: "has-room", type: "full-room", label: "Cho thuê nguyên phòng", sub: "Đăng phòng trống / chung cư mini cho thuê" },
  ];
  const priceNum = Number(priceVal);
  const pricePreview = Number.isFinite(priceNum) && priceNum > 0 ? `${money(priceNum)}/tháng` : "Nhập số tiền (ví dụ 2500000)";
  const descLen = descVal.trim().length;
  const draftBadgeHtml = `<span id="listing-draft-badge" class="ux-draft-badge" ${S.listingDraftDirty ? "" : "hidden"}>Đã lưu nháp tự động</span>`;

  return `${contextBackBar("Tìm trọ", current ? "Sửa tin phòng" : "Đăng tin phòng", "listings", draftBadgeHtml)}
    ${hdr("TIN PHÒNG CỦA TÔI", editor ? "Kiểm tra bản nháp từ trợ lý" : current ? "Quản lý tin phòng và ở ghép" : "Đăng tin phòng / ở ghép",
      editor ? "Bổ sung các mục còn trống và kiểm tra nội dung trước khi xác nhận."
        : current ? (current.open ? "Tin đang hiển thị công khai." : "Tin hiện đã đóng hoặc hết hạn.") : "Điền 5 thông tin chính trong 1 phút. Chi tiết phụ và ảnh có thể bổ sung sau.")}
    <form id="listing-form" class="panel listing-detail-panel">
      ${editor ? `<input type="hidden" name="assistant_token" value="${esc(editor.confirmation_token)}">
        <p class="side-note">${editor.replaces_existing ? "Khi đăng, bản nháp sẽ thay nội dung tin hiện có của bạn." : "Bản nháp chưa xuất hiện trên bảng tin."}</p>` : ""}
      <input type="hidden" name="kind" value="${esc(kindVal)}">
      <input type="hidden" name="spec_listing_type" value="${esc(listingTypeVal)}">

      <div class="field">
        <span>Bạn đang muốn đăng loại tin nào?</span>
        <div class="goal-pill-grid" role="group" aria-label="Phân loại tin phòng">
          ${goalPresets
            .map((g) => {
              const active = kindVal === g.kind && listingTypeVal === g.type;
              return `<button type="button" class="goal-pill ${active ? "is-active" : ""}" data-action="listing-goal-preset" data-id="${g.kind}" data-status="${g.type}" aria-pressed="${active}">
                <strong>${esc(g.label)}</strong>
                <span>${esc(g.sub)}</span>
              </button>`;
            })
            .join("")}
        </div>
      </div>

      <label class="field"><span>Tiêu đề tin</span><input name="title" required minlength="8" maxlength="100" value="${esc(titleVal)}" placeholder="Ví dụ: Tìm bạn nữ ở ghép phòng 25m² có ban công ngõ 68 Triều Khúc"></label>

      <div class="setup-fields">
        <div class="field">
          <label for="listing-area-input">Khu vực hoặc điểm mốc gần phòng</label>
          <input id="listing-area-input" name="area" required minlength="2" maxlength="80" value="${esc(areaVal)}" placeholder="Ví dụ: Mỗ Lao, Hà Đông">
          <div class="quick-fill-row">
            ${["Hà Đông", "Thanh Xuân", "Cầu Giấy"].map((a) => `<button type="button" class="quick-fill-chip ${areaVal === a ? "is-active" : ""}" data-action="listing-quick-fill" data-id="area" data-value="${a}">${a}</button>`).join("")}
          </div>
        </div>
        <div class="field">
          <label for="listing-price-input">Tiền phòng / mỗi người (đ/tháng)</label>
          <input id="listing-price-input" type="number" name="price" required min="300000" max="30000000" step="50000" value="${esc(priceVal)}" placeholder="Ví dụ: 2500000">
          <div class="field-meta-row">
            <div class="quick-fill-row">
              ${[["1500000", "1,5tr"], ["2000000", "2tr"], ["2500000", "2,5tr"], ["3000000", "3tr"], ["3500000", "3,5tr"]].map(([v, lbl]) => `<button type="button" class="quick-fill-chip ${priceVal === v ? "is-active" : ""}" data-action="listing-quick-fill" data-id="price" data-value="${v}">${lbl}</button>`).join("")}
            </div>
            <small id="listing-price-preview" class="field-live-note">${esc(pricePreview)}</small>
          </div>
        </div>
        <label class="field"><span>Số người cần tìm / sức chứa</span><input type="number" name="slots" required min="1" max="6" value="${esc(slotsVal)}"></label>
        <div class="field">
          <label for="listing-movein-input">Ngày dự kiến vào ở</label>
          <input id="listing-movein-input" type="date" name="move_in" required value="${esc(moveInVal)}">
          <div class="quick-fill-row">
            ${[[todayIso(), "Ở ngay"], [plusDaysIso(7), "+7 ngày"], [nextMonthFirstIso(), "Đầu tháng sau"]].map(([v, lbl]) => `<button type="button" class="quick-fill-chip ${moveInVal === v ? "is-active" : ""}" data-action="listing-quick-fill" data-id="move_in" data-value="${v}">${lbl}</button>`).join("")}
          </div>
        </div>
      </div>

      <label class="field">
        <span>Mô tả ngắn gọn</span>
        <textarea name="description" required minlength="15" maxlength="1200" rows="4" placeholder="Tình trạng phòng, đường đi, điều bạn muốn trao đổi thêm...">${esc(descVal)}</textarea>
        <div class="field-meta-row">
          <small class="muted">Ghi rõ điều kiện ở cùng để lọc người phù hợp nhanh hơn.</small>
          <small id="listing-desc-count" class="field-live-note ${descLen >= 15 ? "is-ok" : ""}">${descLen >= 15 ? `✓ Đủ mô tả (${descLen}/1200 ký tự)` : `${descLen}/15 ký tự tối thiểu`}</small>
        </div>
      </label>

      <details class="ux-optional-details" data-optional-key="listing-specs" ${optionalOpen ? "open" : ""}>
        <summary>
          <span>Thêm chi tiết phòng, tiền cọc, điện nước và tiện nghi</span>
          <span id="listing-optional-count" class="chip ${optionalCount > 0 ? "accepted" : ""}">${optionalCount > 0 ? `Đã điền ${optionalCount} mục` : "Tùy chọn · Điền sau cũng được"}</span>
        </summary>
        <div class="ux-optional-body">
          <p class="fsmall muted" style="margin:0 0 12px">Ghi rõ tiền cọc và điện nước giúp người xem tin tưởng và đỡ mất công hỏi đi hỏi lại.</p>
          <div class="setup-fields">
            <label class="field"><span>Tiền cọc (đồng, tùy chọn)</span><input type="number" name="spec_deposit" min="0" max="100000000" step="100000" value="${esc(depositVal)}" placeholder="Ví dụ: 2000000"></label>
            <label class="field"><span>Phí dịch vụ / mạng / rác (đ/tháng)</span><input type="number" name="spec_service_fee" min="0" max="10000000" step="10000" value="${esc(serviceFeeVal)}" placeholder="Ví dụ: 150000"></label>
            <label class="field"><span>Giá điện</span><input name="spec_electric_price" maxlength="60" value="${esc(electricVal)}" placeholder="Ví dụ: 3.800đ/kWh hoặc Giá dân"></label>
            <label class="field"><span>Giá nước</span><input name="spec_water_price" maxlength="60" value="${esc(waterVal)}" placeholder="Ví dụ: 100k/người hoặc 28k/m³"></label>
            <label class="field"><span>Loại hình phòng</span><select name="spec_room_style"><option value="">Chưa chọn</option>
              ${roomStyleOptions.map((st) => `<option value="${st}" ${roomStyleVal === st ? "selected" : ""}>${st}</option>`).join("")}
            </select></label>
            <label class="field"><span>Diện tích (m², tùy chọn)</span><input type="number" name="spec_area_m2" min="6" max="500" value="${esc(areaM2Val)}" placeholder="Ví dụ: 25"></label>
            <label class="field"><span>Nhà vệ sinh</span><select name="spec_private_bathroom">
              <option value="">Chưa rõ</option>
              <option value="1" ${privBathVal === "1" ? "selected" : ""}>Khép kín riêng</option>
              <option value="0" ${privBathVal === "0" ? "selected" : ""}>Dùng chung</option>
            </select></label>
          </div>
          <div class="field" style="margin-top:8px">
            <span>Tiện nghi có sẵn</span>
            <div class="check-pill-grid">${roomAmenityOptions.map((am) => `<label class="check-pill"><input type="checkbox" name="spec_amenity" value="${esc(am)}" ${selectedAmenities.has(am) ? "checked" : ""}><span>${esc(am)}</span></label>`).join("")}</div>
          </div>
          <div class="field" style="margin-bottom:0">
            <span>Quy định nhà</span>
            <div class="check-pill-grid">${roomRuleOptions.map((ru) => `<label class="check-pill"><input type="checkbox" name="spec_rule" value="${esc(ru)}" ${selectedRules.has(ru) ? "checked" : ""}><span>${esc(ru)}</span></label>`).join("")}</div>
          </div>
        </div>
      </details>

      <details class="ux-optional-details" data-optional-key="listing-photo" ${photoOpen ? "open" : ""}>
        <summary>
          <span>Ảnh phòng và tự điền nhanh từ ảnh</span>
          <span class="chip">${current?.photos?.length ? `${current.photos.length}/3 ảnh` : "Tùy chọn"}</span>
        </summary>
        <div class="ux-optional-body">
          <div class="photo-upload-box" style="margin:0;border:0;padding:0;background:transparent">
            <div>
              <p class="fsmall muted" style="margin:0">Chọn ảnh chụp phòng (JPEG/PNG/WebP) để tự gợi ý tiện nghi, tiêu đề và mô tả — hoặc lưu ảnh thật lên tin phòng của bạn (tối đa 3 ảnh).</p>
            </div>
            ${photoGalleryHtml(current?.photos, true)}
            <div class="photo-upload-actions">
              <input type="file" id="listing-photo-input" accept="image/jpeg,image/png,image/webp" style="max-width:260px;font-size:13px">
              <button type="button" class="btn btn-ai btn-sm" data-action="vision-fill-listing" ${S.visionLoading ? "disabled" : ""}>${S.visionLoading ? "Đang đọc ảnh..." : "Quét ảnh tự điền tin"}</button>
              ${current ? `<button type="button" class="btn btn-outline btn-sm" data-action="upload-media-photo" data-status="listing" data-id="${esc(current.id)}" ${S.photoUploading ? "disabled" : ""}>${S.photoUploading ? "Đang tải..." : "Lưu ảnh lên tin"}</button>` : `<span class="fsmall muted">Sau khi bấm đăng tin, bạn có thể lưu thêm tối đa 3 ảnh thật.</span>`}
            </div>
          </div>
        </div>
      </details>

      <label class="setup-visibility"><input type="checkbox" name="publish" required ${publishChecked ? "checked" : ""}><span>Tôi đồng ý hiển thị tin và tên của mình công khai trong 30 ngày. Chỉ ghi khu vực, tránh để số điện thoại hoặc địa chỉ chi tiết.</span></label>
      <div class="setup-controls">
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${button("go-back", "← Quay lại", "btn btn-outline", 'data-value="listings"')}
          ${S.listingDraftDirty && !editor ? button("clear-listing-draft", "Xóa nháp", "btn btn-ghost btn-sm") : ""}
          ${editor ? button("assistant-discard-listing", "Bỏ bản nháp", "btn btn-outline")
            : current?.open ? button("close-listing", "Đóng tin", "btn btn-outline") : ""}
        </div>
        <button class="btn btn-primary" type="submit">${editor?.replaces_existing ? "Xác nhận thay và đăng công khai"
          : editor ? "Xác nhận đăng công khai" : current?.open ? "Lưu và gia hạn tin" : "Đăng tin công khai"}</button>
      </div>
    </form>`;
}

function passMarketPage() {
  const f = S.passFilters;
  const results = S.passResults;
  const activeFilterCount = [f.q, f.category, f.condition, f.max_price, f.free_only ? "1" : ""].filter(Boolean).length;
  const sheetOpen = uxState.filterSheetOpen === "pass";
  return `${hdr("CHỢ PASS ĐỒ SINH VIÊN", "Pass lại và tìm đồ phòng trọ gần bạn", "Bàn học, quạt, tủ lạnh mini, bếp từ hay đồ tặng 0đ quanh khu bạn ở — xem trực tiếp, không cọc mù.",
      `<div class="connection-actions">${button("manage-pass", S.me ? "Đăng đồ pass / Tin của tôi" : "Đăng đồ pass")}</div>`, "pass", "Đồ phòng trọ gần khu bạn ở")}
    ${smartSearchBarHtml("pass", "VD: tủ lạnh mini, bàn học, 0đ...")}
    <div class="ux-chip-strip" role="group" aria-label="Lọc nhanh đồ pass">
      ${PASS_QUICK_CHIPS.map((ch, idx) => {
        const active =
          (ch.freeOnly && f.free_only) ||
          (ch.maxPrice && f.max_price === ch.maxPrice) ||
          (ch.category && f.category === ch.category) ||
          (ch.query && f.q.toLowerCase() === ch.query.toLowerCase());
        return `<button type="button" class="ux-chip-btn ${active ? "is-active" : ""}" data-action="ux-pass-chip" data-id="${idx}">${esc(ch.label)}</button>`;
      }).join("")}
    </div>
    <div class="ux-mobile-filter-bar">
      <button type="button" class="btn btn-outline btn-sm" data-action="ux-open-sheet" data-id="pass">${svg(svgPaths.filter, 14)} Bộ lọc chi tiết${activeFilterCount ? ` (${activeFilterCount})` : ""}</button>
    </div>
    ${sheetOpen ? `<div class="ux-sheet-scrim" data-action="ux-close-sheet"></div>` : ""}
    <div class="ux-filter-sheet ${sheetOpen ? "is-open" : ""}">
      <div class="ux-sheet-head">
        <strong>Bộ lọc Chợ Pass đồ</strong>
        <button type="button" class="ux-icon-close" data-action="ux-close-sheet" aria-label="Đóng bộ lọc">×</button>
      </div>
      <form id="pass-filters" class="panel filter-bar-panel">
        <div class="pass-filters">
          <label class="field"><span>Tìm món đồ hoặc khu vực</span><input type="search" name="q" value="${esc(f.q)}" maxlength="100" placeholder="Ví dụ: tủ lạnh, bàn học, Mỗ Lao"></label>
          <label class="field"><span>Danh mục</span><select name="category"><option value="">Tất cả danh mục</option>
            ${Object.entries(passCategoryLabels).map(([k, v]) => `<option value="${k}" ${f.category === k ? "selected" : ""}>${esc(v)}</option>`).join("")}
          </select></label>
          <label class="field"><span>Tình trạng</span><select name="condition"><option value="">Mọi tình trạng</option>
            ${Object.entries(passConditionLabels).map(([k, v]) => `<option value="${k}" ${f.condition === k ? "selected" : ""}>${esc(v)}</option>`).join("")}
          </select></label>
          <label class="field"><span>Giá tối đa (đồng)</span><input type="number" name="max_price" min="0" max="30000000" step="50000" value="${esc(f.max_price)}" placeholder="Không giới hạn"></label>
          <button class="btn btn-primary" type="submit">${svg(svgPaths.search, 16)} Tìm đồ</button>
        </div>
        <div class="ux-budget-pills" role="group" aria-label="Mốc giá đồ pass">
          <span class="ux-budget-label">Mốc giá:</span>
          ${PASS_BUDGET_PRESETS.map(
            (b) => `<button type="button" class="ux-budget-pill ${f.max_price === b.value && !f.free_only ? "is-active" : ""}" data-action="ux-pass-budget" data-value="${esc(b.value)}">${esc(b.label)}</button>`,
          ).join("")}
        </div>
        <div class="filter-toggle-row" style="margin-top:10px">
          <label class="filter-check"><input type="checkbox" name="free_only" ${f.free_only ? "checked" : ""}><span>Chỉ xem đồ tặng miễn phí (0đ)</span></label>
        </div>
      </form>
    </div>
    <div class="visual-shortcut-grid" role="group" aria-label="Danh mục nổi bật Chợ Pass">
      ${[
        { mode: "free", value: "", img: "/static/media/bg-daylight-study.webp", title: "Đồ tặng miễn phí 0đ", sub: "Nhận trực tiếp quanh khu trọ", active: f.free_only },
        { mode: "category", value: "furniture", img: "/static/media/bg-journey-living.webp", title: "Bàn học và nội thất", sub: "Bàn, ghế, tủ vải, giá sách", active: f.category === "furniture" },
        { mode: "category", value: "appliance", img: "/static/media/bg-morning-apartment.webp", title: "Tủ lạnh và điện gia dụng", sub: "Tủ lạnh mini, quạt, ấm siêu tốc", active: f.category === "appliance" },
      ].map((card) => `<button type="button" class="visual-shortcut-card ${card.active ? "is-active" : ""}" style="background-image:url('${card.img}')" data-action="ux-pass-shortcut" data-status="${card.mode}" data-value="${card.value}">
        <strong>${esc(card.title)}</strong>
        <span>${esc(card.sub)}</span>
      </button>`).join("")}
    </div>
    ${S.passError ? dataEmpty(svg(svgPaths.alert, 24), "Chưa tải được danh sách đồ pass", esc(S.passError), button("reload-pass", "Thử lại", "btn btn-outline"))
      : S.passLoading || !results ? skeletonCards(4)
      : results.items.length ? `<div class="pass-grid">${results.items.map((item) => {
        const isFree = item.price === 0 || item.condition === "free";
        const discountPct = !isFree && item.original_price && item.original_price > item.price
          ? Math.round((1 - item.price / item.original_price) * 100)
          : 0;
        return `<article class="pass-card ux-pass-card">
          <a href="${passItemLink(item.id)}" data-action="view-pass" data-id="${esc(item.id)}" class="ux-card-thumb ${item.photos?.[0] ? "" : `is-editorial is-pass cat-${esc(item.category)}`}">
            ${item.photos?.[0]
              ? `<img src="${esc(item.photos[0])}" alt="${esc(item.title)}" loading="lazy">`
              : `<div class="ux-thumb-editorial">
                  <span class="ux-thumb-editorial-ico" aria-hidden="true">${svg(svgPaths.passBag, 22)}</span>
                  <strong>${esc(passCategoryLabels[item.category].split(" (")[0])}</strong>
                  <small>${esc(item.area)}</small>
                </div>`}
            <span class="ux-thumb-status ${item.status === "reserved" ? "is-warn" : isFree ? "is-open" : ""}">${item.status === "reserved" ? "Giữ gạch" : isFree ? "Tặng 0đ" : esc(passConditionLabels[item.condition])}</span>
          </a>
          <div class="ux-card-body">
            <div class="pass-card-top">
              <span class="chip">${esc(passCategoryLabels[item.category])}</span>
              ${discountPct >= 15 ? `<span class="chip accepted">Giảm ${discountPct}%</span>` : ""}
            </div>
            <h3><a href="${passItemLink(item.id)}" data-action="view-pass" data-id="${esc(item.id)}">${esc(item.title)}</a></h3>
            <div class="pass-price-row">
              <span class="pass-price-main ${isFree ? "is-free" : ""}">${isFree ? "Tặng miễn phí" : formatCompactPriceVnd(item.price)}</span>
              ${item.original_price && !isFree ? `<span class="pass-price-orig">Mua mới ${formatCompactPriceVnd(item.original_price)}</span>` : ""}
            </div>
            <div class="pass-meta-line">
              <span><b>${esc(item.area)}</b></span>
              <span>${esc(cleanPersonName(item.author))}${item.author_verified ? ` <span class="verified-tick" title="Đã xác minh sinh viên">${svg(svgPaths.checkCircle, 13)}</span>` : ""}</span>
            </div>
            <p class="pass-desc-snippet">${esc(item.description)}</p>
            <div class="pass-card-foot">
              <span class="fsmall muted">${ago(item.updated)}</span>
              <a class="btn btn-outline btn-sm" href="${passItemLink(item.id)}" data-action="view-pass" data-id="${esc(item.id)}">Xem và hỏi mua</a>
            </div>
          </div>
        </article>`;
      }).join("")}</div>` : visualEmpty({
        image: "/static/media/bg-daylight-study.webp",
        badge: "Chợ sinh viên quanh khu",
        title: "Chưa có món đồ nào khớp bộ lọc",
        desc: "Đồ thanh lý của sinh viên quanh Hà Đông, Thanh Xuân, Cầu Giấy sẽ hiện tại đây. Nếu bạn chuẩn bị chuyển trọ, đăng đồ để bạn mới qua nhận trực tiếp.",
        pills: ["Gặp trực tiếp xem đồ", "Không cọc mù", "Có mục tặng 0đ"],
        actions: `${button("manage-pass", "Đăng đồ pass ngay")}${activeFilterCount ? button("ux-reset-pass", "Xem tất cả đồ", "btn btn-outline") : ""}`,
      })}
    ${results && !S.passLoading && !S.passError && (f.offset || results.has_more) ? `<div class="connection-actions listing-pagination">
      ${f.offset ? button("pass-page", "← Trang trước", "btn btn-outline", 'data-id="-1"') : ""}
      ${results.has_more ? button("pass-page", "Trang tiếp →", "btn btn-outline", 'data-id="1"') : ""}</div>` : ""}`;
}

function passDetailPage() {
  const back = '<a class="btn btn-outline" href="/?pass-do=all" data-page="pass-market">← Về Chợ Pass đồ</a>';
  const ctx = contextBackBar("Chợ Pass", "Chi tiết món đồ", "pass-market");
  const detail = S.passDetail;
  if (S.passError) return ctx + back + dataEmpty(svg(svgPaths.passBag, 24), "Không thể mở tin pass đồ", esc(S.passError));
  if (!detail) return ctx + back + `<p role="status">${svg(svgPaths.loader, 15)} Đang mở chi tiết món đồ…</p>`;
  const { item, is_owner } = detail;
  const isFree = item.price === 0 || item.condition === "free";
  const discountPct = !isFree && item.original_price && item.original_price > item.price
    ? Math.round((1 - item.price / item.original_price) * 100)
    : 0;
  const warningBanner = item.risk && (item.risk.level === "medium" || item.risk.level === "high")
    ? `<div class="alert" style="margin:16px 0;font-size:13px;display:flex;align-items:center;gap:10px">
        ${svg(svgPaths.alert, 16)} <div><strong>Lưu ý an toàn:</strong> ${esc(item.risk.reasons.join(", "))}. Luôn qua kiểm tra đồ trực tiếp trước khi trả tiền.</div>
      </div>`
    : "";

  const ownerSection = is_owner
    ? `<div class="room-cost-card" style="margin-top:16px">
        <strong style="display:block;margin-bottom:8px;color:var(--forest)">Quản lý trạng thái món đồ</strong>
        <div class="connection-actions">
          ${(["available", "reserved", "sold"] as const)
            .map((st) => button("pass-status", passStatusLabels[st], item.status === st ? "btn btn-primary btn-sm" : "btn btn-outline btn-sm", `data-id="${esc(item.id)}" data-status="${st}"`))
            .join("")}
          ${button("delete-pass", "Xóa tin", "btn btn-danger btn-sm", `data-id="${esc(item.id)}"`)}
        </div>
        <div style="margin-top:14px">
          <strong style="display:block;margin-bottom:8px;font-size:14px">Người hỏi mua (${item.inquiries?.length ?? 0})</strong>
          ${item.inquiries?.length
            ? item.inquiries.map((inq) => `<div class="pass-inquiry-item">
                <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:4px">
                  <b>${esc(inq.sender_name)}</b><span class="fsmall muted">${date(inq.created)}</span>
                </div>
                <p style="margin:0;font-size:13.5px">${esc(inq.message)}</p>
                ${inq.risk ? `<div class="alert" style="margin-top:8px;padding:8px 10px;font-size:12px"><strong>Lưu ý:</strong> ${esc(inq.risk.reasons.join(", "))}</div>` : ""}
              </div>`).join("")
            : '<p class="muted fsmall" style="margin:0">Chưa có ai nhắn hỏi món này.</p>'}
        </div>
      </div>`
    : S.me
      ? `<div class="room-cost-card" style="margin-top:16px">
          <strong style="display:block;margin-bottom:8px;color:var(--forest)">Hỏi mua hoặc hẹn qua xem đồ</strong>
          ${item.status === "sold"
            ? '<p class="muted" style="margin:0">Món đồ này đã được pass xong.</p>'
            : `<form id="pass-inquire-form">
                <div class="field" style="margin-bottom:10px">
                  <label for="pass-inquire-msg">Lời nhắn gửi ${esc(cleanPersonName(item.author))}</label>
                  <textarea id="pass-inquire-msg" name="message" rows="3" required minlength="4" maxlength="600" placeholder="Ví dụ: Bạn ơi món này còn không? Chiều mai tầm 18h mình qua xem trực tiếp được không?"></textarea>
                </div>
                <button type="submit" class="btn btn-primary btn-sm">Gửi lời nhắn hỏi mua</button>
              </form>`}
          ${item.my_inquiries?.length
            ? `<div style="margin-top:12px"><span class="fsmall muted">Lời nhắn bạn đã gửi:</span>${item.my_inquiries.map((m) => `<div class="pass-inquiry-item" style="margin-top:6px"><p style="margin:0;font-size:13px">${esc(m.message)}</p><small class="muted">${date(m.created)}</small></div>`).join("")}</div>`
            : ""}
        </div>`
      : `<div style="margin-top:16px">${button("pass-auth", "Đăng nhập để nhắn hỏi mua", "btn btn-primary")}</div>`;

  return `${ctx}${hdr(passCategoryLabels[item.category], esc(item.title), `Đăng bởi ${esc(cleanPersonName(item.author))} · ${esc(item.area)}`, back)}
    ${warningBanner}
    <section class="panel listing-detail-panel">
      ${photoGalleryHtml(item.photos, is_owner)}
      ${is_owner && (item.photos?.length ?? 0) < 3 ? `<div class="photo-upload-box" style="margin-top:0">
        <div class="photo-upload-actions">
          <input type="file" id="pass-detail-photo-input" accept="image/jpeg,image/png,image/webp" style="max-width:240px;font-size:13px">
          <button type="button" class="btn btn-outline btn-sm" data-action="upload-media-photo" data-status="pass" data-id="${esc(item.id)}" ${S.photoUploading ? "disabled" : ""}>${S.photoUploading ? "Đang tải..." : "Thêm ảnh món đồ (tối đa 3)"}</button>
        </div>
      </div>` : ""}
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <span class="chip ${item.status === "available" ? "accepted" : item.status === "reserved" ? "pending" : "declined"}">${passStatusLabels[item.status]}</span>
        <span class="chip">${passConditionLabels[item.condition]}</span>
      </div>
      <div class="pass-price-row" style="margin-bottom:14px">
        <span class="pass-price-main ${isFree ? "is-free" : ""}" style="font-size:24px">${isFree ? "Tặng miễn phí" : money(item.price)}</span>
        ${item.original_price && !isFree ? `<span class="pass-price-orig">Giá mua mới: ${money(item.original_price)}</span>` : ""}
        ${discountPct >= 15 ? `<span class="chip accepted">Tiết kiệm ${discountPct}%</span>` : ""}
      </div>
      <dl class="listing-facts">
        <div><dt>Khu vực lấy đồ</dt><dd>${esc(item.area)}</dd></div>
        <div><dt>Ghi chú nhận đồ</dt><dd>${esc(item.pickup_note || "Hẹn xem và lấy trực tiếp")}</dd></div>
      </dl>
      <h2>Mô tả món đồ</h2>
      <p class="listing-description">${esc(item.description)}</p>
      <div class="pass-safety-note">
        <strong>An toàn khi nhận đồ pass:</strong> Hẹn kiểm tra trực tiếp tại phòng hoặc nơi công cộng rồi mới thanh toán; không chuyển khoản đặt cọc trước khi thấy đồ thật.
      </div>
      <p class="fsmall muted">Cập nhật ${date(item.updated)}</p>
      <div class="connection-actions" style="margin-top:12px">
        ${button("share-pass", "Sao chép link", "btn btn-outline btn-sm")}
        ${S.me && !is_owner ? button("report-pass", "Báo cáo tin", "btn btn-outline btn-sm") : ""}
      </div>
      ${ownerSection}
    </section>`;
}

function myPassPage() {
  const items = S.myPassItems ?? [];
  const helper = S.passHelperResult;
  if (!S.passDraft) {
    const stored = readPassDraftStorage();
    if (stored) {
      S.passDraft = stored;
      S.passDraftDirty = true;
    }
  }
  const d = S.passDraft;
  const titleVal = d?.title ?? "";
  const categoryVal = d?.category || "furniture";
  const conditionVal = d?.condition || "good";
  const origPriceVal = d?.original_price ?? "";
  const priceVal = d?.price ?? "";
  const monthsVal = d?.months_used ?? "";
  const areaVal = d?.area || S.me?.profile.area || "Hà Đông";
  const pickupVal = d?.pickup_note ?? "";
  const descVal = d?.description ?? "";
  const priceNum = Number(priceVal);
  const pricePreview = conditionVal === "free" || (priceVal !== "" && priceNum === 0)
    ? "Tặng miễn phí (0đ)"
    : Number.isFinite(priceNum) && priceNum > 0
      ? money(priceNum)
      : "Để 0 nếu muốn tặng miễn phí";
  const descLen = descVal.trim().length;
  const passOptionalCount = [origPriceVal, monthsVal, pickupVal].filter((v) => String(v || "").trim() !== "").length;
  const passBadgeHtml = `<span id="pass-draft-badge" class="ux-draft-badge" ${S.passDraftDirty ? "" : "hidden"}>Đã lưu nháp tự động</span>`;

  return `${contextBackBar("Chợ Pass", "Đăng đồ pass", "pass-market", passBadgeHtml)}
    ${hdr("ĐỒ PASS CỦA TÔI", "Đăng đồ chuyển trọ và quản lý tin", "Nhượng lại đồ cũ cho sinh viên quanh khu vực đỡ phí, lại nhanh gọn trước ngày trả phòng.",
      '<a class="btn btn-outline" href="/?pass-do=all" data-page="pass-market">← Chợ Pass đồ</a>')}
    <section class="panel listing-detail-panel">
      <h2 style="margin-top:0">Đăng món đồ cần pass hoặc tặng</h2>
      <form id="pass-create-form">
        <div class="setup-fields">
          <label class="field"><span>Tên món đồ</span><input name="title" required minlength="4" maxlength="100" value="${esc(titleVal)}" placeholder="Ví dụ: Bàn học gỗ thông 1m2, Tủ lạnh mini 90L..."></label>
          <label class="field"><span>Danh mục</span><select name="category" required>
            ${Object.entries(passCategoryLabels).map(([k, v]) => `<option value="${k}" ${categoryVal === k ? "selected" : ""}>${esc(v)}</option>`).join("")}
          </select></label>
          <label class="field"><span>Tình trạng</span><select name="condition" required>
            ${Object.entries(passConditionLabels).map(([k, v]) => `<option value="${k}" ${conditionVal === k ? "selected" : ""}>${esc(v)}</option>`).join("")}
          </select></label>
          <div class="field">
            <label for="pass-price-input">Giá muốn pass (đồng, để 0 nếu tặng)</label>
            <input id="pass-price-input" type="number" name="price" required min="0" max="30000000" step="10000" value="${esc(priceVal)}" placeholder="Ví dụ: 350000">
            <div class="field-meta-row">
              <div class="quick-fill-row">
                ${[["0", "Tặng 0đ"], ["100000", "100k"], ["200000", "200k"], ["500000", "500k"], ["1000000", "1tr"]].map(([v, lbl]) => `<button type="button" class="quick-fill-chip ${priceVal === v ? "is-active" : ""}" data-action="pass-quick-fill" data-id="price" data-value="${v}">${lbl}</button>`).join("")}
              </div>
              <small id="pass-price-preview" class="field-live-note">${esc(pricePreview)}</small>
            </div>
          </div>
          <div class="field">
            <label for="pass-area-input">Khu vực nhận đồ</label>
            <input id="pass-area-input" name="area" required minlength="2" maxlength="80" value="${esc(areaVal)}" placeholder="Ví dụ: Mỗ Lao, Hà Đông">
            <div class="quick-fill-row">
              ${["Hà Đông", "Thanh Xuân", "Cầu Giấy"].map((a) => `<button type="button" class="quick-fill-chip ${areaVal === a ? "is-active" : ""}" data-action="pass-quick-fill" data-id="area" data-value="${a}">${a}</button>`).join("")}
            </div>
          </div>
        </div>
        <label class="field">
          <span>Mô tả thực tế</span>
          <textarea name="description" required minlength="10" maxlength="1000" rows="4" placeholder="Ghi rõ kích thước, độ mới, khuyết điểm nhỏ (nếu có) để người mua yên tâm...">${esc(descVal)}</textarea>
          <div class="field-meta-row">
            <small class="muted">Thông tin thật giúp chốt nhanh, đỡ nhắn hỏi lại nhiều lần.</small>
            <small id="pass-desc-count" class="field-live-note ${descLen >= 10 ? "is-ok" : ""}">${descLen >= 10 ? `✓ Đủ mô tả (${descLen}/1000 ký tự)` : `${descLen}/10 ký tự tối thiểu`}</small>
          </div>
        </label>

        <details class="ux-optional-details" data-optional-key="pass-specs" ${S.passOptionalOpen || passOptionalCount > 0 || Boolean(helper) ? "open" : ""}>
          <summary>
            <span>Ghi chú giao nhận, định giá gợi ý và thông tin mua mới</span>
            <span class="chip ${passOptionalCount > 0 ? "accepted" : ""}">${passOptionalCount > 0 ? `Đã điền ${passOptionalCount} mục` : "Tùy chọn"}</span>
          </summary>
          <div class="ux-optional-body">
            <div class="setup-fields">
              <label class="field"><span>Giá mua mới (đồng, tùy chọn)</span><input type="number" name="original_price" min="10000" max="100000000" step="50000" value="${esc(origPriceVal)}" placeholder="Ví dụ: 900000"></label>
              <label class="field"><span>Số tháng đã dùng (tùy chọn)</span><input type="number" name="months_used" min="0" max="120" value="${esc(monthsVal)}" placeholder="Ví dụ: 8"></label>
              <label class="field"><span>Ghi chú giờ lấy / vận chuyển</span><input name="pickup_note" maxlength="160" value="${esc(pickupVal)}" placeholder="Ví dụ: Tầng 3 có thang máy, xem sau 18h"></label>
            </div>
            <div class="pass-helper-box" style="margin:6px 0 0">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
                <div>
                  <strong style="font-size:13.5px;color:var(--ai-strong)">Chưa biết để giá bao nhiêu cho dễ bay?</strong>
                  <p class="fsmall muted" style="margin:2px 0 0">Nhập tên món, tình trạng và giá mua mới (nếu nhớ), hệ thống sẽ gợi ý khoảng giá pass hợp lý và viết nháp mô tả gọn gàng.</p>
                </div>
                <button type="button" class="btn btn-ai btn-sm" data-action="run-pass-helper" ${S.passHelperLoading ? "disabled" : ""}>
                  ${S.passHelperLoading ? "Đang tính..." : "Gợi ý giá và mô tả"}
                </button>
              </div>
              ${helper ? `<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--ai-border);font-size:13px">
                <div><b>Khoảng giá đề xuất:</b> ${helper.suggested_max === 0 ? "Tặng miễn phí (0đ)" : `${money(helper.suggested_min)} – ${money(helper.suggested_max)}`}</div>
                <div class="fsmall muted" style="margin-top:3px">${esc(helper.tip)}</div>
              </div>` : ""}
            </div>
          </div>
        </details>

        <details class="ux-optional-details" data-optional-key="pass-photo" ${S.passPhotoOpen ? "open" : ""}>
          <summary>
            <span>Chụp ảnh món đồ để tự điền thông tin và định giá</span>
            <span class="chip">Tùy chọn</span>
          </summary>
          <div class="ux-optional-body">
            <div class="photo-upload-box" style="margin:0;border:0;padding:0;background:transparent">
              <p class="fsmall muted" style="margin:0">Chọn 1 ảnh món đồ (JPEG/PNG/WebP), hệ thống sẽ nhận diện tên món, tình trạng, gợi ý giá pass và viết mô tả giúp bạn.</p>
              <div class="photo-upload-actions">
                <input type="file" id="pass-vision-input" accept="image/jpeg,image/png,image/webp" style="max-width:260px;font-size:13px">
                <button type="button" class="btn btn-ai btn-sm" data-action="vision-fill-pass" ${S.visionLoading ? "disabled" : ""}>${S.visionLoading ? "Đang nhận diện..." : "Quét ảnh tự điền và định giá"}</button>
              </div>
            </div>
          </div>
        </details>

        <div class="setup-controls">
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${button("go-back", "← Quay lại", "btn btn-outline", 'data-value="pass-market"')}
            ${S.passDraftDirty ? button("clear-pass-draft", "Xóa nháp", "btn btn-ghost btn-sm") : ""}
          </div>
          <button type="submit" class="btn btn-primary">Đăng lên Chợ Pass đồ</button>
        </div>
      </form>
    </section>
    <div class="sectionline"><h2>Tin pass đồ của bạn (${items.length})</h2></div>
    ${S.passLoading ? skeletonCards(2) : items.length
      ? `<div class="pass-grid">${items.map((item) => `<article class="pass-card">
          <div class="pass-card-top">
            <span class="chip ${item.status === "available" ? "accepted" : item.status === "reserved" ? "pending" : "declined"}">${passStatusLabels[item.status]}</span>
            <span class="fsmall muted">${item.inquiry_count ?? 0} lời hỏi mua</span>
          </div>
          <h3><a href="${passItemLink(item.id)}" data-action="view-pass" data-id="${esc(item.id)}">${esc(item.title)}</a></h3>
          <div class="pass-price-main ${item.price === 0 ? "is-free" : ""}">${item.price === 0 ? "Tặng miễn phí" : money(item.price)}</div>
          <div class="connection-actions" style="margin-top:auto">
            <a class="btn btn-outline btn-sm" href="${passItemLink(item.id)}" data-action="view-pass" data-id="${esc(item.id)}">Mở và xem tin hỏi</a>
            ${item.status !== "sold" ? button("pass-status", "Đánh dấu đã pass", "btn btn-outline btn-sm", `data-id="${esc(item.id)}" data-status="sold"`) : ""}
            ${button("delete-pass", "Xóa", "btn btn-danger btn-sm", `data-id="${esc(item.id)}"`)}
          </div>
        </article>`).join("")}</div>`
      : dataEmpty(svg(svgPaths.passBag, 24), "Bạn chưa đăng món đồ nào", "Có đồ không mang theo khi chuyển phòng? Đăng lên cho các bạn sinh viên quanh khu nhé.")}`;
}

function isPublicListingPage(page: Page) {
  return page === "listings" || page === "listing-detail" || page === "pass-market" || page === "pass-detail";
}

function listingPageFromUrl(): Page | null {
  const path = location.pathname.replace(/\/+$/, "").toLowerCase();
  if (path === "/tin-o-ghep") return "listings";
  if (path === "/pass-do") return "pass-market";
  const params = new URLSearchParams(location.search);
  const passVal = params.get("pass-do");
  if (passVal === "all") return "pass-market";
  if (passVal && /^[a-z0-9-]{1,64}$/i.test(passVal)) {
    S.passId = passVal;
    return "pass-detail";
  }
  const value = params.get("tin");
  if (value === "all") return "listings";
  if (!value || !/^[a-z0-9-]{1,64}$/i.test(value)) return null;
  S.listingId = value;
  return "listing-detail";
}

function navigateToPublic(
  view: PublicView,
  mode?: AuthMode,
  push = true,
) {
  cleanupLandingEffects();
  landingState.mobileMenuOpen = false;
  S.publicView = view;
  if (mode) S.loginMode = mode;
  S.page = "home";
  const url = new URL(location.href);
  const before = url.href;
  url.pathname = "/";
  url.searchParams.delete("tin");
  url.searchParams.delete("pass-do");
  url.searchParams.delete("auth");
  url.searchParams.delete("register");
  url.searchParams.delete("quyen-rieng-tu");
  url.searchParams.delete("token");
  url.searchParams.delete("reset_token");
  if (view === "auth") {
    if (S.loginMode === "register") url.searchParams.set("register", "1");
    else url.searchParams.set("auth", S.loginMode);
  } else if (view === "privacy") {
    url.searchParams.set("quyen-rieng-tu", "1");
  }
  if (push && url.href !== before) history.pushState(null, "", url);
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
}

async function runSmartSearch(
  scope: "discover" | "listings" | "pass",
  rawQuery: string,
  fromLanding = false,
) {
  const query = rawQuery.trim();
  S.smartSearchQuery[scope] = query;
  if (!query) {
    S.smartSearchChips[scope] = [];
    if (fromLanding) return navigate(scope === "pass" ? "pass-market" : "listings");
    if (scope === "discover") return loadPage("discover");
    if (scope === "listings") return loadListingPage("listings");
    return loadPassPage("pass-market");
  }
  S.smartSearchLoading = true;
  if (!fromLanding) render();
  try {
    const res = await send<ApiResponses["/ai/smart-search"]>("/ai/smart-search", {
      scope,
      query,
    });
    S.smartSearchChips[scope] = res.chips;
    const f = res.filters;
    if (scope === "discover") {
      S.area = f.area ?? "";
      S.maxBudget = f.max_budget ?? 0;
      S.verifiedOnly = Boolean(f.verified);
      S.search = f.q ?? "";
      S.smartSearchLoading = false;
      return await loadPage("discover");
    }
    if (scope === "listings") {
      S.listingFilters = {
        kind: "",
        listing_type: f.listing_type ?? "",
        q: f.q ?? f.area ?? "",
        max_price: f.max_price ? String(f.max_price) : "",
        offset: 0,
      };
      S.smartSearchLoading = false;
      if (fromLanding) return await navigate("listings");
      return await loadListingPage("listings");
    }
    S.passFilters = {
      category: f.category ?? "",
      condition: "",
      area: f.area ?? "",
      q: f.q ?? "",
      max_price: f.max_price ? String(f.max_price) : "",
      free_only: Boolean(f.free_only),
      offset: 0,
    };
    S.smartSearchLoading = false;
    if (fromLanding) return await navigate("pass-market");
    return await loadPassPage("pass-market");
  } catch (err) {
    S.smartSearchLoading = false;
    render();
    notify(err instanceof Error ? err.message : "Chưa lọc được câu tìm kiếm.", true);
  }
}

async function tryJoinPendingHouse(): Promise<boolean> {
  if (!S.pendingJoinCode || !S.me) return false;
  const code = S.pendingJoinCode;
  S.pendingJoinCode = null;
  try {
    const res = await send<{ ok: true; id: string }>(`/households/join/${encodeURIComponent(code)}`, {});
    S.houseId = res.id;
    notify("Đã tham gia Góc sống chung cùng bạn của bạn!");
    await setPage("house-detail", false);
    return true;
  } catch (err) {
    notify(err instanceof Error ? err.message : "Không thể tham gia liên kết mời phòng.", true);
    return false;
  }
}

function afterAuthentication(): Page {
  if (!S.me.profile.profile_complete) return "setup";
  if (S.passReturn) {
    const dest = S.passReturn;
    S.passReturn = null;
    if (dest === "manage") return "my-pass";
    if (dest === "all") return "pass-market";
    S.passId = dest;
    return "pass-detail";
  }
  if (!S.listingReturn) return "home";
  const destination = S.listingReturn;
  S.listingReturn = null;
  if (destination === "manage") return "my-listing";
  if (destination === "all") return "listings";
  S.listingId = destination;
  return "listing-detail";
}
function activityBadge(klass = "activity-count") {
  const { incoming, unread, meetings } = S.activity ?? {
    incoming: 0,
    unread: 0,
    meetings: 0,
  };
  const total = incoming + unread + meetings;
  return `<span class="count ${klass}" data-activity-count ${total ? "" : "hidden"}>${total > 99 ? "99+" : total}</span>`;
}

function saveProfileButton(p: Match) {
  return button(
    p.saved ? "unsave-profile" : "save-profile",
    `${svg(p.saved ? svgPaths.bookmarkFilled : svgPaths.bookmark, 14)} ${p.saved ? "Đã lưu" : "Lưu"}`,
    `btn btn-outline btn-sm ${p.saved ? "is-saved" : ""}`,
    `data-id="${esc(p.id)}"`,
  );
}

function currentProfiles() {
  if (S.page === "home") return S.recommendations?.profiles ?? [];
  if (S.page === "saved") return S.savedProfiles?.profiles ?? [];
  return S.discover?.profiles ?? [];
}

function selectedProfiles() {
  return currentProfiles().filter((profile) => S.compareIds.has(profile.id));
}

function comparisonBar() {
  const selected = selectedProfiles();
  return selected.length
    ? `<div class="comparison-bar"><div><strong>Đã chọn ${selected.length}/3 hồ sơ</strong>
      <small>${esc(selected.map((p) => p.name).join(" · "))}</small></div><div class="connection-actions">
      ${button("clear-comparison", "Bỏ chọn", "btn btn-outline btn-sm")}
      ${button("open-comparison", "So sánh", "btn btn-primary btn-sm", selected.length < 2 ? "disabled" : "")}</div></div>`
    : "";
}

function comparisonTable() {
  const profiles = selectedProfiles();
  const row = (label: string, cell: (p: Match) => string) =>
    `<tr><th scope="row">${label}</th>${profiles.map((p) => `<td>${cell(p)}</td>`).join("")}</tr>`;
  return `<div class="comparison-scroll" role="region" aria-label="Bảng so sánh" tabindex="0">
    <table class="comparison-table"><thead><tr><th scope="col">Tiêu chí</th>
    ${profiles.map((p) => `<th scope="col">${esc(p.name)}</th>`).join("")}</tr></thead>
    <tbody>
    ${row("Có thể gửi lời mời", (p) => p.match.eligible ? "Đủ điều kiện ghép" : esc(p.match.reasons.join(" · ")))}
    ${row("Điểm phù hợp", (p) => `<strong>${p.match.score}/100</strong>`)}
    ${row("Tình huống ở chung", (p) => lifestyleSummary(p))}
    ${row("Khu vực", (p) => esc(p.area))}
    ${row("Ngân sách/tháng", (p) => `${money(p.budget_min * 1000)}–${money(p.budget_max * 1000)}`)}
    ${row("Có thể chuyển", (p) => p.move_days ? `Sau ${p.move_days} ngày` : "Ngay")}
    ${row("Xác minh sinh viên", (p) => p.student_verified ? "Đã xác minh" : "Chưa xác minh")}
    ${row("Thói quen cần trao đổi", (p) => esc(p.match.detail_you.filter((x) => x.score < 100)
      .map((x) => traits.find((t) => t.k === x.key)?.name).join(", ") || "Trong ranh giới bạn đã chọn"))}
    ${row("Hồ sơ", (p) => button("view-person", "Xem chi tiết", "btn btn-outline btn-sm", `data-id="${esc(p.id)}"`))}
    </tbody></table></div>`;
}

function lifestyleEarnedPoints(lifestyleScore: number | null) {
  return roundEven(((lifestyleScore ?? 50) * SCORE_WEIGHTS.lifestyle) / 100);
}

function lifestyleSummary(p: Match) {
  const result = p.lifestyle;
  if (!result?.compared) {
    return "Chưa cùng trả lời tình huống";
  }
  return result.discuss.length
    ? `${result.aligned}/${result.compared} tình huống hợp · ${result.discuss.length} cần bàn`
    : `${result.aligned}/${result.compared} tình huống đều hợp`;
}

function lifestyleDetail(p: Match) {
  const result = p.lifestyle;
  const pts = lifestyleEarnedPoints(p.match.parts.lifestyle);
  const prompts = scenarios.filter(({ id }) => result?.discuss.includes(id));
  return `<section class="lifestyle-result">
    <div class="lifestyle-result-head">
      <h3>Tình huống ở chung</h3>
      <span class="chip ${result?.compared ? "accepted" : ""}">${result?.compared ? `${result.aligned}/${result.compared} hợp nhau` : "Chưa đối chiếu"}</span>
    </div>
    <p><strong>${esc(lifestyleSummary(p))}</strong></p>
    <p class="fsmall muted">${result?.compared
      ? "Gợi ý các chủ đề thực tế để hai bạn trao đổi trước khi chuyển vào."
      : "Chọn vài tình huống ở mục <b>Hồ sơ → Tình huống ở chung</b> để so sánh độ hợp nhịp với người này."}</p>
    ${prompts.length ? `<div class="lifestyle-discuss-box">
      <div class="lifestyle-discuss-title">Chủ đề nên trao đổi rõ (${prompts.length})</div>
      <ul>${prompts.map(({ topic, discussion }) => `<li><b>${esc(topic)}:</b> ${esc(discussion)}</li>`).join("")}</ul>
    </div>` : ""}</section>`;
}

function savedPage() {
  const header = contextBackBar("Tìm bạn", "Hồ sơ đã lưu", "discover") + hdr(
    "HỒ SƠ ĐÃ LƯU",
    "Danh sách của bạn",
    "Xem lại các hồ sơ đã lưu còn đang hiển thị.",
    button("go-discover", "← Khám phá", "btn btn-outline"),
  );
  if (!S.me.profile.profile_complete) {
    return (
      header +
      dataEmpty(
        svg(svgPaths.saved, 24),
        "Hoàn thiện hồ sơ",
        "Tạo hồ sơ để bắt đầu tìm và lưu người phù hợp.",
        button("go-profile", "Mở hồ sơ"),
      )
    );
  }
  const saved = S.savedProfiles;
  if (!saved) return header + skeletonCards(4);
  return (
    header +
    (saved.profiles.length
      ? `${comparisonBar()}<div class="card-grid saved-grid">${saved.profiles.map(personCard).join("")}</div>`
      : dataEmpty(
          svg(svgPaths.saved, 24),
          "Chưa có hồ sơ đã lưu đang hiển thị",
          "Chọn Lưu hồ sơ khi xem kết quả Khám phá.",
          button("go-discover", "Tìm bạn ở ghép"),
        ))
  );
}

function scoreBreakdown(m: Match["match"]) {
  const rows: [string, number, number | null][] = [
    ["Hai bên chấp nhận thói quen của nhau", SCORE_WEIGHTS.acceptance, m.parts.acceptance],
    ["Thói quen giống nhau", SCORE_WEIGHTS.habits, m.parts.habits],
    ["Ngân sách giao nhau", SCORE_WEIGHTS.budget, m.parts.budget],
    ["Ngày chuyển vào gần nhau", SCORE_WEIGHTS.move, m.parts.move],
    ["Tình huống sống chung", SCORE_WEIGHTS.lifestyle, m.parts.lifestyle],
  ];
  const school = m.parts.school;
  const schoolLabel = school === 4 ? "Cùng trường và cơ sở" : school === 3 ? "Hai cơ sở gần nhau"
    : school === 1 ? "Hai cơ sở ở khu vực lân cận" : school === -4 ? "Hai cơ sở ở khu vực xa nhau"
    : "Chưa đủ thông tin về cơ sở học";
  const hometownLabel = m.parts.hometown === 2 ? "Cùng quê" : m.parts.hometown === 0 ? "Khác quê" : "Chưa đủ thông tin quê quán";
  const points = (value: number | null) => `${(value ?? 0) > 0 ? "+" : ""}${value ?? 0} điểm`;
  return `<div class="result-list score-breakdown">${rows
    .map(([label, maxPts, value]) => {
      const earned = value === null ? roundEven(maxPts / 2) : roundEven((value * maxPts) / 100);
      const stat = value === null
        ? `+${earned}/${maxPts} đ · mặc định`
        : `+${earned}/${maxPts} đ (${value}%)`;
      return `<div class="breakdown-meter-row">
      <div class="breakdown-meter-head">
        <span>${label} <small class="muted">(tối đa ${maxPts} điểm)</small></span>
        <strong class="num">${stat}</strong>
      </div>
      <div class="mini-meter"><span style="width:${value ?? 50}%"></span></div>
    </div>`;
    })
    .join("")}
    <div class="breakdown-meter-head"><span>Trường · ${schoolLabel}</span><strong>${points(school)}</strong></div>
    <div class="breakdown-meter-head"><span>Quê quán · ${hometownLabel}</span><strong>${points(m.parts.hometown)}</strong></div>
    <p class="fsmall muted">Điểm tổng hợp gồm 90 điểm từ 5 nhóm tiêu chí trên và tối đa +6/-4 điểm từ trường học, quê quán. Nếu bạn hoặc họ để trống trường/quê quán, phần cộng này mặc định là 0 điểm (không trừ điểm).</p>
  </div>`;
}
function inlineMatchCue(p: Match): string {
  const fit = p.match.detail_you
    .filter((d) => d.score >= 85)
    .map((d) => traits.find((t) => t.k === d.key)?.name.toLowerCase())
    .filter(Boolean)
    .slice(0, 2);
  const diff = p.match.detail_you
    .filter((d) => d.score < 70)
    .map((d) => traits.find((t) => t.k === d.key)?.name.toLowerCase())
    .filter(Boolean)[0];
  if (!fit.length && !diff) return "";
  const parts: string[] = [];
  if (fit.length) parts.push(`<strong>Hợp:</strong> ${esc(fit.join(", "))}`);
  if (diff) parts.push(`Nên hỏi thêm về ${esc(diff)}`);
  return `<div class="card-inline-cue">${parts.join(" · ")}</div>`;
}

function whatIfBarHtml(options?: DiscoverWhatIfOption[]) {
  if (!options?.length) return "";
  return `<div class="whatif-bar">
    <p class="whatif-bar-title">Muốn xem thêm lựa chọn? Thử nới nhẹ 1 điều kiện:</p>
    <div class="whatif-pills">
      ${options
        .map(
          (o) =>
            `<button type="button" class="whatif-pill" data-action="whatif-apply" data-id="${esc(o.id)}" data-area="${esc(o.action.area || "")}" data-budget="${o.action.max_budget || ""}" data-field="${esc(o.action.field || "")}">${esc(o.label)} <b>+${o.added_count}</b></button>`,
        )
        .join("")}
    </div>
  </div>`;
}

function personCard(p: Match) {
  const m = p.match;
  const selected = S.compareIds.has(p.id);
  const compare = S.page === "discover" || S.page === "saved"
    ? button("toggle-comparison", selected ? "✓ Đang so" : "So sánh", "btn btn-ghost btn-sm",
        `data-id="${esc(p.id)}" aria-pressed="${selected}" aria-label="${selected ? "Bỏ chọn" : "So sánh"} ${esc(p.name)}"`)
    : "";
  const noQuota = S.me.limits.remaining <= 0;
  const primaryAction = m.eligible
    ? button(
        "send-invite",
        `${svg(svgPaths.send, 13)} ${noQuota ? "Hết lượt" : "Gửi lời mời"}`,
        "btn btn-primary btn-sm btn-invite",
        `data-id="${p.id}" ${noQuota ? 'disabled title="Bạn đã sử dụng hết lượt kết nối hiện có"' : ""}`,
      )
    : `<span class="chip declined person-ineligible-chip">Chưa khớp điều kiện</span>`;
  const ls = p.lifestyle;
  const lsTone = !ls?.compared
    ? "neutral"
    : ls.aligned === ls.compared
      ? "good"
      : ls.aligned === 0
        ? "warn"
        : "mixed";
  const moveText = p.move_days === 0 ? "Chuyển ngay" : `Vào sau ${p.move_days} ngày`;
  const budgetShort = `${(p.budget_min / 1000).toFixed(p.budget_min % 1000 === 0 ? 0 : 1)}–${(p.budget_max / 1000).toFixed(p.budget_max % 1000 === 0 ? 0 : 1)} tr`;
  return `<article class="person-card">
    <div class="person-topline">
      ${avatar(p.name, Number(p.age) % 2 === 0 ? "blue" : "pink")}
      <div class="person-title">
        <div class="person-name-row"><b>${formatPersonName(p.name)}</b>${p.student_verified ? `<span class="verified-tick" title="Đã xác minh sinh viên">${svg(svgPaths.checkCircle, 15)}</span>` : ""}</div>
        <small>${esc(p.school || "Thành viên")} · ${esc(p.area)} · ${p.age} tuổi</small>
      </div>
      ${scoreRingSvg(m.score, p.id)}
    </div>
    <div class="mutual-fit-strip" title="Điểm tổng hợp ${m.score}/100 kết hợp thói quen hai chiều với ngân sách, ngày chuyển, tình huống sống chung và trường/quê quán">
      <div class="mutual-fit-item"><div class="mutual-fit-label"><span>Họ hợp bạn</span><strong>${m.you_accept}%</strong></div><div class="mini-meter"><span style="width:${m.you_accept}%"></span></div></div>
      <div class="mutual-fit-item"><div class="mutual-fit-label"><span>Bạn hợp họ</span><strong>${m.other_accept}%</strong></div><div class="mini-meter"><span style="width:${m.other_accept}%"></span></div></div>
    </div>
    <div class="person-meta-row">
      <span class="person-fact-budget" title="${money(p.budget_min * 1000)}–${money(p.budget_max * 1000)}/tháng">${budgetShort}/tháng</span>
      <span class="meta-sep" aria-hidden="true">·</span>
      <span class="${p.move_days === 0 ? "person-fact-live" : ""}">${p.move_days === 0 ? '<span class="live-dot"></span>' : ""}${moveText}</span>
      ${ls?.compared ? `<span class="meta-sep" aria-hidden="true">·</span><span class="person-ls-tag is-${lsTone}">${esc(lifestyleSummary(p))}</span>` : ""}
    </div>
    <div class="bio">${esc(p.bio || "Đang tìm bạn ở ghép hợp nếp sống.")}</div>
    ${m.eligible ? inlineMatchCue(p) : `<div class="ineligible-reasons">Chưa khớp: ${esc(m.reasons.join(" · "))}</div>`}
    <div class="person-actions">
      <div class="person-actions-secondary">
        ${button("view-person", "Chi tiết", "btn btn-outline btn-sm", `data-id="${p.id}"`)}
        ${button(p.saved ? "unsave-profile" : "save-profile", svg(p.saved ? svgPaths.bookmarkFilled : svgPaths.bookmark, 15), `btn btn-ghost btn-sm person-icon-btn ${p.saved ? "is-saved" : ""}`, `data-id="${esc(p.id)}" aria-label="${p.saved ? "Bỏ lưu" : "Lưu hồ sơ"} ${esc(p.name)}" title="${p.saved ? "Đã lưu" : "Lưu hồ sơ"}"`)}
        ${compare}
      </div>
      <div class="person-actions-primary">${primaryAction}</div>
    </div>
  </article>`;
}
function discoverEmpty() {
  const filtered = S.area || S.search || S.hometownFilter || S.maxBudget || S.verifiedOnly;
  return visualEmpty({
    image: "/static/media/bg-morning-apartment.webp",
    badge: filtered ? "Thử mở rộng bộ lọc" : "Gợi ý tìm bạn ở ghép",
    title: filtered ? "Chưa có hồ sơ khớp bộ lọc này" : "Chưa tìm thấy bạn ở ghép đủ điều kiện",
    desc: filtered
      ? "Xóa bớt bộ lọc khu vực hoặc ngân sách để xem đầy đủ những bạn đang tìm phòng quanh bạn."
      : S.showOther
        ? "Hiện chưa có thêm hồ sơ đang bật hiển thị. Bạn có thể quay lại sau hoặc mời thêm bạn bè."
        : "Thử xem các hồ sơ khác cùng lý do hai bên chưa khớp để dễ quyết định hơn.",
    pills: ["So khớp hai chiều", "Thấy rõ điểm cần bàn"],
    actions: filtered
      ? button("reset-filters", "Xóa bộ lọc", "btn btn-primary")
      : S.showOther
        ? '<button type="button" class="btn btn-primary" data-page="referral">Mời bạn bè</button>'
        : button("show-other-profiles", "Xem hồ sơ khác", "btn btn-primary"),
  });
}
function discoverPage() {
  let d = S.discover;
  if (!S.me.profile.profile_complete)
    return `${hdr("KHÁM PHÁ", "Tìm bạn ở ghép", "Hoàn thiện hồ sơ 6 bước để mở gợi ý hai chiều.", "")}${visualEmpty({
      image: "/static/media/hero-morning.webp",
      badge: "6 bước gọn gàng",
      title: "Hoàn thiện hồ sơ để mở gợi ý ghép đôi hai chiều",
      desc: "Chọn giờ ngủ, mức độ dọn dẹp, điều hòa và ngân sách để hệ thống tìm bạn cùng phòng hợp nếp nhất.",
      pills: ["So khớp 2 chiều", "Biết điểm lệch trước khi ở", "Ẩn hoặc bật hồ sơ bất cứ lúc nào"],
      actions: button("go-profile", "Hoàn thiện hồ sơ ngay"),
    })}`;
  const activeFilterCount = [S.area, S.search, S.hometownFilter, S.maxBudget ? String(S.maxBudget) : "", S.verifiedOnly ? "1" : ""].filter(Boolean).length;
  const sheetOpen = uxState.filterSheetOpen === "discover";
  return `<section class="discover-head-bar">
      <div class="discover-head-title">
        <h1>Tìm bạn ở ghép</h1>
        <span class="discover-count-pill tabular">${d ? `${d.total} hồ sơ phù hợp` : "Đang tải…"}</span>
      </div>
      <div class="discover-head-actions">
        ${button("go-saved", `${svg(svgPaths.bookmark, 14)} Đã lưu`, "btn btn-outline btn-sm")}
        <button type="button" class="btn btn-outline btn-sm ux-mobile-filter-btn" data-action="ux-open-sheet" data-id="discover">${svg(svgPaths.filter, 14)} Lọc${activeFilterCount ? ` (${activeFilterCount})` : ""}</button>
      </div>
    </section>
    <div class="discover-utility-bar">
      ${smartSearchBarHtml("discover", "VD: Hà Đông dưới 2tr5, PTIT...")}
      <div class="ux-chip-strip" role="group" aria-label="Lọc nhanh bạn ở ghép">
        ${DISCOVER_QUICK_CHIPS.map((ch, idx) => {
          const active =
            (ch.area && S.area === ch.area) ||
            (ch.query && S.search.toLowerCase() === ch.query.toLowerCase()) ||
            (ch.maxPrice && String(S.maxBudget || "") === ch.maxPrice);
          return `<button type="button" class="ux-chip-btn ${active ? "is-active" : ""}" data-action="ux-discover-chip" data-id="${idx}">${esc(ch.label)}</button>`;
        }).join("")}
      </div>
    </div>
    ${sheetOpen ? `<div class="ux-sheet-scrim" data-action="ux-close-sheet"></div>` : ""}
    <div class="ux-filter-sheet ${sheetOpen ? "is-open" : ""}">
      <div class="ux-sheet-head">
        <strong>Bộ lọc bạn ở ghép</strong>
        <button type="button" class="ux-icon-close" data-action="ux-close-sheet" aria-label="Đóng bộ lọc">×</button>
      </div>
      <div class="panel filter-bar-panel"><form id="filter-form"><div class="filter-grid"><div class="field"><label>Khu vực</label><select name="area"><option value="">Tất cả khu vực</option>${["Hà Đông", "Thanh Xuân", "Cầu Giấy"].map((x) => `<option value="${x}" ${S.area === x ? "selected" : ""}>${x}</option>`).join("")}</select></div><div class="field"><label>Ngân sách tối đa (nghìn đồng)</label><input type="number" name="max_budget" min="300" max="30000" step="100" placeholder="Không giới hạn" value="${S.maxBudget || ""}"></div><div class="field"><label>Trường / tên / từ khóa</label><input type="search" name="q" placeholder="Ví dụ: PTIT" value="${esc(S.search)}"></div><label class="field"><span>Quê quán</span>${hometownSelect(S.hometownFilter, "Tất cả quê quán")}</label><div class="field"><label for="discover-sort">Sắp xếp</label><select id="discover-sort" name="sort"><option value="match">Phù hợp nhất</option><option value="newest" ${S.discoverSort === "newest" ? "selected" : ""}>Cập nhật gần đây</option></select></div><div class="field"><button type="submit" class="btn btn-primary" style="width:100%">${svg(svgPaths.filter, 16)} Lọc</button></div></div>
      <div class="ux-budget-pills" role="group" aria-label="Mốc ngân sách tìm bạn">
        <span class="ux-budget-label">Mốc ngân sách:</span>
        ${DISCOVER_BUDGET_PRESETS.map(
          (b) => `<button type="button" class="ux-budget-pill ${S.maxBudget === b.value ? "is-active" : ""}" data-action="ux-discover-budget" data-value="${b.value}">${esc(b.label)}</button>`,
        ).join("")}
      </div>
      <div class="filter-toggle-row"><label class="filter-check"><input type="checkbox" name="show_other" ${S.showOther ? "checked" : ""}><span>Hiện cả hồ sơ chưa khớp hết điều kiện</span></label><label class="filter-check"><input type="checkbox" name="verified" ${S.verifiedOnly ? "checked" : ""}><span>Chỉ hiện sinh viên đã xác minh</span></label></div></form></div>
    </div>
    ${whatIfBarHtml(d?.what_if)}
    ${comparisonBar()}${!d ? skeletonCards(4) : d.profiles.length ? `<div class="card-grid discover-cards-grid">${d.profiles.map(personCard).join("")}</div>` : discoverEmpty()}`;
}

function aiBadgeAndStyle(fieldKey: string) {
  if (!S.aiExtracted) return { style: "", chip: "", evidence: "" };
  const { draft, evidence, source } = S.aiExtracted;

  let hasValue = false;
  let quote = "";

  if (fieldKey.startsWith("habits.")) {
    const k = fieldKey.slice(7) as Habit;
    hasValue = draft.habits?.[k] != null;
    quote = evidence[k] || evidence[fieldKey] || evidence["habits." + k] || "";
  } else if (fieldKey.startsWith("tolerances.")) {
    const k = fieldKey.slice(11) as Habit;
    hasValue = draft.tolerances?.[k] != null;
    quote = evidence[k] || evidence[fieldKey] || evidence["tolerances." + k] || "";
  } else {
    hasValue = (draft as any)[fieldKey] != null;
    quote = evidence[fieldKey] || "";
  }

  if (hasValue) {
    const label = "Đã điền";
    const titleAttr = quote ? `title="Từ câu: ${esc(quote)}"` : `title="${label}"`;
    return {
      style: "background:var(--ai-surface);border-color:var(--ai-border);",
      chip: `<span class="chip chip-ai ai-evidence-chip" style="cursor:help;margin-left:6px" ${titleAttr} data-evidence="${esc(quote)}">${label}</span>`,
      evidence: quote,
    };
  } else {
    return {
      style: "border:1.5px dashed var(--warning);background:var(--warning-surface);",
      chip: `<span class="chip tag-warning" style="margin-left:6px;border:1px dashed var(--warning-border)">Chưa rõ – bạn chọn giúp</span>`,
      evidence: "",
    };
  }
}

function aiExtractPanel() {
  const removedNotice = S.aiExtractRemoved.length
    ? `<div class="alert" style="background:var(--brand-surface);border-color:var(--brand-border);color:var(--brand-strong);margin:12px 0;font-size:13px">Đã ẩn thông tin liên hệ trước khi đọc tin (${esc(S.aiExtractRemoved.join(", "))}).</div>`
    : "";
  const errorNotice = S.aiExtractError
    ? `<div class="alert danger" role="alert" style="margin:12px 0;font-size:13px">${esc(S.aiExtractError)}</div>`
    : "";
  const successNotice = S.aiExtracted
    ? `<div class="alert good" style="margin:12px 0;font-size:13px">Đã điền sẵn các mục tìm thấy. Kiểm tra lại thông tin bên dưới rồi bấm Lưu nhé.</div>`
    : "";

  return `<section class="panel panel-ai" style="margin-bottom:20px">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
      <h3 style="margin:0;font-size:17px;color:var(--forest)">Dán tin đăng cũ để điền nhanh hồ sơ</h3>
    </div>
    <p class="muted fsmall" style="margin-top:0;line-height:1.6">Dán đoạn giới thiệu từ Facebook hoặc Zalo vào đây để tự điền khu vực, ngân sách và thói quen.</p>
    <div class="field">
      <textarea id="ai-extract-text" rows="3" maxlength="1500" placeholder="Ví dụ: Tìm bạn nữ ở ghép khu vực Mỗ Lao, Hà Đông. Ngân sách tầm 1.5 - 2tr/tháng, có thể chuyển vào ngay. Mình không hút thuốc, có nuôi 1 bé mèo ngoan, tính sạch sẽ gọn gàng, ngủ trước 23h.">${esc(S.aiExtractText)}</textarea>
    </div>
    <label class="consent-check-label" style="margin:8px 0 12px">
      <input type="checkbox" id="ai-extract-consent" ${S.aiExtractConsent ? "checked" : ""}>
      <span>Tự động ẩn SĐT, email và liên kết trước khi điền</span>
    </label>
    ${removedNotice}
    ${errorNotice}
    ${successNotice}
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      <button type="button" class="btn btn-ai btn-sm" data-action="extract-profile" ${S.aiExtractLoading ? "disabled" : ""}>
        ${S.aiExtractLoading ? `${svg(svgPaths.loader, 14)} Đang đọc tin…` : "Tự điền vào biểu mẫu"}
      </button>
      ${S.aiExtracted ? button("clear-ai-extract", "Xóa gợi ý", "btn btn-outline btn-sm") : ""}
    </div>
  </section>`;
}

function habitQuestions(p: Profile, required = false) {
  return `<p class="muted">Chọn câu gần nhất với cách bạn sinh hoạt gần đây.</p>
    ${traits.map(({ k, question, options }) => `<fieldset class="match-question">
      <legend>${question}</legend><div class="match-answers">${options.map((answer, i) => `<label>
        <input type="radio" name="habit-${k}" data-match-habit="${k}" value="${i + 1}"
          ${p.habits[k] === i + 1 ? "checked" : ""} ${required ? "required" : ""}>
        <span>${answer}</span></label>`).join("")}</div></fieldset>`).join("")}`;
}

const priorities = ["Rất ít quan trọng", "Ít quan trọng", "Bình thường", "Quan trọng", "Rất quan trọng"];
const shortPriorities = ["Rất ít", "Ít", "Vừa", "Quan trọng", "Rất quan trọng"];
function answerOptions(options: readonly string[], selected: number) {
  return options.map((answer, i) => `<option value="${i + 1}" ${selected === i + 1 ? "selected" : ""}>${answer}</option>`).join("");
}

function visualToleranceControl(p: Profile, k: Habit, options: readonly string[], compact = false) {
  const [start, end] = p.tolerances[k];
  const myVal = p.habits[k] || 0;
  const validRange = start >= 1 && end >= start && end <= options.length;
  const nearLow = myVal ? Math.max(1, myVal - 1) : 2;
  const nearHigh = myVal ? Math.min(options.length, myVal + 1) : 4;
  const isOnlySelf = validRange && myVal > 0 && start === myVal && end === myVal;
  const isNear = validRange && myVal > 0 && start === nearLow && end === nearHigh && !(start === 1 && end === options.length);
  const isAll = validRange && start === 1 && end === options.length;
  const summaryText = !validRange
    ? "Chưa chọn khoảng chấp nhận"
    : start === 1 && end === options.length
      ? "Chấp nhận mọi mức"
      : start === end
        ? `Chỉ mức “${options[start - 1]}”`
        : `Từ “${options[start - 1]}” đến “${options[end - 1]}”`;

  const pillsHtml = `<div class="vrange-pills" role="group" aria-label="Khoảng mức chấp nhận ở người ở cùng">
      ${options
        .map((label, idx) => {
          const val = idx + 1;
          const inRange = validRange && val >= start && val <= end;
          const isMy = myVal === val;
          return `<button type="button" class="vrange-step ${inRange ? "is-in" : ""} ${isMy ? "is-self" : ""}" data-action="vrange-pick" data-id="${k}" data-status="${val}" aria-pressed="${inRange}">
            <span class="vrange-step-check" aria-hidden="true">${inRange ? svg(svgPaths.check, 12) : ""}</span>
            <span class="vrange-step-text">${esc(label)}</span>
            ${isMy ? '<span class="vrange-self-dot">Bạn</span>' : ""}
          </button>`;
        })
        .join("")}
    </div>
    <div class="vrange-weight-row">
      <span class="vrange-weight-label">Mức độ quan trọng</span>
      <div class="vrange-weight-pills" role="radiogroup" aria-label="Mức độ quan trọng">
        ${shortPriorities
          .map((plabel, idx) => {
            const w = idx + 1;
            const active = p.weights[k] === w;
            return `<button type="button" class="vrange-w-pill ${active ? "is-active" : ""}" data-action="vrange-weight" data-id="${k}" data-status="${w}" aria-pressed="${active}" title="${esc(priorities[idx])}">${esc(plabel)}</button>`;
          })
          .join("")}
      </div>
    </div>`;

  return `<div class="vrange-wrap" data-vrange-key="${k}">
    <div class="vrange-head">
      <span class="vrange-summary">${esc(summaryText)}</span>
      <div class="vrange-presets">
        ${myVal ? `<button type="button" class="vrange-preset ${isOnlySelf ? "is-active" : ""}" data-action="vrange-preset" data-id="${k}" data-status="same">Giống mình</button>` : ""}
        ${myVal ? `<button type="button" class="vrange-preset ${isNear ? "is-active" : ""}" data-action="vrange-preset" data-id="${k}" data-status="near">Gần giống mình</button>` : ""}
        <button type="button" class="vrange-preset ${isAll ? "is-active" : ""}" data-action="vrange-preset" data-id="${k}" data-status="all">Thoải mái</button>
      </div>
    </div>
    ${compact
      ? `<details class="vrange-advanced" data-vrange-details="${k}" ${S.vrangeExpanded[k] ? "open" : ""}>
          <summary>Chỉnh từng mức</summary>
          <div class="vrange-advanced-body">${pillsHtml}</div>
        </details>`
      : pillsHtml}
  </div>`;
}

function preferenceQuestions(p: Profile) {
  return `<p class="muted">Chọn các mức bạn thấy thoải mái ở người ở cùng.</p>
    ${traits.map(({ k, name, options }) => `<fieldset class="match-question"><legend>${name} của người ở cùng</legend>
      ${visualToleranceControl(p, k, options)}</fieldset>`).join("")}`;
}

function lifestyleDraftSummaryHtml() {
  const picked: { topic: string; answer: string }[] = [];
  for (const { id, topic, options } of scenarios) {
    const ans = S.lifestyleDraft[id] ?? 0;
    if (ans >= 1 && ans <= options.length) {
      picked.push({ topic, answer: options[ans - 1] });
    }
  }
  if (!picked.length) {
    return `<span class="fsmall muted">Chọn khoảng 5 tình huống bạn quan tâm nhất để gợi ý bạn cùng phòng sát nhịp sống hơn.</span>`;
  }
  return `<span class="fsmall"><b>Đã thiết lập ${picked.length}/${scenarios.length} nguyên tắc:</b></span>` +
    picked
      .map((item) => `<span class="tiny-tag lifestyle-pill">${esc(item.topic)}: ${esc(item.answer)}</span>`)
      .join("");
}

function consistencyHintsHtml(p: Profile) {
  const warnings = checkProfileConsistency(p, S.lifestyleDraft);
  if (!warnings.length) return "";
  return `<div class="consistency-box" role="status">
    <strong>Một vài điểm bạn nên rà nhanh</strong>
    <ul>${warnings.map((w) => `<li>${esc(w.message)}</li>`).join("")}</ul>
  </div>`;
}

function lifestyleQuestions() {
  const groupsHtml = scenarioGroups
    .map((group) => {
      const items = scenarios.filter((s) => s.group === group.id);
      const answeredInGroup = items.filter((s) => (S.lifestyleDraft[s.id] ?? 0) >= 1).length;
      return `<section class="scenario-group-block">
        <div class="scenario-group-head">
          <div>
            <h3>${esc(group.title)}</h3>
            <p>${esc(group.subtitle)}</p>
          </div>
          <span class="chip ${answeredInGroup === items.length ? "accepted" : ""}">${answeredInGroup}/${items.length} câu</span>
        </div>
        <div class="scenario-cards-grid">
          ${items
            .map((s) => {
              const picked = S.lifestyleDraft[s.id] ?? 0;
              return `<article class="scenario-card ${picked ? "is-answered" : ""}">
                <div class="scenario-card-top">
                  <span class="scenario-card-topic">${esc(s.topic)}</span>
                  ${picked ? `<button type="button" class="scenario-card-clear" data-action="clear-scenario" data-id="${s.id}">Để bàn sau</button>` : `<span class="fsmall muted">Tùy chọn</span>`}
                </div>
                <p class="scenario-card-prompt">${esc(s.prompt)}</p>
                <div class="scenario-options-list">
                  ${s.options
                    .map(
                      (opt, idx) => `<label class="scenario-option-pill ${picked === idx + 1 ? "is-picked" : ""}">
                        <input type="radio" name="scenario-${s.id}" data-scenario="${s.id}" value="${idx + 1}" ${picked === idx + 1 ? "checked" : ""}>
                        <span>${esc(opt)}</span>
                      </label>`,
                    )
                    .join("")}
                </div>
              </article>`;
            })
            .join("")}
        </div>
      </section>`;
    })
    .join("");

  return `<div id="lifestyle-live-preview" class="lifestyle-live-preview" style="margin-bottom:16px">${lifestyleDraftSummaryHtml()}</div>
    <div class="scenario-groups-stack">${groupsHtml}</div>`;
}

const supportedAreas = ["Hà Đông", "Thanh Xuân", "Cầu Giấy"];

function catalogOption(value: string, label: string, selected: string) {
  return `<option value="${esc(value)}"${value === selected ? " selected" : ""}>${esc(label)}</option>`;
}

function hometownSelect(value: string, placeholder: string) {
  const selected = catalogHometown(value) ?? value;
  const legacy = catalogHometown(value) === undefined ? catalogOption(value, `Đã lưu trước đây: ${value}`, selected) : "";
  return `<select name="hometown">${catalogOption("", placeholder, selected)}${legacy}
    <optgroup label="Tỉnh và thành phố hiện nay">${HOMETOWNS.map((name) => catalogOption(name, name, selected)).join("")}</optgroup>
    <optgroup label="Tên trước sắp xếp">${FORMER_HOMETOWNS.map((name) => catalogOption(name, name, selected)).join("")}</optgroup></select>`;
}

function hometownField(value: string) {
  return `<label class="field"><span>Quê quán (tùy chọn)</span>${hometownSelect(value, "Chưa chọn tỉnh hoặc thành phố")}</label>`;
}

function schoolField(value: string) {
  const selected = catalogSchool(value) ?? value;
  const legacy = catalogSchool(value) === undefined ? catalogOption(value, `Đã lưu trước đây: ${value}`, selected) : "";
  return `<label class="field"><span>Trường và cơ sở học (tùy chọn)</span><select name="school">
    ${catalogOption("", "Chưa chọn trường", selected)}${catalogOption(NO_SCHOOL, "Đang đi làm / không đi học", selected)}
    ${catalogOption(OTHER_SCHOOL, OTHER_SCHOOL, selected)}${legacy}
    <optgroup label="Cơ sở tại Hà Nội">${SCHOOL_CAMPUSES.map(({ value, label }) => catalogOption(value, label, selected)).join("")}</optgroup>
    </select></label>`;
}

function cleanSectionTitle(title: string): string {
  return String(title || "").replace(/^Nhóm\s+[A-Z]\s*·\s*/i, "").trim();
}

function currentAdaptiveFlow(): AdaptiveCard[] {
  const p = S.profileDraft || S.me?.profile;
  return buildAdaptiveFlow(p || {}, S.lifestyleDraft);
}

const SETUP_CHAPTERS: ReadonlyArray<{
  id: string;
  label: string;
  title: string;
  subtitle: string;
  codes: readonly string[];
}> = [
  { id: "basics", label: "Cơ bản", title: "Khu vực, ngân sách và thời điểm", subtitle: "Chọn nhanh để hệ thống lọc đúng bạn cùng khu và tầm giá.", codes: ["0"] },
  { id: "sleep_noise", label: "Giờ ngủ", title: "Giờ ngủ và tiếng ồn", subtitle: "Chọn nhịp sinh hoạt của bạn để tránh lệch giờ nghỉ mỗi tối.", codes: ["A", "E"] },
  { id: "space_clean", label: "Bếp và WC", title: "Bếp, dọn dẹp, điều hòa và WC", subtitle: "Các câu phụ tự gọn lại nếu bạn ít nấu ăn hoặc ít dùng điều hòa.", codes: ["H", "B", "J", "F"] },
  { id: "guests_pets", label: "Khách và thú", title: "Khách, thú cưng và ranh giới", subtitle: "Nói rõ dị ứng, khách ghé phòng và điều kiện bắt buộc ngay từ đầu.", codes: ["C", "D"] },
  { id: "living", label: "Chung sống", title: "Chia sẻ, tiền nong và giao tiếp", subtitle: "Thống nhất cách chia đồ, hóa đơn và góp ý khi sống cùng nhau.", codes: ["G", "I", "K", "L"] },
  { id: "review", label: "Hoàn tất", title: "Xem trước hồ sơ và bắt đầu tìm bạn", subtitle: "Kiểm tra thẻ hồ sơ của bạn trước khi mở danh sách phù hợp.", codes: ["✓"] },
];

const SETUP_BUDGET_PRESETS: ReadonlyArray<{ label: string; min: number; max: number }> = [
  { label: "Dưới 2tr", min: 1000, max: 2000 },
  { label: "2 – 3tr", min: 2000, max: 3000 },
  { label: "3 – 4,5tr", min: 3000, max: 4500 },
  { label: "Trên 4,5tr", min: 4500, max: 7000 },
];

const SETUP_MOVE_PRESETS: ReadonlyArray<{ label: string; days: number }> = [
  { label: "Chuyển ngay", days: 0 },
  { label: "Trong 2 tuần", days: 14 },
  { label: "Trong 1 tháng", days: 30 },
  { label: "Chưa gấp", days: 60 },
];

let lastSetupStepRendered = -1;
let setupExactBudgetOpen = false;

function resolveHashPage(rawHash: string): Page | null {
  const key = rawHash.trim().toLowerCase();
  if (!key) return null;
  if (key === "household") return "house";
  return Object.hasOwn(titlemap, key) ? (key as Page) : null;
}

function setupBudgetText(minK: number, maxK: number): string {
  const fmt = (k: number) => {
    const tr = k / 1000;
    return Number.isInteger(tr) ? String(tr) : tr.toFixed(1).replace(".", ",");
  };
  return `${fmt(minK)} – ${fmt(maxK)} triệu/tháng`;
}

function setupChapterIndexForCode(code: string): number {
  const found = SETUP_CHAPTERS.findIndex((ch) => ch.codes.includes(code));
  return found >= 0 ? found : 0;
}

function setupPage() {
  const p = S.profileDraft || S.me.profile;
  const flow = currentAdaptiveFlow();
  const maxStep = SETUP_CHAPTERS.length - 1;
  const idx = Math.max(0, Math.min(S.setupStep, maxStep));
  if (idx !== S.setupStep) S.setupStep = idx;
  const chapter = SETUP_CHAPTERS[idx];
  const entering = lastSetupStepRendered !== idx;
  lastSetupStepRendered = idx;
  const progressPct = Math.round(((idx + 1) / SETUP_CHAPTERS.length) * 100);

  const field = (label: string, name: string, attrs: string, value: string | number) =>
    `<label class="field"><span>${label}</span><input name="${name}" ${attrs} value="${esc(value)}"></label>`;
  const choice = (name: string, value: string, options: string[]) =>
    `<select name="${name}">${options.map((option) => `<option ${option === value ? "selected" : ""}>${esc(option)}</option>`).join("")}</select>`;

  const stagePillsHtml = `<div class="adaptive-stage-pills" role="navigation" aria-label="Tiến độ các phần">
    ${SETUP_CHAPTERS.map((ch, ci) => {
      const isCurrent = ci === idx;
      const isDone = ci < idx;
      return `<button type="button" class="adaptive-stage-pill ${isCurrent ? "is-current" : isDone ? "is-done" : ""}" data-action="adaptive-jump" data-status="${ci}" ${isCurrent ? 'aria-current="step"' : ""}>${isDone ? `<span aria-hidden="true">✓ </span>` : ""}${esc(ch.label)}</button>`;
    }).join("")}
  </div>`;

  const chapterCards = flow.filter((c) => chapter.codes.includes(c.groupCode));
  let bodyHtml = "";
  let continueLabel = "Tiếp tục →";
  let chapterStatusNote = "";

  if (chapter.id === "basics") {
    const areaCards = [
      { name: "Hà Đông", hint: "Gần PTIT, Kiến Trúc, Mộ Lao" },
      { name: "Thanh Xuân", hint: "Triều Khúc, ĐH Hà Nội, Nguyễn Trãi" },
      { name: "Cầu Giấy", hint: "ĐH Quốc Gia, Duy Tân, Xuân Thủy" },
    ];
    bodyHtml = `<div class="setup-section">
        <span class="adaptive-block-label">Bạn muốn tìm bạn ở ghép khu vực nào?</span>
        <input type="hidden" name="area" value="${esc(p.area)}">
        <div class="setup-area-grid" role="radiogroup" aria-label="Khu vực tìm phòng">
          ${areaCards.map((a) => {
            const active = p.area === a.name;
            return `<button type="button" class="setup-area-card ${active ? "is-picked" : ""}" data-action="setup-pick-area" data-value="${esc(a.name)}" role="radio" aria-checked="${active}">
              <strong>${esc(a.name)}</strong>
              <span>${esc(a.hint)}</span>
            </button>`;
          }).join("")}
        </div>
      </div>

      <div class="setup-section">
        <div class="setup-label-row">
          <span class="adaptive-block-label">Ngân sách mỗi tháng</span>
          <strong class="setup-live-value tabular">${esc(setupBudgetText(p.budget_min, p.budget_max))}</strong>
        </div>
        <div class="setup-preset-row" role="group" aria-label="Mốc ngân sách">
          ${SETUP_BUDGET_PRESETS.map((b) => {
            const active = p.budget_min === b.min && p.budget_max === b.max;
            return `<button type="button" class="setup-preset-pill ${active ? "is-active" : ""}" data-action="setup-budget-preset" data-id="${b.min}" data-status="${b.max}" aria-pressed="${active}">${esc(b.label)}</button>`;
          }).join("")}
        </div>
        <details class="setup-inline-details" data-setup-budget-details ${setupExactBudgetOpen ? "open" : ""}>
          <summary>Chỉnh con số cụ thể</summary>
          <div class="setup-fields" style="margin-top:10px">
            ${field("Từ (nghìn đồng/tháng)", "budget_min", 'required type="number" min="300" max="30000" step="100"', p.budget_min)}
            ${field("Đến (nghìn đồng/tháng)", "budget_max", 'required type="number" min="300" max="30000" step="100"', p.budget_max)}
          </div>
          <p class="fsmall muted" style="margin:6px 0 0">Ví dụ: 2500 tương đương 2,5 triệu đồng/tháng.</p>
        </details>
      </div>

      <div class="setup-section">
        <div class="setup-label-row">
          <span class="adaptive-block-label">Thời điểm dự kiến chuyển vào</span>
          <strong class="setup-live-value">${p.move_days === 0 ? "Chuyển ngay" : `Khoảng ${p.move_days} ngày nữa`}</strong>
        </div>
        <input type="hidden" name="move_days" value="${p.move_days}">
        <div class="setup-preset-row" role="group" aria-label="Thời điểm chuyển vào">
          ${SETUP_MOVE_PRESETS.map((m) => {
            const active = p.move_days === m.days;
            return `<button type="button" class="setup-preset-pill ${active ? "is-active" : ""}" data-action="setup-move-preset" data-status="${m.days}" aria-pressed="${active}">${esc(m.label)}</button>`;
          }).join("")}
        </div>
      </div>

      <div class="setup-section">
        <span class="adaptive-block-label">Thông tin ngắn về bạn</span>
        <div class="setup-fields">
          ${field("Tuổi", "age", 'required type="number" min="18" max="80" placeholder="Ví dụ: 20"', p.age || "")}
          ${schoolField(p.school)}
          ${field("Tên hiển thị", "name", 'required minlength="2" maxlength="60" autocomplete="nickname"', p.name)}
          ${hometownField(p.hometown)}
          <label class="field"><span>Giới tính (giúp lọc đúng ưu tiên)</span>${choice("gender", p.gender, ["Không công khai", "Nam", "Nữ", "Khác"])}</label>
          <label class="field"><span>Ưu tiên bạn cùng phòng</span>${choice("preferred_gender", p.preferred_gender, ["Không quan trọng", "Nam", "Nữ", "Khác"])}</label>
        </div>
      </div>

      <details class="adaptive-paste-details" style="margin:8px 0 0">
        <summary>Có sẵn bài đăng tìm bạn trên Facebook/Zalo? Dán để tự điền</summary>
        <div style="margin-top:12px">${aiExtractPanel()}</div>
      </details>`;
  } else if (chapter.id !== "review") {
    const habitAnswered = chapterCards.filter((c) => c.kind === "habit_tolerance" && c.habitKey && p.habits[c.habitKey] > 0).length;
    const scenarioAnswered = chapterCards.filter((c) => c.kind === "scenario" && c.scenarioId && (S.lifestyleDraft[c.scenarioId] ?? 0) > 0).length;
    const answeredTotal = habitAnswered + scenarioAnswered;
    chapterStatusNote = `${answeredTotal}/${chapterCards.length} mục đã chọn`;

    const questionsHtml = chapterCards
      .map((card) => {
        if (card.kind === "habit_tolerance" && card.habitKey) {
          const tr = traits.find((t) => t.k === card.habitKey)!;
          const myVal = p.habits[tr.k] || 0;
          return `<div class="setup-q-block is-habit ${myVal ? "is-answered" : ""}" data-q-id="${esc(card.id)}">
            <div class="setup-q-head">
              <strong>${esc(tr.question)}</strong>
              <span class="setup-q-req">Quan trọng</span>
            </div>
            <div class="setup-chip-options" role="radiogroup" aria-label="${esc(tr.name)}">
              ${tr.options.map((opt, i) => {
                const val = i + 1;
                const picked = myVal === val;
                return `<button type="button" class="setup-option-chip ${picked ? "is-picked" : ""}" data-action="adaptive-pick-habit" data-id="${tr.k}" data-status="${val}" aria-pressed="${picked}">${esc(opt)}</button>`;
              }).join("")}
            </div>
            ${myVal ? `<div class="setup-tol-inline">
              <span class="setup-tol-label">Với bạn cùng phòng:</span>
              ${visualToleranceControl(p, tr.k, tr.options, true)}
            </div>` : ""}
          </div>`;
        }
        if (card.kind === "scenario" && card.scenarioId) {
          const sc = scenarios.find((s) => s.id === card.scenarioId)!;
          const pickedScenario = S.lifestyleDraft[sc.id] ?? 0;
          return `<div class="setup-q-block ${pickedScenario ? "is-answered" : ""}" data-q-id="${esc(card.id)}">
            <div class="setup-q-head">
              <strong>${esc(sc.prompt)}</strong>
              ${pickedScenario ? `<span class="setup-q-done">✓</span>` : ""}
            </div>
            <div class="setup-chip-options" role="radiogroup" aria-label="${esc(sc.topic)}">
              ${sc.options.map((opt, i) => {
                const val = i + 1;
                const isPicked = pickedScenario === val;
                return `<button type="button" class="setup-option-chip ${isPicked ? "is-picked" : ""}" data-action="adaptive-pick-scenario" data-id="${sc.id}" data-status="${val}" aria-pressed="${isPicked}">${esc(opt)}</button>`;
              }).join("")}
            </div>
          </div>`;
        }
        return "";
      })
      .join("");

    const dealbreakerHtml = chapter.id === "guests_pets"
      ? `<fieldset class="setup-checks setup-chapter-checks">
          <legend>Điều kiện bắt buộc khi ghép</legend>
          ${([
            ["smoking", "Tôi có hút thuốc"],
            ["no_smoking", "Không ở cùng người hút thuốc"],
            ["pets", "Tôi đang nuôi thú cưng"],
            ["no_pets", "Không ở cùng thú cưng"],
          ] as const)
            .map(([key, label]) => `<label><input type="checkbox" name="${key}" ${p[key] ? "checked" : ""}> ${label}</label>`)
            .join("")}
        </fieldset>`
      : "";

    bodyHtml = `<div class="setup-chapter-list">${questionsHtml}</div>${dealbreakerHtml}`;
  } else {
    continueLabel = S.busy ? "Đang lưu…" : S.setupRecheck ? "Lưu cập nhật hồ sơ" : "Lưu hồ sơ và xem bạn hợp nhịp →";
    const lifestyleAnswered = scenarios.filter((sc) => (S.lifestyleDraft[sc.id] ?? 0) > 0).length;
    const summaryItems = flow
      .filter((c) => c.kind === "habit_tolerance" || c.kind === "scenario")
      .map((c) => {
        const jumpIdx = setupChapterIndexForCode(c.groupCode);
        if (c.kind === "habit_tolerance" && c.habitKey) {
          const tr = traits.find((t) => t.k === c.habitKey)!;
          const myText = tr.options[(p.habits[tr.k] || 1) - 1] || "Chưa chọn";
          return `<div class="adaptive-rev-item">
            <div class="adaptive-rev-top"><span>${esc(tr.name)}</span><button type="button" class="adaptive-rev-edit" data-action="adaptive-jump" data-status="${jumpIdx}">Sửa</button></div>
            <div class="adaptive-rev-val">${esc(myText)}</div>
          </div>`;
        }
        const sc = scenarios.find((s) => s.id === c.scenarioId);
        if (!sc) return "";
        const val = S.lifestyleDraft[sc.id];
        if (!val) return "";
        return `<div class="adaptive-rev-item">
          <div class="adaptive-rev-top"><span>${esc(sc.topic)}</span><button type="button" class="adaptive-rev-edit" data-action="adaptive-jump" data-status="${jumpIdx}">Sửa</button></div>
          <div class="adaptive-rev-val">${esc(sc.options[val - 1])}</div>
        </div>`;
      })
      .filter(Boolean);

    const habitChips = traits
      .filter((tr) => p.habits[tr.k] > 0)
      .map((tr) => `<span class="setup-preview-chip">${esc(tr.name)}: ${esc(tr.options[p.habits[tr.k] - 1])}</span>`)
      .join("");

    bodyHtml = `<div class="setup-preview-card">
        <div class="setup-preview-top">
          ${avatar(p.name || "Bạn", (p.age || 0) % 2 === 0 ? "blue" : "pink")}
          <div class="setup-preview-identity">
            <strong>${esc(p.name || "Tên của bạn")}${p.age ? `, ${p.age} tuổi` : ""}</strong>
            <span>${esc(p.school || "Thành viên")} · ${esc(p.area)}${p.hometown ? ` · Quê ${esc(p.hometown)}` : ""}</span>
          </div>
          <button type="button" class="adaptive-rev-edit" data-action="adaptive-jump" data-status="0">Sửa cơ bản</button>
        </div>
        <div class="setup-preview-meta">
          <span class="person-fact-budget">${esc(setupBudgetText(p.budget_min, p.budget_max))}</span>
          <span class="meta-sep" aria-hidden="true">·</span>
          <span>${p.move_days === 0 ? "Chuyển ngay" : `Chuyển sau ${p.move_days} ngày`}</span>
          <span class="meta-sep" aria-hidden="true">·</span>
          <span>Đã điền ${lifestyleAnswered} chủ đề sống chung</span>
        </div>
        ${habitChips ? `<div class="setup-preview-chips">${habitChips}</div>` : ""}
      </div>

      <div id="setup-consistency-slot">${consistencyHintsHtml(p)}</div>

      <div class="setup-fields" style="margin-top:14px">
        <label class="field"><span>Giới tính (tùy chọn)</span>${choice("gender", p.gender, ["Không công khai", "Nam", "Nữ", "Khác"])}</label>
        <label class="field"><span>Ưu tiên bạn cùng phòng</span>${choice("preferred_gender", p.preferred_gender, ["Không quan trọng", "Nam", "Nữ", "Khác"])}</label>
      </div>
      <label class="field"><span>Giới thiệu ngắn (tùy chọn)</span><textarea name="bio" rows="2" maxlength="600" placeholder="Ví dụ: Học năm 3 PTIT, thích phòng thoáng, nấu ăn nhẹ cuối tuần...">${esc(p.bio)}</textarea></label>
      <div style="margin-bottom:14px">${button("open-ai", "Gợi ý đoạn giới thiệu", "btn btn-outline btn-sm", 'data-status="bio"')}</div>

      <label class="setup-visibility"><input type="checkbox" name="active" ${p.active ? "checked" : ""}>
        <span><strong>Hiển thị hồ sơ để người khác tìm thấy tôi</strong><small>Nên bật để bạn hợp nhịp chủ động gửi lời mời cho bạn. Bạn có thể tắt bất cứ lúc nào.</small></span>
      </label>

      <details class="setup-review-details">
        <summary>Xem và chỉnh từng câu trả lời đã chọn (${summaryItems.length} mục)</summary>
        <div class="adaptive-rev-grid" style="margin-top:12px">${summaryItems.join("")}</div>
      </details>`;
  }

  return `<div class="adaptive-shell">
    <div class="adaptive-header">
      <div class="adaptive-header-row">
        <strong class="adaptive-header-title">Thiết lập hồ sơ tìm bạn</strong>
        <div class="adaptive-header-right">
          ${chapterStatusNote ? `<span class="setup-chapter-badge tabular">${esc(chapterStatusNote)}</span>` : ""}
          <span class="adaptive-step-count tabular">Bước ${idx + 1}/${SETUP_CHAPTERS.length}</span>
          ${S.setupRecheck
            ? button("exit-adaptive-flow", "← Về Hồ sơ", "btn btn-ghost btn-sm")
            : !S.me.profile.profile_complete
              ? button("setup-defer", "Để sau", "btn btn-ghost btn-sm")
              : ""}
        </div>
      </div>
      <div class="adaptive-progress-track"><span style="width:${progressPct}%"></span></div>
      ${stagePillsHtml}
    </div>
    <section class="adaptive-card${entering ? " is-entering" : ""}" data-chapter-id="${esc(chapter.id)}">
      <h1 id="setup-title" class="adaptive-question">${esc(chapter.title)}</h1>
      <p class="adaptive-sub">${esc(chapter.subtitle)}</p>
      <form id="setup-form">
        ${bodyHtml}
        ${S.setupError ? `<p class="alert danger" role="alert" style="margin-top:14px">${esc(S.setupError)}</p>` : ""}
        <div class="adaptive-footer">
          <div class="adaptive-footer-left">
            ${idx > 0 ? button("setup-back", "← Quay lại", "btn btn-outline") : ""}
          </div>
          <div class="adaptive-footer-right">
            <button type="submit" class="btn btn-primary" ${S.busy ? "disabled" : ""}>${esc(continueLabel)}</button>
          </div>
        </div>
      </form>
    </section>
  </div>`;
}
const verificationDocuments: Record<VerificationDocumentType, { label: string; redaction: string }> = {
  student_card: {
    label: "Thẻ sinh viên",
    redaction: "Chỉ để rõ họ tên và tên trường. Che mã sinh viên, ảnh chân dung, mã QR, mã vạch và các thông tin khác.",
  },
  enrollment_certificate: {
    label: "Giấy chứng nhận nhập học",
    redaction: "Chỉ để rõ tiêu đề giấy chứng nhận, họ tên và tên trường. Che mã hồ sơ, số giấy tờ, ngày sinh, địa chỉ và các thông tin khác.",
  },
  citizen_id: {
    label: "Thẻ CCCD",
    redaction: "Chỉ gửi mặt có họ tên. Để rõ tiêu đề thẻ và họ tên. Che số định danh, ảnh chân dung, ngày sinh, địa chỉ, mã QR và các thông tin khác.",
  },
};

function studentVerificationPanel() {
  const verification = S.verification;
  const request = verification?.request;
  const profile = S.me.profile;
  const schoolSelected = Boolean(schoolCampus(profile.school));
  const defaultDocument = schoolSelected ? "student_card" : "citizen_id";
  const statuses = {
    pending: "Đang chờ duyệt",
    approved: request?.document_type === "citizen_id" ? "Đã xác minh tên trên CCCD" : "Đã xác minh sinh viên",
    rejected: "Cần gửi lại. Kiểm tra ảnh rõ và thông tin cần đối chiếu trùng với hồ sơ.",
    expired: "Yêu cầu đã hết hạn. Bạn có thể gửi ảnh mới.",
  };
  let status = request
    ? statuses[request.status]
    : "Bạn chưa gửi yêu cầu xác minh.";
  if (request?.status === "approved" && !verification.profile_matches) {
    status = "Thông tin cần xác minh đã thay đổi. Gửi ảnh mới để xác minh lại.";
  }
  const canUpload =
    verification &&
    request?.status !== "pending" &&
    !(request?.status === "approved" && verification.profile_matches);
  const upload =
    canUpload && profile.profile_complete
      ? `<form id="student-verification-form">
        <div class="field"><label for="verification-document-type">Loại giấy tờ</label>
        <select id="verification-document-type" name="document_type" required>${Object.entries(verificationDocuments).map(([value, doc]) => `<option value="${value}" ${value === defaultDocument ? "selected" : ""} ${!schoolSelected && value !== "citizen_id" ? "disabled" : ""}>${doc.label}</option>`).join("")}</select>
        ${schoolSelected ? "" : '<small class="muted">Chọn và lưu tên trường để gửi giấy tờ xác minh sinh viên.</small>'}</div>
        <p id="verification-redaction" class="muted fsmall" aria-live="polite">${verificationDocuments[defaultDocument].redaction}</p>
        <div class="field"><label for="student-card">Ảnh giấy tờ của ${esc(profile.name)}</label>
        <input id="student-card" name="card" type="file" accept="image/jpeg,image/png" aria-describedby="verification-redaction" required>
        <div id="student-card-preview-slot"></div></div>
        <label class="consent-check-label" style="margin:10px 0 4px">
          <input type="checkbox" name="consent" required>
          <span>Tôi đã che thông tin theo hướng dẫn và đồng ý cho quản trị viên xem ảnh để đối chiếu.</span>
        </label>
        <button type="submit" class="btn btn-primary" style="margin-top:12px">Gửi ảnh để xác minh</button>
      </form>`
      : canUpload
        ? '<p class="muted">Lưu hồ sơ ở tab Thông tin cơ bản để gửi ảnh.</p>'
        : "";
  const remove =
    request && ["pending", "approved"].includes(request.status)
      ? button(
          "remove-student-verification",
          request.status === "pending" ? "Rút yêu cầu" : "Gỡ xác minh",
          "btn btn-outline btn-sm",
          `data-id="${esc(request.id)}"`,
        )
      : "";
  return `<section id="student-verification" class="panel" style="max-width:720px">
    <div class="sectionline" style="margin:0 0 10px"><h2>Xác minh giấy tờ</h2><span class="chip ${request?.status === "approved" && verification?.profile_matches ? "accepted" : request?.status === "pending" ? "pending" : ""}">${request?.status === "approved" && verification?.profile_matches ? "✓ Đã xác minh" : request?.status === "pending" ? "Đang chờ duyệt" : "Tùy chọn"}</span></div>
    <p class="muted fsmall" style="line-height:1.55">Thẻ sinh viên và giấy chứng nhận nhập học dùng để xác minh sinh viên. CCCD dùng để đối chiếu họ tên. Gửi một ảnh JPEG hoặc PNG, tối đa 4 MB. Hệ thống xóa ảnh khi quản trị viên xử lý, khi bạn rút yêu cầu hoặc khi hết hạn sau 7 ngày.</p>
    <p aria-live="polite" style="margin:10px 0 12px"><b>${esc(verification ? status : "Đang tải trạng thái xác minh…")}</b></p>
    ${request ? `<p class="fsmall muted">Giấy tờ đã chọn: ${verificationDocuments[request.document_type].label}</p>` : ""}
    ${upload}${remove}
  </section>`;
}

function studentVerificationQueue() {
  const requests = S.verificationQueue?.requests ?? [];
  return `<div class="sectionline"><h2>Giấy tờ chờ duyệt</h2></div><section class="panel">
    <p class="muted">Đối chiếu họ tên và tên trường trên giấy tờ sinh viên. Với CCCD, chỉ đối chiếu họ tên. Yêu cầu gửi lại nếu ảnh thiếu thông tin cần đối chiếu hoặc còn hiện thông tin cần che.</p>
    ${
      requests.length
        ? requests
            .map(
              (request) => `<div class="list-row">
      <div><b>${esc(request.name)}${request.school ? ` · ${esc(request.school)}` : ""}</b><p class="fsmall muted">${verificationDocuments[request.document_type].label} · ${date(request.created)}
      ${request.profile_matches ? "" : " · Thông tin cần xác minh đã thay đổi"}</p>
      <a href="/api/admin/student-verifications/${encodeURIComponent(request.id)}/image" target="_blank"
        rel="noopener noreferrer">Mở ảnh giấy tờ</a></div>
      <div>${button(
        "review-student-verification",
        "Duyệt giấy tờ",
        "btn btn-primary btn-sm",
        `data-id="${esc(request.id)}" data-status="approve" ${request.profile_matches ? "" : "disabled"}`,
      )}
      ${button(
        "review-student-verification",
        "Yêu cầu gửi lại",
        "btn btn-outline btn-sm",
        `data-id="${esc(request.id)}" data-status="reject"`,
      )}</div>
    </div>`,
            )
            .join("")
        : '<p class="muted">Chưa có giấy tờ chờ duyệt.</p>'
    }
  </section>`;
}
function profileCompleteness(p: Profile) {
  let score = 0;
  const missing: string[] = [];
  if (p.name.trim().length >= 2) score += 7;
  if (Number(p.age) >= 18) score += 5;
  if (p.area) score += 5;
  if (p.budget_min > 0 && p.budget_max >= p.budget_min) score += 6;
  if (p.school.trim()) score += 6; else missing.push("trường hoặc tình trạng đi học");
  if (p.bio.trim().length >= 15) score += 6; else missing.push("giới thiệu ngắn");

  const validHabits = traits.filter(({ k }) => p.habits[k] >= 1 && p.habits[k] <= 5).length;
  score += Math.round((validHabits / traits.length) * 25);
  if (validHabits < traits.length) missing.push("thói quen sinh hoạt");

  const validTols = traits.filter(({ k }) => {
    const [s, e] = p.tolerances[k];
    return s >= 1 && e >= s && e <= 5;
  }).length;
  score += Math.round((validTols / traits.length) * 25);
  if (validTols < traits.length) missing.push("ranh giới người ở cùng");

  const lifestyleAnswered = scenarios.filter(({ id }) => (S.lifestyleDraft[id] ?? 0) >= 1).length;
  score += Math.round((Math.min(lifestyleAnswered, 5) / 5) * 15);
  if (lifestyleAnswered < 5) missing.push("tình huống ở chung");

  return { pct: Math.min(100, score), missing, lifestyleAnswered };
}

function unifiedHabitCards(p: Profile) {
  return `<div class="habit-topics-grid">${traits.map(({ k, name, question, options }) => {
    return `<section class="habit-topic-card">
      <div class="habit-topic-head">
        <div><h3>${name}</h3><p class="habit-topic-sub">${question}</p></div>
      </div>
      <div class="habit-topic-block">
        <span class="habit-block-label">Thói quen của bạn</span>
        <div class="match-answers">${options.map((answer, i) => `<label>
          <input type="radio" name="habit-${k}" data-match-habit="${k}" value="${i + 1}" ${p.habits[k] === i + 1 ? "checked" : ""}>
          <span>${answer}</span></label>`).join("")}</div>
      </div>
      <div class="habit-topic-block" style="padding-top:12px;border-top:1px solid var(--border-subtle)">
        <span class="habit-block-label">Ranh giới bạn chấp nhận ở người ở cùng</span>
        ${visualToleranceControl(p, k, options)}
      </div>
    </section>`;
  }).join("")}</div>
  <p class="side-note" style="margin-top:16px">Điểm ghép đôi dựa trên cách thói quen của hai bạn khớp với ranh giới của nhau. Chủ đề bạn chọn quan trọng hơn sẽ chiếm trọng số cao hơn.</p>`;
}

function profilePage() {
  const u = S.me.user;
  const p = S.profileDraft || S.me.profile;
  const tab = S.profileTab;
  const { pct, missing, lifestyleAnswered } = profileCompleteness(p);
  const vReq = S.verification?.request;
  const verifiedBadge = vReq?.status === "approved" && S.verification?.profile_matches
    ? `<span class="chip accepted">${svg(svgPaths.checkCircle, 13)} ${vReq.document_type === "citizen_id" ? "Đã xác minh tên trên CCCD" : "Đã xác minh sinh viên"}</span>`
    : vReq?.status === "pending"
      ? '<span class="chip pending">Chờ duyệt giấy tờ</span>'
      : "";

  const saveBar = `<div class="profile-save-bar">
    <span class="fsmall muted">Kiểm tra lại thông tin rồi bấm lưu khi xong nhé.</span>
    <button class="btn btn-primary" type="submit">✓ Lưu hồ sơ</button>
  </div>`;

  let bodyHtml = "";
  if (tab === "basics") {
    bodyHtml = `${aiExtractPanel()}
      <form id="profile-form">
        <div class="form-layout">
          <section class="panel">
            <div class="sectionline" style="margin:0 0 14px"><h2>Thông tin và ngân sách</h2><span class="chip">Cơ bản</span></div>
            <div class="field"><label>Tên hiển thị</label><input required maxlength="60" name="name" value="${esc(p.name || u.name)}"></div>
            <div class="setup-fields">
              <div class="field"><label>Tuổi</label><input required type="number" name="age" min="18" max="80" value="${p.age}"></div>
              ${schoolField(p.school)}
              ${hometownField(p.hometown)}
              <div class="field"><label>Khu vực${aiBadgeAndStyle("area").chip}</label><select name="area">${["Hà Đông", "Thanh Xuân", "Cầu Giấy"].map((x) => `<option ${p.area === x ? "selected" : ""}>${x}</option>`).join("")}</select></div>
              <div class="field"><label>Giới tính (tùy chọn)</label><select name="gender">${["Không công khai", "Nam", "Nữ", "Khác"].map((x) => `<option ${p.gender === x ? "selected" : ""}>${x}</option>`).join("")}</select></div>
              <div class="field"><label>Ưu tiên bạn cùng phòng</label><select name="preferred_gender">${["Không quan trọng", "Nam", "Nữ", "Khác"].map((x) => `<option ${p.preferred_gender === x ? "selected" : ""}>${x}</option>`).join("")}</select></div>
              <div class="field"><label>Ngân sách tối thiểu (nghìn đồng)${aiBadgeAndStyle("budget_min").chip}</label><input required type="number" name="budget_min" min="300" max="30000" step="100" value="${p.budget_min}"></div>
              <div class="field"><label>Ngân sách tối đa (nghìn đồng)</label><input required type="number" name="budget_max" min="300" max="30000" step="100" value="${p.budget_max}"></div>
            </div>
            <div class="field" style="margin-bottom:0"><label>Dự kiến chuyển đến sau (ngày)${aiBadgeAndStyle("move_days").chip}</label><input required type="number" name="move_days" min="0" max="365" value="${p.move_days}"></div>
          </section>
          <section class="panel">
            <div class="sectionline" style="margin:0 0 14px"><h2>Giới thiệu và ranh giới nhanh</h2></div>
            <div class="field"><label>Giới thiệu ngắn (không ghi số điện thoại)</label><textarea name="bio" maxlength="600" rows="4" placeholder="Mình tìm bạn ở ghép lâu dài...">${esc(p.bio || "")}</textarea><div style="margin-top:8px">${button("open-ai", "Gợi ý đoạn giới thiệu", "btn btn-outline btn-sm ai-trigger", `data-status="bio"`)}</div></div>
            <div class="profile-switches">
              <label class="switch-label"><span>Không muốn ở cùng người hút thuốc</span><input type="checkbox" name="no_smoking" ${p.no_smoking ? "checked" : ""}></label>
              <label class="switch-label"><span>Tôi có hút thuốc</span><input type="checkbox" name="smoking" ${p.smoking ? "checked" : ""}></label>
              <label class="switch-label"><span>Không muốn ở cùng người nuôi thú cưng</span><input type="checkbox" name="no_pets" ${p.no_pets ? "checked" : ""}></label>
              <label class="switch-label"><span>Tôi đang nuôi thú cưng</span><input type="checkbox" name="pets" ${p.pets ? "checked" : ""}></label>
              <label class="switch-label"><span>Cho phép hiển thị hồ sơ tìm bạn</span><input type="checkbox" name="active" ${p.active ? "checked" : ""}></label>
            </div>
          </section>
        </div>
        ${saveBar}
      </form>`;
  } else if (tab === "habits") {
    bodyHtml = `<form id="profile-form">${unifiedHabitCards(p)}${saveBar}</form>`;
  } else if (tab === "lifestyle") {
    bodyHtml = `<form id="profile-form">
      <section class="panel">
        <div class="sectionline" style="margin:0 0 8px"><h2>Tình huống sống chung</h2><span id="lifestyle-panel-count" class="chip ${lifestyleAnswered >= 5 ? "accepted" : ""}">${lifestyleAnswered}/${scenarios.length} câu đã chọn</span></div>
        ${lifestyleQuestions()}
      </section>
      ${saveBar}
    </form>`;
  } else {
    bodyHtml = studentVerificationPanel();
  }

  const isHiddenNow =
    S.me.profile.profile_complete &&
    (!S.me.profile.active || S.me.profile.confirmed <= Date.now() / 1000 - 72 * 3600);
  const hiddenBanner = isHiddenNow
    ? `<div class="panel" style="margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;background:var(--warning-surface);border-color:var(--warning-border)">
        <div>
          <strong style="color:var(--warning);font-size:14px">${!S.me.profile.active ? "Hồ sơ của bạn hiện đang tạm ẩn" : "Hồ sơ tạm ẩn sau 72 giờ chưa xác nhận"}</strong>
          <p class="fsmall muted" style="margin:2px 0 0">Bật lại để mọi người tìm thấy hồ sơ của bạn trong Khám phá.</p>
        </div>
        ${button("renew", `${svg(svgPaths.check, 14)} Bật hiển thị ngay`, "btn btn-primary btn-sm")}
      </div>`
    : "";

  const adaptiveLauncher = `<div class="profile-adaptive-banner">
      <div>
        <strong>Khảo sát tương tác từng câu (đầy đủ 12 nhóm A–L)</strong>
        <p class="fsmall muted" style="margin:3px 0 0">Trả lời từng thẻ một có rẽ nhánh thông minh theo thói quen ngủ, tiếng ồn, nấu ăn, WC, điều hòa, dị ứng và tài chính.</p>
      </div>
      ${button("start-adaptive-flow", "Bắt đầu trả lời từng câu", "btn btn-primary btn-sm")}
    </div>`;

  return `${contextBackBar("Tổng quan", "Hồ sơ của tôi", "home")}<div class="profile-header-bar">
      ${hdr("HỒ SƠ CÁ NHÂN", "Rõ thói quen, rõ ranh giới", "Hồ sơ chi tiết giúp gợi ý ghép đôi chính xác và trò chuyện đúng trọng tâm.", verifiedBadge)}
      <div class="profile-progress-card">
        <div class="profile-progress-meta">
          <div class="profile-progress-head">
            <strong>Độ hoàn thiện hồ sơ: ${pct}%</strong>
            <span class="fsmall">${missing.length ? `Còn bổ sung: ${missing.slice(0, 2).join(", ")}` : "Hồ sơ đầy đủ, sẵn sàng ghép đôi"}</span>
          </div>
          <div class="profile-progress-bar"><span style="width:${pct}%"></span></div>
        </div>
        ${tab !== "verification" ? '<button type="submit" form="profile-form" class="btn btn-primary btn-sm">✓ Lưu hồ sơ</button>' : ""}
      </div>
    </div>
    ${hiddenBanner}
    ${adaptiveLauncher}
    <div class="profile-tabs-shell">
      <div class="profile-tabs" role="tablist" aria-label="Các mục hồ sơ">
        <button type="button" class="profile-tab-btn" role="tab" aria-selected="${tab === "basics"}" data-action="switch-profile-tab" data-tab="basics">Thông tin cơ bản</button>
        <button type="button" class="profile-tab-btn" role="tab" aria-selected="${tab === "habits"}" data-action="switch-profile-tab" data-tab="habits">Thói quen và ranh giới</button>
        <button type="button" class="profile-tab-btn" role="tab" aria-selected="${tab === "lifestyle"}" data-action="switch-profile-tab" data-tab="lifestyle">12 chủ đề chi tiết <span class="tab-pill-count">${lifestyleAnswered}/${scenarios.length}</span></button>
        <button type="button" class="profile-tab-btn" role="tab" aria-selected="${tab === "verification"}" data-action="switch-profile-tab" data-tab="verification">Xác minh giấy tờ</button>
      </div>
    </div>
    ${tab !== "verification" ? `<div id="profile-consistency-slot">${consistencyHintsHtml(p)}</div>` : ""}
    ${bodyHtml}`;
}

function settingsPage() {
  const u = S.me.user;
  const p = S.me.profile;
  return `${contextBackBar("Tổng quan", "Cài đặt", "home")}${hdr("CÀI ĐẶT", "Tài khoản và quyền riêng tư", "Quản lý thông tin đăng nhập, bảo mật và quyền dữ liệu cá nhân.")}
    <div style="max-width:860px;margin-top:20px;display:flex;flex-direction:column;gap:20px">
      <div class="panel">
        <div class="sectionline" style="margin-top:0">
          <h2>Thông tin tài khoản</h2>
          <span class="chip accepted">Hoạt động</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(220px, 1fr));gap:16px;margin:16px 0">
          <div>
            <div class="muted fsmall" style="margin-bottom:4px">Tên hiển thị</div>
            <strong style="font-size:15px;color:var(--text)">${esc(u.name)}</strong>
          </div>
          <div>
            <div class="muted fsmall" style="margin-bottom:4px">Email đăng ký</div>
            <strong style="font-size:15px;color:var(--text)">${esc(u.email)}</strong>
          </div>
          <div>
            <div class="muted fsmall" style="margin-bottom:4px">Gói dịch vụ</div>
            <strong style="font-size:15px;color:var(--brand)">${esc(planLabel(S.me.limits.plan))}</strong>
          </div>
          <div>
            <div class="muted fsmall" style="margin-bottom:4px">Trạng thái hồ sơ</div>
            <strong style="font-size:15px;color:${p.active ? "var(--brand)" : "var(--muted)"}">
              ${p.active ? "● Đang bật tìm kiếm" : "○ Đã tạm ẩn"}
            </strong>
          </div>
        </div>
        <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
          <div>
            <strong style="font-size:14px">Đăng nhập bằng Google</strong>
            <p class="muted fsmall" style="margin:2px 0 0">Liên kết tài khoản Google để đăng nhập nhanh không cần mật khẩu.</p>
          </div>
          <div>${googleAccountAction()}</div>
        </div>
      </div>

      <div class="panel">
        <div class="sectionline" style="margin-top:0">
          <h2>Quyền của bạn</h2>
          <span class="chip chip-warning">Vùng nhạy cảm</span>
        </div>
        <p class="muted fsmall" style="margin:6px 0 16px;line-height:1.6">
          Bạn có toàn quyền kiểm soát dữ liệu cá nhân theo quy định quyền riêng tư. Bạn có thể xuất toàn bộ bản sao dữ liệu của mình hoặc xóa vĩnh viễn tài khoản khỏi hệ thống.
        </p>
        <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center">
          ${button("export", "⇩ Xuất dữ liệu cá nhân (JSON)", "btn btn-outline")}
          ${button("delete-account", "Xóa tài khoản", "btn btn-danger")}
        </div>
      </div>
    </div>`;
}
function inboxPage() {
  const all = S.invites?.invites || [];
  const needsAttention = (r: ApiResponses["/invites"]["invites"][number]) =>
    r.unread > 0 ||
    !!r.meeting_waiting ||
    (r.status === "pending" && r.to_id === S.me.user.id);
  const a = all.filter(
    (r) =>
      S.inboxFilter === "all" ||
      (S.inboxFilter === "attention"
        ? needsAttention(r)
        : r.status === "accepted"),
  );
  const filters = (
    [
      ["all", "Tất cả"],
      ["attention", `Cần xem (${all.filter(needsAttention).length})`],
      ["accepted", "Đã kết nối"],
    ] as const
  )
    .map(([id, label]) =>
      button(
        "inbox-filter",
        label,
        S.inboxFilter === id
          ? "btn btn-primary btn-sm"
          : "btn btn-outline btn-sm",
        `data-status="${id}" aria-pressed="${S.inboxFilter === id}"`,
      ),
    )
    .join("");
  return `${hdr("KẾT NỐI HAI CHIỀU", "Lời mời và trò chuyện", "Chỉ khi hai người đồng ý mới được mở cuộc trò chuyện riêng.", "", "inbox", "Chỉ mở chat khi cả hai đồng ý")}<nav class="connection-actions inbox-filters" aria-label="Lọc kết nối">${filters}</nav><div class="sectionline"><h2>Các kết nối</h2><small>${a.length} lời mời</small></div>${
    a.length
      ? a
          .map((r) => {
            let incoming = r.to_id === S.me.user.id;
            let peer = incoming ? r.from_name : r.to_name;
            return `<div class="message-row">${avatar(peer, "purple")}<div class="info"><b>${esc(peer)} ${badge(r.status)}</b>${r.unread ? ` <span class="chip accepted">${r.unread} tin mới</span>` : ""}${r.meeting_waiting ? ` <span class="chip pending">Có lịch hẹn cần phản hồi</span>` : ""}<p>${incoming ? "Người này muốn kết nối với bạn" : "Bạn đã gửi lời mời"} · ${date(r.created)}</p>${r.listing_title ? `<p>Tin ở ghép: ${esc(r.listing_title)}</p>` : ""}</div><div class="buttons">${r.status === "pending" ? (incoming ? `${button("respond", `${svg(svgPaths.check, 14)} Chấp nhận`, "btn btn-primary btn-sm", `data-id="${r.id}" data-status="accepted"`)}${button("respond", "Từ chối", "btn btn-outline btn-sm", `data-id="${r.id}" data-status="declined"`)}` : button("respond", "Hủy lời mời", "btn btn-outline btn-sm", `data-id="${r.id}" data-status="cancelled"`)) : r.status === "accepted" ? `${button("open-chat", `${svg(svgPaths.inbox, 14)} Trò chuyện`, "btn btn-primary btn-sm", `data-id="${r.id}"`)}${button("new-house", `${svg(svgPaths.home, 14)} Tạo Góc sống chung`, "btn btn-outline btn-sm", `data-id="${r.id}"`)}` : ""}</div></div>`;
          })
          .join("")
      : visualEmpty({
          image: "/static/media/bg-teal-apartment.webp",
          badge: "Kết nối hai chiều an toàn",
          title: S.inboxFilter === "attention" ? "Bạn đã xem hết hoạt động mới" : "Chưa có kết nối nào ở mục này",
          desc: "Khám phá hồ sơ hoặc xem tin phòng quanh trường để gửi lời mời kết nối. Chỉ khi cả hai bên đồng ý thì khung trò chuyện mới mở.",
          pills: ["Hai bên đồng ý mới chat", "Hoàn lượt sau 48 giờ", "Cảnh báo giục cọc sớm"],
          actions: button("go-discover", "Khám phá hồ sơ"),
        })
  }<div class="side-note" style="margin-top:15px">Lời mời chưa được phản hồi sẽ tự hết hạn sau 48 giờ và được hoàn lượt. Bạn có thể báo cáo hoặc chặn người dùng nếu cảm thấy không an toàn.</div>`;
}
function meetingPanel(chat: ApiResponses["/messages"]) {
  const now = Date.now() / 1000;
  const meeting =
    chat.meetings.find(
      (m) =>
        m.starts_at > now &&
        (m.status === "pending" || m.status === "confirmed"),
    ) ?? chat.meetings[0];
  const upcoming =
    meeting &&
    meeting.starts_at > now &&
    (meeting.status === "pending" || meeting.status === "confirmed");
  const statuses = {
    pending: "Chờ phản hồi",
    confirmed: "Đã xác nhận",
    declined: "Đã từ chối",
    cancelled: "Đã hủy",
    expired: "Đã hết hạn",
  };
  const action = (label: string, status: string, css: string) =>
    button(
      "respond-meeting",
      label,
      css,
      `data-id="${meeting.id}" data-status="${status}"`,
    );
  const canRespond =
    upcoming &&
    chat.can_message &&
    meeting.status === "pending" &&
    meeting.proposer_id !== S.me.user.id;
  return `<section class="panel meeting-panel"><div class="sectionline">
    <h2>Lịch hẹn</h2>${!upcoming && chat.can_message ? button("propose-meeting", "＋ Đề xuất lịch hẹn", "btn btn-outline btn-sm") : ""}
    </div>${
      meeting
        ? `<p><b>${esc(meeting.location)}</b> · <span class="chip ${meeting.status === "confirmed" ? "accepted" : "pending"}">${statuses[meeting.status]}</span></p>
    <p class="muted">${new Date(meeting.starts_at * 1000).toLocaleString("vi-VN")} · Giờ trên thiết bị của bạn
    ${meeting.proposer_id === S.me.user.id ? " · Bạn đề xuất" : " · Đối phương đề xuất"}</p>
    ${meeting.note ? `<p>${esc(meeting.note)}</p>` : ""}
    <div class="connection-actions">${canRespond ? action("Xác nhận", "confirmed", "btn btn-primary btn-sm") + action("Từ chối", "declined", "btn btn-outline btn-sm") : ""}
    ${upcoming && !canRespond ? action("Hủy lịch", "cancelled", "btn btn-outline btn-sm") : ""}</div>`
        : '<p class="muted">Đề xuất một giờ và địa điểm để hai bên cùng xác nhận.</p>'
    }</section>`;
}

function simulationPanel(other: string) {
  const simState = S.simulation;
  const sim = simState?.simulation;

  if (!sim) {
    return `<section class="panel simulation-card chat-sim-cta" style="margin-top:20px">
      <div style="flex:1;min-width:240px">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
          <span class="chip chip-ai">Thử trước khi đặt cọc</span>
          <span class="fsmall muted">3 tình huống · khoảng 3 phút</span>
        </div>
        <h3 style="margin:0 0 6px;color:var(--forest);font-size:18px;font-family:var(--font-display)">
          Thử sống chung trước với ${esc(other)}
        </h3>
        <p class="muted fsmall" style="margin:0;line-height:1.6">
          Hệ thống chọn đúng 3 chủ đề hai bạn dễ lệch nhau nhất (giờ ngủ, điều hòa, dọn dẹp, khách...). Mỗi người trả lời riêng, rồi cùng xem điểm chung và cách dung hòa cụ thể.
        </p>
      </div>
      <div style="align-self:center">
        ${button("start-sim", "Bắt đầu thử", "btn btn-primary", `data-id="${S.chatId}" ${S.simStarting ? "disabled" : ""}`)}
      </div>
    </section>`;
  }

  if (sim.status === "open") {
    if (simState.my_answer) {
      return `<section class="panel simulation-card" style="margin-top:20px;background:var(--surface-2);border:1.5px solid var(--border);border-radius:18px;padding:22px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:12px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:12px">
            <div style="width:42px;height:42px;border-radius:50%;background:var(--brand-surface);color:var(--brand);display:grid;place-items:center">
              ${svg(svgPaths.spark, 22)}
            </div>
            <div>
              <h3 style="margin:0;font-size:16px;color:var(--text)">Bạn đã trả lời · Đang chờ ${esc(other)}</h3>
              <p class="muted fsmall" style="margin:4px 0 0">
                Câu trả lời của bạn đã được ghi nhận. Ngay khi ${esc(other)} nộp, AI sẽ đối chiếu và hòa giải tự động.
              </p>
            </div>
          </div>
          <div>
            ${button("refresh-sim", "Làm mới ↻", "btn btn-outline btn-sm", `data-id="${S.chatId}"`)}
          </div>
        </div>
        <div class="side-note" style="margin-top:12px">
          <span class="fsmall muted">Hệ thống tự động kiểm tra mỗi 12 giây để làm mới khi ${esc(other)} nộp câu trả lời.</span>
        </div>
      </section>`;
    }

    const items = sim.items || [];
    const otherNotif = simState.other_answered
      ? `<span class="chip accepted">✓ ${esc(other)} đã nộp câu trả lời</span>`
      : `<span class="chip pending">Đang chờ cả hai</span>`;

    const questionsHtml = items
      .map((it, idx) => {
        const selected = S.simDraftAnswers[idx];
        const draftNote = S.simDraftNotes[idx] ?? "";
        return `<div class="panel" style="margin-bottom:14px;background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
            <span class="chip" style="background:var(--brand-surface);color:var(--brand);font-weight:700">Tình huống ${idx + 1}</span>
            <b style="font-size:14px;color:var(--text)">${esc(it.topic)}</b>
          </div>
          <p style="font-size:13.5px;line-height:1.6;margin:0 0 12px;color:var(--text)">${esc(it.situation)}</p>
          <div style="display:grid;gap:8px;margin-bottom:12px">
            ${it.options
              .map(
                (opt, optIdx) => `
              <label style="display:flex;align-items:flex-start;gap:10px;padding:10px 14px;border:1.5px solid ${selected === optIdx ? "var(--brand)" : "var(--border)"};border-radius:10px;background:${selected === optIdx ? "var(--brand-surface)" : "var(--surface)"};cursor:pointer">
                <input type="radio" name="sim_q_${idx}" value="${optIdx}" data-action="sim-select" data-q="${idx}" data-opt="${optIdx}" ${selected === optIdx ? "checked" : ""} style="margin-top:3px">
                <span style="font-size:13.5px;line-height:1.5;color:${selected === optIdx ? "var(--brand-strong)" : "var(--text)"};font-weight:${selected === optIdx ? "600" : "400"}">${esc(opt)}</span>
              </label>
            `,
              )
              .join("")}
          </div>
          <div>
            <input type="text" data-action="sim-note" data-q="${idx}" placeholder="Ghi chú thêm nếu muốn (không bắt buộc, tối đa 200 ký tự)..." maxlength="200" value="${esc(draftNote)}" style="width:100%;font-size:13px;padding:8px 12px;border:1px solid var(--border);border-radius:8px">
          </div>
        </div>`;
      })
      .join("");

    const allAnswered =
      items.length > 0 &&
      items.every((_, idx) => S.simDraftAnswers[idx] !== undefined && !isNaN(S.simDraftAnswers[idx]));

    return `<section class="panel simulation-card" style="margin-top:20px;border:1.5px solid var(--brand-border);border-radius:18px;padding:22px;background:var(--surface)">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap">
        <div>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="chip" style="background:var(--brand);color:#fff;font-weight:700">Mô phỏng đang mở</span>
            <span class="fsmall muted">Lần ${simState.count}/3</span>
          </div>
          <h3 style="margin:6px 0 2px;font-size:18px;font-family:var(--font-display)">Thử sống chung trước với ${esc(other)}</h3>
          <p class="muted fsmall" style="margin:0">Chọn cách bạn muốn xử lý. Câu trả lời của ${esc(other)} được ẩn cho đến khi cả hai cùng nộp.</p>
        </div>
        <div>${otherNotif}</div>
      </div>
      ${questionsHtml}
      <div style="display:flex;justify-content:flex-end;gap:10px;align-items:center;margin-top:14px">
        <button class="btn btn-primary" data-action="submit-sim" ${allAnswered && !S.simSubmitting ? "" : "disabled"}>
          ${S.simSubmitting ? "Đang gửi..." : "Nộp câu trả lời →"}
        </button>
      </div>
    </section>`;
  }

  const result = sim.result;
  const items = sim.items || [];
  const myAns = simState.my_answer || [];
  const otherAns = simState.other_answer || [];
  const sourceBadge = "";

  const agreedHtml =
    result?.agreed && result.agreed.length > 0
      ? result.agreed
          .map((t) => `<div style="margin-bottom:6px"><b>✓ ${esc(t)}</b></div>`)
          .join("")
      : `<p class="muted fsmall" style="margin:0">Chưa có chủ đề nào hoàn toàn trùng phương án. Xem đề xuất dung hòa ở cột bên cạnh.</p>`;

  const differencesHtml =
    result?.differences && result.differences.length > 0
      ? result.differences
          .map(
            (d) =>
              `<div style="margin-bottom:8px"><b>${esc(d.topic)}:</b> <span class="fsmall" style="display:block;margin-top:2px">${esc(d.summary)}</span></div>`,
          )
          .join("")
      : `<p class="muted fsmall" style="margin:0">Hai bạn có lựa chọn khá trùng nhịp trong cả 3 tình huống.</p>`;

  const compromisesHtml =
    result?.compromises && result.compromises.length > 0
      ? result.compromises
          .map(
            (c) =>
              `<div style="margin-bottom:10px"><div style="font-weight:700;margin-bottom:2px">${esc(c.topic)}</div><div class="fsmall" style="line-height:1.5">${esc(c.proposal)}</div></div>`,
          )
          .join("")
      : `<p class="muted fsmall" style="margin:0">Hai bạn đã thống nhất đủ cả 3 tình huống.</p>`;

  const sideBySideHtml = items
    .map((it, idx) => {
      const aMine = myAns[idx];
      const aOther = otherAns[idx];
      const mineText =
        aMine && aMine.option_idx !== undefined
          ? it.options[aMine.option_idx] ?? "Chưa rõ"
          : "Chưa rõ";
      const otherText =
        aOther && aOther.option_idx !== undefined
          ? it.options[aOther.option_idx] ?? "Chưa rõ"
          : "Chưa rõ";
      const isSame = aMine && aOther && aMine.option_idx === aOther.option_idx;

      return `<div class="panel" style="margin-bottom:14px;background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:8px">
            <span class="chip" style="background:var(--brand-surface);color:var(--brand);font-weight:700">Tình huống ${idx + 1}</span>
            <b style="font-size:14px;color:var(--text)">${esc(it.topic)}</b>
          </div>
          ${isSame ? `<span class="chip accepted">✓ Cùng lựa chọn</span>` : `<span class="chip pending">Khác biệt</span>`}
        </div>
        <p style="font-size:13.5px;line-height:1.6;margin:0 0 12px;color:var(--text)">${esc(it.situation)}</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;background:var(--surface-2);padding:12px;border-radius:10px">
          <div>
            <div style="font-size:11px;font-weight:700;color:var(--brand);margin-bottom:4px">BẠN CHỌN</div>
            <div style="font-size:13px;line-height:1.4;color:var(--text);font-weight:500">${esc(mineText)}</div>
            ${aMine?.note ? `<div class="fsmall muted" style="margin-top:4px">Ghi chú: "${esc(aMine.note)}"</div>` : ""}
          </div>
          <div>
            <div style="font-size:11px;font-weight:700;color:var(--accent);margin-bottom:4px">${esc(other).toUpperCase()} CHỌN</div>
            <div style="font-size:13px;line-height:1.4;color:var(--text);font-weight:500">${esc(otherText)}</div>
            ${aOther?.note ? `<div class="fsmall muted" style="margin-top:4px">Ghi chú: "${esc(aOther.note)}"</div>` : ""}
          </div>
        </div>
      </div>`;
    })
    .join("");

  return `<section class="panel simulation-card" style="margin-top:20px;border:1.5px solid var(--brand-border);border-radius:18px;padding:22px;background:var(--surface)">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap">
      <div>
        <div style="display:flex;align-items:center;gap:8px">
          <span class="chip accepted">Mô phỏng hoàn tất</span>
          ${sourceBadge}
          <span class="fsmall muted">Lần ${simState.count}/3</span>
        </div>
        <h3 style="margin:6px 0 2px;font-size:18px;font-family:var(--font-display)">Kết quả thử sống chung</h3>
        <p class="muted fsmall" style="margin:0">Tóm tắt điểm đã khớp và gợi ý cách dung hòa cụ thể cho bạn và ${esc(other)}.</p>
      </div>
      <div>
        ${simState.can_redo ? button("redo-sim", `Làm lại mô phỏng (${simState.count}/3)`, "btn btn-outline btn-sm", `data-id="${S.chatId}" ${S.simStarting ? "disabled" : ""}`) : ""}
      </div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;margin-bottom:18px">
      <div class="sim-block-agree">
        <div style="display:flex;align-items:center;gap:6px;font-weight:700;font-size:14px;margin-bottom:8px">
          <span>Hai bạn đã đồng ý</span>
        </div>
        ${agreedHtml}
      </div>

      <div class="sim-block-discuss">
        <div style="display:flex;align-items:center;gap:6px;font-weight:700;font-size:14px;margin-bottom:8px">
          <span>Điểm cần bàn thêm</span>
        </div>
        ${differencesHtml}
      </div>

      <div class="sim-block-ai">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px">
          <div style="font-weight:700;font-size:14px">Đề xuất dung hòa</div>
          ${sourceBadge}
        </div>
        ${compromisesHtml}
      </div>
    </div>

    <div class="sectionline" style="margin:16px 0 10px"><h2 style="font-size:15px">Lựa chọn từng tình huống</h2></div>
    ${sideBySideHtml}

    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:16px;flex-wrap:wrap;border-top:1px solid var(--border);padding-top:14px">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        <button class="btn btn-primary" data-action="generate-agreement" data-id="${S.chatId}" ${S.agreementGenerating ? "disabled" : ""}>
          ${S.agreementGenerating ? "Đang soạn thảo..." : S.agreement?.doc ? "Cập nhật thỏa thuận từ kết quả này" : "Tạo thỏa thuận từ kết quả này"}
        </button>
        <button type="button" class="btn btn-outline" data-action="send-sim-to-chat" data-id="${S.chatId}">
          Gửi tóm tắt vào trò chuyện
        </button>
      </div>
      <span class="fsmall muted">Đồng thuận ${result?.agreed?.length ?? 0}/${items.length} · Cần bàn ${result?.differences?.length ?? 0}/${items.length}${!simState.can_redo && simState.count >= 3 ? " · Đã hết 3 lượt mô phỏng" : ""}</span>
    </div>
  </section>`;
}

function printAgreement(agreement: AgreementState, meName: string) {
  const existing = document.getElementById("agreement-print-view");
  if (existing) existing.remove();

  const printDiv = document.createElement("div");
  printDiv.id = "agreement-print-view";

  const clausesHtml = agreement.clauses
    .map(
      (c: AgreementClause, i: number) => `
    <div style="margin-bottom:14px;page-break-inside:avoid">
      <div style="font-weight:bold;font-size:14px;margin-bottom:4px">${i + 1}. [${esc(c.topic)}] ${esc(c.clause)}</div>
      <div style="font-size:13px;color:#333;line-height:1.6;padding-left:16px">${esc(c.detail)}</div>
    </div>
  `,
    )
    .join("");

  const today = new Date().toLocaleDateString("vi-VN");
  const aSig = agreement.my_signature ? "✓ Đã ký điện tử" : "Chưa ký";
  const bSig = agreement.other_signature ? "✓ Đã ký điện tử" : "Chưa ký";

  printDiv.innerHTML = `
    <style>
      @media screen {
        #agreement-print-view { display: none; }
      }
      @media print {
        body > *:not(#agreement-print-view) { display: none !important; }
        #agreement-print-view {
          display: block !important;
          position: absolute;
          left: 0;
          top: 0;
          width: 100%;
          padding: 20mm 15mm;
          font-family: 'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
          color: #111;
          background: #fff;
        }
      }
    </style>
    <div style="text-align:center;margin-bottom:24px">
      <div style="font-weight:bold;font-size:14px;letter-spacing:1px">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
      <div style="font-size:13px;font-weight:600;margin-top:2px">Độc lập – Tự do – Hạnh phúc</div>
      <div style="margin:4px auto 14px;width:120px;border-bottom:1px solid #333"></div>
      <h2 style="margin:0 0 6px;font-size:18px;text-transform:uppercase">THỎA THUẬN SINH HOẠT CHUNG</h2>
      <div style="font-size:12px;color:#555">Phiên bản ${agreement.version} · Lập ngày ${today}</div>
    </div>

    <div style="margin-bottom:20px;font-size:13px;line-height:1.6">
      <p style="margin:0 0 6px">Hôm nay, ngày ${today}, tại Hà Nội, chúng tôi gồm có:</p>
      <div style="padding-left:12px">
        <div><b>Bên A:</b> ${esc(meName)}</div>
        <div><b>Bên B:</b> ${esc(agreement.other_name)}</div>
      </div>
      <p style="margin:8px 0 0">Hai bên cùng tự nguyện thống nhất các điều khoản sinh hoạt chung dưới đây:</p>
    </div>

    <div style="margin-bottom:30px">
      ${clausesHtml}
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:40px;page-break-inside:avoid;text-align:center">
      <div>
        <div style="font-weight:bold;margin-bottom:50px">ĐẠI DIỆN BÊN A</div>
        <div style="font-size:13px;color:#333">${esc(meName)}</div>
        <div style="font-size:12px;color:#059669;font-weight:bold;margin-top:4px">${aSig}</div>
      </div>
      <div>
        <div style="font-weight:bold;margin-bottom:50px">ĐẠI DIỆN BÊN B</div>
        <div style="font-size:13px;color:#333">${esc(agreement.other_name)}</div>
        <div style="font-size:12px;color:#059669;font-weight:bold;margin-top:4px">${bSig}</div>
      </div>
    </div>

    <div style="margin-top:40px;border-top:1px dashed #cbd5e1;padding-top:12px;text-align:center;font-size:12px;color:#64748b;font-style:italic">
      Thỏa thuận sinh hoạt tự nguyện, không thay thế hợp đồng thuê nhà.
    </div>
  `;

  document.body.appendChild(printDiv);
  window.print();
}

function agreementPanel(other: string) {
  const ag = S.agreement;

  if (!ag || !ag.doc) {
    return `<section class="panel agreement-card" style="margin-top:16px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div>
          <div class="eyebrow">QUY ƯỚC RÕ RÀNG TRƯỚC KHI Ở CHUNG</div>
          <h3 style="margin:4px 0 2px;font-size:18px;font-family:var(--font-display)">Thỏa thuận sống chung</h3>
          <p class="muted fsmall" style="margin:0">Ghi rõ các nguyên tắc thực tế: chia điện nước, hạn đóng tiền, lịch dọn dẹp, giờ yên tĩnh, khách qua đêm.</p>
        </div>
        <div>
          <button class="btn btn-primary btn-sm" data-action="generate-agreement" data-id="${S.chatId}" ${S.agreementGenerating ? "disabled" : ""}>
            ${S.agreementGenerating ? "Đang soạn thảo..." : "Soạn thỏa thuận sống chung"}
          </button>
        </div>
      </div>
    </section>`;
  }

  const doc = ag.doc;
  const clauses = ag.clauses || [];

  const clausesHtml = clauses
    .map((c: AgreementClause, idx: number) => {
      const isEditing = S.agreementEditingIdx === idx;
      if (isEditing) {
        return `<div class="panel" style="margin-bottom:12px;background:var(--surface-soft);border:1.5px solid var(--forest);border-radius:12px;padding:16px">
          <div style="font-weight:700;color:var(--forest);margin-bottom:10px;font-size:14px">Chỉnh sửa điều khoản #${idx + 1}</div>
          <div style="margin-bottom:8px">
            <label class="fsmall muted" style="display:block;margin-bottom:3px">Chủ đề:</label>
            <input type="text" id="edit-clause-topic" value="${esc(c.topic)}" maxlength="50">
          </div>
          <div style="margin-bottom:8px">
            <label class="fsmall muted" style="display:block;margin-bottom:3px">Tiêu đề điều khoản (≤ 160 ký tự):</label>
            <input type="text" id="edit-clause-clause" value="${esc(c.clause)}" maxlength="160">
          </div>
          <div style="margin-bottom:12px">
            <label class="fsmall muted" style="display:block;margin-bottom:3px">Chi tiết cụ thể và đo lường được (≤ 200 ký tự):</label>
            <textarea id="edit-clause-detail" maxlength="200" rows="3">${esc(c.detail)}</textarea>
          </div>
          <div style="display:flex;gap:8px">
            <button class="btn btn-primary btn-sm" data-action="save-clause" data-idx="${idx}">Lưu thay đổi</button>
            <button class="btn btn-outline btn-sm" data-action="cancel-edit-clause">Hủy</button>
          </div>
        </div>`;
      }

      let sourceBadge = `<span class="chip chip-rule">Mẫu</span>`;
      if (c.source === "model") {
        sourceBadge = `<span class="chip chip-ai">Đề xuất</span>`;
      } else if (c.source === "user") {
        sourceBadge = `<span class="chip tag-warning">Bạn sửa</span>`;
      }

      return `<div class="panel" style="margin-bottom:12px;background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:8px">
            <span class="chip" style="font-weight:700">${esc(c.topic)}</span>
            ${sourceBadge}
          </div>
          <div style="display:flex;gap:6px">
            <button class="btn btn-outline btn-sm" data-action="edit-clause" data-idx="${idx}">Sửa</button>
            <button class="btn btn-outline btn-sm" data-action="delete-clause" data-idx="${idx}" style="color:var(--danger)">Xóa</button>
          </div>
        </div>
        <div style="font-weight:700;font-size:15px;color:var(--text);margin-bottom:4px">${idx + 1}. ${esc(c.clause)}</div>
        <div class="fsmall muted" style="line-height:1.6">${esc(c.detail)}</div>
      </div>`;
    })
    .join("");

  const addFormHtml = S.agreementAdding
    ? `<div class="panel" style="margin-bottom:14px;background:var(--surface-2);border:1.5px dashed var(--brand);border-radius:14px;padding:16px">
        <div style="font-weight:700;color:var(--brand-strong);margin-bottom:10px;font-size:14px">Thêm điều khoản mới</div>
        <div style="margin-bottom:8px">
          <label class="fsmall muted" style="display:block;margin-bottom:3px">Chủ đề:</label>
          <input type="text" id="add-clause-topic" placeholder="Ví dụ: Giờ tiếp khách, Thú cưng..." maxlength="50" style="width:100%;font-size:13px;padding:6px 10px;border:1px solid var(--border);border-radius:6px">
        </div>
        <div style="margin-bottom:8px">
          <label class="fsmall muted" style="display:block;margin-bottom:3px">Tiêu đề điều khoản (≤ 160 ký tự):</label>
          <input type="text" id="add-clause-clause" placeholder="Tóm tắt ngắn gọn quy ước..." maxlength="160" style="width:100%;font-size:13px;padding:6px 10px;border:1px solid var(--border);border-radius:6px">
        </div>
        <div style="margin-bottom:12px">
          <label class="fsmall muted" style="display:block;margin-bottom:3px">Chi tiết cụ thể và đo lường được (≤ 200 ký tự):</label>
          <textarea id="add-clause-detail" placeholder="Mô tả cụ thể giờ giấc, tần suất, chi phí..." maxlength="200" rows="3" style="width:100%;font-size:13px;padding:6px 10px;border:1px solid var(--border);border-radius:6px"></textarea>
        </div>
        <div style="display:flex;gap:8px">
          <button class="btn btn-primary btn-sm" data-action="save-new-clause">Thêm điều khoản</button>
          <button class="btn btn-outline btn-sm" data-action="cancel-add-clause">Hủy</button>
        </div>
      </div>`
    : "";

  return `<section class="panel agreement-card agreement-document" style="margin-top:20px">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap">
      <div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="chip" style="background:var(--brand-surface);color:var(--brand);font-weight:700">Phiên bản ${doc.version}</span>
          ${ag.is_effective ? `<span class="chip accepted" style="font-weight:700">✓ Đã có hiệu lực – Phiên bản ${doc.version}</span>` : ""}
        </div>
        <h3 style="margin:6px 0 2px;font-size:18px;font-family:var(--font-display)">Thỏa thuận sống chung</h3>
        <p class="muted fsmall" style="margin:0">
          Chữ ký: <b>Bạn:</b> ${ag.my_signature ? "Đã ký" : "Chưa ký"} · <b>${esc(ag.other_name)}:</b> ${ag.other_signature ? "Đã ký" : "Chưa ký"}
        </p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${!ag.my_signature ? `<button class="btn btn-primary btn-sm" data-action="sign-agreement" data-version="${doc.version}" ${S.agreementSigning ? "disabled" : ""}>${S.agreementSigning ? "Đang ký..." : "Ký thỏa thuận"}</button>` : ""}
        <button class="btn btn-outline btn-sm" data-action="print-agreement">In / Lưu PDF</button>
        ${!S.agreementAdding ? `<button class="btn btn-outline btn-sm" data-action="add-clause-form">+ Thêm điều khoản</button>` : ""}
        <button class="btn btn-ghost btn-sm" data-action="generate-agreement" data-id="${S.chatId}" title="Soạn thảo lại từ đầu">Soạn lại</button>
      </div>
    </div>

    ${clausesHtml}
    ${addFormHtml}

    <div class="fsmall muted" style="margin-top:12px;line-height:1.5;display:flex;align-items:flex-start;gap:7px">
      ${svg(svgPaths.info, 15)} <i>Lưu ý: Khi chỉnh sửa hoặc thêm bớt điều khoản, phiên bản thỏa thuận sẽ tăng lên và cả hai bạn sẽ cần ký lại.</i>
    </div>
    <div class="side-note" style="margin-top:12px;font-style:italic">
      Thỏa thuận sinh hoạt tự nguyện, không thay thế hợp đồng thuê nhà.
    </div>
  </section>`;
}

function chatReadinessStrip(chat: ApiResponses["/messages"]) {
  const ls = chat.lifestyle;
  const discussTopics = ls?.discuss?.length
    ? scenarios.filter(({ id }) => ls.discuss.includes(id)).map((s) => s.topic)
    : [];
  const simState = S.simulation;
  const sim = simState?.simulation;
  const simStatus = !sim
    ? `<span class="chip">Chưa thực hiện (~3 phút)</span><button type="button" class="btn btn-outline btn-sm" data-action="scroll-to-sim">Bắt đầu ↓</button>`
    : sim.status === "open"
      ? `<span class="chip pending">${simState?.my_answer ? "Đang chờ phản hồi" : "Chờ bạn trả lời"}</span><button type="button" class="btn btn-outline btn-sm" data-action="scroll-to-sim">Mở ngay ↓</button>`
      : `<span class="chip accepted">✓ Đã xong (${sim.result?.agreed?.length ?? 0}/${sim.items?.length || 3} đồng thuận)</span><button type="button" class="btn btn-outline btn-sm" data-action="scroll-to-sim">Xem kết quả ↓</button>`;
  const lifestyleStatus = ls?.compared
    ? `<span>✓ Hợp <b>${ls.aligned}/${ls.compared}</b>${discussTopics.length ? ` · Cần bàn: <b>${esc(discussTopics.slice(0, 3).join(", "))}</b>` : " · Khớp tốt"}</span>`
    : `<span class="muted">Chưa có câu chung</span><a href="/profile" data-page="profile" style="font-weight:600;color:var(--brand)">Cập nhật →</a>`;
  return `<div class="chat-readiness-strip">
    <div class="chat-readiness-item"><strong>Tình huống ở chung:</strong>${lifestyleStatus}</div>
    <div class="chat-readiness-item"><strong>Thử sống chung trước:</strong>${simStatus}</div>
  </div>`;
}

function chatPage() {
  const chat = S.chat;
  const inv = S.invites?.invites.find((x) => x.id === S.chatId);
  const other = inv
    ? inv.from_id === S.me.user.id
      ? inv.to_name
      : inv.from_name
    : "Người cùng phòng";
  const header = contextBackBar("Tin nhắn", "Cuộc trò chuyện", "inbox") + hdr(
    "TRÒ CHUYỆN",
    "Trao đổi trước khi ở chung",
    "Hai bên cần chủ động xác minh và trao đổi rõ ràng trước khi đặt cọc.",
    button("go-inbox", "← Quay lại lời mời", "btn btn-outline"),
  );
  if (!chat) return header + dataEmpty(svg(svgPaths.loader, 24), "Đang tải", "Vui lòng chờ.");
  const peerId =
    inv && (inv.from_id === S.me.user.id ? inv.to_id : inv.from_id);
  const messages = chat.messages
    .map((m) => {
      const time = new Date(m.created * 1000).toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const isMine = m.sender_id === S.me.user.id;
      const reasons = m.risk?.reasons?.join(", ") || "";
      const warningCard = (!isMine && m.risk && (m.risk.level === "medium" || m.risk.level === "high"))
        ? `<div class="chat-safety-card" style="margin:10px 0 14px">
            <div style="display:flex;align-items:center;gap:10px">
              <span style="color:var(--warning)">${svg(svgPaths.alert, 20)}</span>
              <div><strong>Lưu ý an toàn:</strong> ${esc(reasons)}. Đừng chuyển tiền trước khi xem phòng và gặp trực tiếp.</div>
            </div>
            ${peerId ? button("report-user", "Báo cáo", "btn btn-outline btn-sm", `data-id="${peerId}"`) : ""}
          </div>`
        : "";
      return `<div class="chat-bubble ${isMine ? "mine" : ""}">${esc(m.body)}<small>${time}</small></div>${warningCard}`;
    })
    .join("");
  const draft = S.chatDrafts.get(S.chatId) ?? "";
  const sending = S.sendingChats.has(S.chatId);
  const quickBar = chat.can_message
    ? `<div class="chat-quick-bar">
        ${[
          ["Hỏi điện nước và cọc", "Chào bạn, cho mình hỏi tổng tiền điện, nước, dịch vụ và tiền cọc phòng mỗi tháng tầm bao nhiêu ạ?"],
          ["Hỏi giờ ngủ và khách", "Bạn thường ngủ tầm mấy giờ và có hay đón bạn bè qua phòng cuối tuần không?"],
          ["Hẹn qua xem phòng", "Chiều mai hoặc cuối tuần này bạn có tiện để mình qua xem phòng và trao đổi trực tiếp không?"],
          ["Hỏi hợp đồng", "Hợp đồng phòng hiện đứng tên ai và nếu cần chuyển đi thì báo trước bao lâu ạ?"],
        ]
          .map(
            ([label, text]) =>
              `<button type="button" class="chat-quick-pill" data-action="chat-quick-pill" data-text="${esc(text)}">${esc(label)}</button>`,
          )
          .join("")}
      </div>`
    : "";
  const form = chat.can_message
    ? `${quickBar}<form id="chat-form" class="chat-form"><input name="body" aria-label="Tin nhắn" required maxlength="1500" autocomplete="off" placeholder="Viết tin nhắn..." value="${esc(draft)}" ${sending ? "readonly" : ""}><button type="submit" class="btn btn-primary" ${sending ? "disabled" : ""}>Gửi →</button></form>`
    : `<p class="alert">Hiện không thể gửi tin nhắn trong cuộc trò chuyện này.</p>`;
  const newHouse = chat.can_message
    ? `<div style="margin-top:16px">${button("new-house", `${svg(svgPaths.home, 16)} Đã thống nhất ở chung · Tạo Góc sống chung`, "btn btn-outline", `data-id="${S.chatId}"`)}</div>`
    : "";
  return `${header}<div class="chat-shell" style="margin-top:20px">
    <div class="chat-heading">${avatar(other, "purple")}<div><b>${esc(other)}</b><div class="fsmall muted">Đã đồng ý kết nối</div></div>
    ${
      peerId
        ? `<div class="connection-actions chat-safety">
      ${button("report-user", "Báo cáo", "btn btn-outline btn-sm", `data-id="${peerId}"`)}
      ${chat.can_message ? button("block-user", "Chặn", "btn btn-outline btn-sm", `data-id="${peerId}"`) : ""}
    </div>`
        : ""
    }</div>
    ${chat.can_message ? chatReadinessStrip(chat) : ""}
    <div class="chat-area" id="chat-area">${messages || `<div class="empty" style="border:0;background:transparent">Hãy gửi lời chào và trao đổi về ngân sách, giờ giấc, vệ sinh, cọc và hợp đồng.</div>`}</div>
    ${
      chat.can_message && !messages
        ? `<div class="connection-actions chat-starters"><span class="muted fsmall">Gợi ý mở lời</span>${conversationStarters
            .map((item, index) =>
              button(
                "chat-starter",
                item.label,
                "btn btn-outline btn-sm",
                `data-id="${index}"`,
              ),
            )
            .join("")}</div>`
        : ""
    }
    ${chat.can_message && S.chatId && !messages ? `<div class="chat-assistance">${button("open-ai", "Gợi ý lời mở đầu", "btn btn-outline btn-sm", `data-status="starter" data-id="${S.chatId}"`)}</div>` : ""}
    ${chat.can_message ? button("assistant-compose-message", "Nhờ trợ lý soạn tin", "btn btn-outline btn-sm", `data-id="${esc(S.chatId)}"`) : ""}
    ${form}</div>
    ${chat.can_message && S.chatId ? `<section class="panel viewing-prep"><div><h3>Chuẩn bị đi xem phòng</h3>
    <p class="muted fsmall">Lấy danh sách câu hỏi về chi phí, đặt cọc và thói quen để trao đổi khi gặp.</p></div>
    ${button("open-ai", S.viewingQuestions.has(S.chatId) ? "Xem lại câu hỏi" : "Gợi ý câu hỏi xem phòng", "btn btn-outline btn-sm", `data-status="questions" data-id="${S.chatId}"`)}</section>` : ""}
    ${chat.can_message && S.chatId ? `<div id="simulation-panel">${simulationPanel(other)}</div>` : ""}${chat.can_message && S.chatId ? agreementPanel(other) : ""}${meetingPanel(chat)}${newHouse}`;
}
function housePage() {
  let hs = S.houses || [];
  const inv = S.directInvite;
  const inviteUrl = inv ? new URL(inv.url, location.origin).href : "";
  return `${hdr("NHÀ CHUNG", "Nhà chung của bạn", "Chia hóa đơn, thống nhất nguyên tắc sinh hoạt và check-in định kỳ để sống cùng nhau nhẹ nhàng hơn.", "", "house", "Thỏa thuận và chia chi phí")}
    <section class="panel" style="margin-top:16px">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap">
        <div>
          <h3 style="margin:0 0 4px;font-size:17px;font-family:var(--font-display)">Đang ở ghép sẵn ngoài đời?</h3>
          <p class="fsmall muted" style="margin:0">Tạo ngay 1 đường dẫn mời gửi cho bạn cùng phòng hiện tại để vào dùng chung bảng chia tiền, thỏa thuận và Check-in hòa giải trong 1 phút.</p>
        </div>
      </div>
      <form id="direct-invite-form" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px;align-items:center">
        <input name="room_name" maxlength="80" placeholder="Đặt tên phòng (ví dụ: Phòng 302 Mỗ Lao)..." style="flex:1;min-width:210px">
        <button type="submit" class="btn btn-primary btn-sm">Tạo link mời bạn cùng phòng</button>
      </form>
      ${inv ? `<div class="mediation-panel" style="margin-top:12px">
        <div class="fsmall" style="font-weight:700;color:var(--forest);margin-bottom:6px">Gửi link này cho bạn cùng phòng của bạn (hiệu lực 7 ngày):</div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <input readonly value="${esc(inviteUrl)}" style="flex:1;min-width:220px;font-size:13px">
          ${button("copy-direct-invite", "Sao chép link", "btn btn-primary btn-sm")}
        </div>
      </div>` : ""}
    </section>
    <div class="sectionline"><h2>Không gian của bạn</h2></div>${hs.length ? `<div class="card-grid">${hs.map((h) => `<div class="panel"><div style="margin-bottom:12px;color:var(--brand)">${svg(svgPaths.home, 32)}</div><h3>${esc(h.name)}</h3><p class="muted fsmall">${esc(h.from_name)} và ${esc(h.to_name)}</p><p class="muted fsmall">Tạo ngày ${date(h.created)}</p>${button("view-house", "Mở Nhà chung →", "btn btn-primary", `data-id="${h.id}"`)}</div>`).join("")}</div>` : visualEmpty({
      image: "/static/media/closing-space.webp",
      badge: "Sống chung nhẹ nhàng hơn",
      title: "Chưa có Nhà chung nào",
      desc: "Tạo không gian sau khi kết nối hai chiều hoặc dùng ngay ô tạo link mời phía trên để đưa bạn cùng phòng hiện tại vào dùng chung.",
      pills: ["Chia hóa đơn 50/50", "Thỏa thuận ký và xuất PDF", "Check-in hòa giải định kỳ"],
      actions: button("go-inbox", "Xem kết nối"),
    })}`;
}
function fmtDate(iso: string | null | undefined, full = false): string {
  if (!iso) return "";
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  const [y, m, d] = parts;
  return full ? `${d}/${m}/${y}` : `${d}/${m}`;
}

const CHECKIN_ISSUE_LIST = [
  { id: "ac_electric", label: "Điều hòa và tiền điện" },
  { id: "sleep_noise", label: "Giờ ngủ, đèn và tiếng ồn" },
  { id: "cleaning", label: "Dọn dẹp khu vực chung" },
  { id: "guests_partner", label: "Bạn bè / người yêu ghé phòng" },
  { id: "shared_money", label: "Chia tiền và đồ dùng chung" },
  { id: "schedule_change", label: "Đổi lịch học / ca làm" },
  { id: "pets_belongings", label: "Thú cưng / đồ cá nhân" },
  { id: "moving_out", label: "Dự định dọn đi / tìm người thay" },
] as const;

const CHECKIN_KIND_LABELS: Record<string, string> = {
  day7: "Check-in ngày 7",
  day30: "Check-in ngày 30",
  change: "Cập nhật khi có thay đổi",
};

function checkinSectionHtml(checkins: HouseholdCheckinDto[], otherName: string) {
  const listHtml = checkins.length
    ? checkins
        .map((ck) => {
          const title = CHECKIN_KIND_LABELS[ck.kind] || "Check-in";
          if (ck.status === "resolved") {
            return `<div class="checkin-box">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                <strong>${esc(title)}${ck.trigger_note ? ` · ${esc(ck.trigger_note)}` : ""}</strong>
                <span class="chip accepted">Đã tổng hợp</span>
              </div>
              <div class="mediation-panel">
                <p style="margin:0;font-size:13.5px;line-height:1.6;color:var(--text)">${esc(ck.summary || "")}</p>
                ${ck.proposals?.length
                  ? ck.proposals
                      .map(
                        (pr) => `<div class="proposal-item">
                          <div style="flex:1;min-width:200px">
                            <strong style="font-size:13.5px;color:var(--forest)">${esc(pr.topic)}</strong>
                            <div style="font-size:13px;margin-top:3px">${esc(pr.clause)}</div>
                            <div class="fsmall muted" style="margin-top:2px">${esc(pr.detail)}</div>
                          </div>
                          <button type="button" class="btn btn-outline btn-sm" data-action="apply-checkin-clause" data-id="${esc(ck.id)}" data-topic="${esc(pr.topic)}" data-clause="${esc(pr.clause)}">+ Lưu vào thỏa thuận</button>
                        </div>`,
                      )
                      .join("")
                  : ""}
              </div>
            </div>`;
          }
          const myAns = ck.my_answer;
          return `<div class="checkin-box">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">
              <strong>${esc(title)}${ck.trigger_note ? ` · ${esc(ck.trigger_note)}` : ""}</strong>
              <span class="chip pending">${myAns ? `Đã gửi · Đang chờ ${esc(otherName)}` : ck.other_answered ? `${esc(otherName)} đã trả lời · Tới lượt bạn` : "Đang mở"}</span>
            </div>
            <p class="fsmall muted" style="margin:0 0 12px">Mỗi người trả lời riêng tư. Khi cả hai xong, góc sống chung sẽ gom lại bằng giọng trung lập, nhẹ nhàng để hai bạn dễ chỉnh thỏa thuận.</p>
            <form class="checkin-answer-form" id="checkin-answer-${esc(ck.id)}" data-checkin-id="${esc(ck.id)}">
              <div class="field">
                <span>Mức độ thoải mái gần đây của bạn</span>
                <div class="mood-row">
                  ${[
                    [5, "Rất thoải mái"],
                    [4, "Khá ổn"],
                    [3, "Bình thường"],
                    [2, "Hơi vướng"],
                    [1, "Cần chỉnh ngay"],
                  ]
                    .map(
                      ([val, lbl]) =>
                        `<label class="mood-pill"><input type="radio" name="mood" value="${val}" ${(myAns?.mood ?? 4) === val ? "checked" : ""} required><span>${lbl}</span></label>`,
                    )
                    .join("")}
                </div>
              </div>
              <div class="field">
                <span>Điểm nào bạn muốn hai người tinh chỉnh nhẹ? (chọn nhiều)</span>
                <div class="check-pill-grid">
                  ${CHECKIN_ISSUE_LIST.map(
                    (it) =>
                      `<label class="check-pill"><input type="checkbox" name="issues" value="${it.id}" ${myAns?.issues?.includes(it.id) ? "checked" : ""}><span>${esc(it.label)}</span></label>`,
                  ).join("")}
                </div>
              </div>
              <div class="field">
                <span>Chia sẻ thêm (riêng tư, tùy chọn)</span>
                <textarea name="note" rows="2" maxlength="400" placeholder="Ví dụ: Tuần này mình đổi sang ca làm tối nên hay về lúc 22h30...">${esc(myAns?.note || "")}</textarea>
              </div>
              <button type="submit" class="btn btn-primary btn-sm" ${S.checkinSubmitting ? "disabled" : ""}>${myAns ? "Cập nhật câu trả lời" : "Gửi check-in riêng tư"}</button>
            </form>
          </div>`;
        })
        .join("")
    : `<div class="panel"><p class="fsmall muted" style="margin:0">Chưa có phiên check-in nào. Bạn có thể mở Check-in ngày 7, ngày 30 hoặc khi có thay đổi lịch sinh hoạt để hai bên điều chỉnh thỏa thuận êm đẹp.</p></div>`;

  return `<div class="sectionline">
      <h2>Check-in sống chung và cập nhật thỏa thuận</h2>
      <div class="connection-actions">
        ${button("start-checkin", "Mở Check-in ngày 7", "btn btn-outline btn-sm", 'data-status="day7"')}
        ${button("start-checkin", "Mở Check-in ngày 30", "btn btn-outline btn-sm", 'data-status="day30"')}
        ${button("start-checkin", "Có thay đổi mới", "btn btn-primary btn-sm", 'data-status="change"')}
      </div>
    </div>
    ${listHtml}`;
}

function contractScanPage() {
  const res = S.contractResult;
  const levelLabel =
    res?.overall_level === "warning"
      ? '<span class="chip declined">Có điều khoản cần hỏi kỹ</span>'
      : res?.overall_level === "caution"
        ? '<span class="chip pending">Nên làm rõ thêm vài mục</span>'
        : res
          ? '<span class="chip accepted">Các điều khoản chính khá ổn</span>'
          : "";
  return `${contextBackBar("Tìm trọ", "Soi hợp đồng", "listings")}${hdr("SOI HỢP ĐỒNG THUÊ TRỌ", "Kiểm tra nhanh điều khoản trước khi đặt cọc", "Dán đoạn hợp đồng, tin nhắn báo giá phòng hoặc tải ảnh chụp hợp đồng để phát hiện bẫy cọc, giá điện cao và phí ẩn.",
      '<a class="btn btn-outline" href="/?tin=all" data-page="listings">← Về Tìm trọ</a>')}
    <section class="panel listing-detail-panel">
      <form id="contract-scan-form">
        <label class="field">
          <span>Dán nội dung hợp đồng hoặc tin nhắn báo giá của chủ nhà</span>
          <textarea name="text" rows="5" maxlength="4000" placeholder="Ví dụ: Phòng 3tr5/tháng, cọc 2 tháng, điện 4.500đ/số, nước 120k/người, dịch vụ 200k. Báo trước 60 ngày nếu nghỉ, nghỉ sớm mất toàn bộ cọc...">${esc(S.contractText)}</textarea>
        </label>
        <div class="photo-upload-box" style="margin-top:0">
          <strong style="font-size:13px;color:var(--forest)">Hoặc tải ảnh chụp trang hợp đồng / bảng phí</strong>
          <div class="photo-upload-actions">
            <input type="file" id="contract-photo-input" accept="image/jpeg,image/png,image/webp" style="max-width:260px;font-size:13px">
            <button type="button" class="btn btn-outline btn-sm" data-action="contract-scan-photo" ${S.contractLoading ? "disabled" : ""}>${S.contractLoading ? "Đang đọc ảnh..." : "Quét từ ảnh chụp"}</button>
          </div>
        </div>
        <div class="setup-controls" style="margin-top:10px">
          <span class="fsmall muted">Tự động ẩn SĐT và CCCD. Chỉ mang tính tham khảo thực tế.</span>
          <button type="submit" class="btn btn-primary" ${S.contractLoading ? "disabled" : ""}>${S.contractLoading ? "Đang kiểm tra..." : "Kiểm tra điều khoản"}</button>
        </div>
      </form>
    </section>
    ${res ? `<section class="panel listing-detail-panel" style="margin-top:18px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <h2 style="margin:0">Kết quả rà soát</h2>
        ${levelLabel}
      </div>
      <p style="margin:10px 0 0;line-height:1.6">${esc(res.summary)}</p>
      <div class="contract-flag-list">
        ${res.flags
          .map(
            (fl) => `<article class="contract-flag-card is-${fl.level}">
              <h4>${esc(fl.title)}</h4>
              <p>${esc(fl.detail)}</p>
              ${fl.ask ? `<div class="contract-flag-ask"><b>Nên hỏi chủ nhà:</b> “${esc(fl.ask)}”</div>` : ""}
            </article>`,
          )
          .join("")}
      </div>
      ${res.questions.length ? `<div class="room-cost-card" style="margin-top:16px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px">
          <strong style="color:var(--forest)">Câu hỏi nên chốt trước khi ký</strong>
          ${button("copy-contract-questions", "Sao chép danh sách", "btn btn-outline btn-sm")}
        </div>
        <ol style="margin:0;padding-left:18px;font-size:13.5px;line-height:1.6">${res.questions.map((q) => `<li>${esc(q)}</li>`).join("")}</ol>
      </div>` : ""}
    </section>` : ""}`;
}

function houseDetailPage() {
  let o = S.house;
  if (!o) return dataEmpty(svg(svgPaths.loader, 24), "Đang tải", "Vui lòng chờ.");
  let h = o.house,
    other = o.other_id === h.from_id ? h.from_name : h.to_name,
    m = o.move_in;
  const moveInCard = `<div class="panel" style="margin-top:20px;margin-bottom:20px"><div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px"><div><div class="eyebrow" style="margin-bottom:4px">XÁC NHẬN CHUYỂN VÀO</div><h3 style="margin:0;font-size:16px">Hai bạn đã chuyển vào chưa?</h3></div><span class="chip ${m?.confirmed ? "accepted" : "pending"}">${m?.confirmed ? "Đã chuyển vào" : "Chưa hoàn tất"}</span></div>${m?.confirmed ? `<div style="margin-top:12px;font-size:14px;color:#138565;font-weight:600">Đã chuyển vào ngày ${fmtDate(m.date, true)} · Check-in ngày 7: ${fmtDate(m.checkin7)} · Check-in ngày 30: ${fmtDate(m.checkin30)}</div><div style="display:flex;gap:12px;margin-top:10px;flex-wrap:wrap;font-size:13px" class="muted"><span>Bạn: đã xác nhận ${fmtDate(m.mine)}</span><span>${esc(other)}: đã xác nhận ${fmtDate(m.other)}</span></div><div style="margin-top:14px">${button("cancel-move-in", "Hủy xác nhận", "btn btn-outline btn-sm")}</div>` : `<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><span class="chip ${m?.mine ? "accepted" : "pending"}">Bạn: ${m?.mine ? "đã xác nhận " + fmtDate(m.mine) : "chưa xác nhận"}</span><span class="chip ${m?.other ? "accepted" : "pending"}">${esc(other)}: ${m?.other ? "đã xác nhận " + fmtDate(m.other) : "chưa xác nhận"}</span></div><form id="move-in-form" style="margin-top:14px;display:flex;align-items:flex-end;flex-wrap:wrap;gap:10px"><label class="field" style="margin:0;flex:1;min-width:180px"><span style="font-size:12px;color:var(--muted)">Ngày bạn chuyển vào</span><input type="date" name="move_in_date" value="${m?.mine || ""}" required style="padding:6px 10px;font-size:13px"></label><div style="display:flex;gap:8px;align-items:flex-end"><button class="btn btn-primary btn-sm" type="submit">${m?.mine ? "Cập nhật ngày" : "Xác nhận đã chuyển vào"}</button>${m?.mine ? button("cancel-move-in", "Hủy", "btn btn-outline btn-sm") : ""}</div></form>`}</div>`;
  return `${contextBackBar("Nhà chung", "Không gian sống chung", "house")}${hdr("GÓC SỐNG CHUNG", esc(h.name), `Bạn và ${esc(other)} · Bắt đầu ${date(h.created)}`, button("go-house", "← Danh sách nhà", "btn btn-outline"))}<div class="kpi-grid house-kpi-grid"><div class="stat-card"><div class="stat-ico">${svg(svgPaths.wallet, 20)}</div><div><strong>${fmt(o.total)}</strong><small>Tổng chi phí (đ)</small></div></div><div class="stat-card"><div class="stat-ico">${svg(svgPaths.scale, 20)}</div><div><strong>${fmt(Math.round(o.total / 2))}</strong><small>Phần mỗi người (đ)</small></div></div><div class="stat-card"><div class="stat-ico">${svg(svgPaths.swap, 20)}</div><div><strong style="font-size:19px;color:${o.balance >= 0 ? "#138565" : "#ac6555"}">${fmt(Math.abs(o.balance))}</strong><small>${o.balance >= 0 ? "Người kia cần hoàn bạn" : "Bạn cần hoàn người kia"} (đ)</small></div></div></div>${moveInCard}${checkinSectionHtml(o.checkins || [], other)}<div class="sectionline"><h2>Hóa đơn chung</h2>${button("add-expense", `${svg(svgPaths.plus, 14)} Thêm hóa đơn`, "btn btn-primary")}</div><div class="panel">${o.expenses.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Khoản chi</th><th>Người đã thanh toán</th><th>Ngày</th><th>Số tiền</th><th></th></tr></thead><tbody>${o.expenses.map((e) => `<tr><td>${esc(e.title)}</td><td>${e.payer_id === S.me.user.id ? "Bạn" : esc(other)}</td><td>${date(e.created)}</td><td>${money(e.amount)}</td><td>${e.author_id === S.me.user.id ? button("delete-expense", "Xóa", "btn btn-outline btn-sm", `data-id="${e.id}"`) : ""}</td></tr>`).join("")}</tbody></table></div>` : dataEmpty(svg(svgPaths.wallet, 24), "Chưa có hóa đơn", "Tạo khoản chi đầu tiên để chia đều tiền thuê, điện nước và internet.", button("add-expense", `${svg(svgPaths.plus, 14)} Thêm hóa đơn`))}</div><div class="sectionline"><h2>Thỏa thuận sinh hoạt</h2>${button("add-agreement", `${svg(svgPaths.plus, 14)} Thêm thỏa thuận`, "btn btn-outline")}</div><div class="panel">${o.agreements.length ? o.agreements.map((a) => `<div class="list-row"><div><b>✓ ${esc(a.title)}</b><div class="fsmall muted">Đề xuất ngày ${date(a.created)}</div></div></div>`).join("") : dataEmpty(svg(svgPaths.checkCircle, 24), "Chưa có thỏa thuận", "Ví dụ: Thanh toán trước ngày 05, yên tĩnh sau 23h hoặc phân công vệ sinh.", button("add-agreement", "Thêm thỏa thuận"))}</div><div style="margin-top:17px">${agreementPanel(other)}</div><div style="margin-top:17px">${button("archive-house", "Kết thúc ở ghép / Đóng không gian này", "btn btn-danger btn-sm")}</div>`;
}
function referralPage() {
  let r = S.referrals;
  return `${contextBackBar("Tổng quan", "Giới thiệu bạn bè", "home")}${hdr("CHƯƠNG TRÌNH GIỚI THIỆU", "Bạn bè cùng tìm, lợi ích cùng chia", "Mời bạn bè tìm người ở ghép. Bạn có thể giữ hoặc tặng Room Credit nhận được.")}<div class="form-layout" style="margin-top:22px"><div class="panel"><div class="eyebrow">MÃ GIỚI THIỆU CỦA BẠN</div><h2>Chia sẻ với bạn bè</h2><p class="muted fsmall">Người được giới thiệu nhập mã khi đăng ký. Quản trị viên sẽ xét duyệt thưởng sau khi người mới hoàn tất hồ sơ hợp lệ.</p><div class="codebox">${esc(r?.code || "...")}</div><div style="display:flex;gap:8px;margin-top:13px">${button("copy-ref", `${svg(svgPaths.copy, 14)} Sao chép mã`, "btn btn-primary btn-sm")}${button("copy-link", `${svg(svgPaths.share, 14)} Sao chép đường dẫn`, "btn btn-outline btn-sm")}</div><div class="sectionline"><h2>Số dư Room Credit</h2></div><div class="amount plus" style="font-size:38px">${money(r?.credits || 0)}</div><p class="fsmall muted">Mỗi Room Credit giảm 1 đồng phí nâng cấp. Room Credit không quy đổi thành tiền mặt.</p>${button("gift-credit", `${svg(svgPaths.referral, 15)} Tặng credit cho bạn`, "btn btn-outline")}</div><div class="panel"><div class="eyebrow">LỜI GIỚI THIỆU</div><h2>Trạng thái duyệt thưởng</h2>${r?.rewards?.length ? r.rewards.map((x) => `<div class="list-row"><span><b>${esc(x.referred_name)}</b><div class="fsmall muted">${date(x.created)}</div></span><span class="chip ${x.status === "approved" ? "accepted" : x.status === "rejected" ? "declined" : "pending"}">${x.status === "approved" ? "Đã cộng" : x.status === "rejected" ? "Không đạt" : "Chờ duyệt"}</span></div>`).join("") : dataEmpty(svg(svgPaths.referral, 24), "Chưa có giới thiệu", "Hãy chia sẻ mã cho bạn bè có nhu cầu tìm người ở ghép.")}</div></div><div class="sectionline"><h2>Lịch sử Room Credit</h2></div><div class="panel">${r?.ledger?.length ? r.ledger.map((x) => `<div class="list-row"><div><b>${esc(x.reason)}</b><div class="fsmall muted">${date(x.created)}</div></div><div class="amount ${x.amount >= 0 ? "plus" : "minus"}">${x.amount > 0 ? "+" : ""}${money(x.amount)}</div></div>`).join("") : dataEmpty(svg(svgPaths.wallet, 24), "Chưa có giao dịch", "Các khoản thưởng và chuyển tặng được ghi nhận tại đây.")}</div>`;
}
interface PlanSpec {
  id: Plan;
  name: string;
  price: number;
  chip: string;
  featured?: boolean;
  priceUnit: string;
  validity: string;
  inviteWindowLabel: string;
  perks: readonly string[];
}

const PLAN_SPECS: readonly PlanSpec[] = [
  {
    id: "basic",
    name: "Basic",
    price: 0,
    chip: "Khởi đầu miễn phí",
    priceUnit: "Miễn phí",
    validity: "Trong khi nhu cầu còn hiệu lực",
    inviteWindowLabel: "tối đa 05 lời mời/7 ngày",
    perks: [
      "Tạo 01 hồ sơ, 01 nhu cầu",
      "Xem giải thích matching",
      "Tối đa 05 lời mời chủ động/7 ngày",
      "Dùng checklist cơ bản",
    ],
  },
  {
    id: "advance",
    name: "Advance",
    price: 79000,
    chip: "Được đề xuất",
    featured: true,
    priceUnit: "/ 30 ngày",
    validity: "30 ngày/lần mua",
    inviteWindowLabel: "tối đa 20 lời mời/30 ngày",
    perks: [
      "Tối đa 20 lời mời chủ động",
      "Bộ lọc nâng cao",
      "Theo dõi kết nối",
      "Xuất 01 thỏa thuận PDF",
    ],
  },
  {
    id: "premium",
    name: "Premium",
    price: 149000,
    chip: "Trọn bộ công cụ",
    priceUnit: "/ 45 ngày",
    validity: "45 ngày/lần mua",
    inviteWindowLabel: "tối đa 40 lời mời/45 ngày",
    perks: [
      "Tối đa 40 lời mời",
      "Mô phỏng 8 tình huống",
      "So sánh 03 ứng viên",
      "Xuất thỏa thuận/nhắc kiểm tra ngày 7/30",
    ],
  },
  {
    id: "landlord",
    name: "Chủ nhà",
    price: 249000,
    chip: "Dành cho chủ trọ",
    priceUnit: "/ 30 ngày",
    validity: "30 ngày/lần mua",
    inviteWindowLabel: "tối đa 05 lời mời/7 ngày",
    perks: [
      "Tối đa 05 tin chỗ trống",
      "Bảng quản lý trạng thái",
      "Nhắc xác nhận 72h",
      "Thống kê liên hệ và yêu cầu",
    ],
  },
];

function planById(id: string): PlanSpec {
  return PLAN_SPECS.find((p) => p.id === id) || PLAN_SPECS[0];
}

function planLabel(id: string): string {
  return PLAN_SPECS.find((p) => p.id === id)?.name || id.toUpperCase();
}

function planPrice(id: string): number {
  return PLAN_SPECS.find((p) => p.id === id)?.price ?? 0;
}

function isPaidPlanId(id: string): id is Exclude<Plan, "basic"> {
  return id === "advance" || id === "premium" || id === "landlord";
}

function plansPage() {
  let r = S.plans || { requests: [] },
    l = S.me.limits;
  return `${contextBackBar("Tổng quan", "Gói dịch vụ", "home")}${hdr("GÓI DỊCH VỤ", "Chọn đúng nhu cầu, không trả phí dài hạn", "Sau khi tìm được người phù hợp, Góc sống chung vẫn sử dụng miễn phí.")}<div class="plan-tiles" style="margin-top:24px">${PLAN_SPECS.map((p) => `<article class="plan-tile ${p.featured ? "featured" : ""}"><span class="chip">${esc(p.chip)}</span><h3>${esc(p.name)}</h3><div class="price">${money(p.price)} <small>${esc(p.priceUnit)}</small></div><div class="plan-validity"><span>Hạn hiệu lực:</span> <b>${esc(p.validity)}</b></div><ul>${p.perks.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>${l.plan === p.id ? `<button class="btn btn-light full" disabled>Gói hiện tại ✓</button>` : p.id === "basic" ? `<button class="btn btn-outline full" disabled>Luôn có sẵn</button>` : button("request-plan", "Gửi yêu cầu nâng cấp →", "btn btn-primary full", `data-id="${p.id}"`)}</article>`).join("")}</div><div class="side-note" style="margin-top:18px">Quản trị viên sẽ xem xét yêu cầu nâng cấp. Bạn có thể theo dõi kết quả ngay tại đây.</div><div class="sectionline"><h2>Yêu cầu nâng cấp của bạn</h2></div><div class="panel">${r.requests?.length ? r.requests.map((x) => `<div class="list-row"><span><b>Gói ${esc(planLabel(x.plan))}</b><div class="fsmall muted">${date(x.created)}${x.note ? " · " + esc(x.note) : ""}</div></span><span class="chip ${x.status === "approved" ? "accepted" : x.status === "rejected" ? "declined" : "pending"}">${x.status === "approved" ? "Đã duyệt" : x.status === "rejected" ? "Từ chối" : "Đang xử lý"}</span></div>`).join("") : dataEmpty(svg(svgPaths.plans, 24), "Chưa có yêu cầu", "Bạn có thể sử dụng miễn phí với gói Basic trước.")}</div>`;
}
function supportPage() {
  const t = S.support?.tickets || [];
  return `${contextBackBar("Tổng quan", "Hỗ trợ", "home")}${hdr("TRUNG TÂM HỖ TRỢ", "Chúng tôi có thể giúp gì?", "Hỏi về kết nối, vấn đề kỹ thuật, gói dịch vụ hoặc báo cáo an toàn.", button("create-ticket", `${svg(svgPaths.plus, 14)} Gửi yêu cầu mới`, "btn btn-primary"))}<div class="sectionline"><h2>Yêu cầu của bạn</h2></div><div class="panel">${t.length ? t.map((x) => `<div class="list-row"><div><b>${esc(x.title)}</b><div class="fsmall muted">${date(x.created)} · ${esc(x.category)}</div></div><div style="display:flex;align-items:center;gap:10px"><span class="chip ${x.status === "open" ? "pending" : "accepted"}">${x.status === "open" ? "Đang xử lý" : "Đã đóng"}</span>${button("view-ticket", "Xem trao đổi", "btn btn-outline btn-sm", `data-id="${x.id}"`)}</div></div>`).join("") : dataEmpty(svg(svgPaths.support, 24), "Chưa có yêu cầu hỗ trợ", "Nhóm vận hành sẽ phản hồi yêu cầu tại đây.", button("create-ticket", "Gửi yêu cầu mới"))}</div>`;
}
function ticketPage() {
  const t = S.ticket;
  if (!t) return dataEmpty(svg(svgPaths.loader, 24), "Đang tải", "Vui lòng chờ.");
  let x = t.ticket;
  let isAdmin = !!S.me.user.is_admin;
  return `${contextBackBar("Hỗ trợ", "Chi tiết yêu cầu", "support")}${hdr("TRUNG TÂM HỖ TRỢ", esc(x.title), `${esc(x.user_name)} · Gửi ngày ${date(x.created)}`, button(isAdmin ? "go-admin" : "go-support", isAdmin ? "← Quản trị" : "← Danh sách yêu cầu", "btn btn-outline"))}<div class="panel" style="margin-top:20px"><div class="list-row"><div><b>Yêu cầu ban đầu</b><p class="fsmall" style="white-space:pre-wrap">${esc(x.body)}</p></div><span class="chip ${x.status === "open" ? "pending" : "accepted"}">${x.status === "open" ? "Đang xử lý" : "Đã đóng"}</span></div>${t.replies.map((r) => `<div class="list-row"><div><b>${esc(r.sender_name)} · ${date(r.created)}</b><p class="fsmall" style="white-space:pre-wrap">${esc(r.body)}</p></div></div>`).join("")}${x.status === "open" ? `<form id="ticket-reply-form" style="margin-top:22px"><div class="field"><label>Phản hồi</label><textarea name="body" required minlength="2" maxlength="1500" rows="3" placeholder="Viết nội dung phản hồi..."></textarea></div><button class="btn btn-primary" type="submit">Gửi phản hồi</button></form>` : ""}</div>${isAdmin && x.status === "open" ? `<div style="margin-top:16px">${button("admin-close-ticket", "✓ Đóng yêu cầu hỗ trợ", "btn btn-outline", `data-id="${x.id}"`)}</div>` : ""}`;
}

function adminUserList() {
  const result = S.adminUsers;
  if (!result) return dataEmpty(svg(svgPaths.loader, 24), "Đang tải danh sách", "Vui lòng chờ.");
  const { q, status } = S.adminUserFilter;
  const pageCount = Math.max(1, Math.ceil(result.total / result.page_size));
  const rows = result.users
    .map((u) => {
      const account = u.banned
        ? '<span class="chip declined">Đã khóa</span>'
        : '<span class="chip accepted">Đang hoạt động</span>';
      const role = u.is_admin ? '<span class="chip">Quản trị</span>' : "";
      const profile = !u.profile_complete
        ? "Chưa hoàn thành"
        : u.profile_visible
          ? "Đang hiển thị"
          : "Đang ẩn";
      const verified = u.student_verified
        ? '<span class="chip accepted">Đã xác minh thẻ</span>'
        : "";
      const action = u.is_admin
        ? ""
        : button(
            u.banned ? "admin-unban" : "admin-ban",
            u.banned ? "Mở khóa" : "Khóa tài khoản",
            u.banned ? "btn btn-outline btn-sm" : "btn btn-danger btn-sm",
            `data-id="${esc(u.id)}"`,
          );
      return `<div class="list-row admin-user-row">
      <div><b>${esc(u.name)}</b><div class="muted fsmall">${esc(u.email)} · Đăng ký ${date(u.created)}</div>
      <div class="admin-user-tags">${account}${role}${verified}</div></div>
      <div class="muted fsmall">Gói ${esc(planLabel(u.plan))}<br>Hồ sơ · ${profile}</div>
      <div>${action}</div>
    </div>`;
    })
    .join("");

  return `<section class="panel admin-section">
    <h2>Quản lý người dùng</h2>
    <form id="admin-users-filter" class="admin-filters">
      <div class="field"><label for="admin-user-search">Tìm tài khoản</label>
      <input id="admin-user-search" name="q" type="search" maxlength="100" placeholder="Tên hoặc email" value="${esc(q)}"></div>
      <div class="field"><label for="admin-user-status">Trạng thái</label>
      <select id="admin-user-status" name="status">
        <option value="all" ${status === "all" ? "selected" : ""}>Tất cả</option>
        <option value="active" ${status === "active" ? "selected" : ""}>Đang hoạt động</option>
        <option value="locked" ${status === "locked" ? "selected" : ""}>Đã khóa</option>
      </select></div>
      <button class="btn btn-primary" type="submit">Tìm kiếm</button>
    </form>
    <p class="fsmall muted" aria-live="polite">${fmt(result.total)} tài khoản</p>
    ${rows || dataEmpty(svg(svgPaths.search, 24), "Không tìm thấy tài khoản", "Đổi tên, email hoặc bộ lọc rồi tìm lại.")}
    ${
      pageCount > 1
        ? `<div class="admin-pagination">
      ${button("admin-users-page", "← Trước", "btn btn-outline btn-sm", `data-id="${result.page - 1}" ${result.page <= 1 ? "disabled" : ""}`)}
      <span>Trang ${result.page}/${pageCount}</span>
      ${button("admin-users-page", "Sau →", "btn btn-outline btn-sm", `data-id="${result.page + 1}" ${result.page >= pageCount ? "disabled" : ""}`)}
    </div>`
        : ""
    }
  </section>`;
}

function adminQueue(heading: string, empty: string, rows: string[]) {
  return `<section class="panel admin-section"><h2>${heading}</h2>
    ${rows.length ? rows.join("") : dataEmpty(svg(svgPaths.checkCircle, 24), empty, "Yêu cầu mới sẽ xuất hiện ở đây.")}</section>`;
}

function adminResultsSection() {
  const stats = S.inviteFeedbackStats;
  let feedbackContent: string;
  if (!stats) {
    feedbackContent = `<p class="muted">Đang tải dữ liệu...</p>`;
  } else if (!stats.enough) {
    feedbackContent = `
      <div style="margin:14px 0">
        <span class="chip pending">Chưa đủ dữ liệu (cần ít nhất 5 phản hồi)</span>
        <p class="muted fsmall" style="margin-top:8px">Hiện có <b>${stats.total}</b>/5 phản hồi có lý do.</p>
      </div>`;
  } else {
    const rows = stats.reasons
      .map((r) => {
        const pct =
          stats.total > 0
            ? ((r.count / stats.total) * 100).toFixed(1)
            : "0.0";
        return `<tr>
          <td><code>${esc(r.code)}</code></td>
          <td><b>${esc(r.label)}</b></td>
          <td style="text-align:right"><b>${r.count}</b></td>
          <td style="text-align:right">${pct}%</td>
        </tr>`;
      })
      .join("");
    feedbackContent = `
      <p class="muted fsmall" style="margin-bottom:12px">Tổng cộng: <b>${stats.total}</b> lời mời được phản hồi kèm lý do.</p>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Mã lý do</th>
              <th>Lý do</th>
              <th style="text-align:right">Số lượt</th>
              <th style="text-align:right">% trên tổng</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  return `
    <section class="panel admin-section" style="margin-bottom:20px">
      <div class="sectionline">
        <h2>Lý do từ chối lời mời</h2>
        ${stats?.enough ? `<span class="chip accepted">${stats.total} phản hồi</span>` : ""}
      </div>
      ${feedbackContent}
    </section>
    <section class="panel admin-section">
      <div class="sectionline">
        <h2>Kết quả check-in ngày 7/30</h2>
        <span class="chip">Sắp ra mắt</span>
      </div>
      <p class="muted">Sẽ có khi bật khảo sát sau chuyển vào</p>
    </section>`;
}

function adminPage() {
  const overview = S.admin;
  if (!overview)
    return dataEmpty(
      "◌",
      "Đang tải",
      "Vui lòng chờ.",
      button("admin-refresh", "Tải lại"),
    );
  const counts: Record<AdminSection, number> = {
    users: overview.stats.users,
    student: overview.stats.pending_student_verifications,
    risks: overview.stats.pending_risks || 0,
    tickets: overview.stats.open_tickets,
    reports: overview.stats.open_reports,
    plans: overview.stats.pending_plans,
    rewards: overview.stats.pending_rewards,
    results: overview.stats.invite_feedback || 0,
  };
  const sections = Object.entries(adminSections)
    .map(([key, label]) =>
      button(
        "admin-section",
        `${label} <span class="chip">${fmt(counts[key as AdminSection])}</span>`,
        S.adminSection === key
          ? "btn btn-primary btn-sm"
          : "btn btn-outline btn-sm",
        `data-id="${key}" aria-pressed="${S.adminSection === key}"`,
      ),
    )
    .join("");

  const decisionButtons = (action: string, id: string) =>
    button(
      action,
      "Duyệt",
      "btn btn-primary btn-sm",
      `data-id="${esc(id)}" data-status="approve"`,
    ) +
    button(
      action,
      "Từ chối",
      "btn btn-outline btn-sm",
      `data-id="${esc(id)}" data-status="reject"`,
    );

  let content: string;
  switch (S.adminSection) {
    case "users":
      content = adminUserList();
      break;
    case "student":
      content = studentVerificationQueue();
      break;
    case "tickets":
      content = adminQueue(
        "Yêu cầu hỗ trợ đang mở",
        "Không có yêu cầu hỗ trợ đang mở",
        overview.tickets.map(
          (x) =>
            `<div class="list-row"><div><b>${esc(x.title)}</b><div class="fsmall muted">${esc(x.name)} · ${date(x.created)}</div></div>
        ${button("admin-open-ticket", "Xem và trả lời", "btn btn-outline btn-sm", `data-id="${esc(x.id)}"`)}</div>`,
        ),
      );
      break;
    case "reports":
      content = adminQueue(
        "Báo cáo cần xử lý",
        "Không có báo cáo đang mở",
        overview.reports.map(
          (x) =>
            `<div class="list-row"><div><b>${esc(x.reason)}</b><div class="fsmall muted">
        Người báo cáo: ${esc(x.reporter_name)} · Người bị báo cáo: ${esc(x.reported_name)} · ${date(x.created)}</div></div>
        <div class="admin-actions">${x.reported_is_admin ? "" : button(x.reported_banned ? "admin-unban" : "admin-ban", x.reported_banned ? "Mở khóa" : "Khóa tài khoản", x.reported_banned ? "btn btn-outline btn-sm" : "btn btn-danger btn-sm", `data-id="${esc(x.reported_id)}"`)}
        ${button("admin-resolve", "Đánh dấu đã xử lý", "btn btn-outline btn-sm", `data-id="${esc(x.id)}"`)}</div></div>`,
        ),
      );
      break;
    case "plans":
      content = adminQueue(
        "Yêu cầu nâng cấp đang chờ",
        "Không có yêu cầu nâng cấp",
        overview.plans.map(
          (x) =>
            `<div class="list-row"><div><b>${esc(x.name)} · Gói ${esc(planLabel(x.plan))}</b><div class="fsmall muted">
        ${esc(x.email)} · ${date(x.created)} · Trừ ${money(x.credit_to_apply || 0)} credit ·
        Còn ${money(Math.max(0, planPrice(x.plan) - (x.credit_to_apply || 0)))} cần thanh toán ngoài ứng dụng
        ${x.note ? " · " + esc(x.note) : ""}</div></div><div class="admin-actions">${decisionButtons("admin-plan", x.id)}</div></div>`,
        ),
      );
      break;
    case "rewards":
      content = adminQueue(
        "Thưởng giới thiệu chờ duyệt",
        "Không có thưởng chờ duyệt",
        overview.rewards.map(
          (x) =>
            `<div class="list-row"><div><b>${esc(x.referrer_name)} giới thiệu ${esc(x.referred_name)}</b>
        <div class="fsmall muted">Thưởng: ${money(x.amount)}</div></div><div class="admin-actions">${decisionButtons("admin-reward", x.id)}</div></div>`,
        ),
      );
      break;
    case "results":
      content = adminResultsSection();
      break;
    case "risks":
      content = adminQueue(
        "Cảnh báo rủi ro chưa xử lý",
        "Không có cảnh báo rủi ro nào",
        (overview.risks || []).map((x) => {
          const levelBadge =
            x.level === "high"
              ? '<span class="chip" style="background:#fee2e2;color:#991b1b;font-weight:700">Cao</span>'
              : x.level === "medium"
                ? '<span class="chip" style="background:#fef3c7;color:#92400e;font-weight:700">Trung bình</span>'
                : '<span class="chip">Thấp</span>';
          const kindLabel =
            x.kind === "message"
              ? "Tin nhắn"
              : x.kind === "listing"
                ? "Tin ở ghép"
                : "Hồ sơ";
          const reasons = Array.isArray(x.reasons)
            ? x.reasons.join(", ")
            : String(x.reasons);
          return `<div class="list-row"><div><div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">${levelBadge} <b>${kindLabel}</b> <span class="fsmall muted">Nguồn: ${x.source === "model" ? "Hệ thống gợi ý" : x.source === "rules" ? "Quy tắc" : esc(x.source)}</span></div><div class="fsmall" style="color:#b91c1c;margin-bottom:4px"><strong>Lý do:</strong> ${esc(reasons)}</div>${x.content_preview ? `<div class="fsmall" style="background:#f8fafc;padding:6px 10px;border-radius:6px;margin:4px 0;white-space:pre-wrap">${esc(x.content_preview)}</div>` : ""}<div class="fsmall muted">${x.author_name ? `Người gửi: ${esc(x.author_name)} · ` : ""}${date(x.created)}</div></div><div class="admin-actions">${button("admin-review-risk", "Đã xem", "btn btn-outline btn-sm", `data-id="${esc(x.id)}"`)}</div></div>`;
        }),
      );
      break;
  }

  const stats = [
    ["pending_risks", "Cảnh báo rủi ro"],
    ["profiles", "Hồ sơ hoàn thành"],
    ["invites", "Lời mời"],
    ["houses", "Góc sống chung"],
    ["messages", "Tin nhắn"],
  ]
    .map(
      ([key, label]) =>
        `<div class="stat-card"><div><strong>${fmt(overview.stats[key])}</strong><small>${label}</small></div></div>`,
    )
    .join("");
  return `${hdr(
    "BẢNG ĐIỀU KHIỂN",
    "Quản trị vận hành",
    "Quản lý tài khoản và xử lý các yêu cầu của người dùng.",
    button("admin-refresh", "Làm mới", "btn btn-outline"),
  )}
    <nav class="admin-sections" aria-label="Các mục quản trị">${sections}</nav>
    ${overview.risks && overview.risks.length > 0 && S.adminSection !== "risks"
      ? `<div class="alert" style="margin:16px 0;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <div style="display:flex;align-items:center;gap:8px">${svg(svgPaths.alert, 16)} <span><strong>Cảnh báo rủi ro:</strong> Có ${overview.risks.length} cảnh báo cần xem xét.</span></div>
          ${button("admin-section", "Xem chi tiết →", "btn btn-outline btn-sm", 'data-id="risks"')}
        </div>`
      : ""}
    ${content}
    <div class="sectionline"><h2>Tổng quan hoạt động</h2></div><div class="kpi-grid">${stats}</div>`;
}
function dialogMarkup() {
  let d = S.dialog;
  if (!d) return "";
  let content = "";
  if (d.type === "meeting") {
    content = `<div class="dialog-header"><div><h2>Đề xuất lịch hẹn</h2><p>Chọn giờ theo thiết bị của bạn. Ưu tiên nơi công cộng cho lần gặp đầu.</p></div>
      ${button("close-dialog", "Đóng", "btn btn-outline btn-sm")}</div>
      <form id="meeting-form">
        <div class="field"><label for="meeting-start">Ngày và giờ</label><input id="meeting-start" type="datetime-local" name="starts_at" required></div>
        <div class="field"><label for="meeting-location">Địa điểm</label><input id="meeting-location" name="location" minlength="3" maxlength="160" placeholder="Ví dụ: Sảnh thư viện" required></div>
        <div class="field"><label for="meeting-note">Ghi chú (tùy chọn)</label><textarea id="meeting-note" name="note" maxlength="500" rows="3"></textarea></div>
        <footer><button type="submit" class="btn btn-primary">Gửi đề xuất</button></footer>
      </form>`;
  }
  const close = `<button class="dialog-close" data-action="close-dialog" aria-label="Đóng">${svg(svgPaths.close, 16)}</button>`;
  if (d.type === "comparison") {
    content = `<div class="dialog-header"><div><h2 id="comparison-title" tabindex="-1">So sánh hồ sơ ở ghép</h2>
      <p class="muted fsmall">Vuốt ngang nếu cần để xem các hồ sơ đã chọn.</p></div>${close}</div>${comparisonTable()}`;
  }
  if (d.type === "ai" && d.ai) {
    const ai = d.ai;
    content = `<div class="dialog-header"><div><div class="eyebrow">GỢI Ý NHANH</div>
      <h2>${assistanceTitles[ai.task]}</h2></div>${close}</div>
      ${ai.pending ? '<p role="status">Đang tạo gợi ý…</p>' : ""}
      ${ai.error ? `<p class="alert" role="alert">${esc(ai.error)}</p>` : ""}
      ${
        ai.result
          ? `<div class="ai-result"><p>${esc(ai.result.text)}</p></div>`
          : ""
      }
      <footer>
        ${button("close-dialog", ai.task === "match" ? "Về hồ sơ" : "Đóng", "btn btn-outline")}
        ${button("generate-ai", ai.result ? "Tạo lại" : "Tạo gợi ý", "btn btn-outline", ai.pending ? "disabled" : "")}
      ${ai.result && (ai.task === "bio" || ai.task === "starter") ? button("use-ai", ai.task === "bio" ? "Đưa vào hồ sơ" : "Đưa vào ô soạn", "btn btn-primary") : ""}
      ${ai.result && ai.task === "questions" ? button("copy-ai-questions", "Sao chép câu hỏi", "btn btn-primary") : ""}
      </footer>`;
  }
  if (d.type === "person") {
    const p = currentProfiles().find((p) => p.id === d.id);
    if (!p) return "";
    const m = p.match;
    const habitRows = m.detail_you
      .map((x) => {
        const trait = traits.find((t) => t.k === x.key);
        if (!trait) return "";
        const habitText = trait.options[x.habit - 1] ?? String(x.habit);
        const acceptText =
          x.accept[0] === x.accept[1]
            ? trait.options[x.accept[0] - 1]
            : `Từ “${trait.options[x.accept[0] - 1]}” → “${trait.options[x.accept[1] - 1]}”`;
        const mismatch = x.score < 70;
        const badgeClass = x.score >= 85 ? "accepted" : x.score >= 60 ? "" : "pending";
        return `<div class="drawer-habit-row${mismatch ? " mismatch" : ""}">
          <div class="drawer-habit-main">
            <div class="drawer-habit-name">${esc(trait.name)}</div>
            <div class="drawer-habit-meta">Họ: <b>${esc(habitText)}</b> · Ranh giới bạn chọn: ${esc(acceptText)}</div>
          </div>
          <div class="drawer-habit-status"><span class="chip ${badgeClass}">${x.score}%</span></div>
        </div>`;
      })
      .join("");
    return `<div class="drawer-overlay" data-action="overlay-close">
      <aside class="person-drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-person-title">
        <header class="drawer-header">
          <div class="drawer-person-head">
            ${avatar(p.name, Number(p.age) % 2 === 0 ? "blue" : "pink")}
            <div class="drawer-title-wrap">
              <h2 id="drawer-person-title">${formatPersonName(p.name)}${p.student_verified ? ` <span class="verified-tick" title="Đã xác minh sinh viên">${svg(svgPaths.checkCircle, 15)}</span>` : ""} <span class="drawer-score-tag">${m.score}/100</span></h2>
              <p class="muted fsmall" style="margin:2px 0 0">${esc(p.school || "Thành viên")} · ${esc(p.area)} · ${p.age} tuổi${p.hometown ? ` · Quê ${esc(p.hometown)}` : ""}</p>
            </div>
          </div>
          ${close}
        </header>
        <div class="drawer-body">
          <div class="drawer-bio-card">
            <p>${esc(p.bio || "Người dùng chưa thêm đoạn giới thiệu.")}</p>
            <div class="drawer-facts">
              <span class="chip">${money(p.budget_min * 1000)}–${money(p.budget_max * 1000)}/tháng</span>
              <span class="chip">${p.move_days === 0 ? "Chuyển vào ngay" : `Chuyển sau ${p.move_days} ngày`}</span>
              ${p.student_verified ? `<span class="chip accepted">${svg(svgPaths.checkCircle, 13)} Đã xác minh sinh viên</span>` : ""}
              ${p.lifestyle?.compared ? `<span class="chip">${esc(lifestyleSummary(p))}</span>` : ""}
            </div>
          </div>
          <div class="detail-grid">
            <div class="score-tile"><small>Họ hợp bạn · Bạn chấp nhận thói quen họ</small><strong>${m.you_accept}%</strong><div class="meter"><span style="width:${m.you_accept}%"></span></div></div>
            <div class="score-tile"><small>Bạn hợp họ · Họ chấp nhận thói quen bạn</small><strong>${m.other_accept}%</strong><div class="meter"><span style="width:${m.other_accept}%"></span></div></div>
          </div>
          ${scoreBreakdown(m)}
          <section>
            <div class="drawer-section-title">
              <span>Phân tích thói quen và ranh giới</span>
              <span class="chip ${m.eligible ? "accepted" : "pending"}">${m.eligible ? "✓ Đạt ngưỡng sàng lọc" : "Cần trao đổi"}</span>
            </div>
            <div class="drawer-habit-list">${habitRows}</div>
          </section>
          <div class="alert ${m.eligible ? "good" : "danger"}">${m.eligible ? "Hai hồ sơ đạt ngưỡng sàng lọc. Hãy trò chuyện kỹ trước khi quyết định sống chung." : esc(m.reasons.join("; "))}</div>
          ${lifestyleDetail(p)}
        </div>
        <footer class="drawer-footer">
          <div class="drawer-footer-left">
            ${button("open-ai", `${svg(svgPaths.spark, 13)} AI giải thích`, "btn btn-outline btn-sm", `data-status="match" data-id="${p.id}"`)}
            ${button("report-user", "Báo cáo", "btn btn-danger btn-sm", `data-id="${p.id}"`)}
            ${button("block-user", "Chặn", "btn btn-outline btn-sm", `data-id="${p.id}"`)}
          </div>
          <div class="drawer-footer-right">
            ${button("close-dialog", "Đóng", "btn btn-outline btn-sm")}
            ${m.eligible ? button("send-invite", `${svg(svgPaths.send, 13)} Gửi lời mời`, "btn btn-primary btn-sm", `data-id="${p.id}" ${S.me.limits.remaining <= 0 ? "disabled" : ""}`) : ""}
          </div>
        </footer>
      </aside>
    </div>`;
  }
  if (d.type === "expense") {
    let o = S.house,
      h = o.house;
    let otherName = o.other_id === h.from_id ? h.from_name : h.to_name;
    content = `<div class="dialog-header"><div><h2>Thêm hóa đơn</h2><p class="fsmall muted">Số tiền sẽ được chia đều giữa hai người.</p></div>${close}</div><form id="expense-form"><div class="field"><label>Tên khoản chi</label><input name="title" required maxlength="90" placeholder="Tiền phòng tháng 11"></div><div class="field"><label>Số tiền (đồng)</label><input name="amount" required min="1000" max="100000000" type="number" step="1000" placeholder="3600000"></div><div class="field"><label>Người đã thanh toán</label><select name="payer_id"><option value="${S.me.user.id}">Tôi đã trả</option><option value="${o.other_id}">${esc(otherName)} đã trả</option></select></div><footer>${button("close-dialog", "Hủy", "btn btn-outline")}<button type="submit" class="btn btn-primary">Lưu khoản chi</button></footer></form>`;
  }
  if (d.type === "agreement")
    content = `<div class="dialog-header"><div><h2>Thêm thỏa thuận</h2><p class="fsmall muted">Ghi lại nội dung cả hai đã thống nhất.</p></div>${close}</div><form id="agreement-form"><div class="field"><label>Nội dung</label><textarea name="title" required minlength="5" maxlength="240" rows="4" placeholder="Ví dụ: Đóng tiền nhà trước ngày 05 mỗi tháng"></textarea></div><footer>${button("close-dialog", "Hủy", "btn btn-outline")}<button class="btn btn-primary" type="submit">Thêm thỏa thuận</button></footer></form>`;
  if (d.type === "gift")
    content = `<div class="dialog-header"><div><h2>Tặng Room Credit</h2><p class="fsmall muted">Số dư: ${money(S.referrals?.credits || 0)}</p></div>${close}</div><form id="gift-form"><div class="field"><label>Mã giới thiệu của người nhận</label><input name="recipient_code" required placeholder="RMXXXXXXXX" maxlength="20"></div><div class="field"><label>Số credit tặng (tối thiểu 10.000)</label><input name="amount" type="number" min="10000" step="1000" max="${S.referrals?.credits || 0}" required value="10000"></div><div class="alert">Người nhận có thể dùng Room Credit để giảm phí nâng cấp.</div><footer>${button("close-dialog", "Hủy", "btn btn-outline")}<button class="btn btn-primary" type="submit">Xác nhận tặng</button></footer></form>`;
  if (d.type === "plan") {
    const spec = planById(d.plan || "advance");
    content = `<div class="dialog-header"><div><h2>Yêu cầu nâng cấp gói ${esc(spec.name)}</h2><p class="muted fsmall">Giá đề xuất ${money(spec.price)} · Hiệu lực ${esc(spec.validity)}. Bước này không phát sinh thanh toán.</p></div>${close}</div><form id="plan-form"><div class="alert">Đừng chuyển khoản cho người lạ. Chỉ thực hiện thanh toán khi có thông báo và thông tin xác minh chính thức từ nhóm vận hành.</div><div class="field" style="margin-top:15px"><label>Room Credit muốn áp dụng (số dư ${money(S.me.user.credits)})</label><input name="credit_to_apply" type="number" min="0" step="1000" max="${Math.min(S.me.user.credits, spec.price)}" value="0"></div><div class="field"><label>Ghi chú / nhu cầu</label><textarea name="note" rows="3" maxlength="600" placeholder="Tôi muốn nâng cấp cho đợt tìm bạn ở ghép này..."></textarea></div><footer>${button("close-dialog", "Hủy", "btn btn-outline")}<button class="btn btn-primary" type="submit">Gửi yêu cầu</button></footer></form>`;
  }
  if (d.type === "report" || d.type === "report-listing" || d.type === "report-pass")
    content = `<div class="dialog-header"><div><h2>${d.type === "report-listing" ? "Báo cáo tin phòng" : d.type === "report-pass" ? "Báo cáo tin pass đồ" : "Báo cáo hồ sơ"}</h2><p class="fsmall muted">Mô tả cụ thể hành vi để quản trị viên xem xét.</p></div>${close}</div><form id="report-form"><div class="field"><label>Lý do báo cáo (ít nhất 10 ký tự)</label><textarea name="reason" required minlength="10" maxlength="400" rows="4" placeholder="Ví dụ: Đăng sai thông tin, đòi chuyển cọc trước khi xem..."></textarea></div><footer>${button("close-dialog", "Hủy", "btn btn-outline")}<button type="submit" class="btn btn-primary">Gửi báo cáo</button></footer></form>`;
  if (d.type === "ticket")
    content = `<div class="dialog-header"><div><h2>Gửi yêu cầu hỗ trợ</h2><p class="fsmall muted">Đội vận hành sẽ phản hồi trong ứng dụng.</p></div>${close}</div><form id="ticket-form"><div class="field"><label>Chủ đề</label><select name="category"><option value="matching">Tìm bạn ở ghép</option><option value="technical">Lỗi kỹ thuật</option><option value="billing">Gói dịch vụ / Room Credit</option><option value="safety">An toàn và tài khoản</option><option value="other">Khác</option></select></div><div class="field"><label>Tiêu đề</label><input name="title" required minlength="5" maxlength="100" placeholder="Không thấy hồ sơ phù hợp"></div><div class="field"><label>Mô tả vấn đề</label><textarea name="body" required minlength="15" maxlength="1500" rows="5" placeholder="Nêu vấn đề bạn gặp và kết quả mong muốn..."></textarea></div><footer>${button("close-dialog", "Hủy", "btn btn-outline")}<button type="submit" class="btn btn-primary">Gửi yêu cầu</button></footer></form>`;
  if (d.type === "link-google") {
    content = `<div class="dialog-header"><div><h2>Liên kết tài khoản Google</h2></div>${close}</div>
      <p>Nhập mật khẩu RoommateMatch, rồi chọn tài khoản Google có cùng email <strong>${esc(S.me.user.email)}</strong>.</p>
      <form id="link-google-form"><label class="field"><span>Mật khẩu RoommateMatch</span><input name="password" required type="password" autocomplete="current-password"></label>
      <footer><button type="submit" class="btn btn-primary">Xác nhận và tiếp tục với Google</button></footer></form>`;
  }
  if (d.type === "delete") {
    const confirmDeletion = S.me.auth?.password === false
      ? S.googleEnabled
        ? `<footer>${button("delete-google", "Xác nhận qua Google để xóa", "btn btn-danger")}</footer>`
        : `<p>Chưa thể xác nhận qua Google. Bạn có thể thử lại sau.</p>`
      : `<form id="delete-form" style="margin-top:15px"><label class="field"><span>Nhập mật khẩu để xác nhận</span><input name="password" required type="password" autocomplete="current-password"></label>
        <footer>${button("close-dialog", "Hủy", "btn btn-outline")}<button type="submit" class="btn btn-danger">Xóa vĩnh viễn</button></footer></form>`;
    content = `<div class="dialog-header"><div><h2>Xóa tài khoản vĩnh viễn</h2></div>${close}</div>
      <div class="alert danger">Thao tác xóa sẽ loại bỏ hồ sơ, lịch sử lời mời, tin nhắn liên quan và dữ liệu kết nối. Không thể khôi phục.</div>${confirmDeletion}`;
  }
  if (d.type === "confirm-house")
    content = `<div class="dialog-header"><div><h2>Tạo Góc sống chung</h2></div>${close}</div><p>Hai bạn đã đồng ý kết nối. Chỉ tạo không gian chung khi thực sự thống nhất ở cùng.</p><div class="alert">Người còn lại sẽ thấy không gian và dữ liệu hóa đơn. Chức năng này không tạo hợp đồng thuê nhà.</div><footer>${button("close-dialog", "Hủy", "btn btn-outline")}${button("confirm-new-house", "Tạo Góc sống chung", "btn btn-primary", `data-id="${d.id}"`)}</footer>`;
  if (d.type === "decline-invite") {
    const selected = new Set(d.reasons || []);
    const chips = Object.entries(inviteDeclineReasons)
      .map(([code, label]) => {
        const active = selected.has(code);
        return `<button type="button" class="chip ${active ? "accepted" : ""}" style="cursor:pointer;border:1px solid ${active ? "#138564" : "#cbded2"};padding:8px 13px;font-size:12px;background:${active ? "#e0f6e9" : "#fff"}" data-action="toggle-decline-reason" data-code="${code}">${active ? "✓ " : ""}${esc(label)}</button>`;
      })
      .join("");
    content = `<div class="dialog-header"><div><h2>Bạn có muốn cho biết lý do?</h2><p class="fsmall muted">Không bắt buộc, người gửi sẽ không thấy. Bạn có thể chọn tối đa 4 lý do.</p></div>${close}</div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin:18px 0">${chips}</div>
      <footer>${button("skip-decline-invite", "Bỏ qua và từ chối", "btn btn-outline", `data-id="${d.id}"`)}${button("submit-decline-invite", "Gửi và từ chối", "btn btn-primary", `data-id="${d.id}"`)}</footer>`;
  }
  if (d.type === "end-house")
    content = `<div class="dialog-header"><div><h2>Kết thúc Góc sống chung</h2></div>${close}</div><p>Góc sống chung sẽ được lưu trữ và không còn hiển thị trong danh sách đang hoạt động. Hồ sơ tìm bạn của bạn sẽ được kích hoạt lại.</p><footer>${button("close-dialog", "Hủy", "btn btn-outline")}${button("confirm-end-house", "Kết thúc", "btn btn-danger")}</footer>`;
  const comparison = d.type === "comparison";
  return `<div class="dialog-overlay" data-action="overlay-close"><div class="dialog${comparison ? " comparison-dialog" : ""}" ${comparison ? 'aria-labelledby="comparison-title"' : ""} role="dialog" aria-modal="true">${content}</div></div>`;
}

function closeDialog(chatDraft?: string) {
  const dialog = S.dialog;
  S.dialog =
    dialog?.ai?.task === "match" ? { type: "person", id: dialog.id } : null;
  if (dialog?.ai?.task === "starter" && S.chatId && chatDraft !== undefined)
    S.chatDrafts.set(S.chatId, chatDraft);
  render();
  if (dialog?.ai?.task === "starter")
    $('#chat-form input[name="body"]')?.focus();
  if (dialog?.type === "comparison")
    $('[data-action="open-comparison"]')?.focus();
}

interface AssistantChatMessage {
  id: string;
  sender: "user" | "assistant";
  text: string;
  sources?: AssistantSource[];
  source?: "model" | "rules";
  privacyFiltered?: boolean;
  search?: {
    token?: string;
    profiles: AssistantSearchResultItem[];
  };
  preview?: AssistantInvitePreview;
  messageDraft?: AssistantMessageDraft;
  listingDraft?: AssistantListingDraft;
  publishedListingId?: string;
  messageRecipients?: Pick<Extract<ApiResponses["/assistant/chat"], { type: "message_recipients" }>, "recipients" | "prompt">;
  confirmed?: boolean;
  needs_login?: boolean;
  is_error?: boolean;
}

function createAssistantState(owner: string | null) {
  const messages: AssistantChatMessage[] = [{
    id: "welcome",
    sender: "assistant",
    text: "Xin chào! Mình là **Trợ lý RoommateMatch**. Bạn có thể hỏi về sản phẩm, tìm và lưu hồ sơ, gửi lời mời hoặc soạn tin nhắn cho người đã kết nối.",
  }];
  return {
    owner,
    isOpen: false,
    isLoading: false,
    consent: false,
    composer: "",
    messages,
    searchToken: undefined as string | undefined,
    listingEditor: undefined as AssistantListingDraft | undefined,
  };
}

let assistantState = createAssistantState(null);

function syncAssistantSession() {
  const owner = S.me?.user.id ?? null;
  if (assistantState.owner !== owner) assistantState = createAssistantState(owner);
}

function getAssistantRoot(): HTMLElement {
  let el = document.getElementById("assistant-root");
  if (!el) {
    el = document.createElement("div");
    el.id = "assistant-root";
    document.body.appendChild(el);
  }
  return el;
}

function formatAssistantText(text: string): string {
  const safe = esc(text);
  const bold = safe.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  const italic = bold.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return italic.replace(/\n/g, "<br>");
}

async function sendAssistantMessage(rawText: string, options: { searchToken?: string; inviteId?: string } = {}) {
  syncAssistantSession();
  const state = assistantState;
  const text = rawText.trim();
  if (!text || state.isLoading) return;

  state.messages.push({ id: "msg_" + Date.now(), sender: "user", text });
  state.isLoading = true;
  renderAssistant();

  try {
    const res = await send<ApiResponses["/assistant/chat"]>("/assistant/chat", {
      message: text,
      consent: state.consent,
      search_token: options.searchToken ?? state.searchToken,
      message_invite_id: options.inviteId,
    });
    if (state !== assistantState) return;

    const message: AssistantChatMessage = { id: "msg_bot_" + Date.now(), sender: "assistant", text: res.text };
    if (res.type === "search_results") {
      state.searchToken = res.search_token;
      message.search = { token: res.search_token, profiles: res.profiles };
      if (res.saved_profile) {
        S.savedProfiles = null;
        if (S.page === "saved" || S.page === "discover") void loadPage(S.page);
      }
    } else if (res.type === "invite_preview") {
      message.preview = res.preview;
    } else if (res.type === "message_recipients") {
      message.messageRecipients = res;
    } else if (res.type === "message_draft") {
      message.messageDraft = res.draft;
    } else if (res.type === "listing_draft") {
      message.listingDraft = res.draft;
    } else if (res.type === "save_result") {
      S.savedProfiles = null;
      if (S.page === "saved" || S.page === "discover") void loadPage(S.page);
    } else if (res.type === "login_required") {
      message.needs_login = true;
    } else if (res.type === "answer") {
      message.sources = res.sources;
      message.source = res.source;
      message.privacyFiltered = res.privacy_filtered;
    } else if (res.type === "error") {
      message.is_error = true;
    }
    state.messages.push(message);
  } catch (err) {
    if (state !== assistantState) return;
    state.messages.push({
      id: "err_" + Date.now(),
      sender: "assistant",
      text: err instanceof Error ? err.message : "Không thể xử lý yêu cầu.",
      is_error: true,
    });
  } finally {
    if (state === assistantState) {
      state.isLoading = false;
      renderAssistant();
    }
  }
}

async function confirmAssistantAction(messageId: string) {
  syncAssistantSession();
  const state = assistantState;
  if (state.isLoading) return;
  const entry = state.messages.find(({ id }) => id === messageId);
  const draft = entry?.messageDraft;
  const token = draft?.confirmation_token ?? entry?.preview?.confirmation_token;
  if (!entry || entry.confirmed || !token) return;
  if (draft && !draft.body.trim()) {
    notify("Nhập nội dung trước khi gửi tin nhắn.", true);
    return;
  }
  state.isLoading = true;
  renderAssistant();

  try {
    const result = draft
      ? await send<ApiResponses["/assistant/confirm-message"]>("/assistant/confirm-message", {
          confirmation_token: token, body: draft.body,
        })
      : await send<ApiResponses["/assistant/confirm-invite"]>("/assistant/confirm-invite", {
          confirmation_token: token,
        });
    if (state !== assistantState) return;
    entry.confirmed = true;
    state.messages.push({ id: "bot_conf_" + Date.now(), sender: "assistant", text: result.message });
    if (draft) {
      void refreshActivity();
      if (S.page === "inbox" || (S.page === "chat" && S.chatId === draft.invite_id))
        void loadPage(S.page);
    } else if (S.me) {
      void refreshMe().then(() => {
        if (state === assistantState) return loadPage(S.page);
      }).catch(() => {});
    }
  } catch (err) {
    if (state !== assistantState) return;
    state.messages.push({
      id: "err_" + Date.now(),
      sender: "assistant",
      text: err instanceof Error ? err.message : "Không thể hoàn tất thao tác gửi.",
      is_error: true,
    });
  } finally {
    if (state === assistantState) {
      state.isLoading = false;
      renderAssistant();
    }
  }
}

function assistantQuickChips() {
  let items: Array<[string, string]>;
  if (!S.me) {
    items = [
      ["Cách tính điểm ghép đôi thế nào?", "Cách ghép đôi"],
      ["Góc sống chung có tính năng gì?", "Góc sống chung có gì?"],
      ["Tìm bạn ở ghép Cầu Giấy dưới 3 triệu", "Tìm bạn Cầu Giấy < 3tr"],
      ["Lời mời hết hạn khi nào?", "Thời hạn lời mời"],
    ];
  } else if (S.page === "profile" || S.page === "setup") {
    items = [
      ["Cách tính điểm ghép đôi thế nào?", "Cách tính điểm"],
      ["Tôi cần chuẩn bị giấy tờ gì để xác minh hồ sơ?", "Xác minh giấy tờ"],
      ["Soạn tin ở ghép", "Soạn tin ở ghép"],
      ["Xem lượt mời còn lại của tôi", "Xem lượt mời"],
    ];
  } else if (S.page === "inbox" || S.page === "chat") {
    items = [
      ["Soạn tin nhắn", "Soạn tin nhắn"],
      ["Lời mời hết hạn khi nào?", "Hạn lời mời"],
      ["Xem lượt mời còn lại của tôi", "Xem lượt mời"],
      ["Góc sống chung có tính năng gì?", "Góc sống chung"],
    ];
  } else if (S.page === "house" || S.page === "house-detail") {
    items = [
      ["Góc sống chung có tính năng gì?", "Góc sống chung"],
      ["Lời mời hết hạn khi nào?", "Hạn lời mời"],
      ["Soạn tin nhắn", "Soạn tin nhắn"],
    ];
  } else if (S.page === "listings" || S.page === "listing-detail" || S.page === "my-listing") {
    items = [
      ["Soạn tin ở ghép", "Soạn tin ở ghép"],
      ["Tìm bạn ở ghép Cầu Giấy dưới 3 triệu", "Tìm bạn Cầu Giấy < 3tr"],
      ["Lời mời hết hạn khi nào?", "Hạn lời mời"],
      ["Xem lượt mời còn lại của tôi", "Xem lượt mời"],
    ];
  } else {
    items = [
      ["Tìm bạn ở ghép Cầu Giấy dưới 3 triệu", "Tìm bạn Cầu Giấy < 3tr"],
      ["Xem lượt mời còn lại của tôi", "Xem lượt mời"],
      ["Cách tính điểm ghép đôi thế nào?", "Cách ghép đôi"],
      ["Soạn tin ở ghép", "Soạn tin ở ghép"],
      ["Góc sống chung có tính năng gì?", "Góc sống chung"],
    ];
  }
  return `<div class="assistant-quick-prompts">${items
    .map(
      ([prompt, label]) =>
        `<button type="button" class="assistant-quick-chip" data-action="assistant-chip" data-prompt="${esc(prompt)}">${esc(label)}</button>`,
    )
    .join("")}</div>`;
}

function renderAssistant() {
  syncAssistantSession();
  const rootEl = getAssistantRoot();
  if (!rootEl) return;

  if (S.publicView === "auth" || S.page === "setup" || (!S.me && !isPublicListingPage(S.page))) {
    assistantState.isOpen = false;
    rootEl.innerHTML = "";
    return;
  }

  if (!assistantState.isOpen) {
    rootEl.innerHTML = `
      <button type="button" class="assistant-trigger-btn" data-action="assistant-toggle" aria-label="Mở Trợ lý RoommateMatch" title="Trợ lý RoommateMatch">
        <svg class="assistant-person-svg" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="9" r="3.4" fill="rgba(255,255,255,0.2)"/>
          <path d="M5.5 20.8c.8-3.3 3.4-4.8 6.5-4.8s5.7 1.5 6.5 4.8"/>
          <path d="M5.5 11.2v-.7a6.5 6.5 0 0 1 13 0v.7"/>
          <rect x="3.5" y="10.4" width="2" height="3.6" rx="1" fill="currentColor"/>
          <rect x="18.5" y="10.4" width="2" height="3.6" rx="1" fill="currentColor"/>
          <path d="M19.2 14c0 1.2-1.2 1.8-3.2 1.9"/>
        </svg>
        <span class="assistant-online-dot" aria-hidden="true"></span>
        <span class="assistant-trigger-tooltip" aria-hidden="true">Trợ lý</span>
      </button>
    `;
    return;
  }

  const focused = document.activeElement;
  const composerFocused = focused instanceof HTMLInputElement && focused.form?.id === "assistant-form";
  const consentFocused = focused instanceof HTMLInputElement && focused.id === "assistant-consent";
  const focusedDraft = focused instanceof HTMLTextAreaElement ? focused.dataset.assistantDraft : undefined;
  const oldScrollTop = rootEl.querySelector("#assistant-chat-body")?.scrollTop;
  const messagesHtml = assistantState.messages
    .map((msg) => {
      let extraHtml = "";

      if (msg.sources && msg.sources.length > 0) {
        extraHtml += `<div class="assistant-sources">
          <strong>Nguồn tham khảo:</strong>
          <ul style="margin:4px 0 0 16px;padding:0;">
            ${msg.sources
              .map(
                (s) =>
                  `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a></li>`,
              )
              .join("")}
          </ul>
        </div>`;
      }

      if (msg.search && msg.search.profiles.length > 0) {
        extraHtml += `<div class="assistant-search-cards" style="margin-top:8px;display:flex;flex-direction:column;gap:8px;">
          ${msg.search.profiles
            .map(
              (p) => `<div class="assistant-card">
                <div class="assistant-card-head">
                  <div class="assistant-card-title">#${p.index}. ${esc(p.name)} (${p.age}t)</div>
                  <span class="assistant-card-score">Phù hợp: ${p.score}/100</span>
                </div>
                <div class="assistant-card-facts">
                  <div>Trường: <strong>${esc(p.school || "Chưa cập nhật")}</strong> | Khu vực: <strong>${esc(p.area)}</strong></div>
                  <div>Ngân sách: <strong>${(p.budget_min * 1000).toLocaleString("vi-VN")}–${(p.budget_max * 1000).toLocaleString("vi-VN")}đ/tháng</strong></div>
                  ${p.bio ? `<div style="font-style:italic;margin-top:2px;">“${esc(p.bio.slice(0, 80))}${p.bio.length > 80 ? "..." : ""}”</div>` : ""}
                </div>
                <div class="assistant-card-actions">
                  <button type="button" class="btn btn-outline btn-sm" style="padding:4px 8px;font-size:11px;" data-action="assistant-save-card" data-idx="${p.index}" data-search-token="${esc(msg.search?.token)}">Lưu hồ sơ</button>
                  <button type="button" class="btn btn-primary btn-sm" style="padding:4px 8px;font-size:11px;" data-action="assistant-invite-card" data-idx="${p.index}" data-search-token="${esc(msg.search?.token)}">Gửi lời mời</button>
                </div>
              </div>`,
            )
            .join("")}
        </div>`;
      }

      if (msg.preview) {
        if (msg.confirmed) {
          extraHtml += `<div class="alert good" style="margin-top:8px;font-size:12px;padding:8px 12px;">✓ Lời mời đã được xác nhận gửi tới <strong>${esc(msg.preview.recipient_name)}</strong>.</div>`;
        } else {
          extraHtml += `<div class="assistant-preview-box">
            <div class="assistant-preview-badge">Xem trước lời mời kết nối</div>
            <div class="assistant-preview-target">Gửi tới: <strong>${esc(msg.preview.recipient_name)}</strong></div>
            <div class="assistant-preview-details">
              <div>• Chi phí: <strong>${msg.preview.cost} lượt kết nối</strong></div>
              <div>• Lượt còn lại sau khi gửi: <strong>${msg.preview.remaining_after} lượt</strong></div>
              <div>• Thời hạn lời mời: <strong>48 giờ</strong> (tự hoàn lượt nếu không phản hồi)</div>
            </div>
            <div class="assistant-preview-actions">
              <button type="button" class="btn btn-primary btn-sm" data-action="assistant-confirm-action" data-msg-id="${esc(msg.id)}" ${assistantState.isLoading ? "disabled" : ""}>Xác nhận gửi</button>
              <button type="button" class="btn btn-outline btn-sm" data-action="assistant-cancel-action" data-msg-id="${esc(msg.id)}" ${assistantState.isLoading ? "disabled" : ""}>Hủy</button>
            </div>
          </div>`;
        }
      }

      if (msg.messageRecipients?.recipients.length) {
        extraHtml += `<div class="assistant-card-actions">${msg.messageRecipients.recipients.map(({ invite_id, name, created, listing_title }) =>
          button("assistant-compose-message", esc(`${name} · ${listing_title || date(created)}`), "btn btn-outline btn-sm",
            `data-id="${esc(invite_id)}" data-prompt="${esc(msg.messageRecipients?.prompt)}"`),
        ).join("")}</div>`;
      }

      if (msg.messageDraft) {
        const draft = msg.messageDraft;
        if (msg.confirmed) {
          extraHtml += `<div class="alert good">✓ Đã gửi tin nhắn tới <strong>${esc(draft.recipient_name)}</strong>.</div>`;
        } else {
          extraHtml += `<div class="assistant-preview-box">
            <div class="assistant-preview-badge">Bản nháp tin nhắn</div>
            <div class="assistant-preview-target">Gửi tới <strong>${esc(draft.recipient_name)}</strong></div>
            <label class="fsmall">Nội dung tin nhắn
              <textarea class="assistant-input assistant-draft-text" rows="4" maxlength="1500" data-assistant-draft="${esc(msg.id)}" ${assistantState.isLoading ? "readonly" : ""}>${esc(draft.body)}</textarea>
            </label>
            <div class="assistant-preview-actions">
              <button type="button" class="btn btn-primary btn-sm" data-action="assistant-confirm-action" data-msg-id="${esc(msg.id)}" ${assistantState.isLoading ? "disabled" : ""}>Xác nhận gửi</button>
              <button type="button" class="btn btn-outline btn-sm" data-action="assistant-cancel-action" data-msg-id="${esc(msg.id)}" ${assistantState.isLoading ? "disabled" : ""}>Hủy</button>
            </div>
          </div>`;
        }
      }

      if (msg.listingDraft) {
        const { fields, source, replaces_existing } = msg.listingDraft;
        extraHtml += `<div class="assistant-preview-box">
          <div class="assistant-preview-badge">Bản nháp tin phòng</div>
          ${fields.title ? `<strong>${esc(fields.title)}</strong>` : ""}
          <div class="fsmall">${replaces_existing ? "Bản nháp này sẽ thay tin hiện có nếu bạn xác nhận." : "Kiểm tra các thông tin trước khi đăng."}</div>
          ${button("assistant-open-listing", "Mở bản nháp", "btn btn-outline btn-sm", `data-id="${esc(msg.id)}"`)}
        </div>`;
      }
      if (msg.publishedListingId) {
        extraHtml += button("view-listing", "Xem tin đã đăng", "btn btn-outline btn-sm", `data-id="${esc(msg.publishedListingId)}"`);
      }

      if (msg.needs_login) {
        extraHtml += `<div style="margin-top:8px;">
          <button type="button" class="btn btn-primary btn-sm" data-action="assistant-go-login">Đăng nhập / Đăng ký ngay →</button>
        </div>`;
      }

      return `<div class="assistant-msg ${msg.sender}">
        <div class="assistant-bubble">
          ${msg.is_error ? `<span class="alert" style="display:inline-flex;vertical-align:-2px;margin-right:4px">${svg(svgPaths.alert, 14)}</span>` : ""}${formatAssistantText(msg.text)}
          ${extraHtml}
        </div>
      </div>`;
    })
    .join("");

  const quickPromptsHtml = assistantQuickChips();
  const contextLabel = S.me
    ? `Đang xem: ${esc(titlemap[S.page])}`
    : "Sẵn sàng giải đáp và hỗ trợ";

  rootEl.innerHTML = `
    <section class="assistant-panel" aria-label="Khung chat Trợ lý RoommateMatch" role="region">
      <header class="assistant-panel-header">
        <div class="assistant-header-info">
          <div class="assistant-avatar">${svg(svgPaths.assistantPerson, 20)}</div>
          <div>
            <div class="assistant-title">Trợ lý RoommateMatch</div>
            <div class="assistant-sub"><span class="assistant-dot-live"></span> ${contextLabel}</div>
          </div>
        </div>
        <button type="button" class="assistant-close-btn" data-action="assistant-close" aria-label="Đóng trợ lý" title="Đóng">${svg(svgPaths.close, 15)}</button>
      </header>

      <div class="assistant-body" id="assistant-chat-body">
        ${messagesHtml}
        ${assistantState.isLoading ? `
          <div class="assistant-typing-indicator" role="status">
            <div class="assistant-typing-dots">
              <span></span><span></span><span></span>
            </div>
            <span>Trợ lý đang xử lý...</span>
          </div>
        ` : ""}
        ${quickPromptsHtml}
      </div>

      <footer class="assistant-footer">
        <label class="assistant-consent-label">
          <input type="checkbox" id="assistant-consent" ${assistantState.consent ? "checked" : ""}>
          <span>Bật gợi ý soạn thảo thông minh</span>
        </label>
        <form id="assistant-form" class="assistant-form">
          <input
            type="text"
            class="assistant-input"
            name="assistant_message"
            value="${esc(assistantState.composer)}"
            maxlength="1000"
            aria-label="Câu hỏi cho trợ lý"
            placeholder="Hỏi về sản phẩm hoặc tìm bạn..."
            autocomplete="off"
          >
          <button type="submit" class="assistant-send-btn" ${assistantState.isLoading ? "disabled" : ""}>Gửi</button>
        </form>
      </footer>
    </section>
  `;

  const bodyEl = document.getElementById("assistant-chat-body");
  const editor = composerFocused ? $<HTMLInputElement>('#assistant-form [name="assistant_message"]') : focusedDraft
    ? [...rootEl.querySelectorAll<HTMLTextAreaElement>("textarea[data-assistant-draft]")]
        .find((element) => element.dataset.assistantDraft === focusedDraft)
    : undefined;
  if (editor && (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement)) {
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(focused.selectionStart, focused.selectionEnd, focused.selectionDirection);
  }
  if (consentFocused) $("#assistant-consent")?.focus({ preventScroll: true });
  if (bodyEl) {
    bodyEl.scrollTop = focusedDraft && editor ? oldScrollTop ?? 0 : bodyEl.scrollHeight;
  }
}

function setAssistantOpen(open: boolean) {
  syncAssistantSession();
  assistantState.isOpen = open;
  renderAssistant();
  $(open ? '#assistant-form [name="assistant_message"]' : '[data-action="assistant-toggle"]')?.focus({ preventScroll: true });
}
function publicLandingHandlers() {
  return {
    onAuth: (mode: "login" | "register") => navigateToPublic("auth", mode),
    onListings: () => navigate("listings"),
    onPassMarket: () => navigate("pass-market"),
    onQuickSearch: (scope: "listings" | "pass" | "discover", query: string) => {
      if (scope === "discover") {
        S.smartSearchQuery.discover = query;
        return navigateToPublic("auth", "register");
      }
      void runSmartSearch(scope, query, true);
    },
    onOpenQuickFinder: () => {
      resetQuickFinder("listings");
      render();
    },
    onPrivacy: () => navigateToPublic("privacy"),
    onHome: () => navigateToPublic("landing"),
  };
}

function render() {
  const qfModal = renderQuickFinderModal();
  if (
    (!S.me && !isPublicListingPage(S.page)) ||
    (S.publicView === "auth" && S.loginMode === "reset")
  ) {
    destroyListingsMap();
    if (S.publicView === "auth") {
      cleanupLandingEffects();
      root.innerHTML = auth() + qfModal;
    } else if (S.publicView === "privacy") {
      root.innerHTML = renderPrivacyPage() + qfModal;
      bindLandingBehaviors(root, publicLandingHandlers());
    } else {
      root.innerHTML = renderLandingPage() + qfModal;
      bindLandingBehaviors(root, publicLandingHandlers());
    }
    renderAssistant();
    return;
  }
  cleanupLandingEffects();
  if (S.page !== "setup") lastSetupStepRendered = -1;
  let content = "";
  switch (S.page) {
    case "listings":
      content = listingsPage();
      break;
    case "listing-detail":
      content = listingDetailPage();
      break;
    case "my-listing":
      content = myListingPage();
      break;
    case "pass-market":
      content = passMarketPage();
      break;
    case "pass-detail":
      content = passDetailPage();
      break;
    case "my-pass":
      content = myPassPage();
      break;
    case "contract-scan":
      content = contractScanPage();
      break;
    case "home":
      content = homePage();
      break;
    case "setup":
      content = setupPage();
      break;
    case "discover":
      content = discoverPage();
      break;
    case "saved":
      content = savedPage();
      break;
    case "inbox":
      content = inboxPage();
      break;
    case "chat":
      content = chatPage();
      break;
    case "house":
      content = housePage();
      break;
    case "house-detail":
      content = houseDetailPage();
      break;
    case "referral":
      content = referralPage();
      break;
    case "plans":
      content = plansPage();
      break;
    case "support":
      content = supportPage();
      break;
    case "ticket":
      content = ticketPage();
      break;
    case "profile":
      content = profilePage();
      break;
    case "settings":
      content = settingsPage();
      break;
    case "admin":
      content = adminPage();
      break;
    default:
      content = homePage();
  }
  root.innerHTML = (S.me ? chrome(content) : publicListingsShell(content)) + qfModal;
  if (S.page === "chat") {
    let scroll = $("#chat-area");
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
  }
  if (S.page === "listings" && uxState.listingsViewMode === "map" && S.listingResults && !S.listingLoading && !S.listingError) {
    void mountListingsMap(S.listingResults.listings, listingLink);
  } else {
    destroyListingsMap();
  }
  renderAssistant();
}
async function refreshMe() {
  S.me = await api<ApiResponses["/me"]>("/me");
  syncAssistantSession();
  S.profileDraft = structuredClone(S.me.profile);
  S.lifestyleDraft = { ...S.me.lifestyle_answers };
  if (!S.me.profile.profile_complete) {
    S.profileDraft.active = true;
    S.profileDraft.age = 0;
    for (const { k } of traits) {
      S.profileDraft.habits[k] = 0;
      S.profileDraft.tolerances[k] = [0, 0];
      S.profileDraft.weights[k] = 3;
    }
    restoreSetupDraft();
  }
}
async function loadDiscover() {
  if (!S.me?.profile?.profile_complete) return;
  const owner = S.me.user.id;
  const request = ++discoverRequest;
  const filters = new URLSearchParams({ area: S.area, q: S.search, hometown: S.hometownFilter, show_ineligible: String(S.showOther), verified: String(S.verifiedOnly), sort: S.discoverSort });
  if (S.maxBudget) filters.set("max_budget", String(S.maxBudget));
  const result = await api<ApiResponses["/discover"]>(`/discover?${filters}`);
  if (S.me?.user.id !== owner || discoverRequest !== request) return;
  S.discover = result;
  if (S.page === "discover") {
    const visible = new Set(result.profiles.map((p) => p.id));
    for (const id of S.compareIds) if (!visible.has(id)) S.compareIds.delete(id);
  }
}

async function refreshActivity() {
  const owner = S.me?.user.id;
  if (!owner) return;
  try {
    const activity = await api<ApiResponses["/activity"]>("/activity");
    if (S.me?.user.id !== owner) return;
    S.activity = activity;
    const total = activity.incoming + activity.unread + activity.meetings;
    document
      .querySelectorAll<HTMLElement>("[data-activity-count]")
      .forEach((badge) => {
        badge.hidden = total === 0;
        badge.textContent = total > 99 ? "99+" : String(total);
      });
  } catch {
    // Keep the previous count until the connection is available again.
  }
}

async function loadChat(id: string) {
  const owner = S.me?.user.id;
  const [chat, sim, agreement] = await Promise.all([
    api<ApiResponses["/messages"]>(`/invites/${id}/messages`),
    api<SimulationState>(`/invites/${id}/simulation`).catch((): SimulationState | null => null),
    api<AgreementState>(`/invites/${id}/agreement`).catch((): AgreementState | null => null),
  ]);
  if (S.me?.user.id !== owner || S.page !== "chat" || S.chatId !== id) return;
  const last = chat.messages.at(-1)?.id;
  const seen = S.chat?.messages.at(-1)?.id;
  S.chat = chat;
  if (sim) S.simulation = sim;
  if (agreement) S.agreement = agreement;
  if (last && last !== seen && !document.hidden) {
    try {
      await send(`/invites/${id}/read`, { message_id: last }, "PUT");
    } catch {
      // A read marker failure should not hide the conversation.
    }
  }
  void refreshActivity();
}

async function loadPage(page: Page) {
  try {
    if (page === "listings" || page === "listing-detail" || page === "my-listing") {
      await loadListingPage(page);
      return;
    }
    if (page === "pass-market" || page === "pass-detail" || page === "my-pass") {
      await loadPassPage(page);
      return;
    }
    if (page === "discover") await loadDiscover();
    if (page === "home" && S.me?.profile.profile_complete) {
      const owner = S.me.user.id;
      const [results, listingRes] = await Promise.all([
        api<ApiResponses["/discover"]>("/discover"),
        api<{ listings: RoomListing[] }>("/listings?offset=0").catch((): null => null),
        refreshActivity(),
      ]);
      if (S.me?.user.id !== owner) return;
      S.recommendations = results;
      S.homeListings = listingRes?.listings ?? null;
    }
    if (page === "saved" && S.me?.profile.profile_complete)
      S.savedProfiles = await api<ApiResponses["/discover"]>(
        "/discover?saved=true",
      );
    if (page === "inbox") {
      S.invites = await api<ApiResponses["/invites"]>("/invites");
      void refreshActivity();
    }
    if (page === "house")
      S.houses = (await api<ApiResponses["/households"]>("/households")).houses;
    if (page === "house-detail" && S.houseId)
      S.house = await api<ApiResponses["/household"]>(
        "/households/" + encodeURIComponent(S.houseId),
      );
    if (page === "referral")
      S.referrals = await api<ApiResponses["/referrals"]>("/referrals");
    if (page === "plans") S.plans = await api<ApiResponses["/plans"]>("/plans");
    if (page === "support")
      S.support = await api<ApiResponses["/support"]>("/support");
    if (page === "ticket" && S.ticketId)
      S.ticket = await api<ApiResponses["/ticket"]>("/support/" + S.ticketId);
    if (page === "profile") {
      const owner = S.me?.user.id;
      const verification = await api<ApiResponses["/student-verification"]>(
        "/student-verification",
      );
      if (owner && S.me?.user.id === owner) {
        S.verification = verification;
        const panel = $("#student-verification");
        if (S.page === "profile" && panel)
          panel.outerHTML = studentVerificationPanel();
      }
      return;
    }
    if (page === "admin" && S.me?.user?.is_admin) {
      const owner = S.me.user.id;
      const filter = S.adminUserFilter;
      const [overview, verification, users, feedbackStats] = await Promise.all([
        api<ApiResponses["/admin/overview"]>("/admin/overview"),
        api<ApiResponses["/admin/student-verifications"]>(
          "/admin/student-verifications",
        ),
        fetchAdminUsers(filter),
        api<ApiResponses["/admin/invite-feedback-stats"]>(
          "/admin/invite-feedback-stats",
        ),
      ]);
      if (S.me?.user.id !== owner || S.page !== "admin") return;
      S.admin = overview;
      S.verificationQueue = verification;
      if (S.adminUserFilter === filter) S.adminUsers = users;
      S.inviteFeedbackStats = feedbackStats;
    }
    if (page === "chat" && S.chatId) await loadChat(S.chatId);
    if (S.page !== page) return;
    render();
  } catch (e) {
    notify(e.message, true);
  }
}

let listingRequest = 0;
async function loadListingPage(page: Page) {
  const request = ++listingRequest;
  const current = () => request === listingRequest && page === S.page;
  S.listingLoading = true;
  S.listingError = "";
  if (page === "listing-detail") {
    S.listingDetail = null;
    uxState.activeGalleryIndex = 0;
    uxState.nearbyPassItems = [];
    uxState.nearbyPassForId = "";
  }
  render();
  try {
    if (page === "listings") {
      const { kind, listing_type, q, max_price, offset } = S.listingFilters;
      const params = new URLSearchParams({ kind, listing_type, q, offset: String(offset) });
      if (max_price) params.set("max_price", max_price);
      const result = await api<NonNullable<ViewState["listingResults"]>>(`/listings?${params}`);
      if (current()) S.listingResults = result;
    } else {
      const mine = S.me ? api<{ listing: RoomListing | null }>("/listings/mine") : Promise.resolve({ listing: null });
      const [owner, detail] = await Promise.all([
        mine,
        page === "listing-detail" ? api<{ listing: RoomListing }>(`/listings/${encodeURIComponent(S.listingId)}`) : null,
      ]);
      if (current()) {
        S.myListing = owner.listing;
        S.listingDetail = detail?.listing ?? null;
        if (page === "listing-detail" && detail?.listing) {
          const areaQuery = encodeURIComponent(detail.listing.area);
          void api<ApiResponses["/pass-items"]>(`/pass-items?q=${areaQuery}`)
            .then((passRes) => {
              if (current() && passRes.items.length) {
                uxState.nearbyPassItems = passRes.items.slice(0, 3);
                uxState.nearbyPassForId = detail.listing.id;
                render();
                return null;
              }
              return api<ApiResponses["/pass-items"]>("/pass-items?offset=0").then((fallbackRes) => {
                if (current() && fallbackRes.items.length) {
                  uxState.nearbyPassItems = fallbackRes.items.slice(0, 3);
                  uxState.nearbyPassForId = detail.listing.id;
                  render();
                }
              });
            })
            .catch(() => {});
        }
      }
    }
  } catch (error) {
    if (current()) S.listingError = error instanceof Error ? error.message : "Vui lòng thử lại.";
  } finally {
    if (current()) {
      S.listingLoading = false;
      render();
    }
  }
}

let passRequest = 0;
async function loadPassPage(page: Page) {
  const request = ++passRequest;
  const current = () => request === passRequest && page === S.page;
  S.passLoading = true;
  S.passError = "";
  if (page === "pass-detail") S.passDetail = null;
  render();
  try {
    if (page === "pass-market") {
      const { category, condition, area, q, max_price, free_only, offset } = S.passFilters;
      const params = new URLSearchParams({
        category,
        condition,
        area,
        q,
        offset: String(offset),
      });
      if (max_price) params.set("max_price", max_price);
      if (free_only) params.set("free_only", "1");
      const result = await api<ApiResponses["/pass-items"]>(`/pass-items?${params}`);
      if (current()) S.passResults = result;
    } else if (page === "pass-detail" && S.passId) {
      const result = await api<ApiResponses["/pass-item"]>(
        `/pass-items/${encodeURIComponent(S.passId)}`,
      );
      if (current()) S.passDetail = result;
    } else if (page === "my-pass" && S.me) {
      const result = await api<ApiResponses["/pass-items/mine"]>("/pass-items/mine");
      if (current()) S.myPassItems = result.items;
    }
  } catch (error) {
    if (current()) S.passError = error instanceof Error ? error.message : "Vui lòng thử lại.";
  } finally {
    if (current()) {
      S.passLoading = false;
      render();
    }
  }
}

function fetchAdminUsers(filter: ViewState["adminUserFilter"]) {
  return api<ApiResponses["/admin/users"]>(
    `/admin/users?${new URLSearchParams({
      q: filter.q,
      status: filter.status,
      page: String(filter.page),
    })}`,
  );
}

async function filterAdminUsers(filter: ViewState["adminUserFilter"]) {
  const owner = S.me?.user.id;
  S.adminUserFilter = filter;
  const result = await fetchAdminUsers(filter);
  if (
    S.me?.user.id !== owner ||
    S.page !== "admin" ||
    S.adminUserFilter !== filter
  )
    return;
  S.adminUsers = result;
  render();
}

function resetAdmin() {
  S.admin = null;
  S.adminUsers = null;
  S.verificationQueue = null;
  S.adminSection = "users";
  S.adminUserFilter = { q: "", status: "all", page: 1 };
}
async function navigate(page: Page) {
  return setPage(page);
}
async function perform(action: string, el: HTMLElement) {
  const id = el.dataset.id,
    kind = el.dataset.status;
  try {
    if (action === "go-back") {
      const fallback = (el.dataset.value && Object.hasOwn(titlemap, el.dataset.value)
        ? el.dataset.value
        : "home") as Page;
      if (S.pageHistory.length > 0) {
        const prev = S.pageHistory.pop()!;
        restoreHistoryEntry(prev);
        await setPage(prev.appPage, false);
        history.replaceState(currentHistoryEntry(), "", buildPageUrl(prev.appPage));
        return;
      }
      return navigate(fallback);
    }
    if (action === "listing-goal-preset") {
      const form = $<HTMLFormElement>("#listing-form");
      if (!form) return;
      saveListingDraftFromForm(form);
      const nextKind = id === "has-room" || id === "seek-together" ? id : "has-room";
      const nextType: RoomListingType =
        kind === "full-room" || kind === "sublease" || kind === "roommate" ? kind : "roommate";
      if (S.listingDraft) {
        S.listingDraft.kind = nextKind;
        S.listingDraft.spec_listing_type = nextType;
        writeStorageJson(draftStorageKey("listing"), S.listingDraft);
      }
      if (assistantState.listingEditor?.fields) {
        assistantState.listingEditor.fields.kind = nextKind;
      }
      render();
      return;
    }
    if (action === "listing-quick-fill") {
      const form = $<HTMLFormElement>("#listing-form");
      const val = el.dataset.value ?? "";
      if (!form || !id) return;
      const ctrl = form.querySelector<HTMLInputElement>(`[name="${id}"]`);
      if (ctrl) ctrl.value = val;
      saveListingDraftFromForm(form);
      render();
      return;
    }
    if (action === "clear-listing-draft") {
      if (!confirm("Xóa bản nháp tin phòng đang nhập dở?")) return;
      clearListingDraft();
      S.listingOptionalOpen = false;
      render();
      notify("Đã xóa bản nháp tin phòng.");
      return;
    }
    if (action === "pass-quick-fill") {
      const form = $<HTMLFormElement>("#pass-create-form");
      const val = el.dataset.value ?? "";
      if (!form || !id) return;
      const ctrl = form.querySelector<HTMLInputElement>(`[name="${id}"]`);
      if (ctrl) ctrl.value = val;
      if (id === "price" && val === "0") {
        const condCtrl = form.querySelector<HTMLSelectElement>('[name="condition"]');
        if (condCtrl) condCtrl.value = "free";
      }
      savePassDraftFromForm(form);
      render();
      return;
    }
    if (action === "clear-pass-draft") {
      if (!confirm("Xóa bản nháp món đồ pass đang nhập dở?")) return;
      clearPassDraft();
      S.passOptionalOpen = false;
      render();
      notify("Đã xóa bản nháp tin pass.");
      return;
    }
    if (action === "assistant-toggle") {
      setAssistantOpen(true);
      return;
    }
    if (action === "assistant-close") {
      setAssistantOpen(false);
      return;
    }
    if (action === "assistant-chip") {
      const prompt = el.dataset.prompt;
      if (prompt) void sendAssistantMessage(prompt);
      return;
    }
    if (action === "assistant-open-listing" && id) {
      syncAssistantSession();
      const draft = assistantState.messages.find((message) => message.id === id)?.listingDraft;
      if (!draft || !S.me) return;
      assistantState.listingEditor = draft;
      assistantState.isOpen = false;
      return navigate("my-listing");
    }
    if (action === "assistant-discard-listing") {
      const editor = assistantState.listingEditor;
      if (!editor) return;
      const message = assistantState.messages.find((message) => message.listingDraft === editor);
      if (message) {
        message.listingDraft = undefined;
        message.text = "Đã bỏ bản nháp tin ở ghép.";
      }
      assistantState.listingEditor = undefined;
      render();
      return;
    }
    if (action === "go-landing") {
      return navigateToPublic("landing");
    }
    if (action === "go-register") {
      S.listingReturn = S.page === "listing-detail" ? S.listingId : "all";
      return navigateToPublic("auth", "register");
    }
    if (action === "assistant-go-login") {
      assistantState.isOpen = false;
      renderAssistant();
      return navigateToPublic("auth", "login");
    }
    if (action === "assistant-save-card" || action === "assistant-invite-card") {
      const { idx, searchToken } = el.dataset;
      const command = action === "assistant-save-card" ? "Lưu" : "Gửi lời mời cho";
      if (idx && searchToken) void sendAssistantMessage(`${command} người thứ ${idx}`, { searchToken });
      return;
    }
    if (action === "assistant-compose-message" && id) {
      syncAssistantSession();
      assistantState.isOpen = true;
      void sendAssistantMessage(el.dataset.prompt || "Soạn tin nhắn", { inviteId: id });
      return;
    }
    if (action === "assistant-confirm-action") {
      const msgId = el.dataset.msgId;
      if (msgId) void confirmAssistantAction(msgId);
      return;
    }
    if (action === "assistant-cancel-action") {
      const msgId = el.dataset.msgId;
      if (msgId) {
        const msg = assistantState.messages.find((m) => m.id === msgId);
        if (msg && !msg.confirmed) {
          msg.text = msg.messageDraft ? "Đã bỏ bản nháp tin nhắn." : "Đã hủy yêu cầu gửi lời mời.";
          msg.preview = undefined;
          msg.messageDraft = undefined;
          renderAssistant();
        }
      }
      return;
    }

    if (action === "extract-profile") {
      // Trang Hồ sơ của tôi: giữ lại những gì người dùng vừa gõ trước khi render lại.
      if (S.page === "profile") copyProfileDraftFromForm();
      const textEl = $<HTMLTextAreaElement>("#ai-extract-text");
      const consentEl = $<HTMLInputElement>("#ai-extract-consent");
      const textVal = (textEl?.value ?? S.aiExtractText).trim();
      const consentVal = consentEl ? consentEl.checked : S.aiExtractConsent;

      S.aiExtractText = textEl?.value ?? S.aiExtractText;
      S.aiExtractConsent = consentVal;

      if (textVal.length < 10 || textVal.length > 1500) {
        S.aiExtractError = "Đoạn văn cần từ 10 đến 1500 ký tự.";
        render();
        return;
      }
      if (!consentVal) {
        S.aiExtractError = "Vui lòng xác nhận đồng ý gửi đoạn văn đã ẩn thông tin cá nhân.";
        render();
        return;
      }

      S.aiExtractLoading = true;
      S.aiExtractError = "";
      render();

      try {
        const res = await api<ExtractedProfileResponse>("/ai/extract-profile", {
          method: "POST",
          body: JSON.stringify({ text: textVal, consent: true }),
        });

        S.aiExtracted = res;
        S.aiExtractRemoved = res.removed || [];
        S.aiExtractSource = res.source;

        if (!S.profileDraft && S.me) {
          S.profileDraft = structuredClone(S.me.profile);
        }

        if (S.profileDraft) {
          const d = res.draft;
          if (d.area != null) S.profileDraft.area = d.area;
          if (d.budget_min != null) S.profileDraft.budget_min = d.budget_min;
          if (d.budget_max != null) S.profileDraft.budget_max = d.budget_max;
          if (d.move_days != null) S.profileDraft.move_days = d.move_days;
          if (d.smoking != null) S.profileDraft.smoking = d.smoking;
          if (d.no_smoking != null) S.profileDraft.no_smoking = d.no_smoking;
          if (d.pets != null) S.profileDraft.pets = d.pets;
          if (d.no_pets != null) S.profileDraft.no_pets = d.no_pets;

          if (d.habits) {
            for (const { k } of traits) {
              if (d.habits[k] != null) {
                S.profileDraft.habits[k] = d.habits[k]!;
              }
            }
          }

          if (d.tolerances) {
            for (const { k } of traits) {
              if (d.tolerances[k] != null) {
                S.profileDraft.tolerances[k] = d.tolerances[k]!;
              }
            }
          }
        }

        notify("Đã điền thông tin vào hồ sơ. Vui lòng kiểm tra lại và bấm Lưu.");
      } catch (err: any) {
        S.aiExtractError = err?.message || "Không thể phân tích đoạn văn.";
      } finally {
        S.aiExtractLoading = false;
        render();
      }
      return;
    }
    if (action === "clear-ai-extract") {
      S.aiExtracted = null;
      S.aiExtractRemoved = [];
      S.aiExtractError = "";
      S.aiExtractSource = null;
      render();
      return;
    }

    if (action === "menu") {
      const setup = $<HTMLFormElement>("#setup-form");
      if (setup) copySetupFields(formValues(setup));
      else if (S.page === "profile") copyProfileDraftFromForm();
      S.mobile = !S.mobile;
      render();
      return;
    }
    if (action === "close-mobile-menu") {
      const setup = $<HTMLFormElement>("#setup-form");
      if (setup) copySetupFields(formValues(setup));
      else if (S.page === "profile") copyProfileDraftFromForm();
      S.mobile = false;
      render();
      return;
    }
    if (action === "switch-profile-tab") {
      const tab = el.dataset.tab as ViewState["profileTab"] | undefined;
      if (!tab || !["basics", "habits", "lifestyle", "verification"].includes(tab)) return;
      copyProfileDraftFromForm();
      S.profileTab = tab;
      render();
      if (tab === "verification" && !S.verification) void loadPage("profile");
      return;
    }
    if (action === "clear-scenario" && id) {
      const sc = scenarios.find((s) => s.id === id);
      if (sc) {
        delete S.lifestyleDraft[sc.id];
        render();
        syncProfileProgressUi();
      }
      return;
    }
    if (action === "ux-open-qf") {
      const goal = (el.dataset.value as QuickFinderGoal) || "listings";
      resetQuickFinder(goal);
      render();
      return;
    }
    if (action === "qf-close") {
      uxState.quickFinder.open = false;
      render();
      return;
    }
    if (action === "qf-back") {
      uxState.quickFinder.step = Math.max(0, uxState.quickFinder.step - 1) as 0 | 1 | 2 | 3;
      render();
      return;
    }
    if (action === "qf-pick-goal") {
      const val = (el.dataset.value as QuickFinderGoal) || "listings";
      uxState.quickFinder.goal = val;
      uxState.quickFinder.budgetValue = "";
      uxState.quickFinder.preference = "";
      uxState.quickFinder.step = 1;
      render();
      return;
    }
    if (action === "qf-pick-hub") {
      uxState.quickFinder.hubQuery = el.dataset.value || "";
      uxState.quickFinder.hubArea = el.dataset.status || "";
      uxState.quickFinder.step = 2;
      render();
      return;
    }
    if (action === "qf-pick-budget") {
      uxState.quickFinder.budgetValue = el.dataset.value ?? "";
      uxState.quickFinder.step = 3;
      render();
      return;
    }
    if (action === "qf-finish") {
      const pref = el.dataset.value ?? "";
      uxState.quickFinder.preference = pref;
      uxState.quickFinder.open = false;
      const qf = uxState.quickFinder;
      if (qf.goal === "listings") {
        S.listingFilters = {
          kind: "",
          listing_type: pref,
          q: qf.hubQuery,
          max_price: qf.budgetValue,
          offset: 0,
        };
        uxState.listingsViewMode = "list";
        return await navigate("listings");
      }
      if (qf.goal === "pass") {
        const freeOnly = qf.budgetValue === "0";
        S.passFilters = {
          category: pref,
          condition: "",
          area: qf.hubArea,
          q: qf.hubQuery,
          max_price: freeOnly ? "" : qf.budgetValue,
          free_only: freeOnly,
          offset: 0,
        };
        return await navigate("pass-market");
      }
      S.area = qf.hubArea;
      S.search = qf.hubQuery && qf.hubQuery !== qf.hubArea ? qf.hubQuery : "";
      S.maxBudget = qf.budgetValue ? Math.round(Number(qf.budgetValue) / 1000) : 0;
      S.verifiedOnly = pref === "verified";
      S.discoverSort = pref === "newest" ? "newest" : "match";
      if (!S.me) {
        S.authNotice = "Tạo tài khoản hoặc đăng nhập để xem những bạn ở ghép hợp bộ lọc vừa chọn.";
        return navigateToPublic("auth", "register");
      }
      if (!S.me.profile.profile_complete) return await navigate("setup");
      return await navigate("discover");
    }
    if (action === "ux-open-sheet" && id) {
      uxState.filterSheetOpen =
        uxState.filterSheetOpen === id ? null : (id as "listings" | "pass" | "discover");
      render();
      return;
    }
    if (action === "ux-close-sheet") {
      uxState.filterSheetOpen = null;
      render();
      return;
    }
    if (action === "ux-listing-view") {
      const mode = el.dataset.value === "map" ? "map" : "list";
      uxState.listingsViewMode = mode;
      render();
      return;
    }
    if (action === "ux-map-uni" && id) {
      uxState.mapUniId = id;
      render();
      return;
    }
    if (action === "ux-map-radius") {
      uxState.mapRadiusKm = el.dataset.value === "1.5" ? 1.5 : 3;
      render();
      return;
    }
    if (action === "ux-map-transit") {
      uxState.mapShowTransit = !uxState.mapShowTransit;
      render();
      return;
    }
    if (action === "ux-gallery-pick" && id) {
      uxState.activeGalleryIndex = Math.max(0, Number(id) || 0);
      render();
      return;
    }
    if (action === "ux-listing-chip" && id) {
      const chip = LISTING_QUICK_CHIPS[Number(id)];
      if (!chip) return;
      if (chip.query !== undefined) {
        const same = S.listingFilters.q.toLowerCase() === chip.query.toLowerCase();
        S.listingFilters.q = same ? "" : chip.query;
      }
      if (chip.maxPrice !== undefined) {
        S.listingFilters.max_price = S.listingFilters.max_price === chip.maxPrice ? "" : chip.maxPrice;
      }
      S.listingFilters.offset = 0;
      return await loadListingPage("listings");
    }
    if (action === "ux-listing-budget") {
      S.listingFilters.max_price = el.dataset.value ?? "";
      S.listingFilters.offset = 0;
      return await loadListingPage("listings");
    }
    if (action === "ux-area-shortcut") {
      const val = el.dataset.value ?? "";
      S.listingFilters.q = S.listingFilters.q.toLowerCase() === val.toLowerCase() ? "" : val;
      S.listingFilters.offset = 0;
      return await loadListingPage("listings");
    }
    if (action === "ux-reset-listings") {
      S.listingFilters = { q: "", kind: "", listing_type: "", max_price: "", offset: 0 };
      S.smartSearchQuery.listings = "";
      S.smartSearchChips.listings = [];
      return await loadListingPage("listings");
    }
    if (action === "ux-pass-shortcut") {
      if (kind === "free") {
        S.passFilters.free_only = !S.passFilters.free_only;
      } else if (kind === "category") {
        const val = (el.dataset.value ?? "") as PassCategory | "";
        S.passFilters.category = S.passFilters.category === val ? "" : val;
      }
      S.passFilters.offset = 0;
      return await loadPassPage("pass-market");
    }
    if (action === "ux-reset-pass") {
      S.passFilters = { q: "", category: "", condition: "", area: "", max_price: "", free_only: false, offset: 0 };
      S.smartSearchQuery.pass = "";
      S.smartSearchChips.pass = [];
      return await loadPassPage("pass-market");
    }
    if (action === "ux-pass-chip" && id) {
      const chip = PASS_QUICK_CHIPS[Number(id)];
      if (!chip) return;
      if (chip.freeOnly) S.passFilters.free_only = !S.passFilters.free_only;
      if (chip.maxPrice !== undefined) S.passFilters.max_price = S.passFilters.max_price === chip.maxPrice ? "" : chip.maxPrice;
      if (chip.category !== undefined) S.passFilters.category = S.passFilters.category === chip.category ? "" : chip.category;
      if (chip.query !== undefined) S.passFilters.q = S.passFilters.q.toLowerCase() === chip.query.toLowerCase() ? "" : chip.query;
      S.passFilters.offset = 0;
      return await loadPassPage("pass-market");
    }
    if (action === "ux-pass-budget") {
      S.passFilters.max_price = el.dataset.value ?? "";
      S.passFilters.free_only = false;
      S.passFilters.offset = 0;
      return await loadPassPage("pass-market");
    }
    if (action === "ux-discover-chip" && id) {
      const chip = DISCOVER_QUICK_CHIPS[Number(id)];
      if (!chip) return;
      if (chip.area !== undefined) S.area = S.area === chip.area ? "" : chip.area;
      if (chip.query !== undefined) S.search = S.search.toLowerCase() === chip.query.toLowerCase() ? "" : chip.query;
      if (chip.maxPrice !== undefined) S.maxBudget = S.maxBudget === Number(chip.maxPrice) ? 0 : Number(chip.maxPrice);
      await loadDiscover();
      render();
      return;
    }
    if (action === "ux-discover-budget") {
      S.maxBudget = Number(el.dataset.value || 0);
      await loadDiscover();
      render();
      return;
    }
    if (action === "filter-listing-type") {
      S.listingFilters.listing_type = kind || "";
      S.listingFilters.offset = 0;
      return loadListingPage("listings");
    }
    if (action === "copy-missing-questions" && S.listingDetail?.missing_to_ask?.length) {
      const lines = [
        `Chào bạn, mình quan tâm tin "${S.listingDetail.title}". Cho mình hỏi thêm vài mục còn thiếu trước khi qua xem phòng nhé:`,
        ...S.listingDetail.missing_to_ask.map((m, idx) => `${idx + 1}. ${m} cụ thể thế nào ạ?`),
      ].join("\n");
      await navigator.clipboard.writeText(lines);
      notify("Đã sao chép danh sách câu hỏi gửi chủ tin.");
      return;
    }
    if (action === "view-pass" && id) {
      S.passId = id;
      return navigate("pass-detail");
    }
    if (action === "pass-auth" || (action === "manage-pass" && !S.me)) {
      S.passReturn = action === "manage-pass" ? "manage" : S.page === "pass-detail" ? S.passId : "all";
      return navigateToPublic("auth", "login");
    }
    if (action === "manage-pass") return navigate("my-pass");
    if (action === "reload-pass") return loadPassPage(S.page);
    if (action === "pass-page") {
      S.passFilters.offset = Math.max(0, S.passFilters.offset + Number(id) * 24);
      window.scrollTo({ top: 0, behavior: "instant" });
      return loadPassPage("pass-market");
    }
    if (action === "share-pass" && S.passId) {
      await navigator.clipboard.writeText(new URL(passItemLink(S.passId), location.origin).href);
      notify("Đã sao chép link món đồ pass.");
      return;
    }
    if (action === "report-pass" && S.passId) {
      S.dialog = { type: "report-pass", id: S.passId };
      render();
      return;
    }
    if (action === "pass-status" && id && kind) {
      await send(`/pass-items/${encodeURIComponent(id)}`, { status: kind }, "PUT");
      notify(`Đã cập nhật trạng thái: ${passStatusLabels[kind as PassStatus] || kind}.`);
      return loadPassPage(S.page);
    }
    if (action === "delete-pass" && id) {
      if (!confirm("Xóa tin pass đồ này?")) return;
      await api(`/pass-items/${encodeURIComponent(id)}`, { method: "DELETE" });
      notify("Đã xóa tin pass đồ.");
      return navigate(S.page === "pass-detail" ? "pass-market" : "my-pass");
    }
    if (action === "run-pass-helper") {
      const form = $<HTMLFormElement>("#pass-create-form");
      if (!form) return;
      savePassDraftFromForm(form);
      const d = formValues(form);
      if (!d.title?.trim() || d.title.trim().length < 3) {
        return notify("Hãy nhập tên món đồ (ít nhất 3 ký tự) trước khi gợi ý.", true);
      }
      S.passHelperLoading = true;
      render();
      try {
        const res = await send<ApiResponses["/ai/pass-helper"]>("/ai/pass-helper", {
          title: d.title,
          category: d.category,
          condition: d.condition,
          original_price: d.original_price ? Number(d.original_price) : null,
          months_used: d.months_used ? Number(d.months_used) : null,
          area: d.area || "",
          consent: true,
        });
        S.passHelperResult = res;
        S.passHelperLoading = false;
        const midPrice = Math.round(((res.suggested_min + res.suggested_max) / 2) / 10000) * 10000;
        if (S.passDraft) {
          S.passDraft.price = String(midPrice);
          S.passDraft.description = res.description;
          S.passDraftDirty = true;
          writeStorageJson(draftStorageKey("pass"), S.passDraft);
        }
        S.passOptionalOpen = true;
        render();
        notify("Đã gợi ý khoảng giá pass và điền sẵn mô tả. Bạn có thể chỉnh sửa lại trước khi đăng.");
      } catch (err) {
        S.passHelperLoading = false;
        render();
        notify(err instanceof Error ? err.message : "Chưa gợi ý được lúc này.", true);
      }
      return;
    }
    if (action === "smart-search-clear" && id) {
      const scope = id as "discover" | "listings" | "pass";
      S.smartSearchQuery[scope] = "";
      S.smartSearchChips[scope] = [];
      if (scope === "discover") {
        S.area = "";
        S.maxBudget = 0;
        S.verifiedOnly = false;
        S.search = "";
        return loadPage("discover");
      }
      if (scope === "listings") {
        S.listingFilters = { kind: "", listing_type: "", q: "", max_price: "", offset: 0 };
        return loadListingPage("listings");
      }
      S.passFilters = { category: "", condition: "", area: "", q: "", max_price: "", free_only: false, offset: 0 };
      return loadPassPage("pass-market");
    }
    if (action === "whatif-apply") {
      const areaVal = el.dataset.area || "";
      const fieldVal = el.dataset.field || "";
      if (areaVal) {
        S.area = areaVal;
        S.showOther = true;
        notify(`Đang mở rộng xem thêm các hồ sơ ở ${areaVal}.`);
        return loadPage("discover");
      }
      if (fieldVal) {
        S.profileTab = fieldVal.startsWith("tolerances") ? "habits" : "basics";
        notify("Bạn có thể điều chỉnh nhanh mục này ngay tại Hồ sơ.");
        return navigate("profile");
      }
      return;
    }
    if (action === "vision-fill-listing") {
      const form = $<HTMLFormElement>("#listing-form");
      if (form) saveListingDraftFromForm(form);
      const input = $<HTMLInputElement>("#listing-photo-input");
      const file = input?.files?.[0];
      if (!file) return notify("Hãy chọn 1 ảnh phòng trước khi quét.", true);
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        return notify("Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.", true);
      }
      if (file.size > 4 * 1024 * 1024) return notify("Ảnh vượt quá 4 MB.", true);
      S.visionLoading = true;
      render();
      try {
        const res = await api<ApiResponses["/ai/vision-listing"]>("/ai/vision-fill/listing", {
          method: "POST",
          body: file,
          headers: { "Content-Type": file.type },
        });
        S.visionLoading = false;
        if (S.listingDraft) {
          if (!S.listingDraft.title.trim()) S.listingDraft.title = res.title;
          S.listingDraft.description = res.description;
          if (res.room_style) S.listingDraft.spec_room_style = res.room_style;
          if (res.amenities?.length) {
            const merged = new Set([...S.listingDraft.amenities, ...res.amenities]);
            S.listingDraft.amenities = Array.from(merged);
          }
          S.listingDraftDirty = true;
          writeStorageJson(draftStorageKey("listing"), S.listingDraft);
        }
        if (res.room_style || res.amenities?.length) {
          S.listingOptionalOpen = true;
        }
        render();
        notify(`Đã điền sẵn từ ảnh. ${res.tip}`);
      } catch (err) {
        S.visionLoading = false;
        render();
        notify(err instanceof Error ? err.message : "Chưa quét được ảnh lúc này.", true);
      }
      return;
    }
    if (action === "vision-fill-pass") {
      const form = $<HTMLFormElement>("#pass-create-form");
      if (form) savePassDraftFromForm(form);
      const input = $<HTMLInputElement>("#pass-vision-input");
      const file = input?.files?.[0];
      if (!file) return notify("Hãy chọn 1 ảnh món đồ trước khi quét.", true);
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        return notify("Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.", true);
      }
      if (file.size > 4 * 1024 * 1024) return notify("Ảnh vượt quá 4 MB.", true);
      S.visionLoading = true;
      render();
      try {
        const res = await api<ApiResponses["/ai/vision-pass"]>("/ai/vision-fill/pass", {
          method: "POST",
          body: file,
          headers: { "Content-Type": file.type },
        });
        S.visionLoading = false;
        const mid = Math.round(((res.suggested_min + res.suggested_max) / 2) / 10000) * 10000;
        if (S.passDraft) {
          S.passDraft.title = res.title;
          S.passDraft.category = res.category;
          S.passDraft.condition = res.condition;
          S.passDraft.price = String(mid);
          S.passDraft.description = res.description;
          S.passDraftDirty = true;
          writeStorageJson(draftStorageKey("pass"), S.passDraft);
        }
        render();
        notify(`Đã nhận diện món đồ và gợi ý giá (${money(res.suggested_min)} – ${money(res.suggested_max)}).`);
      } catch (err) {
        S.visionLoading = false;
        render();
        notify(err instanceof Error ? err.message : "Chưa nhận diện được ảnh.", true);
      }
      return;
    }
    if (action === "upload-media-photo" && id && kind) {
      const inputSel = kind === "listing" ? "#listing-photo-input" : "#pass-detail-photo-input";
      const file = $<HTMLInputElement>(inputSel)?.files?.[0];
      if (!file) return notify("Hãy chọn một tấm ảnh trước khi tải lên.", true);
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        return notify("Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.", true);
      }
      if (file.size > 4 * 1024 * 1024) return notify("Ảnh vượt quá 4 MB.", true);
      S.photoUploading = true;
      render();
      try {
        await api(`/media/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`, {
          method: "POST",
          body: file,
          headers: { "Content-Type": file.type },
        });
        S.photoUploading = false;
        notify("Đã tải ảnh lên tin.");
        if (kind === "listing") return loadListingPage("my-listing");
        return loadPassPage("pass-detail");
      } catch (err) {
        S.photoUploading = false;
        render();
        notify(err instanceof Error ? err.message : "Không thể tải ảnh lên.", true);
      }
      return;
    }
    if (action === "delete-media-photo" && id) {
      await api(`/media/${encodeURIComponent(id)}`, { method: "DELETE" });
      notify("Đã gỡ ảnh khỏi tin.");
      if (S.page === "my-listing") return loadListingPage("my-listing");
      if (S.page === "pass-detail") return loadPassPage("pass-detail");
      return;
    }
    if (action === "contract-scan-photo") {
      const file = $<HTMLInputElement>("#contract-photo-input")?.files?.[0];
      if (!file) return notify("Hãy chọn ảnh chụp hợp đồng hoặc bảng phí trước.", true);
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        return notify("Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.", true);
      }
      if (file.size > 4 * 1024 * 1024) return notify("Ảnh vượt quá 4 MB.", true);
      const note = $<HTMLTextAreaElement>('#contract-scan-form textarea[name="text"]')?.value.trim() || "";
      S.contractText = note;
      S.contractLoading = true;
      render();
      try {
        const res = await api<ContractScanResponse>("/ai/contract-scan/photo", {
          method: "POST",
          body: file,
          headers: {
            "Content-Type": file.type,
            ...(note ? { "X-Contract-Note": encodeURIComponent(note.slice(0, 800)) } : {}),
          },
        });
        S.contractResult = res;
        S.contractLoading = false;
        render();
        notify("Đã rà soát xong các điều khoản từ ảnh.");
      } catch (err) {
        S.contractLoading = false;
        render();
        notify(err instanceof Error ? err.message : "Không thể đọc ảnh hợp đồng.", true);
      }
      return;
    }
    if (action === "copy-contract-questions" && S.contractResult?.questions.length) {
      await navigator.clipboard.writeText(
        S.contractResult.questions.map((q, i) => `${i + 1}. ${q}`).join("\n"),
      );
      notify("Đã sao chép danh sách câu hỏi gửi chủ nhà.");
      return;
    }
    if (action === "chat-quick-pill") {
      const msgText = el.dataset.text || "";
      const input = $<HTMLInputElement>('#chat-form input[name="body"]');
      if (input && msgText) {
        input.value = msgText;
        if (S.chatId) S.chatDrafts.set(S.chatId, msgText);
        input.focus();
      }
      return;
    }
    if (action === "copy-direct-invite" && S.directInvite) {
      await navigator.clipboard.writeText(new URL(S.directInvite.url, location.origin).href);
      notify("Đã sao chép link mời bạn cùng phòng.");
      return;
    }
    if (action === "start-checkin" && S.houseId && kind) {
      const triggerNote =
        kind === "change"
          ? (prompt("Thay đổi mới cần hai bạn cùng xem lại (ví dụ: Đổi ca làm tối, dự định nuôi mèo...):") || "").trim()
          : "";
      await send(`/households/${encodeURIComponent(S.houseId)}/checkins`, {
        kind,
        trigger_note: triggerNote,
      });
      notify("Đã mở phiên Check-in riêng tư. Hãy trả lời phần của bạn bên dưới nhé.");
      return loadPage("house-detail");
    }
    if (action === "apply-checkin-clause" && S.houseId && id) {
      const topic = el.dataset.topic || "";
      const clause = el.dataset.clause || "";
      if (!clause) return;
      await send(`/households/${encodeURIComponent(S.houseId)}/checkins/${encodeURIComponent(id)}/apply-clause`, {
        topic,
        clause,
      });
      notify("Đã lưu điều khoản vào Thỏa thuận sinh hoạt của nhà.");
      return loadPage("house-detail");
    }
    if (action === "view-listing" && id) {
      S.listingId = id;
      return navigate("listing-detail");
    }
    if (action === "listing-auth" || (action === "manage-listing" && !S.me)) {
      S.listingReturn = action === "manage-listing" ? "manage" : S.page === "listing-detail" ? S.listingId : "all";
      return navigateToPublic("auth", "login");
    }
    if (action === "manage-listing") return navigate("my-listing");
    if (action === "setup-listing") {
      S.listingReturn = "manage";
      return navigate("setup");
    }
    if (action === "report-listing" && S.listingId) {
      S.dialog = { type: "report-listing", id: S.listingId };
      render();
      return;
    }
    if (action === "reload-listings") return loadListingPage(S.page);
    if (action === "listing-page") {
      S.listingFilters.offset = Math.max(0, S.listingFilters.offset + Number(id) * 24);
      window.scrollTo({ top: 0, behavior: "instant" });
      return loadListingPage("listings");
    }
    if (action === "share-listing" && S.listingId) {
      await navigator.clipboard.writeText(new URL(listingLink(S.listingId), location.origin).href);
      notify("Đã sao chép link tin.");
      return;
    }
    if (action === "close-listing") {
      if (!confirm("Đóng tin ở ghép này?")) return;
      await api("/listings/mine", { method: "DELETE" });
      notify("Đã đóng tin.");
      return loadListingPage("my-listing");
    }
    if (action === "invite-listing" && S.listingId && S.me) {
      if (!S.me.profile.profile_complete) {
        S.listingReturn = S.listingId;
        return navigate("setup");
      }
      if (!confirm("Gửi lời mời cho người đăng tin? Hai bạn có thể nhắn tin khi họ đồng ý.")) return;
      await send(`/listings/${encodeURIComponent(S.listingId)}/invite`);
      await refreshMe();
      notify("Đã gửi lời mời ở ghép.");
      return navigate("inbox");
    }
    if (action === "auth-mode") {
      const nextMode = el.dataset.value;
      S.publicView = "auth";
      S.loginMode =
        nextMode === "register" || nextMode === "forgot" || nextMode === "reset"
          ? nextMode
          : "login";
      if (S.loginMode !== "forgot") {
        S.forgotNotice = "";
        S.forgotDelivery = "";
      }
      if (S.loginMode !== "reset") {
        S.resetStatusMessage = "";
        S.resetStatusError = false;
      }
      if (S.loginMode !== "login") S.authNotice = "";
      const url = new URL(location.href);
      url.pathname = "/";
      url.searchParams.delete("tin");
      url.searchParams.delete("quyen-rieng-tu");
      url.searchParams.delete("token");
      url.searchParams.delete("reset_token");
      if (S.loginMode === "register") {
        url.searchParams.set("register", "1");
        url.searchParams.delete("auth");
      } else {
        url.searchParams.set("auth", S.loginMode);
        url.searchParams.delete("register");
      }
      history.replaceState(null, "", url);
      render();
      return;
    }
    if (action === "clear-reset-token") {
      S.resetToken = "";
      S.resetStatusMessage = "";
      S.resetStatusError = false;
      render();
      return;
    }
    if (action === "auth-google") {
      const form = $<HTMLFormElement>("#auth-form");
      if (!form || !S.googleEnabled) return;
      const data = formValues(form);
      const googleMode = S.loginMode === "register" ? "register" : "login";
      if (googleMode === "register" && !data.adult) {
        form.querySelector<HTMLInputElement>("[name=adult]")?.reportValidity();
        return;
      }
      return await startGoogle(googleMode, {
        adult: Boolean(data.adult),
        referral: data.referral || new URLSearchParams(location.search).get("ref") || "",
      });
    }
    if (action === "link-google" && S.googleEnabled) {
      S.dialog = { type: "link-google" };
      render();
      return;
    }
    if (action === "delete-google" && S.googleEnabled) return await startGoogle("delete");
    if (action === "logout") {
      await send("/logout");
      S.me = null;
      S.activity = null;
      S.discover = null;
      S.recommendations = null;
      S.homeListings = null;
      S.compareIds.clear();
      S.chatDrafts.clear();
      S.viewingQuestions.clear();
      S.savedProfiles = null;
      S.myPassItems = null;
      S.passDetail = null;
      S.passHelperResult = null;
      S.passReturn = null;
      S.directInvite = null;
      S.contractResult = null;
      S.chat = null;
      S.invites = null;
      S.verification = null;
      S.profileTab = "basics";
      S.pageHistory = [];
      S.listingDraft = null;
      S.listingDraftDirty = false;
      S.passDraft = null;
      S.passDraftDirty = false;
      if (S.studentCardPreview) {
        URL.revokeObjectURL(S.studentCardPreview);
        S.studentCardPreview = null;
      }
      resetAdmin();
      S.publicView = "auth";
      S.loginMode = "login";
      render();
      notify("Đã đăng xuất.");
      return;
    }
    if (action === "admin-section" && id && Object.hasOwn(adminSections, id)) {
      S.adminSection = id as AdminSection;
      render();
      return;
    }
    if (action === "admin-refresh") {
      await loadPage("admin");
      return;
    }
    if (action === "admin-users-page") {
      await filterAdminUsers({ ...S.adminUserFilter, page: Number(id) });
      return;
    }
    if (action === "go-admin") return navigate("admin");
    if (action === "remove-student-verification") {
      if (!id || !confirm("Bạn muốn gỡ yêu cầu hoặc trạng thái xác minh này?"))
        return;
      await api(`/student-verification/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      await loadPage("profile");
      notify("Đã gỡ yêu cầu hoặc trạng thái xác minh.");
      return;
    }
    if (action === "review-student-verification") {
      if (
        !id ||
        !confirm(
          kind === "approve"
            ? "Bạn đã đối chiếu thông tin cần thiết trên giấy tờ và kiểm tra phần cần che?"
            : "Yêu cầu người dùng gửi lại ảnh giấy tờ?",
        )
      )
        return;
      await send(
        `/admin/student-verifications/${encodeURIComponent(id)}/review`,
        { action: kind },
      );
      await loadPage("admin");
      notify(
        kind === "approve"
          ? "Đã duyệt giấy tờ xác minh."
          : "Đã yêu cầu gửi lại ảnh.",
      );
      return;
    }
    if (action === "close-dialog") {
      closeDialog();
      return;
    }
    if (action === "open-ai") {
      if (!kind || !Object.hasOwn(assistanceTitles, kind)) return;
      const task = kind as AssistanceTask;
      if (task === "bio") {
        const setup = $<HTMLFormElement>("#setup-form");
        if (setup) copySetupFields(formValues(setup));
        else copyProfileDraftFromForm();
      }
      S.dialog = {
        type: "ai",
        id,
        ai: { task, pending: false, result: task === "questions" && id ? S.viewingQuestions.get(id) : undefined },
      };
      render();
      return;
    }
    if (action === "generate-ai") {
      const dialog = S.dialog;
      const ai = dialog?.ai;
      if (!ai || ai.pending) return;
      ai.pending = true;
      ai.error = undefined;
      render();
      const draft = S.profileDraft;
      const input =
        ai.task === "bio"
          ? {
              habits: draft?.habits,
              budget_min: draft?.budget_min,
              budget_max: draft?.budget_max,
              move_days: draft?.move_days,
            }
          : ai.task === "match"
            ? { profile_id: dialog.id }
            : { invite_id: dialog.id };
      try {
        ai.result = await send<NonNullable<AiDraft["result"]>>(
          `/ai/${ai.task}`,
          { ...input, consent: true },
        );
        if (S.dialog === dialog && ai.task === "questions" && dialog.id)
          S.viewingQuestions.set(dialog.id, ai.result);
      } catch (error) {
        ai.error =
          error instanceof Error ? error.message : "Chưa tạo được gợi ý.";
      } finally {
        ai.pending = false;
        if (S.dialog === dialog) render();
      }
      return;
    }
    if (action === "use-ai") {
      const ai = S.dialog?.ai;
      if (!ai?.result || ai.pending) return;
      if (ai.task === "bio" && S.profileDraft) {
        if (
          S.profileDraft.bio.trim() &&
          !confirm("Thay lời giới thiệu đang soạn bằng gợi ý này?")
        )
          return;
        S.profileDraft.bio = ai.result.text;
        closeDialog();
        $<HTMLTextAreaElement>('#profile-form [name="bio"], #setup-form [name="bio"]')?.focus();
      } else if (ai.task === "starter") {
        if (
          S.chatDrafts.get(S.chatId)?.trim() &&
          !confirm("Thay tin nhắn đang soạn bằng gợi ý này?")
        )
          return;
        closeDialog(ai.result.text);
      }
      return;
    }
    if (action === "copy-ai-questions" && S.dialog?.ai?.task === "questions" && S.dialog.ai.result) {
      await navigator.clipboard.writeText(S.dialog.ai.result.text);
      notify("Đã sao chép danh sách câu hỏi.");
      return;
    }
    if (action === "overlay-close") {
      closeDialog();
      return;
    }
    if (action === "go-profile") return navigate(S.me.profile.profile_complete ? "profile" : "setup");
    if (action === "start-adaptive-flow") {
      if (!S.me) return;
      copyProfileDraftFromForm();
      if (!S.profileDraft) S.profileDraft = structuredClone(S.me.profile);
      S.setupRecheck = true;
      S.setupMode = "full";
      S.setupStep = S.me.profile.profile_complete ? 1 : 0;
      S.setupError = "";
      return navigate("setup");
    }
    if (action === "setup-defer") {
      const setup = $<HTMLFormElement>("#setup-form");
      if (setup) copySetupFields(formValues(setup));
      persistSetupDraft();
      notify("Đã lưu tạm tiến độ thiết lập — bạn có thể quay lại hoàn thiện hồ sơ bất cứ lúc nào.");
      return navigate("home");
    }
    if (action === "exit-adaptive-flow") {
      const setup = $<HTMLFormElement>("#setup-form");
      if (setup) copySetupFields(formValues(setup));
      S.setupRecheck = false;
      return navigate("profile");
    }
    if (action === "vrange-pick") {
      const key = traits.find(({ k }) => k === id)?.k;
      const val = Number(kind);
      if (!key || !S.profileDraft || !Number.isInteger(val) || val < 1 || val > 5) return;
      const [s, e] = S.profileDraft.tolerances[key];
      let next: [number, number];
      if (!s || !e || s > e) next = [val, val];
      else if (val < s) next = [val, e];
      else if (val > e) next = [s, val];
      else if (val === s && val === e) next = [val, val];
      else if (val === s) next = [s + 1, e];
      else if (val === e) next = [s, e - 1];
      else next = [val, val];
      S.profileDraft.tolerances[key] = next;
      const sy = window.scrollY;
      if (S.page === "setup") persistSetupDraft();
      if (S.page === "setup" || S.page === "profile") {
        render();
        syncProfileProgressUi();
        if (S.page === "setup") window.scrollTo({ top: sy, behavior: "instant" });
      }
      return;
    }
    if (action === "vrange-preset") {
      const key = traits.find(({ k }) => k === id)?.k;
      if (!key || !S.profileDraft) return;
      const myVal = S.profileDraft.habits[key] || 3;
      if (kind === "same") S.profileDraft.tolerances[key] = [myVal, myVal];
      else if (kind === "near") S.profileDraft.tolerances[key] = [Math.max(1, myVal - 1), Math.min(5, myVal + 1)];
      else S.profileDraft.tolerances[key] = [1, 5];
      const sy = window.scrollY;
      if (S.page === "setup") persistSetupDraft();
      render();
      syncProfileProgressUi();
      if (S.page === "setup") window.scrollTo({ top: sy, behavior: "instant" });
      return;
    }
    if (action === "vrange-weight") {
      const key = traits.find(({ k }) => k === id)?.k;
      const w = Number(kind);
      if (!key || !S.profileDraft || !Number.isInteger(w) || w < 1 || w > 5) return;
      S.profileDraft.weights[key] = w;
      const sy = window.scrollY;
      if (S.page === "setup") persistSetupDraft();
      render();
      syncProfileProgressUi();
      if (S.page === "setup") window.scrollTo({ top: sy, behavior: "instant" });
      return;
    }
    if (action === "setup-pick-area" && S.profileDraft) {
      const nextArea = el.dataset.value || "";
      if (!supportedAreas.includes(nextArea)) return;
      const setup = $<HTMLFormElement>("#setup-form");
      if (setup) copySetupFields(formValues(setup));
      S.profileDraft.area = nextArea;
      S.setupError = "";
      const sy = window.scrollY;
      persistSetupDraft();
      render();
      window.scrollTo({ top: sy, behavior: "instant" });
      return;
    }
    if (action === "setup-budget-preset" && S.profileDraft) {
      const minV = Number(id);
      const maxV = Number(kind);
      if (!Number.isFinite(minV) || !Number.isFinite(maxV) || minV > maxV) return;
      const setup = $<HTMLFormElement>("#setup-form");
      if (setup) copySetupFields(formValues(setup));
      S.profileDraft.budget_min = minV;
      S.profileDraft.budget_max = maxV;
      S.setupError = "";
      const sy = window.scrollY;
      persistSetupDraft();
      render();
      window.scrollTo({ top: sy, behavior: "instant" });
      return;
    }
    if (action === "setup-move-preset" && S.profileDraft) {
      const days = Number(kind);
      if (!Number.isInteger(days) || days < 0 || days > 365) return;
      const setup = $<HTMLFormElement>("#setup-form");
      if (setup) copySetupFields(formValues(setup));
      S.profileDraft.move_days = days;
      S.setupError = "";
      const sy = window.scrollY;
      persistSetupDraft();
      render();
      window.scrollTo({ top: sy, behavior: "instant" });
      return;
    }
    if (action === "adaptive-pick-habit") {
      const key = traits.find(({ k }) => k === id)?.k;
      const val = Number(kind);
      if (!key || !S.profileDraft || !Number.isInteger(val) || val < 1 || val > 5) return;
      S.profileDraft.habits[key] = val;
      const [s, e] = S.profileDraft.tolerances[key];
      if (!s || !e || s > e) {
        S.profileDraft.tolerances[key] = [Math.max(1, val - 1), Math.min(5, val + 1)];
      }
      if (key === "pets" && val === 5) {
        S.profileDraft.pets = true;
        S.profileDraft.no_pets = false;
      }
      S.setupError = "";
      const sy = window.scrollY;
      persistSetupDraft();
      render();
      window.scrollTo({ top: sy, behavior: "instant" });
      return;
    }
    if (action === "adaptive-pick-scenario") {
      const sc = scenarios.find((s) => s.id === id);
      const val = Number(kind);
      if (!sc || !S.profileDraft || !Number.isInteger(val) || val < 1 || val > sc.options.length) return;
      if (S.lifestyleDraft[sc.id] === val) {
        delete S.lifestyleDraft[sc.id];
      } else {
        S.lifestyleDraft[sc.id] = val;
        if (sc.id === "allergy_health" && val === 2) {
          S.profileDraft.no_pets = true;
          S.profileDraft.pets = false;
          S.profileDraft.tolerances.pets = [1, 1];
          S.lifestyleDraft.pet_attitude = 5;
          notify("Đã tự bật ranh giới không ở cùng thú cưng theo thông tin dị ứng lông.");
        } else if (sc.id === "allergy_health" && val === 4 && !S.profileDraft.smoking) {
          S.profileDraft.no_smoking = true;
          notify("Đã tự gợi ý ưu tiên ở cùng người không hút thuốc theo độ nhạy mùi.");
        }
      }
      S.setupError = "";
      const sy = window.scrollY;
      persistSetupDraft();
      render();
      window.scrollTo({ top: sy, behavior: "instant" });
      return;
    }
    if (action === "adaptive-jump") {
      const setup = $<HTMLFormElement>("#setup-form");
      if (setup) copySetupFields(formValues(setup));
      const target = Number(kind);
      if (!Number.isInteger(target) || target < 0 || target >= SETUP_CHAPTERS.length) return;
      return changeSetupStep(target);
    }
    if (action === "accept-all-habits") {
      const key = traits.find(({ k }) => k === id)?.k;
      if (!key || !S.profileDraft) return;
      S.profileDraft.tolerances[key] = [1, 5];
      render();
      syncProfileProgressUi();
      return;
    }
    if (action === "go-discover") return navigate("discover");
    if (action === "go-saved") return navigate("saved");
    if (action === "setup-back" && S.setupStep > 0 && !S.busy) {
      const setup = $<HTMLFormElement>("#setup-form");
      if (setup) copySetupFields(formValues(setup));
      return changeSetupStep(S.setupStep - 1);
    }
    if (action === "show-other-profiles") {
      S.showOther = true;
      S.area = "";
      S.search = "";
      S.hometownFilter = "";
      S.maxBudget = 0;
      S.verifiedOnly = false;
      S.discover = null;
      return navigate("discover");
    }
    if (action === "toggle-comparison" && id && currentProfiles().some((p) => p.id === id)) {
      if (!S.compareIds.delete(id)) {
        if (S.compareIds.size >= 3) return notify("Bạn có thể so sánh tối đa 3 hồ sơ.");
        S.compareIds.add(id);
      }
      render();
      document.querySelectorAll<HTMLButtonElement>('[data-action="toggle-comparison"]')
        .forEach((control) => { if (control.dataset.id === id) control.focus(); });
      return;
    }
    if (action === "clear-comparison") {
      S.compareIds.clear();
      render();
      return;
    }
    if (action === "open-comparison" && selectedProfiles().length >= 2) {
      S.dialog = { type: "comparison" };
      render();
      $("#comparison-title")?.focus();
      return;
    }
    if (action === "save-profile" || action === "unsave-profile") {
      if (!id) return;
      const save = action === "save-profile";
      await api("/saved-profiles/" + encodeURIComponent(id), {
        method: save ? "PUT" : "DELETE",
      });
      for (const result of [S.discover, S.savedProfiles, S.recommendations]) {
        const profile = result?.profiles.find((p) => p.id === id);
        if (profile) profile.saved = save;
      }
      if (!save && S.savedProfiles) {
        S.savedProfiles.profiles = S.savedProfiles.profiles.filter(
          (p) => p.id !== id,
        );
        S.savedProfiles.total = S.savedProfiles.profiles.length;
        if (S.page === "saved") S.compareIds.delete(id);
      }
      render();
      notify(save ? "Đã lưu hồ sơ." : "Đã bỏ lưu hồ sơ.");
      return;
    }
    if (action === "inbox-filter") {
      if (kind !== "all" && kind !== "attention" && kind !== "accepted") return;
      S.inboxFilter = kind;
      render();
      return;
    }
    if (action === "propose-meeting") {
      S.dialog = { type: "meeting", id: S.chatId };
      render();
      return;
    }
    if (action === "respond-meeting") {
      if (!S.chatId || !id) return;
      if (kind === "cancelled" && !confirm("Hủy lịch hẹn này?")) return;
      await send(`/invites/${S.chatId}/meetings/${id}`, { status: kind });
      await loadPage("chat");
      notify("Đã cập nhật lịch hẹn.");
      return;
    }
    if (action === "go-inbox") return navigate("inbox");
    if (action === "go-activity") {
      S.inboxFilter = "attention";
      return navigate("inbox");
    }
    if (action === "chat-starter") {
      const input = $<HTMLInputElement>('#chat-form input[name="body"]');
      const starter = conversationStarters[Number(id)];
      if (input && starter) {
        if (!input.value.trim() && !input.readOnly && S.chatId) {
          input.value = starter.text;
          S.chatDrafts.set(S.chatId, starter.text);
        }
        input.focus();
      }
      return;
    }
    if (action === "go-house") return navigate("house");
    if (action === "go-support") return navigate("support");
    if (action === "create-ticket") {
      S.dialog = { type: "ticket" };
      render();
      return;
    }
    if (action === "view-ticket") {
      S.ticket = null;
      S.ticketId = id;
      return navigate("ticket");
    }
    if (action === "admin-open-ticket") {
      S.ticket = null;
      S.ticketId = id;
      return navigate("ticket");
    }
    if (action === "admin-close-ticket") {
      if (!confirm("Đánh dấu yêu cầu hỗ trợ đã hoàn tất?")) return;
      await send("/admin/support/" + id + "/close");
      await loadPage("ticket");
      notify("Đã đóng yêu cầu hỗ trợ.");
      return;
    }
    if (action === "renew") {
      await send("/renew");
      await refreshMe();
      if (S.page === "home") await loadPage("home");
      render();
      notify("Đã bật hiển thị hồ sơ! Mọi người có thể tìm thấy bạn trong 72 giờ tới.");
      return;
    }
    if (action === "view-person") {
      S.dialog = { type: "person", id };
      render();
      return;
    }
    if (action === "send-invite") {
      if (
        !confirm(
          "Gửi lời mời kết nối đến người này? Chỉ có thể trò chuyện sau khi họ đồng ý.",
        )
      )
        return;
      await send("/invites", { to_id: id });
      S.dialog = null;
      await refreshMe();
      notify("Đã gửi lời mời. Đang chờ đối phương đồng ý.");
      return navigate("inbox");
    }
    if (action === "reset-filters") {
      S.area = "";
      S.search = "";
      S.hometownFilter = "";
      S.maxBudget = 0;
      S.showOther = false;
      S.verifiedOnly = false;
      S.discoverSort = "match";
      await loadDiscover();
      render();
      return;
    }
    if (action === "respond") {
      if (kind === "declined") {
        S.dialog = { type: "decline-invite", id, reasons: [] };
        render();
        return;
      }
      await send(`/invites/${id}/respond`, { status: kind });
      await refreshMe();
      await loadPage("inbox");
      notify(
        kind === "accepted"
          ? "Đã chấp nhận lời mời."
          : "Đã cập nhật trạng thái lời mời.",
      );
      return;
    }
    if (action === "toggle-decline-reason") {
      if (S.dialog?.type === "decline-invite") {
        const code = el.dataset.code || el.getAttribute("data-code");
        if (code) {
          const list = S.dialog.reasons || [];
          const idx = list.indexOf(code);
          if (idx >= 0) {
            list.splice(idx, 1);
          } else {
            if (list.length >= 4) {
              notify("Chỉ được chọn tối đa 4 lý do.");
              return;
            }
            list.push(code);
          }
          S.dialog.reasons = list;
          render();
        }
      }
      return;
    }
    if (action === "skip-decline-invite") {
      await send(`/invites/${id}/respond`, { status: "declined" });
      S.dialog = null;
      await refreshMe();
      await loadPage("inbox");
      notify("Đã từ chối lời mời.");
      return;
    }
    if (action === "submit-decline-invite") {
      const reasons = S.dialog?.reasons || [];
      const payload: { status: string; reasons?: string[] } = {
        status: "declined",
      };
      if (reasons.length > 0) payload.reasons = reasons;
      await send(`/invites/${id}/respond`, payload);
      S.dialog = null;
      await refreshMe();
      await loadPage("inbox");
      notify("Đã từ chối lời mời.");
      return;
    }
    if (action === "open-chat") {
      S.chatId = id;
      S.chat = null;
      S.simulation = null;
      S.simDraftAnswers = {};
      S.simDraftNotes = {};
      return navigate("chat");
    }
    if (action === "start-sim" || action === "redo-sim") {
      if (!S.chatId || S.simStarting) return;
      S.simStarting = true;
      render();
      try {
        const state = await send<SimulationState>(`/invites/${S.chatId}/simulation`, {});
        S.simulation = state;
        S.simDraftAnswers = {};
        S.simDraftNotes = {};
        notify(action === "redo-sim" ? "Đã làm lại mô phỏng!" : "Đã bắt đầu mô phỏng tình huống!", false);
      } catch (e: any) {
        notify(e.message, true);
      } finally {
        S.simStarting = false;
        render();
      }
      return;
    }
    if (action === "sim-select") {
      const q = Number(el.dataset.q);
      const opt = Number(el.dataset.opt);
      if (!isNaN(q) && !isNaN(opt)) {
        S.simDraftAnswers[q] = opt;
        render();
      }
      return;
    }
    if (action === "submit-sim") {
      if (!S.chatId || S.simSubmitting || !S.simulation?.simulation) return;
      const items = S.simulation.simulation.items;
      const answers = items.map((_, idx) => ({
        option_idx: S.simDraftAnswers[idx],
        note: S.simDraftNotes[idx] || "",
      }));
      if (answers.some((a) => a.option_idx === undefined || isNaN(a.option_idx))) {
        notify("Vui lòng chọn phương án cho cả 3 tình huống trước khi nộp.", true);
        return;
      }
      S.simSubmitting = true;
      render();
      try {
        const updated = await send<SimulationState>(`/invites/${S.chatId}/simulation/answer`, { answers });
        S.simulation = updated;
        notify(
          updated.simulation?.status === "completed"
            ? "Đã hoàn tất đối chiếu và hòa giải AI!"
            : "Đã nộp câu trả lời thành công!",
          false,
        );
      } catch (e: any) {
        notify(e.message, true);
      } finally {
        S.simSubmitting = false;
        render();
      }
      return;
    }
    if (action === "scroll-to-sim") {
      document.getElementById("simulation-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (action === "send-sim-to-chat") {
      const res = S.simulation?.simulation?.result;
      if (!S.chatId || !res || S.sendingChats.has(S.chatId)) return;
      const parts: string[] = ["Tóm tắt kết quả Thử sống chung trước:"];
      if (res.agreed.length) {
        parts.push(`• Đồng thuận (${res.agreed.length}): ${res.agreed.join("; ")}`);
      }
      if (res.differences.length) {
        parts.push(`• Cần thống nhất (${res.differences.length}): ${res.differences.map((d) => d.topic).join(", ")}`);
      }
      if (res.compromises.length) {
        parts.push(
          `→ Gợi ý dung hòa: ${res.compromises
            .slice(0, 2)
            .map((c) => `${c.topic} — ${c.proposal}`)
            .join(" | ")}`,
        );
      }
      const bodyText = parts.join("\n").slice(0, 1450);
      S.sendingChats.add(S.chatId);
      try {
        await send(`/invites/${S.chatId}/messages`, { body: bodyText });
        await loadPage("chat");
        notify("Đã gửi tóm tắt kết quả thử sống chung vào đoạn chat!", false);
      } catch (e: any) {
        notify(e.message, true);
      } finally {
        S.sendingChats.delete(S.chatId);
      }
      return;
    }
    if (action === "refresh-sim") {
      if (!S.chatId) return;
      try {
        const sim = await api<SimulationState>(`/invites/${S.chatId}/simulation`);
        S.simulation = sim;
        notify("Đã cập nhật trạng thái mới nhất.", false);
        render();
      } catch (e: any) {
        notify(e.message, true);
      }
      return;
    }
    if (action === "generate-agreement") {
      const inviteId = el.dataset.id || S.chatId;
      if (!inviteId || S.agreementGenerating) return;
      const hasSignatures = Boolean(
        S.agreement?.doc &&
        (S.agreement.is_effective || S.agreement.my_signature || S.agreement.other_signature),
      );
      if (
        hasSignatures &&
        !window.confirm(
          "Thỏa thuận hiện tại đã có chữ ký. Tạo bản mới từ kết quả thử sống chung sẽ tăng phiên bản và cần hai bạn ký lại. Tiếp tục?",
        )
      ) {
        return;
      }
      S.agreementGenerating = true;
      render();
      try {
        const ag = await send<AgreementState>(`/invites/${inviteId}/agreement/generate`, {});
        S.agreement = ag;
        S.agreementEditingIdx = null;
        S.agreementAdding = false;
        notify("Đã soạn thảo thỏa thuận sống chung!", false);
      } catch (e: any) {
        notify(e.message, true);
      } finally {
        S.agreementGenerating = false;
        render();
      }
      return;
    }
    if (action === "sign-agreement") {
      const inviteId = S.chatId;
      const ver = Number(el.dataset.version);
      if (!inviteId || !ver || S.agreementSigning) return;
      S.agreementSigning = true;
      render();
      try {
        const ag = await send<AgreementState>(`/invites/${inviteId}/agreement/sign`, { version: ver });
        S.agreement = ag;
        notify("Bạn đã ký thỏa thuận thành công!", false);
      } catch (e: any) {
        notify(e.message, true);
      } finally {
        S.agreementSigning = false;
        render();
      }
      return;
    }
    if (action === "edit-clause") {
      const idx = Number(el.dataset.idx);
      if (!isNaN(idx)) {
        S.agreementEditingIdx = idx;
        render();
      }
      return;
    }
    if (action === "cancel-edit-clause") {
      S.agreementEditingIdx = null;
      render();
      return;
    }
    if (action === "save-clause") {
      const idx = Number(el.dataset.idx);
      if (isNaN(idx) || !S.agreement || !S.chatId) return;
      const topicEl = document.getElementById("edit-clause-topic") as HTMLInputElement | null;
      const clauseEl = document.getElementById("edit-clause-clause") as HTMLInputElement | null;
      const detailEl = document.getElementById("edit-clause-detail") as HTMLTextAreaElement | null;
      const topic = topicEl?.value.trim() || "";
      const clause = clauseEl?.value.trim() || "";
      const detail = detailEl?.value.trim() || "";
      if (!topic || !clause || !detail) {
        notify("Vui lòng điền đầy đủ chủ đề, tiêu đề và chi tiết điều khoản.", true);
        return;
      }
      const updatedClauses = [...S.agreement.clauses];
      updatedClauses[idx] = { topic, clause, detail, source: "user" };
      try {
        const ag = await send<AgreementState>(`/invites/${S.chatId}/agreement`, { clauses: updatedClauses }, "PUT");
        S.agreement = ag;
        S.agreementEditingIdx = null;
        notify("Đã cập nhật điều khoản và tăng phiên bản mới!", false);
        render();
      } catch (e: any) {
        notify(e.message, true);
      }
      return;
    }
    if (action === "delete-clause") {
      const idx = Number(el.dataset.idx);
      if (isNaN(idx) || !S.agreement || !S.chatId) return;
      if (S.agreement.clauses.length <= 1) {
        notify("Cần giữ ít nhất 1 điều khoản trong thỏa thuận.", true);
        return;
      }
      if (!confirm("Bạn có chắc muốn xóa điều khoản này? Phiên bản thỏa thuận sẽ tăng lên và cần ký lại.")) return;
      const updatedClauses = S.agreement.clauses.filter((_: AgreementClause, i: number) => i !== idx);
      try {
        const ag = await send<AgreementState>(`/invites/${S.chatId}/agreement`, { clauses: updatedClauses }, "PUT");
        S.agreement = ag;
        S.agreementEditingIdx = null;
        notify("Đã xóa điều khoản!", false);
        render();
      } catch (e: any) {
        notify(e.message, true);
      }
      return;
    }
    if (action === "add-clause-form") {
      S.agreementAdding = true;
      render();
      return;
    }
    if (action === "cancel-add-clause") {
      S.agreementAdding = false;
      render();
      return;
    }
    if (action === "save-new-clause") {
      if (!S.agreement || !S.chatId) return;
      const topicEl = document.getElementById("add-clause-topic") as HTMLInputElement | null;
      const clauseEl = document.getElementById("add-clause-clause") as HTMLInputElement | null;
      const detailEl = document.getElementById("add-clause-detail") as HTMLTextAreaElement | null;
      const topic = topicEl?.value.trim() || "";
      const clause = clauseEl?.value.trim() || "";
      const detail = detailEl?.value.trim() || "";
      if (!topic || !clause || !detail) {
        notify("Vui lòng điền đầy đủ chủ đề, tiêu đề và chi tiết điều khoản.", true);
        return;
      }
      const updatedClauses = [...S.agreement.clauses, { topic, clause, detail, source: "user" as const }];
      try {
        const ag = await send<AgreementState>(`/invites/${S.chatId}/agreement`, { clauses: updatedClauses }, "PUT");
        S.agreement = ag;
        S.agreementAdding = false;
        notify("Đã thêm điều khoản mới!", false);
        render();
      } catch (e: any) {
        notify(e.message, true);
      }
      return;
    }
    if (action === "print-agreement") {
      if (!S.agreement || !S.me) return;
      printAgreement(S.agreement, S.me.user.name);
      return;
    }
    if (action === "new-house") {
      S.dialog = { type: "confirm-house", id };
      render();
      return;
    }
    if (action === "confirm-new-house") {
      let d = await send<{ id: string }>("/households", { invite_id: id });
      S.dialog = null;
      S.houseId = d.id;
      return navigate("house-detail");
    }
    if (action === "view-house") {
      S.houseId = id;
      return navigate("house-detail");
    }
    if (action === "add-expense") {
      S.dialog = { type: "expense" };
      render();
      return;
    }
    if (action === "delete-expense") {
      if (!confirm("Xóa khoản chi này?")) return;
      await api(`/households/${S.houseId}/expenses/${id}`, {
        method: "DELETE",
      });
      await loadPage("house-detail");
      notify("Đã xóa khoản chi.");
      return;
    }
    if (action === "cancel-move-in") {
      if (!confirm("Hủy xác nhận ngày chuyển vào của bạn?")) return;
      await api(`/households/${S.houseId}/move-in`, { method: "DELETE" });
      await loadPage("house-detail");
      notify("Đã hủy xác nhận ngày chuyển vào.");
      return;
    }
    if (action === "add-agreement") {
      S.dialog = { type: "agreement" };
      render();
      return;
    }
    if (action === "archive-house") {
      S.dialog = { type: "end-house" };
      render();
      return;
    }
    if (action === "confirm-end-house") {
      await send(`/households/${S.houseId}/archive`);
      S.dialog = null;
      await refreshMe();
      return navigate("house");
    }
    if (action === "copy-ref") {
      await navigator.clipboard.writeText(S.referrals?.code || "");
      notify("Đã sao chép mã giới thiệu.");
      return;
    }
    if (action === "copy-link") {
      await navigator.clipboard.writeText(
        location.origin +
          "/?ref=" +
          encodeURIComponent(S.referrals?.code || ""),
      );
      notify("Đã sao chép liên kết mời.");
      return;
    }
    if (action === "gift-credit") {
      S.dialog = { type: "gift" };
      render();
      return;
    }
    if (action === "request-plan") {
      if (!isPaidPlanId(id)) return;
      S.dialog = { type: "plan", plan: id };
      render();
      return;
    }
    if (action === "report-user") {
      S.dialog = { type: "report", id };
      render();
      return;
    }
    if (action === "block-user") {
      if (
        !confirm(
          "Chặn tài khoản này? Tin nhắn mới, lời mời đang chờ và lịch hẹn sắp tới sẽ bị chặn hoặc hủy.",
        )
      )
        return;
      await send("/blocks", { user_id: id });
      if (id) S.compareIds.delete(id);
      S.dialog = null;
      await loadPage(S.page);
      notify("Đã chặn tài khoản.");
      return;
    }
    if (action === "admin-ban" || action === "admin-unban") {
      if (!id) return;
      const banned = action === "admin-ban";
      const message = banned
        ? "Khóa tài khoản này? Hệ thống sẽ kết thúc các phiên đăng nhập và ẩn hồ sơ."
        : "Mở khóa tài khoản này? Người dùng có thể đăng nhập và tự bật lại hồ sơ.";
      if (!confirm(message)) return;
      await send("/admin/users/" + encodeURIComponent(id) + "/ban", { banned });
      await loadPage("admin");
      notify(banned ? "Đã khóa tài khoản." : "Đã mở khóa tài khoản.");
      return;
    }
    if (action === "export") {
      const data = await api("/account/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "roommate-du-lieu-" + Date.now() + ".json";
      a.click();
      URL.revokeObjectURL(a.href);
      notify("Đã xuất dữ liệu của bạn.");
      return;
    }
    if (action === "delete-account") {
      S.dialog = { type: "delete" };
      render();
      return;
    }
    if (action === "admin-plan") {
      if (
        !confirm(
          kind === "approve"
            ? "Bạn đã xác minh quyền lợi/thanh toán và muốn cấp gói?"
            : "Từ chối yêu cầu này?",
        )
      )
        return;
      await send("/admin/plan/" + id, { action: kind });
      await loadPage("admin");
      notify("Đã xử lý yêu cầu.");
      return;
    }
    if (action === "admin-reward") {
      if (
        !confirm(
          kind === "approve"
            ? "Đã kiểm tra hồ sơ thật, chống gian lận và muốn cộng thưởng?"
            : "Từ chối thưởng này?",
        )
      )
        return;
      await send("/admin/reward/" + id, { action: kind });
      await loadPage("admin");
      notify("Đã xử lý thưởng.");
      return;
    }
    if (action === "admin-resolve") {
      await send("/admin/report/" + id);
      await loadPage("admin");
      notify("Đã xử lý báo cáo.");
      return;
    }
    if (action === "admin-review-risk" && id) {
      await send("/admin/risks/" + encodeURIComponent(id) + "/review");
      await loadPage("admin");
      notify("Đã đánh dấu xem cảnh báo.");
      return;
    }
  } catch (e) {
    notify(e.message, true);
  }
}
function formValues(form: HTMLFormElement): Record<string, string> {
  return Object.fromEntries(
    Array.from(new FormData(form), ([key, value]) => [key, String(value)]),
  );
}

function copySetupFields(data: Record<string, string>) {
  const p = S.profileDraft;
  if (!p) return;
  const chapter = SETUP_CHAPTERS[Math.max(0, Math.min(S.setupStep, SETUP_CHAPTERS.length - 1))];
  if (chapter?.id === "basics") {
    Object.assign(p, {
      name: data.name ?? p.name,
      school: data.school ?? p.school,
      hometown: data.hometown ?? p.hometown,
      area: data.area || p.area,
      age: data.age ? Number(data.age) : p.age,
      gender: data.gender ?? p.gender,
      preferred_gender: data.preferred_gender ?? p.preferred_gender,
      budget_min: data.budget_min ? Number(data.budget_min) : p.budget_min,
      budget_max: data.budget_max ? Number(data.budget_max) : p.budget_max,
      move_days: data.move_days !== undefined && data.move_days !== "" ? Number(data.move_days) : p.move_days,
    });
  } else if (chapter?.id === "guests_pets") {
    Object.assign(p, {
      smoking: Boolean(data.smoking),
      no_smoking: Boolean(data.no_smoking),
      pets: Boolean(data.pets),
      no_pets: Boolean(data.no_pets),
    });
  } else if (chapter?.id === "review") {
    Object.assign(p, {
      gender: data.gender ?? p.gender,
      preferred_gender: data.preferred_gender ?? p.preferred_gender,
      bio: data.bio ?? p.bio,
      active: Boolean(data.active),
    });
  }
}

function changeSetupStep(step: number, error = "") {
  const nextStep = Math.max(0, Math.min(step, SETUP_CHAPTERS.length - 1));
  const changed = nextStep !== S.setupStep;
  S.setupStep = nextStep;
  S.setupError = error;
  persistSetupDraft();
  render();
  if (changed) {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

function invalidPreference(p: Profile) {
  return traits.find(({ k }) => {
    const [start, end] = p.tolerances[k];
    return !start || !end || start > end;
  });
}

async function submit(form: HTMLFormElement) {
  const data = formValues(form);
  const f = form.id;
  try {
    if (f === "listing-filters") {
      uxState.filterSheetOpen = null;
      S.listingFilters = {
        ...S.listingFilters,
        kind: data.kind,
        q: data.q.trim(),
        max_price: data.max_price,
        offset: 0,
      };
      return await loadListingPage("listings");
    }
    if (f === "pass-filters") {
      uxState.filterSheetOpen = null;
      S.passFilters = {
        category: data.category || "",
        condition: data.condition || "",
        area: "",
        q: (data.q || "").trim(),
        max_price: data.max_price || "",
        free_only: Boolean(data.free_only),
        offset: 0,
      };
      return await loadPassPage("pass-market");
    }
    if (f === "pass-create-form") {
      const res = await send<{ ok: true; id: string }>("/pass-items", {
        title: data.title,
        category: data.category,
        condition: data.condition,
        price: data.condition === "free" ? 0 : Number(data.price || 0),
        original_price: data.original_price ? Number(data.original_price) : null,
        area: data.area,
        pickup_note: data.pickup_note || "",
        description: data.description,
      });
      S.passHelperResult = null;
      clearPassDraft();
      S.passId = res.id;
      notify("Đã đăng món đồ lên Chợ Pass đồ.");
      return navigate("pass-detail");
    }
    if (f === "pass-inquire-form" && S.passId) {
      await send(`/pass-items/${encodeURIComponent(S.passId)}/inquire`, {
        message: data.message,
      });
      notify("Đã gửi lời nhắn hỏi mua cho người đăng.");
      return await loadPassPage("pass-detail");
    }
    if (f === "smart-search-discover" || f === "smart-search-listings" || f === "smart-search-pass") {
      const scope = (form.dataset.scope as "discover" | "listings" | "pass") || "listings";
      return await runSmartSearch(scope, data.query || "", false);
    }
    if (f === "contract-scan-form") {
      const content = (data.text || "").trim();
      if (content.length < 20) {
        throw Error("Hãy dán ít nhất 20 ký tự nội dung điều khoản hoặc dùng nút Quét từ ảnh chụp.");
      }
      S.contractText = content;
      S.contractLoading = true;
      render();
      try {
        S.contractResult = await send<ContractScanResponse>("/ai/contract-scan", { text: content });
        S.contractLoading = false;
        render();
        notify("Đã rà soát xong các điều khoản.");
      } catch (err) {
        S.contractLoading = false;
        render();
        throw err;
      }
      return;
    }
    if (f === "direct-invite-form") {
      const res = await send<{ code: string; url: string; expires: number }>("/households/direct-invite", {
        room_name: (data.room_name || "").trim(),
      });
      S.directInvite = res;
      render();
      notify("Đã tạo link mời bạn cùng phòng. Gửi cho bạn ấy để vào chung không gian nhé!");
      return;
    }
    if (form.classList.contains("checkin-answer-form") && S.houseId) {
      const checkinId = form.dataset.checkinId;
      if (!checkinId) return;
      const fd = new FormData(form);
      const mood = Number(fd.get("mood") || 4);
      const issues = fd.getAll("issues").map((v) => String(v));
      const note = String(fd.get("note") || "").trim();
      S.checkinSubmitting = true;
      render();
      try {
        const res = await send<{ ok: true; resolved: boolean }>(
          `/households/${encodeURIComponent(S.houseId)}/checkins/${encodeURIComponent(checkinId)}/answer`,
          { mood, issues, note },
        );
        S.checkinSubmitting = false;
        notify(
          res.resolved
            ? "Cả hai đã hoàn tất check-in! Xem phần tổng hợp và gợi ý điều chỉnh bên dưới."
            : "Đã lưu phần check-in riêng tư của bạn. Khi bạn cùng phòng trả lời xong, hai bạn sẽ thấy bản tổng hợp.",
        );
        return await loadPage("house-detail");
      } catch (err) {
        S.checkinSubmitting = false;
        render();
        throw err;
      }
    }
    if (f === "listing-form") {
      const submitButton = form.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (submitButton?.disabled) return;
      const discard = form.querySelector<HTMLButtonElement>('[data-action="assistant-discard-listing"]');
      if (submitButton) submitButton.disabled = true;
      if (discard) discard.disabled = true;
      try {
        const state = assistantState;
        const editor = state.listingEditor;
        if (data.assistant_token !== editor?.confirmation_token) {
          notify("Biểu mẫu đã thay đổi. Vui lòng mở lại bản nháp.", true);
          return;
        }
        const amenities = Array.from(
          form.querySelectorAll<HTMLInputElement>('input[name="spec_amenity"]:checked'),
        ).map((el) => el.value);
        const houseRules = Array.from(
          form.querySelectorAll<HTMLInputElement>('input[name="spec_rule"]:checked'),
        ).map((el) => el.value);
        const specs: RoomListingSpecs = {
          listing_type: (data.spec_listing_type || "roommate") as RoomListingType,
          deposit: data.spec_deposit ? Number(data.spec_deposit) : null,
          electric_price: (data.spec_electric_price || "").trim(),
          water_price: (data.spec_water_price || "").trim(),
          service_fee: data.spec_service_fee ? Number(data.spec_service_fee) : null,
          area_m2: data.spec_area_m2 ? Number(data.spec_area_m2) : null,
          room_style: (data.spec_room_style || "").trim(),
          private_bathroom:
            data.spec_private_bathroom === "1"
              ? true
              : data.spec_private_bathroom === "0"
                ? false
                : null,
          amenities,
          house_rules: houseRules,
        };
        const input = { ...data, specs, publish: Boolean(data.publish) };
        const item = editor
          ? await send<ApiResponses["/assistant/confirm-listing"]>("/assistant/confirm-listing",
              { ...input, confirmation_token: editor.confirmation_token })
          : await send<{ id: string }>("/listings/mine", input, "PUT");
        if (state !== assistantState) return;
        if (editor) {
          const message = state.messages.find((message) => message.listingDraft === editor);
          if (message) {
            message.listingDraft = undefined;
            message.publishedListingId = item.id;
            message.text = "Tin phòng đã được đăng công khai.";
          }
          state.listingEditor = undefined;
        }
        clearListingDraft();
        S.listingId = item.id;
        notify("Tin phòng đã được đăng. Bạn có thể sao chép link để chia sẻ.");
        return navigate("listing-detail");
      } finally {
        if (submitButton) submitButton.disabled = false;
        if (discard) discard.disabled = false;
      }
    }
    if (f === "link-google-form") {
      await startGoogle("link", { password: data.password });
      return;
    }
    if (f === "admin-users-filter") {
      await filterAdminUsers({
        q: data.q.trim(),
        status: data.status,
        page: 1,
      });
      return;
    }
    if (f === "student-verification-form") {
      const card = new FormData(form).get("card");
      if (!(card instanceof File) || !card.size || !data.consent)
        throw Error("Hãy chọn ảnh và xác nhận đã che thông tin.");
      if (!["image/jpeg", "image/png"].includes(card.type))
        throw Error("Chỉ nhận ảnh JPEG hoặc PNG.");
      if (card.size > 4 * 1024 * 1024) throw Error("Ảnh vượt quá 4 MB.");
      const submitButton = form.querySelector<HTMLButtonElement>(
        'button[type="submit"]',
      );
      if (submitButton?.disabled) return;
      if (submitButton) submitButton.disabled = true;
      try {
        await api("/student-verification", {
          method: "PUT",
          body: card,
          headers: {
            "Content-Type": card.type,
            "X-Student-Card-Consent": "true",
            "X-Verification-Document-Type": data.document_type,
          },
        });
        if (S.studentCardPreview) {
          URL.revokeObjectURL(S.studentCardPreview);
          S.studentCardPreview = null;
        }
        await loadPage("profile");
        notify("Đã gửi ảnh giấy tờ. Bạn có thể xem trạng thái tại đây.");
      } finally {
        if (submitButton) submitButton.disabled = false;
      }
      return;
    }
    if (f === "forgot-password-form") {
      if (S.busy) return;
      S.busy = true;
      const res = await send<{
        ok: boolean;
        delivery: "email" | "console" | "unavailable";
        message: string;
      }>("/auth/forgot-password", { email: data.email });
      S.forgotNotice = res.message;
      S.forgotDelivery = res.delivery;
      S.busy = false;
      render();
      notify(res.message);
      return;
    }
    if (f === "reset-password-form") {
      if (S.busy) return;
      const token = (data.token || S.resetToken || "").trim();
      if (token.length < 16) {
        throw Error("Vui lòng nhập mã hoặc mở đúng liên kết đặt lại mật khẩu.");
      }
      if (data.password !== data.confirm_password) {
        throw Error("Mật khẩu mới và mật khẩu xác nhận không khớp.");
      }
      S.busy = true;
      const res = await send<{ ok: boolean; message: string }>(
        "/auth/reset-password",
        {
          token,
          password: data.password,
          confirm_password: data.confirm_password,
        },
      );
      S.me = null;
      S.resetToken = "";
      S.resetStatusMessage = "";
      S.resetStatusError = false;
      S.forgotNotice = "";
      S.forgotDelivery = "";
      S.publicView = "auth";
      S.loginMode = "login";
      S.authNotice = res.message;
      const cleanUrl = new URL(location.href);
      cleanUrl.pathname = "/";
      cleanUrl.searchParams.set("auth", "login");
      cleanUrl.searchParams.delete("token");
      cleanUrl.searchParams.delete("reset_token");
      history.replaceState(null, "", cleanUrl);
      S.busy = false;
      render();
      notify(res.message);
      return;
    }
    if (f === "auth-form") {
      if (S.busy) return;
      let reg = S.loginMode === "register";
      if (reg && data.password !== data.confirm_password) {
        throw Error("Mật khẩu xác nhận không khớp.");
      }
      S.busy = true;
      const payload: Record<string, string> = {
        email: data.email,
        password: data.password,
      };
      if (reg) {
        payload.name = data.name;
        payload.confirm_password = data.confirm_password;
        payload.referral =
          data.referral ||
          new URLSearchParams(location.search).get("ref") ||
          "";
      }
      await send(reg ? "/register" : "/login", payload);
      S.authNotice = "";
      S.verification = null;
      S.activity = null;
      S.discover = null;
      S.recommendations = null;
      S.homeListings = null;
      S.compareIds.clear();
      S.chatDrafts.clear();
      S.viewingQuestions.clear();
      S.area = "";
      S.search = "";
      S.hometownFilter = "";
      S.maxBudget = 0;
      S.showOther = false;
      S.verifiedOnly = false;
      S.discoverSort = "match";
      S.savedProfiles = null;
      S.invites = null;
      S.inboxFilter = "all";
      S.profileTab = "basics";
      S.pageHistory = [];
      S.listingDraft = null;
      S.listingDraftDirty = false;
      S.passDraft = null;
      S.passDraftDirty = false;
      if (S.studentCardPreview) {
        URL.revokeObjectURL(S.studentCardPreview);
        S.studentCardPreview = null;
      }
      resetAdmin();
      await refreshMe();
      S.setupStep = 0;
      S.setupError = "";
      S.busy = false;
      if (await tryJoinPendingHouse()) return;
      const landing = afterAuthentication();
      await setPage(landing);
      notify(
        reg
          ? "Đăng ký thành công! Hoàn thiện hồ sơ để tìm bạn hợp nhịp."
          : "Đăng nhập thành công.",
      );
      return;
    }
    if (f === "setup-form") {
      if (S.busy || (S.me.profile.profile_complete && !S.setupRecheck)) return;
      copySetupFields(data);
      const p = S.profileDraft;
      const chapterIdx = Math.max(0, Math.min(S.setupStep, SETUP_CHAPTERS.length - 1));
      const chapter = SETUP_CHAPTERS[chapterIdx];
      if (chapter.id === "basics") {
        if (p.name.trim().length < 2) {
          return changeSetupStep(chapterIdx, "Tên hiển thị cần có ít nhất 2 ký tự.");
        }
        if (!p.age || p.age < 18 || p.age > 80) {
          return changeSetupStep(chapterIdx, "Vui lòng nhập tuổi từ 18 đến 80.");
        }
        if (p.budget_min > p.budget_max) {
          return changeSetupStep(chapterIdx, "Ngân sách tối đa cần bằng hoặc lớn hơn mức tối thiểu.");
        }
      }
      const chapterHabits = currentAdaptiveFlow()
        .filter((c) => chapter.codes.includes(c.groupCode) && c.kind === "habit_tolerance" && c.habitKey)
        .map((c) => c.habitKey!);
      for (const k of chapterHabits) {
        const tr = traits.find((t) => t.k === k)!;
        if (!p.habits[k]) {
          return changeSetupStep(chapterIdx, `Hãy chọn “${tr.name}” của bạn trước khi tiếp tục.`);
        }
        const [s, e] = p.tolerances[k];
        if (!s || !e || s > e) {
          p.tolerances[k] = [Math.max(1, p.habits[k] - 1), Math.min(5, p.habits[k] + 1)];
        }
      }
      if (chapter.id === "guests_pets" && ((p.smoking && p.no_smoking) || (p.pets && p.no_pets))) {
        return changeSetupStep(chapterIdx, "Hãy kiểm tra các lựa chọn về hút thuốc và thú cưng đang mâu thuẫn.");
      }
      if (chapter.id !== "review") {
        return changeSetupStep(Math.min(SETUP_CHAPTERS.length - 1, chapterIdx + 1));
      }
      const invalid = invalidPreference(p);
      if (invalid) {
        const card = currentAdaptiveFlow().find((c) => c.habitKey === invalid.k);
        const hStep = card ? setupChapterIndexForCode(card.groupCode) : 1;
        return changeSetupStep(hStep, `${invalid.name}: hãy chọn khoảng mức bạn chấp nhận ở người ở cùng.`);
      }
      if ((p.smoking && p.no_smoking) || (p.pets && p.no_pets)) {
        return changeSetupStep(3, "Hãy kiểm tra các lựa chọn về hút thuốc và thú cưng đang mâu thuẫn.");
      }
      S.busy = true;
      S.setupError = "";
      render();
      try {
        await send("/profile", { ...p, lifestyle_answers: S.lifestyleDraft }, "PUT");
        clearSetupDraft();
        const wasRecheck = S.setupRecheck;
        S.setupRecheck = false;
        await refreshMe();
        S.discover = null;
        S.recommendations = null;
        notify(wasRecheck ? "Đã cập nhật hồ sơ nếp sống." : "Đã lưu hồ sơ! Dưới đây là những bạn phù hợp nhất.");
        return navigate(wasRecheck ? "profile" : S.listingReturn ? afterAuthentication() : "discover");
      } catch (error) {
        S.setupError = error instanceof Error ? error.message : "Chưa lưu được hồ sơ.";
      } finally {
        S.busy = false;
        if (S.page === "setup") changeSetupStep(S.setupStep, S.setupError);
      }
      return;
    }
    if (f === "profile-form") {
      copyProfileDraftFromForm();
      const p = S.profileDraft;
      const invalid = invalidPreference(p);
      if (invalid) throw Error(`${invalid.name}: chọn lại để câu đầu đứng trước hoặc trùng với câu cuối trong danh sách.`);
      const body = {
        ...p,
        lifestyle_answers: S.lifestyleDraft,
      };
      await api("/profile", { method: "PUT", body: JSON.stringify(body) });
      await refreshMe();
      notify("Đã lưu hồ sơ và cập nhật ranh giới sống chung.");
      S.verification = null;
      S.aiExtracted = null;
      S.aiExtractRemoved = [];
      S.aiExtractError = "";
      S.aiExtractSource = null;
      S.aiExtractText = "";
      if (S.page === "profile") render();
      await loadPage("profile");
      return;
    }
    if (f === "filter-form") {
      uxState.filterSheetOpen = null;
      S.area = data.area;
      S.search = data.q || "";
      S.hometownFilter = data.hometown.trim();
      S.maxBudget = Number(data.max_budget) || 0;
      S.showOther = !!data.show_other;
      S.verifiedOnly = !!data.verified;
      S.discoverSort = data.sort === "newest" ? "newest" : "match";
      await loadDiscover();
      render();
      return;
    }
    if (f === "chat-form") {
      const id = S.chatId;
      const input = form.querySelector<HTMLInputElement>("input[name=body]");
      const control = form.querySelector<HTMLButtonElement>("button[type=submit]");
      if (!id || !input || !control || control.disabled || !data.body.trim()) return;
      S.sendingChats.add(id);
      control.disabled = true;
      input.readOnly = true;
      try {
        await send(`/invites/${id}/messages`, { body: data.body });
        if (S.chatDrafts.get(id) === data.body) S.chatDrafts.delete(id);
        if (input.isConnected) input.value = "";
      } finally {
        S.sendingChats.delete(id);
        control.disabled = false;
        input.readOnly = false;
        if (!input.isConnected && S.page === "chat" && S.chatId === id) render();
      }
      if (S.page === "chat" && S.chatId === id) {
        await loadPage("chat");
        $('#chat-form input[name="body"]')?.focus();
      }
      return;
    }
    if (f === "meeting-form") {
      const id = S.dialog?.id;
      if (!id || S.chatId !== id) return;
      const starts = new Date(data.starts_at).getTime();
      if (!Number.isFinite(starts) || starts <= Date.now())
        throw Error("Chọn thời gian trong tương lai.");
      await send(`/invites/${id}/meetings`, {
        starts_at: Math.floor(starts / 1000),
        location: data.location,
        note: data.note,
      });
      S.dialog = null;
      await loadPage("chat");
      notify("Đã gửi đề xuất lịch hẹn.");
      return;
    }
    if (f === "move-in-form") {
      await send(`/households/${S.houseId}/move-in`, {
        move_in_date: data.move_in_date,
      });
      await loadPage("house-detail");
      notify("Đã xác nhận ngày chuyển vào.");
      return;
    }
    if (f === "expense-form") {
      await send(`/households/${S.houseId}/expenses`, {
        title: data.title,
        amount: Number(data.amount),
        payer_id: data.payer_id,
      });
      S.dialog = null;
      await loadPage("house-detail");
      notify("Đã lưu hóa đơn.");
      return;
    }
    if (f === "agreement-form") {
      await send(`/households/${S.houseId}/agreements`, { title: data.title });
      S.dialog = null;
      await loadPage("house-detail");
      notify("Đã thêm thỏa thuận.");
      return;
    }
    if (f === "gift-form") {
      await send("/referrals/gift", {
        recipient_code: data.recipient_code,
        amount: Number(data.amount),
      });
      S.dialog = null;
      await refreshMe();
      await loadPage("referral");
      notify("Đã chuyển Room Credit.");
      return;
    }
    if (f === "ticket-form") {
      await send("/support", {
        category: data.category,
        title: data.title,
        body: data.body,
      });
      S.dialog = null;
      await loadPage("support");
      notify("Đã gửi yêu cầu hỗ trợ.");
      return;
    }
    if (f === "ticket-reply-form") {
      await send("/support/" + S.ticketId + "/reply", { body: data.body });
      await loadPage("ticket");
      notify("Đã gửi phản hồi.");
      return;
    }
    if (f === "plan-form") {
      await send("/plans/request", {
        plan: S.dialog.plan,
        credit_to_apply: Number(data.credit_to_apply) || 0,
        note: data.note || "",
      });
      S.dialog = null;
      await loadPage("plans");
      notify("Đã gửi yêu cầu nâng cấp, đang chờ duyệt.");
      return;
    }
    if (f === "report-form") {
      const endpoint =
        S.dialog.type === "report-listing"
          ? `/listings/${encodeURIComponent(S.dialog.id)}/report`
          : S.dialog.type === "report-pass"
            ? `/pass-items/${encodeURIComponent(S.dialog.id)}/report`
            : "/reports";
      await send(endpoint, { user_id: S.dialog.id, reason: data.reason });
      S.dialog = null;
      render();
      notify("Đã tiếp nhận báo cáo.");
      return;
    }
    if (f === "delete-form") {
      await api("/account", {
        method: "DELETE",
        body: JSON.stringify({ password: data.password }),
      });
      S.dialog = null;
      S.me = null;
      S.pageHistory = [];
      S.listingDraft = null;
      S.listingDraftDirty = false;
      S.passDraft = null;
      S.passDraftDirty = false;
      S.loginMode = "login";
      render();
      notify("Tài khoản đã được xóa.");
      return;
    }
  } catch (e) {
    notify(e.message, true);
  } finally {
    S.busy = false;
  }
}

function copyProfileDraftFromForm() {
  const f = $<HTMLFormElement>("#profile-form");
  if (!f || !S.profileDraft || !f.querySelector('[name="name"]')) return;
  const d = formValues(f);
  const p = S.profileDraft;
  p.name = d.name ?? p.name;
  p.age = d.age !== undefined && d.age !== "" ? Number(d.age) : p.age;
  p.school = d.school ?? p.school;
  p.hometown = d.hometown ?? p.hometown;
  p.area = d.area ?? p.area;
  p.gender = d.gender ?? p.gender;
  p.preferred_gender = d.preferred_gender ?? p.preferred_gender;
  p.budget_min = d.budget_min !== undefined && d.budget_min !== "" ? Number(d.budget_min) : p.budget_min;
  p.budget_max = d.budget_max !== undefined && d.budget_max !== "" ? Number(d.budget_max) : p.budget_max;
  p.move_days = d.move_days !== undefined && d.move_days !== "" ? Number(d.move_days) : p.move_days;
  p.bio = d.bio ?? p.bio;
  p.smoking = !!d.smoking;
  p.no_smoking = !!d.no_smoking;
  p.pets = !!d.pets;
  p.no_pets = !!d.no_pets;
  p.active = !!d.active;
}

function syncProfileProgressUi() {
  if (S.page !== "profile" || !S.profileDraft) return;
  const { pct, missing, lifestyleAnswered } = profileCompleteness(S.profileDraft);
  const heading = $(".profile-progress-head strong");
  const sub = $(".profile-progress-head span");
  const bar = $<HTMLElement>(".profile-progress-bar span");
  const lifestyleChip = $(".tab-pill-count");
  const panelChip = $("#lifestyle-panel-count");
  const livePreview = $("#lifestyle-live-preview");
  if (heading) heading.textContent = `Độ hoàn thiện hồ sơ: ${pct}%`;
  if (sub) sub.textContent = missing.length ? `Còn bổ sung: ${missing.slice(0, 2).join(", ")}` : "Hồ sơ đầy đủ, sẵn sàng ghép đôi";
  if (bar) bar.style.width = `${pct}%`;
  if (lifestyleChip) lifestyleChip.textContent = `${lifestyleAnswered}/${scenarios.length}`;
  if (panelChip) {
    panelChip.textContent = `${lifestyleAnswered}/${scenarios.length} câu đã chọn`;
    panelChip.className = `chip ${lifestyleAnswered >= 5 ? "accepted" : ""}`;
  }
  if (livePreview) livePreview.innerHTML = lifestyleDraftSummaryHtml();
  const consistencySlot = $("#profile-consistency-slot") || $("#setup-consistency-slot");
  if (consistencySlot) consistencySlot.innerHTML = consistencyHintsHtml(S.profileDraft);
}

document.addEventListener("click", async (e) => {
  if (!(e.target instanceof Element)) return;

  const openMenu = document.querySelector<HTMLDetailsElement>(".user-menu-dropdown[open]");
  if (openMenu && !openMenu.contains(e.target)) {
    openMenu.removeAttribute("open");
  }
  const openQuickPost = document.querySelector<HTMLDetailsElement>(".quick-post-dropdown[open]");
  if (openQuickPost && !openQuickPost.contains(e.target)) {
    openQuickPost.removeAttribute("open");
  }

  if (e.target.closest("a") && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return;
  const nav = e.target.closest<HTMLElement>("[data-page]");
  const page = nav?.dataset.page;
  if (page && Object.hasOwn(titlemap, page)) {
    e.preventDefault();
    if (openMenu) openMenu.removeAttribute("open");
    if (openQuickPost) openQuickPost.removeAttribute("open");
    return navigate(page as Page);
  }

  const chipEl = e.target.closest<HTMLElement>(".ai-evidence-chip");
  if (chipEl && chipEl.dataset.evidence) {
    e.preventDefault();
    notify(`Trích dẫn: “${chipEl.dataset.evidence}”`);
    return;
  }

  const act = e.target.closest<HTMLElement>("[data-action]");
  if (act?.dataset.action) {
    if (act.dataset.action === "overlay-close" && e.target !== act) return;
    e.preventDefault();
    if (openMenu) openMenu.removeAttribute("open");
    if (openQuickPost) openQuickPost.removeAttribute("open");
    return perform(act.dataset.action, act);
  }
});
document.addEventListener("change", (e) => {
  const control = e.target;
  if (control instanceof HTMLSelectElement && control.id === "verification-document-type") {
    const doc = verificationDocuments[control.value as VerificationDocumentType];
    const guidance = $("#verification-redaction");
    if (guidance) guidance.textContent = doc.redaction;
    const consent = control.form?.querySelector<HTMLInputElement>('input[name="consent"]');
    if (consent) consent.checked = false;
    const fileInput = control.form?.querySelector<HTMLInputElement>("#student-card");
    if (fileInput) {
      fileInput.value = "";
      fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    }
    return;
  }
  if (control instanceof HTMLInputElement && control.id === "student-card") {
    const consent = control.form?.querySelector<HTMLInputElement>('input[name="consent"]');
    if (consent) consent.checked = false;
    if (S.studentCardPreview) {
      URL.revokeObjectURL(S.studentCardPreview);
      S.studentCardPreview = null;
    }
    const file = control.files?.[0];
    if (file && ["image/jpeg", "image/png"].includes(file.type)) {
      S.studentCardPreview = URL.createObjectURL(file);
    }
    const slot = $("#student-card-preview-slot");
    if (slot) {
      slot.innerHTML = S.studentCardPreview
        ? `<div class="student-card-preview"><img src="${S.studentCardPreview}" alt="Xem trước ảnh giấy tờ"><small class="muted">Ảnh xem trước</small></div>`
        : "";
    }
    return;
  }
  if (control instanceof HTMLInputElement && control.form?.id === "pass-filters" && control.name === "free_only") {
    const data = formValues(control.form);
    S.passFilters = {
      category: data.category,
      condition: data.condition,
      area: "",
      q: data.q.trim(),
      max_price: data.max_price,
      free_only: control.checked,
      offset: 0,
    };
    void loadPassPage("pass-market");
    return;
  }
  if (control instanceof HTMLSelectElement && control.form?.id === "pass-create-form" && control.name === "condition") {
    const priceInput = control.form.querySelector<HTMLInputElement>('input[name="price"]');
    if (priceInput && control.value === "free") {
      priceInput.value = "0";
    }
    savePassDraftFromForm(control.form);
    syncPassLiveMeta(control.form);
    return;
  }
  if ((control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) && control.form?.id === "listing-form") {
    saveListingDraftFromForm(control.form);
    syncListingLiveMeta(control.form);
    return;
  }
  if ((control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) && control.form?.id === "pass-create-form") {
    savePassDraftFromForm(control.form);
    syncPassLiveMeta(control.form);
    return;
  }
  if ((control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) && control.form?.id === "setup-form") {
    copySetupFields(formValues(control.form));
    persistSetupDraft();
    return;
  }
  const p = S.profileDraft;
  if (!p || !(control instanceof HTMLInputElement || control instanceof HTMLSelectElement)) return;
  if (control.form?.id === "profile-form") {
    copyProfileDraftFromForm();
  }
  const scenario = scenarios.find(({ id }) => id === control.dataset.scenario);
  if (scenario) {
    if (control.value) S.lifestyleDraft[scenario.id] = Number(control.value);
    else delete S.lifestyleDraft[scenario.id];
    const card = control.closest(".scenario-card");
    if (card) {
      card.classList.toggle("is-answered", Boolean(control.value));
      card.querySelectorAll(".scenario-option-pill").forEach((pill) => {
        const radio = pill.querySelector<HTMLInputElement>("input[type=radio]");
        pill.classList.toggle("is-picked", Boolean(radio?.checked));
      });
    }
    syncProfileProgressUi();
    return;
  }
  const { matchHabit, matchWeight, range, side } = control.dataset;
  const key = traits.find(({ k }) => k === (matchHabit ?? matchWeight ?? range))?.k;
  if (!key) {
    syncProfileProgressUi();
    return;
  }
  const value = Number(control.value);
  if (matchHabit) {
    p.habits[key] = value;
    if (S.page === "profile") render();
  }
  if (matchWeight) p.weights[key] = value;
  if (range) p.tolerances[key][side === "1" ? 1 : 0] = value;
  syncProfileProgressUi();
});
document.addEventListener("submit", (e) => {
  if (!(e.target instanceof HTMLFormElement) || !e.target.id) return;
  e.preventDefault();
  if (e.target.id === "assistant-form") {
    const input = e.target.querySelector<HTMLInputElement>('input[name="assistant_message"]');
    const value = input?.value.trim();
    if (!value || assistantState.isLoading) return;
    assistantState.composer = "";
    void sendAssistantMessage(value);
    return;
  }
  submit(e.target);
});
document.addEventListener("input", (e) => {
  const input = e.target;
  if (input instanceof HTMLInputElement && input.form?.id === "assistant-form") {
    assistantState.composer = input.value;
    return;
  }
  if ((input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement || input instanceof HTMLSelectElement) && input.form?.id === "profile-form") {
    copyProfileDraftFromForm();
    syncProfileProgressUi();
  }
  if ((input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement || input instanceof HTMLSelectElement) && input.form?.id === "setup-form") {
    copySetupFields(formValues(input.form));
    persistSetupDraft();
  }
  if ((input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement || input instanceof HTMLSelectElement) && input.form?.id === "listing-form") {
    saveListingDraftFromForm(input.form);
    syncListingLiveMeta(input.form);
  }
  if ((input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement || input instanceof HTMLSelectElement) && input.form?.id === "pass-create-form") {
    savePassDraftFromForm(input.form);
    syncPassLiveMeta(input.form);
  }
  const editor = assistantState.listingEditor;
  if (editor &&
      (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement || input instanceof HTMLSelectElement) &&
      input.form?.id === "listing-form") {
    const data = formValues(input.form);
    editor.fields = {
      kind: data.kind === "has-room" || data.kind === "seek-together" ? data.kind : undefined,
      title: data.title, area: data.area, move_in: data.move_in, description: data.description,
      price: data.price ? Number(data.price) : undefined,
      slots: data.slots ? Number(data.slots) : undefined,
    };
    return;
  }
  if (input instanceof HTMLInputElement && input.id === "assistant-consent") {
    assistantState.consent = input.checked;
    return;
  }
  if (input instanceof HTMLTextAreaElement && input.dataset.assistantDraft) {
    const message = assistantState.messages.find(({ id }) => id === input.dataset.assistantDraft);
    if (message?.messageDraft && !message.confirmed) message.messageDraft.body = input.value;
    return;
  }
  if (input instanceof HTMLInputElement && input.form?.id === "chat-form" && input.name === "body" && S.chatId) {
    if (input.value) S.chatDrafts.set(S.chatId, input.value);
    else S.chatDrafts.delete(S.chatId);
  }
  if (input instanceof HTMLInputElement && (input.form?.id === "reset-password-form" || input.form?.id === "auth-form")) {
    const form = input.form;
    const hint = form.querySelector<HTMLElement>(
      form.id === "reset-password-form" ? "#reset-match-hint" : "#register-match-hint",
    );
    if (hint) {
      const pw = form.querySelector<HTMLInputElement>('input[name="password"]')?.value ?? "";
      const confirm = form.querySelector<HTMLInputElement>('input[name="confirm_password"]')?.value ?? "";
      if (!confirm) {
        hint.textContent = "";
        hint.className = "auth-match-hint";
      } else if (pw === confirm) {
        hint.textContent = "✓ Mật khẩu xác nhận khớp";
        hint.className = "auth-match-hint ok";
      } else {
        hint.textContent = "Mật khẩu xác nhận chưa khớp";
        hint.className = "auth-match-hint error";
      }
    }
  }
  if (input instanceof HTMLInputElement && input.dataset.action === "sim-note") {
    const q = Number(input.dataset.q);
    if (!isNaN(q)) {
      S.simDraftNotes[q] = input.value;
    }
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || e.isComposing) return;
  if (uxState.quickFinder.open) {
    uxState.quickFinder.open = false;
    render();
    return;
  }
  if (uxState.filterSheetOpen) {
    uxState.filterSheetOpen = null;
    render();
    return;
  }
  if (assistantState.isOpen && (!S.dialog || document.activeElement?.closest("#assistant-root"))) {
    e.preventDefault();
    setAssistantOpen(false);
  } else if (S.dialog) closeDialog();
});
async function boot() {
  const url = new URL(location.href);
  const joinHouse = url.searchParams.get("join-house")?.trim();
  if (joinHouse && /^[A-Za-z0-9]{6,32}$/.test(joinHouse)) {
    S.pendingJoinCode = joinHouse.toUpperCase();
    url.searchParams.delete("join-house");
    history.replaceState(null, "", url);
  }
  const status = url.searchParams.get("google");
  const messages: Record<string, string> = {
    linked: "Đã liên kết tài khoản Google.",
    deleted: "Đã xóa tài khoản RoommateMatch.",
    existing: "Email đã có tài khoản. Đăng nhập bằng mật khẩu, sau đó vào Hồ sơ của tôi để liên kết Google.",
    register: "Google này chưa có tài khoản RoommateMatch. Bạn có thể đăng ký bên dưới.",
    cancelled: "Bạn đã hủy thao tác với Google.",
    expired: "Yêu cầu xác nhận đã hết hạn. Bạn có thể thử lại.",
    different: "Tài khoản Google được chọn không khớp với tài khoản RoommateMatch.",
    blocked: "Tài khoản đã bị tạm khóa.",
    unavailable: "Đăng nhập Google hiện chưa khả dụng.",
    error: "Không thể xác nhận tài khoản Google. Vui lòng thử lại.",
  };
  if (status) {
    const target = sessionStorage.getItem("roommate-listing-return");
    sessionStorage.removeItem("roommate-listing-return");
    if (target && /^[a-z0-9-]{1,64}$/i.test(target)) S.listingReturn = target;
    url.searchParams.delete("google");
    history.replaceState(null, "", url);
    if (status !== "linked") S.publicView = "auth";
    if (status === "register") S.loginMode = "register";
    if (status === "existing" || status === "deleted") S.loginMode = "login";
  }
  if (S.resetToken && S.publicView === "auth" && S.loginMode === "reset") {
    url.pathname = "/";
    url.searchParams.set("auth", "reset");
    url.searchParams.delete("token");
    url.searchParams.delete("reset_token");
    history.replaceState(null, "", url);
    void api<{ valid: boolean; status: string; message?: string }>(
      `/auth/reset-password?token=${encodeURIComponent(S.resetToken)}`,
    )
      .then((res) => {
        if (!res.valid && res.message) {
          S.resetStatusMessage = res.message;
          S.resetStatusError = true;
          if (S.publicView === "auth" && S.loginMode === "reset") render();
        }
      })
      .catch(() => {});
  }
  const providers = api<{ google: boolean }>("/auth/providers").catch(() => ({ google: false }));
  const listingPage = listingPageFromUrl();
  if (S.publicView === "auth" && S.loginMode === "reset") {
    S.googleEnabled = (await providers).google;
    render();
    return;
  }
  try {
    await refreshMe();
    S.googleEnabled = (await providers).google;
    if (await tryJoinPendingHouse()) return;
    if (listingPage) await setPage(listingPage, false);
    else {
      const hashTarget = resolveHashPage(location.hash.slice(1));
      const dest =
        status === "linked" && S.me.profile.profile_complete
          ? "profile"
          : hashTarget && (S.me.profile.profile_complete || hashTarget === "setup" || hashTarget === "home" || hashTarget === "listings" || hashTarget === "pass-market")
            ? hashTarget
            : afterAuthentication();
      await setPage(dest, false);
    }
    history.replaceState(currentHistoryEntry(), "", buildPageUrl(S.page));
  } catch (e) {
    S.googleEnabled = (await providers).google;
    S.me = null;
    if (S.pendingJoinCode) {
      S.publicView = "auth";
      S.loginMode = "login";
      S.authNotice = "Đăng nhập hoặc tạo tài khoản để tham gia Góc sống chung từ liên kết bạn vừa mở.";
      render();
      return;
    }
    if (listingPage) {
      await setPage(listingPage, false);
      return;
    }
    if (
      e.message.includes("đăng nhập") ||
      e.message.includes("Phiên") ||
      e.message.includes("401")
    ) {
      S.me = null;
      render();
    } else {
      S.me = null;
      render();
      notify(e.message, true);
    }
  }
  if (status && Object.hasOwn(messages, status))
    notify(messages[status], status !== "linked" && status !== "deleted" && status !== "register");
}
document.addEventListener(
  "toggle",
  (e) => {
    const details = e.target;
    if (!(details instanceof HTMLDetailsElement)) return;
    if (details.hasAttribute("data-setup-budget-details")) {
      setupExactBudgetOpen = details.open;
      return;
    }
    const vrangeKey = details.dataset.vrangeDetails as Habit | undefined;
    if (vrangeKey && traits.some((t) => t.k === vrangeKey)) {
      S.vrangeExpanded[vrangeKey] = details.open;
      return;
    }
    const optKey = details.dataset.optionalKey;
    if (optKey === "listing-specs") S.listingOptionalOpen = details.open;
    else if (optKey === "listing-photo") S.listingPhotoOpen = details.open;
    else if (optKey === "pass-specs") S.passOptionalOpen = details.open;
    else if (optKey === "pass-photo") S.passPhotoOpen = details.open;
  },
  true,
);

window.addEventListener("popstate", (e) => {
  const st = (e as PopStateEvent).state as Partial<HistoryEntry> | null;
  if (st?.appPage && Object.hasOwn(titlemap, st.appPage) && (S.me || isPublicListingPage(st.appPage))) {
    restoreHistoryEntry(st);
    const tail = S.pageHistory[S.pageHistory.length - 1];
    if (tail && tail.appPage === st.appPage) S.pageHistory.pop();
    void setPage(st.appPage, false);
    return;
  }
  const page = listingPageFromUrl();
  const route = resolvePublicRouteFromUrl();
  if (route.view === "auth" && route.mode === "reset") {
    S.publicView = "auth";
    S.loginMode = "reset";
    if (route.resetToken) S.resetToken = route.resetToken;
    render();
    return;
  }
  if (!S.me && !page) {
    S.publicView = route.view;
    S.loginMode = route.mode;
    S.page = "home";
    render();
    return;
  }
  const hashTarget = S.me ? resolveHashPage(location.hash.slice(1)) : null;
  void setPage(page ?? hashTarget ?? (S.me && !S.me.profile.profile_complete ? "setup" : "home"), false);
});
boot();
setInterval(() => {
  if (
    S.me &&
    !document.hidden &&
    ["inbox", "chat"].includes(S.page) &&
    !S.dialog &&
    !document.activeElement?.closest("#assistant-root") &&
    !document.activeElement?.closest("#chat-form") &&
    !document.activeElement?.closest(".simulation-card")
  )
    loadPage(S.page);
}, 12000);
setInterval(() => {
  if (S.me && !document.hidden && S.page !== "inbox") void refreshActivity();
}, 45000);

export {};


document.addEventListener("input", (e) => {
  if (e.target instanceof HTMLTextAreaElement && e.target.id === "ai-extract-text") {
    S.aiExtractText = e.target.value;
  }
});
