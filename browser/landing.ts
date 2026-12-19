import { HERO_LANDMARK_CHIPS } from "./hanoi-places.js";

export type LandingArea = "Cầu Giấy" | "Hà Đông" | "Thanh Xuân";
export type LandingCompareTab = "match" | "discuss";
export type LandingDemoPromptKey = "search" | "expiry" | "draft";

export interface LandingSampleProfile {
  id: string;
  name: string;
  age: number;
  school: string;
  area: LandingArea;
  budgetMin: number;
  budgetMax: number;
  score: number;
  youAccept: number;
  otherAccept: number;
  sleepHours: string;
  moveText: string;
  discussTopic: string;
  lifestyleText: string;
  verified: boolean;
  bio: string;
}

export interface LandingDemoMessage {
  id: string;
  promptKey: LandingDemoPromptKey;
  question: string;
}

export interface LandingState {
  mobileMenuOpen: boolean;
  quickSearchScope: "discover" | "listings" | "pass";
  heroArea: LandingArea;
  heroMaxBudget: number;
  compareTab: LandingCompareTab;
  journeyStep: 0 | 1 | 2;
  demoHistory: LandingDemoPromptKey[];
  demoDraftText: string;
  demoDraftStatus: "pending" | "confirmed" | "cancelled";
}

export interface LandingHandlers {
  onAuth: (mode: "login" | "register") => void;
  onListings: () => void;
  onPassMarket: () => void;
  onQuickSearch?: (scope: "listings" | "pass" | "discover", query: string) => void;
  onOpenQuickFinder?: () => void;
  onPrivacy: () => void;
  onHome: () => void;
}

const HERO_LQIP =
  "data:image/webp;base64,UklGRnAAAABXRUJQVlA4IGQAAABQBACdASoYAA0APt1cpkyopSOiMAgBEBuJYgCdMoADTz6VfTX95NXVf24AAP7rUrupX7UujEC0HZRp/MFaw05KcwiprBPb2Dvzv1hSg7OW2trC7S80bsiSOCTVz/7ArZZJIAAA";
const CLOSING_LQIP =
  "data:image/webp;base64,UklGRnIAAABXRUJQVlA4IGYAAACwAwCdASoYAA0APt1cp0yopSOiMAgBEBuJQBOgBCRpSVVKmTL6gAD+aiGabjMu7ehYQpbTeauQWCewalYd5KoLtMOhnrZHSvmhK6FujXdtKTGuPqO738QcvihFBbclJcjDLb1MAAA=";

const HOME_SVG =
  '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>';
const BRAND_MARK_SVG =
  '<path d="M3 10.5 12 3l9 7.5"/><path d="M6.5 21v-5.5a2.75 2.75 0 0 1 5.5 0V21" stroke="#8be3bd"/><path d="M12 21v-5.5a2.75 2.75 0 0 1 5.5 0V21" stroke="#f0b34b"/>';
const CHECK_CIRCLE_SVG =
  '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>';
const ARROW_SVG =
  '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>';
const MENU_SVG =
  '<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>';
const CLOSE_SVG =
  '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>';
const SPARK_SVG =
  '<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>';

function ico(path: string, size = 16): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

function esc(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ] ?? ch,
  );
}

function fmtMoneyK(thousands: number): string {
  return (thousands * 1000).toLocaleString("vi-VN") + "đ";
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(-2)
    .map((p) => p[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export const LANDING_AREAS: readonly LandingArea[] = [
  "Cầu Giấy",
  "Hà Đông",
  "Thanh Xuân",
];

// Static fictional illustrative profiles clearly labeled "Bản xem thử".
export const SAMPLE_PROFILES: readonly LandingSampleProfile[] = [
  {
    id: "sp-khanh-vy",
    name: "Khánh Vy",
    age: 21,
    school: "ĐH Quốc gia",
    area: "Cầu Giấy",
    budgetMin: 2400,
    budgetMax: 3200,
    score: 91,
    youAccept: 92,
    otherAccept: 90,
    sleepHours: "22:30 – 23:00",
    moveText: "Chuyển ngay",
    discussTopic: "Khách qua đêm",
    lifestyleText: "5/6 câu trùng đáp án",
    verified: true,
    bio: "Thích căn hộ nhiều ánh sáng tự nhiên, nấu ăn nhẹ buổi tối và giữ bếp gọn sau khi dùng.",
  },
  {
    id: "sp-gia-linh",
    name: "Gia Linh",
    age: 22,
    school: "Thực tập sinh",
    area: "Cầu Giấy",
    budgetMin: 2500,
    budgetMax: 3400,
    score: 88,
    youAccept: 91,
    otherAccept: 86,
    sleepHours: "22:30 – 23:30",
    moveText: "Chuyển sau 5 ngày",
    discussTopic: "Khách qua đêm",
    lifestyleText: "5/6 câu trùng đáp án",
    verified: true,
    bio: "Đi làm hành chính khu Duy Tân, ngủ trước 23h30 ngày thường và cuối tuần hay về quê.",
  },
  {
    id: "sp-minh-quan",
    name: "Minh Quân",
    age: 23,
    school: "Kỹ sư phần mềm",
    area: "Cầu Giấy",
    budgetMin: 3300,
    budgetMax: 4200,
    score: 84,
    youAccept: 86,
    otherAccept: 82,
    sleepHours: "23:30 – 00:00",
    moveText: "Chuyển sau 14 ngày",
    discussTopic: "Chia tiền điều hòa",
    lifestyleText: "4/6 câu trùng đáp án",
    verified: false,
    bio: "Làm việc giờ linh hoạt, dùng tai nghe buổi tối và ưu tiên phòng thoáng có ban công.",
  },
  {
    id: "sp-thao-nhi",
    name: "Thảo Nhi",
    age: 20,
    school: "Học viện Bưu chính",
    area: "Hà Đông",
    budgetMin: 1700,
    budgetMax: 2500,
    score: 90,
    youAccept: 91,
    otherAccept: 89,
    sleepHours: "22:00 – 23:00",
    moveText: "Chuyển sau 7 ngày",
    discussTopic: "Lịch dọn bếp",
    lifestyleText: "5/6 câu trùng đáp án",
    verified: true,
    bio: "Ngủ sớm, tự nấu bữa trưa mang đi học và muốn thống nhất lịch đổ rác mỗi tối.",
  },
  {
    id: "sp-hoang-phuc",
    name: "Hoàng Phúc",
    age: 22,
    school: "ĐH Kiến trúc",
    area: "Hà Đông",
    budgetMin: 2100,
    budgetMax: 2900,
    score: 86,
    youAccept: 88,
    otherAccept: 84,
    sleepHours: "23:00 – 00:00",
    moveText: "Chuyển sau 10 ngày",
    discussTopic: "Khách cuối tuần",
    lifestyleText: "4/6 câu trùng đáp án",
    verified: true,
    bio: "Đang làm đồ án nên cần góc học yên tĩnh sau 23h, không hút thuốc và không nuôi thú cưng.",
  },
  {
    id: "sp-bao-tram",
    name: "Bảo Trâm",
    age: 24,
    school: "Chuyên viên nhân sự",
    area: "Hà Đông",
    budgetMin: 2700,
    budgetMax: 3500,
    score: 83,
    youAccept: 85,
    otherAccept: 81,
    sleepHours: "22:30 – 23:30",
    moveText: "Chuyển sau 20 ngày",
    discussTopic: "Đồ dùng chung",
    lifestyleText: "4/6 câu trùng đáp án",
    verified: false,
    bio: "Tìm bạn ở ghép chung cư khu Mộ Lao, thích không gian ngăn nắp và thanh toán hóa đơn đầu tháng.",
  },
  {
    id: "sp-phuong-thao",
    name: "Phương Thảo",
    age: 21,
    school: "ĐH Khoa học Tự nhiên",
    area: "Thanh Xuân",
    budgetMin: 2000,
    budgetMax: 2900,
    score: 89,
    youAccept: 90,
    otherAccept: 88,
    sleepHours: "22:30 – 23:30",
    moveText: "Chuyển ngay",
    discussTopic: "Giờ yên tĩnh học tối",
    lifestyleText: "5/6 câu trùng đáp án",
    verified: true,
    bio: "Ưu tiên phòng gần trục Nguyễn Trãi, ít đón khách và chia đều 50/50 chi phí sinh hoạt.",
  },
  {
    id: "sp-quoc-an",
    name: "Quốc An",
    age: 23,
    school: "Phân tích dữ liệu",
    area: "Thanh Xuân",
    budgetMin: 2500,
    budgetMax: 3400,
    score: 85,
    youAccept: 87,
    otherAccept: 83,
    sleepHours: "23:00 – 23:45",
    moveText: "Chuyển sau 12 ngày",
    discussTopic: "Khoảng riêng buổi tối",
    lifestyleText: "4/6 câu trùng đáp án",
    verified: true,
    bio: "Đi làm cả ngày, tối đọc sách hoặc chạy bộ, mong muốn trao đổi rõ quy ước trước khi dọn vào.",
  },
  {
    id: "sp-duc-thinh",
    name: "Đức Thịnh",
    age: 24,
    school: "Thiết kế sản phẩm",
    area: "Thanh Xuân",
    budgetMin: 3100,
    budgetMax: 4000,
    score: 82,
    youAccept: 84,
    otherAccept: 80,
    sleepHours: "23:30 – 00:30",
    moveText: "Chuyển sau 21 ngày",
    discussTopic: "Nuôi mèo nhỏ",
    lifestyleText: "4/6 câu trùng đáp án",
    verified: false,
    bio: "Tìm người cùng thuê căn hộ 2 phòng ngủ khu Khương Đình, có kế hoạch ở tối thiểu 1 năm.",
  },
];

const HERO_FEATURED: LandingSampleProfile = {
  id: "sp-ngoc-han",
  name: "Ngọc Hân",
  age: 21,
  school: "Học viện Bưu chính",
  area: "Hà Đông",
  budgetMin: 2100,
  budgetMax: 2900,
  score: 91,
  youAccept: 92,
  otherAccept: 90,
  sleepHours: "22:30 – 23:00",
  moveText: "Chuyển ngay",
  discussTopic: "Khách qua đêm",
  lifestyleText: "5/6 câu trùng đáp án",
  verified: true,
  bio: "Tìm bạn ở ghép gần PTIT, thích phòng thoáng, nấu ăn nhẹ và giữ bếp gọn.",
};

const COMPARE_YOU_PROFILE: LandingSampleProfile = {
  id: "sp-minh-thu",
  name: "Minh Thư",
  age: 21,
  school: "ĐH Ngoại ngữ",
  area: "Cầu Giấy",
  budgetMin: 2400,
  budgetMax: 3200,
  score: 91,
  youAccept: 92,
  otherAccept: 90,
  sleepHours: "22:30 – 23:00",
  moveText: "Chuyển ngay",
  discussTopic: "Khách qua đêm",
  lifestyleText: "5/6 câu trùng đáp án",
  verified: true,
  bio: "Ngủ sớm, dùng tai nghe buổi tối và thích báo trước khi có bạn ghé chơi.",
};

const COMPARE_PAIR = [COMPARE_YOU_PROFILE, SAMPLE_PROFILES[1]] as const;

const QS_PLACEHOLDERS: Record<"discover" | "listings" | "pass", string> = {
  discover: "Hà Đông dưới 2tr5, ngủ trước 23h...",
  listings: "Mỗ Lao dưới 2tr5, có điều hòa...",
  pass: "Tủ lạnh mini, bàn học Hà Đông...",
};

const DEMO_DEFAULT_DRAFT =
  "Chào bạn! Bạn có thể cho mình biết thời gian nào tiện để cùng đi xem phòng không? Mình cũng muốn trao đổi trước về khu vực và những điều hai bên cần kiểm tra khi xem phòng.";

export const landingState: LandingState = {
  mobileMenuOpen: false,
  quickSearchScope: "discover",
  heroArea: "Cầu Giấy",
  heroMaxBudget: 3200,
  compareTab: "match",
  journeyStep: 0,
  demoHistory: ["search"],
  demoDraftText: DEMO_DEFAULT_DRAFT,
  demoDraftStatus: "pending",
};

const COMPARE_ROWS: Record<
  LandingCompareTab,
  Array<{ label: string; badge: string; badgeTone: "good" | "warm"; note: string }>
> = {
  match: [
    {
      label: "Ngân sách giao nhau (tối đa 14 điểm)",
      badge: "Khớp 2,5–3,2 triệu",
      badgeTone: "good",
      note: "Hai khoảng ngân sách giao nhau rộng, đủ điều kiện cứng trước khi tính điểm.",
    },
    {
      label: "Giờ giấc sinh hoạt (Chấp nhận 2 chiều)",
      badge: "Trong ranh giới của cả hai",
      badgeTone: "good",
      note: "Cả hai đều nghỉ trong khung 22:30–23:30, nằm trọn trong ranh giới chấp nhận của nhau.",
    },
    {
      label: "Ngày chuyển vào (tối đa 10 điểm)",
      badge: "Lệch 5 ngày",
      badgeTone: "good",
      note: "Đáp ứng giới hạn chênh tối đa 45 ngày nên giữ điểm thời điểm chuyển ở mức cao.",
    },
    {
      label: "Điều kiện hút thuốc và thú cưng",
      badge: "Đạt điều kiện cứng",
      badgeTone: "good",
      note: "Không có xung đột điều kiện bắt buộc về khói thuốc hoặc vật nuôi trong nhà.",
    },
  ],
  discuss: [
    {
      label: "Khách qua đêm (Tình huống sống chung)",
      badge: "Cần bàn quy ước",
      badgeTone: "warm",
      note: "Minh Thư chọn “Hỏi và chờ cả hai đồng ý”; Gia Linh chọn “Báo trước theo quy ước đã thống nhất”.",
    },
    {
      label: "Tần suất có khách (Thói quen 1–5)",
      badge: "Chênh nhẹ 1 nấc",
      badgeTone: "warm",
      note: "Minh Thư ít mời khách (mức 1), Gia Linh đón bạn 2–3 lần/tháng (mức 3) — nên thống nhất khung giờ.",
    },
    {
      label: "Phân chia việc nhà cuối tuần",
      badge: "Chốt khi trò chuyện",
      badgeTone: "warm",
      note: "Thống nhất làm chung sáng Chủ nhật hay chia cố định theo khu vực bếp và nhà tắm.",
    },
    {
      label: "Tiền điện điều hòa mùa hè",
      badge: "Đưa vào thỏa thuận",
      badgeTone: "warm",
      note: "Quyết định chia đều 50/50 trong Góc sống chung hay điều chỉnh tỷ lệ nếu một bên ở nhà ban ngày.",
    },
  ],
};

const JOURNEY_STEPS = [
  {
    num: "01",
    title: "Tìm người phù hợp",
    copy: "Hệ thống kiểm tra điều kiện cứng trước rồi tính điểm tương thích hai chiều trên thang 100. Bạn thấy rõ lý do hợp nhau lẫn điểm lệch trước khi gửi lời mời.",
  },
  {
    num: "02",
    title: "Trò chuyện trước khi quyết định",
    copy: "Chỉ khi hai người cùng đồng ý mới mở khung chat riêng, đề xuất lịch xem phòng và thử 3 tình huống sống chung. Tin nhắn giục cọc sớm sẽ hiện lưu ý an toàn cho người nhận.",
  },
  {
    num: "03",
    title: "Thống nhất cách sống chung",
    copy: "Từ kết quả tình huống, hai bên soạn thỏa thuận điều khoản rõ ràng, ký điện tử và xuất bản in PDF. Khi chuyển vào, Góc sống chung hỗ trợ chia đều 50/50 chi phí.",
  },
] as const;

const DEMO_PROMPTS: ReadonlyArray<{
  key: LandingDemoPromptKey;
  label: string;
}> = [
  { key: "search", label: "Tìm bạn ở ghép Cầu Giấy dưới 3 triệu" },
  { key: "expiry", label: "Lời mời hết hạn khi nào?" },
  { key: "draft", label: "Soạn tin hỏi lịch xem phòng" },
];

const FAQ_ITEMS: ReadonlyArray<{ q: string; a: string }> = [
  {
    q: "Điểm tương thích được tính dựa trên những yếu tố nào?",
    a: "Hệ thống kiểm tra các điều kiện bắt buộc về khu vực, ngân sách, thời gian chuyển vào, hút thuốc, thú cưng và mức chấp nhận thói quen của cả hai. Điểm xếp hạng dựa chủ yếu vào thói quen, ngân sách, ngày chuyển và câu trả lời tình huống sống chung. Cùng trường hoặc học gần được cộng điểm, cơ sở ở khu vực xa bị trừ điểm, cùng quê được cộng 2 điểm. Bạn có thể xem từng phần điểm và những điều cần trao đổi trên hồ sơ.",
  },
  {
    q: "Mỗi gói dịch vụ có bao nhiêu lượt mời và lời mời hết hạn khi nào?",
    a: "Gói Basic miễn phí (hiệu lực trong khi nhu cầu còn hiệu lực) có tối đa 05 lời mời chủ động/7 ngày; Advance (79.000đ/30 ngày) có tối đa 20 lời mời; Premium (149.000đ/45 ngày) có tối đa 40 lời mời; gói Chủ nhà (249.000đ/30 ngày) hỗ trợ tối đa 05 tin chỗ trống và 05 lời mời chủ động/7 ngày. Mỗi lời mời kết nối có thời hạn 48 giờ; nếu quá 48 giờ người nhận chưa phản hồi hoặc bạn hủy trước khi được trả lời, hệ thống tự động hoàn lại lượt kết nối.",
  },
  {
    q: "Thông tin cá nhân và ảnh giấy tờ xác minh được bảo vệ thế nào?",
    a: "Email và mật khẩu không xuất hiện trong hồ sơ công khai. Xác minh giấy tờ là tùy chọn. Bạn che thông tin không cần thiết trước khi gửi, gồm số định danh và mã QR trên CCCD. Chỉ quản trị viên được mở ảnh đang chờ duyệt. Hệ thống xóa ảnh khi xử lý yêu cầu, khi bạn rút yêu cầu hoặc khi hết hạn sau 7 ngày.",
  },
];

function brandMarkup(isLink = false): string {
  const inner = `<span class="brand-symbol">${ico(BRAND_MARK_SVG, 20)}</span><span>Roommate<span class="lp-brand-accent">Match</span></span>`;
  return isLink
    ? `<a class="brand-line lp-brand" href="/" data-action="lp-home">${inner}</a>`
    : `<div class="brand-line lp-brand">${inner}</div>`;
}

function miniScoreRing(score: number): string {
  const tier = score >= 84 ? "high" : score >= 70 ? "mid" : "low";
  return `<div class="score-pill ${tier}" aria-label="Điểm phù hợp ${score} trên 100">
    <span class="score-pill-num"><strong>${score}</strong><small>/100</small></span>
    <span class="score-pill-sub">Tổng điểm</span>
  </div>`;
}

export function renderTryResults(): string {
  const matches = SAMPLE_PROFILES.filter(
    (p) => p.area === landingState.heroArea && p.budgetMin <= landingState.heroMaxBudget,
  );
  if (!matches.length) {
    return `<div class="lp-try-empty" data-testid="hero-try-empty" role="status">
      <div>
        <strong>Chưa có hồ sơ mẫu ở ${esc(landingState.heroArea)} dưới ${fmtMoneyK(landingState.heroMaxBudget)}/tháng</strong>
        <p>Thử kéo thanh ngân sách lên mức cao hơn hoặc chuyển sang khu vực Hà Đông, Thanh Xuân để xem hồ sơ mẫu.</p>
      </div>
      <button type="button" class="btn btn-outline btn-sm" data-action="lp-reset-filter">Đặt lại 3.200.000đ</button>
    </div>`;
  }
  return `<div class="lp-try-grid">${matches
    .map(
      (p) => `<article class="lp-sample-card">
        <div class="lp-sample-top">
          <div class="lp-sample-identity">
            <div class="initial-avatar ${p.age % 2 === 0 ? "blue" : "pink"}">${esc(initials(p.name))}</div>
            <div>
              <div class="lp-sample-name-row">
                <strong>${esc(p.name)}</strong>
                ${p.verified ? `<span class="verified-tick" title="Xác minh sinh viên">${ico(CHECK_CIRCLE_SVG, 14)}</span>` : ""}
              </div>
              <small>${esc(p.school)} · ${esc(p.area)} · ${p.age} tuổi</small>
            </div>
          </div>
          <div class="lp-sample-score" aria-label="Mẫu minh họa">
            <span>Mẫu minh họa</span>
          </div>
        </div>
        <div class="lp-sample-facts">
          <span>Ngân sách: <b>${fmtMoneyK(p.budgetMin)}–${fmtMoneyK(p.budgetMax)}</b></span>
          <span>Giờ nghỉ: <b>${esc(p.sleepHours)}</b></span>
          <span>Cần trao đổi: <b>${esc(p.discussTopic)}</b></span>
        </div>
        <div class="lp-sample-foot">
          <span class="lp-sample-fit">Hai chiều: họ hợp bạn ${p.youAccept}% · bạn hợp họ ${p.otherAccept}%</span>
          <a href="/?register=1" class="lp-sample-link" data-action="go-auth" data-mode="register">Tạo hồ sơ để kết nối</a>
        </div>
      </article>`,
    )
    .join("")}</div>`;
}

export function renderComparePanelBody(): string {
  const rows = COMPARE_ROWS[landingState.compareTab];
  return `<div class="lp-compare-rows">${rows
    .map(
      (row) => `<div class="lp-compare-row">
        <div class="lp-compare-row-head">
          <strong>${esc(row.label)}</strong>
          <span class="lp-compare-pill ${row.badgeTone}">${esc(row.badge)}</span>
        </div>
        <p>${esc(row.note)}</p>
      </div>`,
    )
    .join("")}</div>`;
}

export function renderJourneyScreen(step: 0 | 1 | 2): string {
  const [vy, linh] = COMPARE_PAIR;
  if (step === 0) {
    return `<div class="lp-ui-window" data-screen="discover">
      <div class="lp-ui-bar">
        <span class="lp-ui-path">RoommateMatch / <strong>Khám phá</strong></span>
        <span class="lp-ui-tag">Đủ điều kiện ghép</span>
      </div>
      <article class="person-card lp-ui-person-card">
        <div class="person-topline">
          <div class="initial-avatar blue">${esc(initials(linh.name))}</div>
          <div class="person-title">
            <div class="person-name-row"><b>${esc(linh.name)}</b><span class="verified-tick" title="Đã xác minh sinh viên">${ico(CHECK_CIRCLE_SVG, 15)}</span></div>
            <small>${esc(linh.school)} · ${esc(linh.area)} · ${linh.age} tuổi</small>
          </div>
          ${miniScoreRing(linh.score)}
        </div>
        <div class="mutual-fit-strip">
          <div class="mutual-fit-item"><div class="mutual-fit-label"><span>Họ hợp bạn</span><strong>${linh.youAccept}%</strong></div><div class="mini-meter"><span style="width:${linh.youAccept}%"></span></div></div>
          <div class="mutual-fit-item"><div class="mutual-fit-label"><span>Bạn hợp họ</span><strong>${linh.otherAccept}%</strong></div><div class="mini-meter"><span style="width:${linh.otherAccept}%"></span></div></div>
        </div>
        <div class="person-meta-row">
          <span class="person-fact-budget">${(linh.budgetMin / 1000).toFixed(1)}–${(linh.budgetMax / 1000).toFixed(1)} tr/tháng</span>
          <span class="meta-sep" aria-hidden="true">·</span>
          <span>${esc(linh.moveText)}</span>
        </div>
        <div class="person-lifestyle-row">
          <span class="lifestyle-pill is-good">${ico(CHECK_CIRCLE_SVG, 12)} ${esc(linh.lifestyleText)}</span>
        </div>
        <div class="bio">${esc(linh.bio)}</div>
        <div class="person-actions lp-ui-person-actions">
          <div class="person-actions-secondary">
            <span class="btn btn-outline btn-sm lp-ui-btn-static">So sánh</span>
            <span class="btn btn-outline btn-sm lp-ui-btn-static">Chi tiết</span>
            <span class="btn btn-outline btn-sm lp-ui-btn-static">Lưu</span>
          </div>
          <div class="person-actions-primary">
            <span class="btn btn-primary btn-sm lp-ui-btn-static">Gửi mời</span>
          </div>
        </div>
      </article>
      <p class="lp-ui-caption">Khung hiển thị hồ sơ ${esc(linh.name)} dành cho ${esc(vy.name)} trong trang Khám phá.</p>
    </div>`;
  }

  if (step === 1) {
    return `<div class="lp-ui-window" data-screen="chat">
      <div class="lp-ui-bar">
        <span class="lp-ui-path">RoommateMatch / <strong>Trò chuyện</strong></span>
        <span class="chip accepted">Đã đồng ý kết nối</span>
      </div>
      <div class="lp-ui-chat-head">
        <div class="lp-ui-peer">
          <div class="initial-avatar blue">${esc(initials(linh.name))}</div>
          <div><strong>${esc(linh.name)}</strong><small>Đã đồng ý kết nối</small></div>
        </div>
        <div class="lp-ui-btn-row">
          <span class="btn btn-outline btn-sm lp-ui-btn-static">Báo cáo</span>
          <span class="btn btn-outline btn-sm lp-ui-btn-static">Chặn</span>
        </div>
      </div>
      <div class="lp-ui-bubbles">
        <div class="chat-bubble mine">Chào Linh, mình thấy hai đứa trùng khung giờ ngủ 22h30–23h. Tối thứ 5 bạn rảnh đi xem phòng ở Dịch Vọng không?<small>09:12</small></div>
        <div class="chat-bubble">Mình rảnh sau 18h nha! Tiện thể mình thử phần tình huống để chốt chuyện khách qua đêm trước luôn.<small>09:15</small></div>
      </div>
      <div class="lp-ui-meeting-box">
        <div>
          <div class="lp-ui-meeting-top"><strong>Lịch hẹn xem phòng · Phố Dịch Vọng</strong><span class="chip pending">Chờ phản hồi</span></div>
          <small>18:30 Thứ Năm · Đối phương đề xuất</small>
        </div>
        <div class="lp-ui-btn-row">
          <span class="btn btn-primary btn-sm lp-ui-btn-static">Xác nhận</span>
          <span class="btn btn-outline btn-sm lp-ui-btn-static">Từ chối</span>
        </div>
      </div>
      <div class="lp-ui-sim-strip">
        <div class="lp-ui-sim-head">
          <span>Thử sống chung trước · 3 tình huống dễ lệch pha</span>
          <span class="btn btn-primary btn-sm lp-ui-btn-static">Bắt đầu ngay</span>
        </div>
        <div class="lp-ui-sim-trio">
          <span class="sim-block-agree"><strong>Đã đồng ý</strong><small>Giờ yên tĩnh</small></span>
          <span class="sim-block-discuss"><strong>Cần bàn thêm</strong><small>Khách qua đêm</small></span>
          <span class="sim-block-ai"><strong>Gợi ý dung hòa</strong><small>Báo trước 24h</small></span>
        </div>
      </div>
    </div>`;
  }

  return `<div class="lp-ui-window" data-screen="agreement">
    <div class="lp-ui-bar">
      <span class="lp-ui-path">RoommateMatch / <strong>Thỏa thuận sống chung</strong></span>
      <span class="chip accepted">✓ Đã có hiệu lực – Phiên bản 1</span>
    </div>
    <div class="lp-ui-agree-head">
      <div>
        <div class="lp-ui-agree-chips">
          <span class="chip">Phiên bản 1</span>
          <span class="chip accepted">Đã ký 2 bên</span>
        </div>
        <strong>Thỏa thuận sống chung</strong>
        <small>Chữ ký: <b>${esc(vy.name)}:</b> ✓ Đã ký · <b>${esc(linh.name)}:</b> ✓ Đã ký</small>
      </div>
      <div class="lp-ui-btn-row">
        <span class="btn btn-outline btn-sm lp-ui-btn-static">In / Lưu PDF</span>
        <span class="btn btn-outline btn-sm lp-ui-btn-static">＋ Thêm điều khoản</span>
      </div>
    </div>
    <div class="lp-ui-clause-list">
      <div class="lp-ui-clause">
        <div class="lp-ui-clause-top">
          <div><span class="chip">Giờ yên tĩnh và nghỉ ngơi</span> <span class="chip chip-rule">Mẫu</span></div>
          <div class="lp-ui-btn-row"><span class="btn btn-outline btn-sm lp-ui-btn-static">Sửa</span><span class="btn btn-outline btn-sm lp-ui-btn-static">Xóa</span></div>
        </div>
        <strong>1. Giữ không gian yên tĩnh từ 23:00 đến 06:30 sáng hôm sau</strong>
        <p>Khung giờ 23:00–06:30 đeo tai nghe khi học hoặc xem phim, gọi điện ra ngoài hành lang.</p>
      </div>
      <div class="lp-ui-clause">
        <div class="lp-ui-clause-top">
          <div><span class="chip">Khách đến chơi và qua đêm</span> <span class="chip chip-ai">Đề xuất dung hòa</span></div>
          <div class="lp-ui-btn-row"><span class="btn btn-outline btn-sm lp-ui-btn-static">Sửa</span><span class="btn btn-outline btn-sm lp-ui-btn-static">Xóa</span></div>
        </div>
        <strong>2. Báo trước ít nhất 24 giờ và có sự đồng thuận trước khi đón khách</strong>
        <p>Khách ở lại qua đêm tối đa 1 người, không quá 2 đêm/tháng và cùng giữ không gian chung.</p>
      </div>
    </div>
    <div class="lp-ui-house-foot">
      <span>Góc sống chung · Chi phí chia 50/50 · Nhắc check-in ngày 7 và ngày 30</span>
      <span class="btn btn-primary btn-sm lp-ui-btn-static">Mở Góc sống chung →</span>
    </div>
  </div>`;
}

function renderDemoResponseCard(key: LandingDemoPromptKey): string {
  if (key === "search") {
    const cards = SAMPLE_PROFILES.filter(
      (p) => p.area === "Cầu Giấy" && p.budgetMin <= 3000,
    );
    return `<div class="assistant-msg user"><div class="assistant-bubble">Tìm bạn ở ghép Cầu Giấy dưới 3 triệu</div></div>
      <div class="assistant-msg assistant">
        <div class="assistant-bubble">
          <div>Hiển thị <strong>${cards.length}</strong> hồ sơ mẫu (Bản xem thử). Bộ lọc: khu vực Cầu Giấy, tối đa 3.000.000đ/tháng.</div>
          <div class="assistant-search-cards" style="margin-top:8px;display:flex;flex-direction:column;gap:8px">
            ${cards
              .map(
                (p, i) => `<div class="assistant-card">
                  <div class="assistant-card-head">
                    <div class="assistant-card-title">#${i + 1}. ${esc(p.name)} (${p.age}t) <span class="lp-sample-badge" style="margin-left:4px">Bản xem thử</span></div>
                    <span class="assistant-card-score">Phù hợp: ${p.score}/100</span>
                  </div>
                  <div class="assistant-card-facts">
                    <div>Trường / công việc: <strong>${esc(p.school)}</strong> | Khu vực: <strong>${esc(p.area)}</strong></div>
                    <div>Ngân sách: <strong>${fmtMoneyK(p.budgetMin)}–${fmtMoneyK(p.budgetMax)}/tháng</strong></div>
                  </div>
                  <div class="assistant-card-actions">
                    <a href="/?register=1" class="lp-sample-link" data-action="go-auth" data-mode="register">Tạo hồ sơ để tìm và lưu người thật ${ico(ARROW_SVG, 14)}</a>
                  </div>
                </div>`,
              )
              .join("")}
          </div>
          <div class="fsmall muted" style="margin-top:8px">Trong ứng dụng thật sau đăng nhập, thẻ kết quả sẽ có nút <strong>Lưu hồ sơ</strong> và <strong>Gửi lời mời</strong> cho người dùng thật.</div>
        </div>
      </div>`;
  }

  if (key === "expiry") {
    return `<div class="assistant-msg user"><div class="assistant-bubble">Lời mời hết hạn khi nào?</div></div>
      <div class="assistant-msg assistant">
        <div class="assistant-bubble">
          <div>Lời mời kết nối trên RoommateMatch có thời hạn <strong>48 giờ</strong>. Nếu sau 48 giờ người nhận không phản hồi, lời mời tự động hết hạn và hệ thống hoàn lại lượt kết nối cho người gửi. Khi hai bên đồng ý mới mở Trò chuyện, Thử sống chung trước và Thỏa thuận sống chung.</div>
          <div class="fsmall muted" style="margin-top:6px">Tra cứu tài liệu sản phẩm</div>
          <div class="assistant-sources">
            <strong>Nguồn tham khảo:</strong>
            <ul style="margin:4px 0 0 16px;padding:0">
              <li><a href="/api/assistant/help/invites" target="_blank" rel="noopener">Thời hạn và cơ chế hoàn lượt của lời mời kết nối</a></li>
            </ul>
          </div>
        </div>
      </div>`;
  }

  const status = landingState.demoDraftStatus;
  return `<div class="assistant-msg user"><div class="assistant-bubble">Soạn tin hỏi lịch xem phòng</div></div>
    <div class="assistant-msg assistant">
      <div class="assistant-bubble">
        <div>Bạn có thể sửa nội dung bản nháp ngay bên dưới trước khi bấm xác nhận xem thử.</div>
        <div class="assistant-preview-box" id="lp-demo-draft-box">
          ${
            status === "confirmed"
              ? `<div class="alert good lp-demo-status-msg">✓ Đã ghi nhận ở chế độ xem thử cho <strong>Gia Linh (Bản xem thử)</strong>. Luồng gửi tin nhắn thật nằm trong ứng dụng sau đăng nhập.</div>
                 <div class="assistant-preview-actions" style="margin-top:8px"><button type="button" class="btn btn-outline btn-sm" data-action="lp-demo-draft-reset">Soạn lại bản xem thử</button></div>`
              : status === "cancelled"
                ? `<div class="lp-demo-status-msg muted">Đã hủy bản nháp xem thử.</div>
                   <div class="assistant-preview-actions" style="margin-top:8px"><button type="button" class="btn btn-outline btn-sm" data-action="lp-demo-draft-reset">Khôi phục bản nháp</button></div>`
                : `<div class="assistant-preview-badge">Bản nháp · Chờ xác nhận (Bản minh họa)</div>
                   <div class="assistant-preview-target">Gửi tới <strong>Gia Linh (Bản xem thử)</strong></div>
                   <label class="fsmall" for="lp-demo-draft-textarea">Nội dung tin nhắn (có thể chỉnh sửa)
                     <textarea id="lp-demo-draft-textarea" class="assistant-input assistant-draft-text" rows="3" maxlength="500">${esc(landingState.demoDraftText)}</textarea>
                   </label>
                   <div class="assistant-preview-actions">
                     <button type="button" class="btn btn-primary btn-sm" data-action="lp-demo-draft-confirm">Xác nhận gửi (xem thử)</button>
                     <button type="button" class="btn btn-outline btn-sm" data-action="lp-demo-draft-cancel">Hủy</button>
                   </div>`
          }
        </div>
      </div>
    </div>`;
}

export function renderDemoFeed(): string {
  return landingState.demoHistory.map(renderDemoResponseCard).join("");
}

export function renderLandingPage(): string {
  const [vy, linh] = COMPARE_PAIR;
  const activeStep = landingState.journeyStep;

  return `<div class="lp-page">
    <header class="lp-header">
      <div class="lp-container lp-header-inner">
        ${brandMarkup(true)}
        <nav class="lp-nav" aria-label="Điều hướng trang giới thiệu">
          <a href="#cach-hoat-dong" class="lp-nav-link">Cách ở ghép</a>
          <a href="/?tin=all" class="lp-nav-link" data-page="listings">Tìm trọ</a>
          <a href="/?pass-do=all" class="lp-nav-link" data-page="pass-market">Chợ Pass</a>
          <a href="/?auth=login" class="lp-nav-link" data-action="go-auth" data-mode="login">Đăng nhập</a>
          <a href="/?register=1" class="btn btn-primary btn-sm lp-header-cta" data-action="go-auth" data-mode="register">Tìm bạn ngay</a>
        </nav>
        <div class="lp-mobile-header-actions">
          <a href="/?register=1" class="btn btn-primary btn-sm lp-header-cta" data-action="go-auth" data-mode="register">Tìm bạn ngay</a>
          <button type="button" class="lp-menu-toggle" data-action="lp-toggle-menu" aria-expanded="${landingState.mobileMenuOpen}" aria-controls="lp-mobile-drawer" aria-label="${landingState.mobileMenuOpen ? "Đóng menu" : "Mở menu"}">
            ${ico(landingState.mobileMenuOpen ? CLOSE_SVG : MENU_SVG, 20)}
          </button>
        </div>
      </div>
      <nav id="lp-mobile-drawer" class="lp-mobile-drawer" ${landingState.mobileMenuOpen ? "" : "hidden"} aria-label="Menu di động">
        <a href="#cach-hoat-dong" class="lp-mobile-link" data-action="lp-close-menu">Cách ở ghép</a>
        <a href="/?tin=all" class="lp-mobile-link" data-page="listings">Tìm trọ</a>
        <a href="/?pass-do=all" class="lp-mobile-link" data-page="pass-market">Chợ Pass</a>
        <a href="/?auth=login" class="lp-mobile-link" data-action="go-auth" data-mode="login">Đăng nhập</a>
      </nav>
    </header>

    <main id="lp-main">
      <!-- 01 · HERO CÓ THỂ THỬ NGAY -->
      <section class="lp-hero">
        <div class="lp-container lp-hero-grid">
          <div class="lp-hero-copy">
            <h1>Tìm bạn ở ghép hợp nếp,<br>ở chung khỏi lệch pha.</h1>
            <p class="lp-hero-lead">So khớp giờ ngủ, điều hòa, vệ sinh và ranh giới hai chiều tại Hà Đông, Thanh Xuân, Cầu Giấy — kèm bảng tin phòng trọ và chợ pass đồ sinh viên.</p>
            <form id="lp-quick-search" class="lp-quick-search" data-scope="${landingState.quickSearchScope}" aria-label="Tìm nhanh bạn ở ghép, phòng trọ hoặc đồ pass">
              <div class="lp-qs-tabs" role="tablist" aria-label="Chế độ tìm kiếm">
                <button type="button" role="tab" aria-selected="${landingState.quickSearchScope === "discover"}" class="lp-qs-tab ${landingState.quickSearchScope === "discover" ? "is-active" : ""}" data-action="lp-qs-scope" data-scope="discover">Tìm bạn ở ghép</button>
                <button type="button" role="tab" aria-selected="${landingState.quickSearchScope === "listings"}" class="lp-qs-tab ${landingState.quickSearchScope === "listings" ? "is-active" : ""}" data-action="lp-qs-scope" data-scope="listings">Tìm phòng trọ</button>
                <button type="button" role="tab" aria-selected="${landingState.quickSearchScope === "pass"}" class="lp-qs-tab ${landingState.quickSearchScope === "pass" ? "is-active" : ""}" data-action="lp-qs-scope" data-scope="pass">Chợ Pass đồ</button>
              </div>
              <div class="lp-qs-row">
                <input type="search" name="q" maxlength="120" placeholder="${esc(QS_PLACEHOLDERS[landingState.quickSearchScope])}">
                <button type="submit" class="btn btn-primary">Tìm ngay</button>
              </div>
              <div class="lp-hero-chips" role="group" aria-label="Tìm nhanh theo trường đại học và khu vực">
                <span class="lp-hero-chips-label">Tìm gần:</span>
                ${HERO_LANDMARK_CHIPS.map(
                  (c) => `<button type="button" class="lp-hero-chip" data-action="lp-hero-chip" data-query="${esc(c.query ?? c.label)}">${esc(c.label)}</button>`,
                ).join("")}
              </div>
            </form>
            <div class="lp-hero-ctas">
              <a href="/?register=1" class="btn btn-primary lp-cta-main" data-action="go-auth" data-mode="register">Tạo hồ sơ tìm bạn</a>
              <a href="/?tin=all" class="btn btn-ghost lp-cta-sub" data-page="listings">Xem bảng tin tìm trọ</a>
            </div>
          </div>

          <div class="lp-hero-stage">
            <div class="lp-photo-frame" style="background-image:url('${HERO_LQIP}')">
              <picture>
                <source srcset="/static/media/hero-morning-640.webp 640w, /static/media/hero-morning.webp 1280w" sizes="(max-width: 900px) 100vw, 56vw" type="image/webp">
                <img src="/static/media/hero-morning.jpg" width="1280" height="714" alt="Hai bạn trẻ Việt Nam trò chuyện cùng nhau trong phòng chung ngập nắng buổi sáng" fetchpriority="high" decoding="async">
              </picture>
            </div>

            <aside class="lp-hero-card" aria-label="Ví dụ tương thích hai chiều">
              <div class="lp-hero-card-top">
                <div>
                  <span class="lp-hero-card-label">Ví dụ tương thích · 2 chiều</span>
                  <div class="lp-hero-card-name">${esc(HERO_FEATURED.name)} · ${HERO_FEATURED.age}t · ${esc(HERO_FEATURED.area)}</div>
                </div>
                <div class="lp-hero-fit-pair" aria-label="Họ hợp bạn ${HERO_FEATURED.youAccept} phần trăm, bạn hợp họ ${HERO_FEATURED.otherAccept} phần trăm">
                  <div><strong>${HERO_FEATURED.youAccept}%</strong><span>Họ hợp bạn</span></div>
                  <div><strong>${HERO_FEATURED.otherAccept}%</strong><span>Bạn hợp họ</span></div>
                </div>
              </div>
              <dl class="lp-hero-card-facts">
                <div><dt>Ngân sách</dt><dd>${fmtMoneyK(HERO_FEATURED.budgetMin)} – ${fmtMoneyK(HERO_FEATURED.budgetMax)}</dd></div>
                <div><dt>Giờ nghỉ</dt><dd>${esc(HERO_FEATURED.sleepHours)}</dd></div>
                <div><dt>Nên trao đổi</dt><dd>${esc(HERO_FEATURED.discussTopic)}</dd></div>
              </dl>
            </aside>
          </div>
        </div>

        <!-- Thanh thử lọc ngay dưới hero -->
        <div class="lp-container">
          <section class="lp-try-panel" id="thu-loc" aria-label="Xem nhanh mức tương thích theo khu vực">
            <div class="lp-try-controls">
              <div class="lp-try-title-wrap">
                <h2>Thử chọn khu vực và mức ngân sách</h2>
              </div>
              <div class="lp-try-inputs">
                <div class="lp-area-group" id="lp-area-group" role="radiogroup" aria-label="Chọn khu vực tìm phòng">
                  ${LANDING_AREAS.map((area) => {
                    const checked = landingState.heroArea === area;
                    return `<button type="button" class="lp-area-btn ${checked ? "is-active" : ""}" role="radio" aria-checked="${checked}" tabindex="${checked ? "0" : "-1"}" data-action="lp-select-area" data-area="${esc(area)}">${esc(area)}</button>`;
                  }).join("")}
                </div>
                <div class="lp-budget-control">
                  <div class="lp-budget-label-row">
                    <label for="lp-budget-range">Ngân sách tối đa</label>
                    <output id="lp-budget-value" for="lp-budget-range">${fmtMoneyK(landingState.heroMaxBudget)}/tháng</output>
                  </div>
                  <input id="lp-budget-range" class="lp-budget-slider" type="range" min="1200" max="4500" step="100" value="${landingState.heroMaxBudget}" aria-valuetext="${fmtMoneyK(landingState.heroMaxBudget)} mỗi tháng">
                  <div class="lp-budget-scale" aria-hidden="true"><span>1,2 tr</span><span>3,0 tr</span><span>4,5 tr</span></div>
                </div>
              </div>
            </div>
            <div id="lp-try-results" class="lp-try-results" aria-live="polite">${renderTryResults()}</div>
          </section>
        </div>
      </section>

      <!-- 01B · HỆ SINH THÁI CHUYỂN TRỌ HÀ NỘI -->
      <section class="lp-ecosystem lp-section-reveal" aria-labelledby="lp-eco-heading">
        <div class="lp-container">
          <div class="lp-eco-head">
            <h2 id="lp-eco-heading">Trọn một vòng chuyển trọ, không phải chạy qua năm bảy nhóm</h2>
            <p>Từ lúc tìm người hợp nếp, soi tiền điện nước từng căn phòng đến mua lại chiếc bàn học, tủ lạnh mini của anh chị sắp ra trường.</p>
          </div>
          <div class="lp-eco-grid">
            <article class="lp-eco-card">
              <div class="lp-eco-media" style="background-image:url('/static/media/bg-morning-apartment.webp')">
                <span class="lp-eco-tag">Nếp sống hai chiều</span>
              </div>
              <div class="lp-eco-body">
                <h3>Ghép bạn hai chiều và thử sống chung</h3>
                <p>16 tình huống đời thực từ điều hòa mùa nóng, người yêu ghé phòng đến cách nhắc tiền — nói trước khi đặt cọc.</p>
                <a href="/?register=1" class="lp-sample-link" data-action="go-auth" data-mode="register">Làm hồ sơ 2 phút</a>
              </div>
            </article>
            <article class="lp-eco-card">
              <div class="lp-eco-media" style="background-image:url('/static/media/bg-golden-terrace.webp')">
                <span class="lp-eco-tag">Minh bạch điện nước</span>
              </div>
              <div class="lp-eco-body">
                <h3>Tìm trọ, ở ghép và sang nhượng</h3>
                <p>Tách rõ tiền phòng, cọc, giá điện nước, phí dịch vụ và tự đánh dấu những khoản còn thiếu để bạn nhớ hỏi chủ nhà.</p>
                <a href="/?tin=all" class="lp-sample-link" data-page="listings">Xem bảng tin phòng</a>
              </div>
            </article>
            <article class="lp-eco-card">
              <div class="lp-eco-media" style="background-image:url('/static/media/bg-daylight-study.webp')">
                <span class="lp-eco-tag">Pass đồ quanh khu</span>
              </div>
              <div class="lp-eco-body">
                <h3>Chợ Pass đồ sinh viên quanh khu</h3>
                <p>Nhượng lại bàn học, tủ lạnh mini, quạt, đệm hay đồ tặng miễn phí ngay trong quận — gặp trực tiếp xem đồ, không cọc mù.</p>
                <a href="/?pass-do=all" class="lp-sample-link" data-page="pass-market">Dạo chợ Pass đồ</a>
              </div>
            </article>
          </div>
        </div>
      </section>

      <!-- 02 · CHO THẤY ĐIỂM PHÙ HỢP CÓ Ý NGHĨA GÌ -->
      <section class="lp-compare-band lp-section-reveal" aria-labelledby="lp-compare-heading">
        <div class="lp-container">
          <div class="lp-compare-head">
            <h2 id="lp-compare-heading">Biết hợp ở đâu. Biết cần bàn gì.</h2>
            <p>Điểm tương thích tách rõ phần điều kiện cứng, thói quen hai chiều và các tình huống cần thống nhất trước khi chuyển vào.</p>
          </div>

          <div class="lp-compare-grid">
            <div class="lp-compare-cards">
              ${[vy, linh]
                .map(
                  (person, idx) => `<article class="lp-dark-profile-card">
                    <div class="lp-dark-profile-top">
                      <div class="initial-avatar ${idx === 0 ? "pink" : "blue"}">${esc(initials(person.name))}</div>
                      <div>
                        <strong>${esc(person.name)} · ${person.age} tuổi</strong>
                        <small>${esc(person.school)} · ${esc(person.area)}</small>
                      </div>
                      <span class="lp-dark-score-tag">${idx === 0 ? "Hồ sơ bạn" : `${person.score}/100`}</span>
                    </div>
                    <ul class="lp-dark-traits">
                      <li><span>Ngân sách:</span> <b>${fmtMoneyK(person.budgetMin)}–${fmtMoneyK(person.budgetMax)}</b></li>
                      <li><span>Giờ nghỉ:</span> <b>${esc(person.sleepHours)}</b></li>
                      <li><span>Khách qua đêm:</span> <b>${idx === 0 ? "Hỏi và chờ cả hai đồng ý" : "Báo trước theo quy ước"}</b></li>
                    </ul>
                  </article>`,
                )
                .join("")}
            </div>

            <div class="lp-compare-panel">
              <div class="lp-compare-tabs" id="lp-compare-tabs" role="tablist" aria-label="Phân tích mức phù hợp">
                <button type="button" id="lp-tab-match" class="lp-compare-tab ${landingState.compareTab === "match" ? "is-active" : ""}" role="tab" aria-selected="${landingState.compareTab === "match"}" aria-controls="lp-compare-body" tabindex="${landingState.compareTab === "match" ? "0" : "-1"}" data-action="lp-compare-tab" data-tab="match">Điểm hợp nhau</button>
                <button type="button" id="lp-tab-discuss" class="lp-compare-tab ${landingState.compareTab === "discuss" ? "is-active" : ""}" role="tab" aria-selected="${landingState.compareTab === "discuss"}" aria-controls="lp-compare-body" tabindex="${landingState.compareTab === "discuss" ? "0" : "-1"}" data-action="lp-compare-tab" data-tab="discuss">Điều cần trao đổi</button>
              </div>
              <div id="lp-compare-body" class="lp-compare-body" role="tabpanel" aria-labelledby="${landingState.compareTab === "match" ? "lp-tab-match" : "lp-tab-discuss"}">${renderComparePanelBody()}</div>
            </div>
          </div>
        </div>
      </section>

      <!-- 03 · KỂ MỘT HÀNH TRÌNH BẰNG GIAO DIỆN THẬT -->
      <section class="lp-journey lp-section-reveal" id="cach-hoat-dong" aria-labelledby="lp-journey-heading">
        <div class="lp-container">
          <div class="lp-section-head">
            <h2 id="lp-journey-heading">Từ hồ sơ phù hợp đến thỏa thuận sống chung</h2>
          </div>
          <div class="lp-journey-grid">
            <div class="lp-journey-steps" id="lp-journey-steps">
              ${JOURNEY_STEPS.map(
                (item, idx) => `<article class="lp-step ${activeStep === idx ? "is-active" : ""}" data-lp-step="${idx}">
                  <button type="button" class="lp-step-trigger" data-action="lp-select-step" data-step="${idx}" aria-pressed="${activeStep === idx}">
                    <span class="lp-step-num">${item.num}</span>
                    <span class="lp-step-text">
                      <strong>${esc(item.title)}</strong>
                      <span>${esc(item.copy)}</span>
                    </span>
                  </button>
                  <div class="lp-step-mobile-screen">${renderJourneyScreen(idx as 0 | 1 | 2)}</div>
                </article>`,
              ).join("")}
            </div>
            <div class="lp-journey-desktop-col">
              <div class="lp-journey-stage" id="lp-journey-stage" aria-live="polite">
                ${renderJourneyScreen(activeStep)}
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 04 · KẾT TRANG & FAQ -->
      <section class="lp-closing lp-section-reveal" aria-labelledby="lp-closing-heading">
        <div class="lp-container">
          <div class="lp-closing-banner" style="background-image:url('${CLOSING_LQIP}')">
            <picture class="lp-closing-picture">
              <source srcset="/static/media/closing-space-720.webp 720w, /static/media/closing-space.webp 1440w" sizes="(max-width: 720px) 100vw, 1200px" type="image/webp">
              <img src="/static/media/closing-space.jpg" width="1440" height="804" alt="Không gian phòng khách chung ngập ánh nắng chiều ấm trong căn hộ tại Hà Nội" loading="lazy" decoding="async">
            </picture>
            <div class="lp-closing-overlay">
              <h2 id="lp-closing-heading">Chọn người hợp nhịp trước khi chuyển vào ở chung.</h2>
              <a href="/?register=1" class="btn btn-hero-light lp-closing-cta" data-action="go-auth" data-mode="register">Bắt đầu tìm bạn ở ghép ${ico(ARROW_SVG, 16)}</a>
            </div>
          </div>

          <div class="lp-faq-wrap" id="faq">
            <h3>Câu hỏi thường gặp</h3>
            <div class="lp-faq-list">
              ${FAQ_ITEMS.map(
                (item, idx) => `<details class="lp-faq-item" ${idx === 0 ? "open" : ""}>
                  <summary>${esc(item.q)}</summary>
                  <p>${esc(item.a)}</p>
                </details>`,
              ).join("")}
            </div>
          </div>
        </div>
      </section>
    </main>

    <footer class="lp-footer">
      <div class="lp-container lp-footer-inner">
        <div class="lp-footer-brand">
          ${brandMarkup(false)}
          <p>RoommateMatch hỗ trợ tìm bạn ở ghép theo thói quen hai chiều. Hãy luôn gặp mặt ở nơi công cộng và kiểm tra kỹ trước khi đặt cọc.</p>
        </div>
        <nav class="lp-footer-links" aria-label="Liên kết nhanh">
          <a href="/?tin=all" data-page="listings">Tìm trọ và ở ghép</a>
          <a href="/?pass-do=all" data-page="pass-market">Chợ Pass đồ</a>
          <a href="/?auth=login" data-action="go-auth" data-mode="login">Đăng nhập</a>
          <a href="/?quyen-rieng-tu=1" data-action="go-privacy">Quyền riêng tư</a>
        </nav>
      </div>
    </footer>
  </div>`;
}

export function renderPrivacyPage(): string {
  return `<div class="lp-page">
    <header class="lp-header">
      <div class="lp-container lp-header-inner">
        ${brandMarkup(true)}
        <nav class="lp-nav" aria-label="Điều hướng quyền riêng tư">
          <a href="/" class="lp-nav-link" data-action="lp-home">Trang giới thiệu</a>
          <a href="/?tin=all" class="lp-nav-link" data-page="listings">Tìm trọ và ở ghép</a>
          <a href="/?pass-do=all" class="lp-nav-link" data-page="pass-market">Chợ Pass đồ</a>
          <a href="/?auth=login" class="lp-nav-link" data-action="go-auth" data-mode="login">Đăng nhập</a>
          <a href="/?register=1" class="btn btn-primary btn-sm lp-header-cta" data-action="go-auth" data-mode="register">Tạo hồ sơ</a>
        </nav>
        <div class="lp-mobile-header-actions">
          <a href="/?register=1" class="btn btn-primary btn-sm lp-header-cta" data-action="go-auth" data-mode="register">Tạo hồ sơ</a>
        </div>
      </div>
    </header>
    <main class="lp-privacy-main">
      <div class="lp-container lp-privacy-box">
        <a href="/" class="btn btn-outline btn-sm" data-action="lp-home">← Về trang giới thiệu</a>
        <div class="eyebrow" style="margin-top:20px">THÔNG BÁO DỮ LIỆU CÁ NHÂN</div>
        <h1>Quyền riêng tư tại RoommateMatch</h1>
        <p class="muted">Cách RoommateMatch bảo vệ thông tin cá nhân và quyền kiểm soát dữ liệu của bạn.</p>
        <div class="lp-privacy-sections">
          <section class="panel">
            <h2>1. Tài khoản và thông tin công khai</h2>
            <p>Ứng dụng dành cho người từ 18 tuổi trở lên. Mật khẩu được băm bằng Argon2. Khi bật trạng thái tìm bạn, danh sách có thể hiện tên hiển thị, tuổi, trường, quê quán, khu vực, ngân sách, giới thiệu ngắn và điểm phù hợp.</p>
          </section>
          <section class="panel">
            <h2>2. Tin ở ghép, trò chuyện và Góc sống chung</h2>
            <p>Chỉ hai người trong cuộc kết nối đã chấp nhận mới đọc được tin nhắn và lịch hẹn của cuộc kết nối đó. Chỉ thành viên cùng một Góc sống chung mới truy cập hóa đơn chung. Tin ở ghép công khai hiển thị tối đa 30 ngày kể từ lần cập nhật gần nhất và có thể đóng bất cứ lúc nào.</p>
          </section>
          <section class="panel">
            <h2>3. Thời hạn 72 giờ và xác minh giấy tờ</h2>
            <p>Hồ sơ tự tạm ẩn khỏi tìm kiếm nếu không xác nhận “Vẫn đang tìm” trong vòng 72 giờ. Bạn có thể gửi thẻ sinh viên hoặc giấy chứng nhận nhập học để đối chiếu họ tên và tên trường. Bạn cũng có thể gửi ảnh mặt CCCD có họ tên để đối chiếu tên. Che số định danh, mã QR, mã vạch, ảnh chân dung và thông tin không cần đối chiếu trước khi gửi.</p>
            <p>Chỉ quản trị viên được mở ảnh đang chờ duyệt. Ảnh không xuất hiện trên hồ sơ công khai, không được gửi cho AI và không có trong bản sao lưu của ứng dụng. Hệ thống xóa ảnh khi quản trị viên xử lý, khi bạn rút yêu cầu, khi yêu cầu hết hạn sau 7 ngày hoặc khi bạn xóa tài khoản.</p>
          </section>
          <section class="panel">
            <h2>4. Trợ lý AI và quyền kiểm soát dữ liệu</h2>
            <p>Khi sử dụng AI, hệ thống chỉ gửi chủ đề, từ khóa hoặc thông tin đã lọc số điện thoại, email, liên kết khi bạn đồng ý. Bạn có thể tạm ẩn hồ sơ trong Hồ sơ của tôi, xuất bản sao dữ liệu JSON hoặc xóa tài khoản trong Cài đặt.</p>
          </section>
        </div>
      </div>
    </main>
  </div>`;
}

let activeLandingObserver: IntersectionObserver | null = null;
let revealObserver: IntersectionObserver | null = null;

function updateAreaRadios(rootEl: HTMLElement): void {
  rootEl.querySelectorAll<HTMLButtonElement>("[data-action='lp-select-area']").forEach((btn) => {
    const active = btn.dataset.area === landingState.heroArea;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
    btn.tabIndex = active ? 0 : -1;
  });
}

function updateCompareTabs(rootEl: HTMLElement): void {
  const isMatch = landingState.compareTab === "match";
  const matchBtn = rootEl.querySelector<HTMLButtonElement>("#lp-tab-match");
  const discussBtn = rootEl.querySelector<HTMLButtonElement>("#lp-tab-discuss");
  const bodyEl = rootEl.querySelector<HTMLElement>("#lp-compare-body");
  if (matchBtn && discussBtn) {
    matchBtn.classList.toggle("is-active", isMatch);
    matchBtn.setAttribute("aria-selected", String(isMatch));
    matchBtn.tabIndex = isMatch ? 0 : -1;
    discussBtn.classList.toggle("is-active", !isMatch);
    discussBtn.setAttribute("aria-selected", String(!isMatch));
    discussBtn.tabIndex = !isMatch ? 0 : -1;
  }
  if (bodyEl) {
    bodyEl.setAttribute("aria-labelledby", isMatch ? "lp-tab-match" : "lp-tab-discuss");
    bodyEl.classList.add("is-switching");
    bodyEl.innerHTML = renderComparePanelBody();
    requestAnimationFrame(() => bodyEl.classList.remove("is-switching"));
  }
}

function setJourneyStep(rootEl: HTMLElement, step: 0 | 1 | 2): void {
  if (landingState.journeyStep === step) return;
  landingState.journeyStep = step;
  rootEl.querySelectorAll<HTMLElement>("[data-lp-step]").forEach((el) => {
    const idx = Number(el.dataset.lpStep);
    const active = idx === step;
    el.classList.toggle("is-active", active);
    const btn = el.querySelector<HTMLButtonElement>(".lp-step-trigger");
    if (btn) btn.setAttribute("aria-pressed", String(active));
  });
  const stageEl = rootEl.querySelector<HTMLElement>("#lp-journey-stage");
  if (stageEl) {
    stageEl.classList.add("is-switching");
    stageEl.innerHTML = renderJourneyScreen(step);
    requestAnimationFrame(() => stageEl.classList.remove("is-switching"));
  }
}

function refreshTrySection(rootEl: HTMLElement): void {
  const resultsEl = rootEl.querySelector<HTMLElement>("#lp-try-results");
  if (resultsEl) resultsEl.innerHTML = renderTryResults();
  const valueEl = rootEl.querySelector<HTMLElement>("#lp-budget-value");
  if (valueEl) valueEl.textContent = `${fmtMoneyK(landingState.heroMaxBudget)}/tháng`;
  const slider = rootEl.querySelector<HTMLInputElement>("#lp-budget-range");
  if (slider) {
    slider.value = String(landingState.heroMaxBudget);
    slider.setAttribute("aria-valuetext", `${fmtMoneyK(landingState.heroMaxBudget)} mỗi tháng`);
  }
}

function refreshDemoFeed(rootEl: HTMLElement): void {
  const feed = rootEl.querySelector<HTMLElement>("#lp-demo-feed");
  if (feed) {
    feed.innerHTML = renderDemoFeed();
    feed.scrollTop = feed.scrollHeight;
  }
  const latest = landingState.demoHistory.at(-1);
  rootEl.querySelectorAll<HTMLButtonElement>("[data-action='lp-demo-prompt']").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.prompt === latest);
  });
}

export function cleanupLandingEffects(): void {
  if (activeLandingObserver) {
    activeLandingObserver.disconnect();
    activeLandingObserver = null;
  }
  if (revealObserver) {
    revealObserver.disconnect();
    revealObserver = null;
  }
}

export function bindLandingBehaviors(
  rootEl: HTMLElement,
  handlers: LandingHandlers,
): void {
  cleanupLandingEffects();

  const pageEl = rootEl.querySelector<HTMLElement>(".lp-page");
  if (!pageEl) return;

  // Mark cached/already-loaded images immediately; fade smoothly when loaded.
  pageEl.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
    if (img.complete) img.classList.add("is-loaded");
    else img.addEventListener("load", () => img.classList.add("is-loaded"), { once: true });
  });

  // Progressive section reveal that never leaves offscreen screenshots invisible.
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reducedMotion && "IntersectionObserver" in window) {
    revealObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("lp-in-view");
            revealObserver?.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08 },
    );
    pageEl.querySelectorAll<HTMLElement>(".lp-section-reveal").forEach((sec) => {
      if (sec.getBoundingClientRect().top > window.innerHeight * 0.85) {
        revealObserver?.observe(sec);
      }
    });
  }

  // Desktop sticky journey observer.
  if ("IntersectionObserver" in window) {
    activeLandingObserver = new IntersectionObserver(
      (entries) => {
        if (window.innerWidth <= 900) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (!visible) return;
        const idx = Number((visible.target as HTMLElement).dataset.lpStep);
        if (idx === 0 || idx === 1 || idx === 2) {
          setJourneyStep(rootEl, idx);
        }
      },
      { rootMargin: "-25% 0px -42% 0px", threshold: [0.2, 0.55, 0.85] },
    );
    pageEl.querySelectorAll<HTMLElement>("[data-lp-step]").forEach((el) => {
      activeLandingObserver?.observe(el);
    });
  }

  // Click delegation scoped to the landing page container.
  pageEl.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const trigger = target.closest<HTMLElement>("[data-action]");
    if (!trigger) return;
    const action = trigger.dataset.action;

    if (action === "go-auth") {
      event.preventDefault();
      event.stopPropagation();
      landingState.mobileMenuOpen = false;
      handlers.onAuth(trigger.dataset.mode === "register" ? "register" : "login");
      return;
    }
    if (action === "go-privacy") {
      event.preventDefault();
      event.stopPropagation();
      landingState.mobileMenuOpen = false;
      handlers.onPrivacy();
      return;
    }
    if (action === "lp-home") {
      event.preventDefault();
      event.stopPropagation();
      landingState.mobileMenuOpen = false;
      handlers.onHome();
      return;
    }
    if (action === "lp-toggle-menu") {
      event.preventDefault();
      event.stopPropagation();
      landingState.mobileMenuOpen = !landingState.mobileMenuOpen;
      const drawer = pageEl.querySelector<HTMLElement>("#lp-mobile-drawer");
      if (drawer) drawer.hidden = !landingState.mobileMenuOpen;
      trigger.setAttribute("aria-expanded", String(landingState.mobileMenuOpen));
      trigger.setAttribute("aria-label", landingState.mobileMenuOpen ? "Đóng menu" : "Mở menu");
      trigger.innerHTML = ico(landingState.mobileMenuOpen ? CLOSE_SVG : MENU_SVG, 20);
      return;
    }
    if (action === "lp-close-menu") {
      event.stopPropagation();
      landingState.mobileMenuOpen = false;
      const drawer = pageEl.querySelector<HTMLElement>("#lp-mobile-drawer");
      if (drawer) drawer.hidden = true;
      const toggle = pageEl.querySelector<HTMLElement>("[data-action='lp-toggle-menu']");
      toggle?.setAttribute("aria-expanded", "false");
      if (toggle) toggle.innerHTML = ico(MENU_SVG, 20);
      return;
    }
    if (action === "lp-qs-scope") {
      event.preventDefault();
      event.stopPropagation();
      const scope = trigger.dataset.scope as "discover" | "listings" | "pass" | undefined;
      const form = pageEl.querySelector<HTMLFormElement>("#lp-quick-search");
      if (!form || !scope || !(scope in QS_PLACEHOLDERS)) return;
      landingState.quickSearchScope = scope;
      form.dataset.scope = scope;
      form.querySelectorAll<HTMLButtonElement>("[data-action='lp-qs-scope']").forEach((btn) => {
        const active = btn.dataset.scope === scope;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      });
      const input = form.querySelector<HTMLInputElement>('input[name="q"]');
      if (input) {
        input.placeholder = QS_PLACEHOLDERS[scope];
      }
      return;
    }
    if (action === "lp-hero-chip") {
      event.preventDefault();
      event.stopPropagation();
      const form = pageEl.querySelector<HTMLFormElement>("#lp-quick-search");
      const scope = ((form?.dataset.scope as "listings" | "pass" | "discover") || landingState.quickSearchScope);
      const query = (trigger.dataset.query ?? "").trim();
      if (handlers.onQuickSearch) {
        handlers.onQuickSearch(scope, query);
      } else {
        handlers.onListings();
      }
      return;
    }
    if (action === "lp-quick-finder") {
      event.preventDefault();
      event.stopPropagation();
      handlers.onOpenQuickFinder?.();
      return;
    }
    if (action === "lp-select-area") {
      event.stopPropagation();
      const area = trigger.dataset.area as LandingArea | undefined;
      if (!area || !LANDING_AREAS.includes(area)) return;
      landingState.heroArea = area;
      updateAreaRadios(rootEl);
      refreshTrySection(rootEl);
      return;
    }
    if (action === "lp-reset-filter") {
      event.stopPropagation();
      landingState.heroMaxBudget = 3200;
      refreshTrySection(rootEl);
      pageEl.querySelector<HTMLInputElement>("#lp-budget-range")?.focus();
      return;
    }
    if (action === "lp-compare-tab") {
      event.stopPropagation();
      const tab = trigger.dataset.tab as LandingCompareTab | undefined;
      if (tab === "match" || tab === "discuss") {
        landingState.compareTab = tab;
        updateCompareTabs(rootEl);
      }
      return;
    }
    if (action === "lp-select-step") {
      event.stopPropagation();
      const step = Number(trigger.dataset.step);
      if (step === 0 || step === 1 || step === 2) {
        setJourneyStep(rootEl, step);
      }
      return;
    }
    if (action === "lp-demo-prompt") {
      event.stopPropagation();
      const key = trigger.dataset.prompt as LandingDemoPromptKey | undefined;
      if (!key) return;
      landingState.demoHistory = [
        ...landingState.demoHistory.filter((item) => item !== key),
        key,
      ];
      refreshDemoFeed(rootEl);
      return;
    }
    if (action === "lp-demo-draft-confirm") {
      event.stopPropagation();
      landingState.demoDraftStatus = "confirmed";
      refreshDemoFeed(rootEl);
      return;
    }
    if (action === "lp-demo-draft-cancel") {
      event.stopPropagation();
      landingState.demoDraftStatus = "cancelled";
      refreshDemoFeed(rootEl);
      return;
    }
    if (action === "lp-demo-draft-reset") {
      event.stopPropagation();
      landingState.demoDraftStatus = "pending";
      refreshDemoFeed(rootEl);
      pageEl.querySelector<HTMLTextAreaElement>("#lp-demo-draft-textarea")?.focus();
    }
  });

  // Quick-search submit directly from Landing Hero
  pageEl.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || form.id !== "lp-quick-search") return;
    event.preventDefault();
    event.stopPropagation();
    const scope = (form.dataset.scope as "listings" | "pass" | "discover") || landingState.quickSearchScope;
    const query = (form.querySelector<HTMLInputElement>('input[name="q"]')?.value ?? "").trim();
    if (handlers.onQuickSearch) {
      handlers.onQuickSearch(scope, query);
    } else if (scope === "pass") {
      handlers.onPassMarket();
    } else if (scope === "listings") {
      handlers.onListings();
    } else {
      handlers.onAuth("register");
    }
  });

  // Input events for budget range slider and editable demo draft textarea.
  pageEl.addEventListener("input", (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.id === "lp-budget-range") {
      landingState.heroMaxBudget = Number(target.value);
      refreshTrySection(rootEl);
      return;
    }
    if (target instanceof HTMLTextAreaElement && target.id === "lp-demo-draft-textarea") {
      landingState.demoDraftText = target.value;
    }
  });

  // Keyboard arrow navigation for area radiogroup and comparison tabs.
  pageEl.addEventListener("keydown", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    if (target.dataset.action === "lp-select-area") {
      const idx = LANDING_AREAS.indexOf(landingState.heroArea);
      let nextIdx = -1;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        nextIdx = (idx + 1) % LANDING_AREAS.length;
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        nextIdx = (idx - 1 + LANDING_AREAS.length) % LANDING_AREAS.length;
      }
      if (nextIdx >= 0) {
        event.preventDefault();
        landingState.heroArea = LANDING_AREAS[nextIdx];
        updateAreaRadios(rootEl);
        refreshTrySection(rootEl);
        const btn = pageEl.querySelector<HTMLButtonElement>(
          `[data-action='lp-select-area'][data-area='${landingState.heroArea}']`,
        );
        btn?.focus();
      }
      return;
    }

    if (target.dataset.action === "lp-compare-tab") {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        landingState.compareTab = landingState.compareTab === "match" ? "discuss" : "match";
        updateCompareTabs(rootEl);
        const btn = pageEl.querySelector<HTMLButtonElement>(
          `[data-action='lp-compare-tab'][data-tab='${landingState.compareTab}']`,
        );
        btn?.focus();
      }
    }
  });
}
