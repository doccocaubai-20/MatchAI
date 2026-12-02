"use strict";
import { catalogHometown, catalogSchool, FORMER_HOMETOWNS, HOMETOWNS, NO_SCHOOL, OTHER_SCHOOL, SCHOOL_CAMPUSES } from "./profile-catalog.js";
import { scoreParts } from "./match-score.js";
const $ = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector);
const esc = (s = "") =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const money = (n: number) => Number(n || 0).toLocaleString("vi-VN") + "đ";
const W = {
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M9 21v-8h6v8"/>',
  compass:
    '<circle cx="12" cy="12" r="10"/><path d="m16.3 7.7-2.6 6-6 2.6 2.6-6z"/>',
  inbox:
    '<rect x="3" y="4" width="18" height="15" rx="2"/><path d="M3 13h5l2 3h4l2-3h5"/>',
  users:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  gift: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18"/><path d="M12 8H7a2.5 2.5 0 1 1 2.5-2.5c0 1.4 2.5 2.5 2.5 2.5ZM12 8h5a2.5 2.5 0 1 0-2.5-2.5C14.5 6.9 12 8 12 8Z"/>',
  crown: '<path d="m2 8 5 4 5-7 5 7 5-4-2 11H4z"/><path d="M4 22h16"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  shield:
    '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  zap: '<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  checkcircle: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
  chev: '<path d="m9 18 6-6-6-6"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  message:
    '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7A8.4 8.4 0 0 1 4 11.5 8.5 8.5 0 0 1 12.5 3H13a8.5 8.5 0 0 1 8 8.5Z"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  filter: '<path d="M4 7h16M7 12h10M10 17h4"/>',
  location:
    '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  wallet:
    '<rect x="3" y="6" width="18" height="15" rx="2"/><path d="M3 10h18M16 15h2"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  heart:
    '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2m-9 0 1 15h8l1-15M10 10v7M14 10v7"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L9 17l-4 1 1-4z"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 11v6m0-10h.01"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  refresh:
    '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.2 9A8 8 0 0 1 19 7l1 5M4 12l1 5a8 8 0 0 0 13.8-2"/>',
  sparkle:
    '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM20 17l.8 1.6L22 19l-1.2.4L20 21l-.8-1.6L18 19l1.2-.4z"/>',
  receipt: '<path d="M4 3v18l4-2 4 2 4-2 4 2V3zM8 8h8M8 12h8"/>',
};
const ico = (n: keyof typeof W, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85" aria-hidden="true">${W[n] || W.info}</svg>`;
const traits = [
  {
    key: "sleep",
    name: "Giờ giấc sinh hoạt",
    low: "Ngủ sớm",
    high: "Ngủ muộn",
    symbol: "🌙",
  },
  {
    key: "clean",
    name: "Mức độ gọn gàng",
    low: "Thoải mái",
    high: "Rất ngăn nắp",
    symbol: "🧹",
  },
  {
    key: "guests",
    name: "Tần suất có khách",
    low: "Ít khách",
    high: "Thường xuyên",
    symbol: "☕",
  },
  {
    key: "pets",
    name: "Sinh hoạt với thú cưng",
    low: "Không nuôi",
    high: "Có thú cưng",
    symbol: "🐾",
  },
] as const;
const profiles = [
  {
    id: "p1",
    name: "Minh Anh",
    age: 21,
    school: "PTIT",
    area: "Hà Đông",
    budget: [1600, 2500],
    days: 14,
    habit: { sleep: 2, clean: 4, guests: 2, pets: 1 },
    tolerance: { sleep: [1, 4], clean: [3, 5], guests: [1, 4], pets: [1, 3] },
    weights: { sleep: 3, clean: 4, guests: 2, pets: 3 },
    smokes: false,
    noSmoke: true,
    noPets: false,
    hours: 2,
    bio: "Mình thích nhà sạch, ngủ trước 23h và cùng chia việc nhà rõ ràng. Ưu tiên ở lâu dài.",
    interests: ["Đọc sách", "Nấu ăn", "Đi bộ"],
    tone: "pink",
  },
  {
    id: "p2",
    name: "Hải Nam",
    age: 22,
    school: "ĐH Kiến trúc",
    area: "Hà Đông",
    budget: [1700, 2700],
    days: 22,
    habit: { sleep: 3, clean: 4, guests: 2, pets: 1 },
    tolerance: { sleep: [2, 4], clean: [3, 5], guests: [1, 3], pets: [1, 2] },
    weights: { sleep: 3, clean: 5, guests: 3, pets: 3 },
    smokes: false,
    noSmoke: true,
    noPets: true,
    hours: 6,
    bio: "Mình đang tìm bạn ở ghép gần trường. Thích không gian yên tĩnh, có thể nấu ăn cùng.",
    interests: ["Thiết kế", "Cà phê", "Gym"],
    tone: "blue",
  },
  {
    id: "p3",
    name: "Thu Hà",
    age: 20,
    school: "ĐH Hà Nội",
    area: "Hà Đông",
    budget: [1400, 2200],
    days: 12,
    habit: { sleep: 2, clean: 5, guests: 1, pets: 1 },
    tolerance: { sleep: [3, 4], clean: [3, 5], guests: [1, 4], pets: [1, 3] },
    weights: { sleep: 2, clean: 5, guests: 3, pets: 2 },
    smokes: false,
    noSmoke: true,
    noPets: true,
    hours: 9,
    bio: "Mình muốn tìm một người tôn trọng không gian riêng, trao đổi thẳng thắn về tiền phòng.",
    interests: ["Ngoại ngữ", "Phim", "Sách"],
    tone: "purple",
  },
  {
    id: "p4",
    name: "Tuấn Kiệt",
    age: 23,
    school: "PTIT",
    area: "Hà Đông",
    budget: [1500, 2300],
    days: 35,
    habit: { sleep: 5, clean: 2, guests: 3, pets: 2 },
    tolerance: { sleep: [2, 5], clean: [2, 5], guests: [1, 4], pets: [1, 5] },
    weights: { sleep: 2, clean: 3, guests: 2, pets: 2 },
    smokes: false,
    noSmoke: false,
    noPets: false,
    hours: 14,
    bio: "Mình học và làm thêm, thường về muộn. Ưu tiên ở chung với người thoải mái, trao đổi trước.",
    interests: ["Công nghệ", "Bóng đá"],
    tone: "orange",
  },
  {
    id: "p5",
    name: "Bảo Trâm",
    age: 21,
    school: "PTIT",
    area: "Hà Đông",
    budget: [1500, 2400],
    days: 25,
    habit: { sleep: 3, clean: 4, guests: 4, pets: 1 },
    tolerance: { sleep: [3, 4], clean: [3, 5], guests: [1, 4], pets: [1, 3] },
    weights: { sleep: 3, clean: 4, guests: 2, pets: 2 },
    smokes: false,
    noSmoke: true,
    noPets: true,
    hours: 19,
    bio: "Cần tìm bạn có lịch sinh hoạt tương đối ổn định, cùng chia công việc trong phòng.",
    interests: ["Marketing", "Hội họa"],
    tone: "pink",
  },
  {
    id: "p6",
    name: "Quang Huy",
    age: 22,
    school: "ĐH Kiến trúc",
    area: "Hà Đông",
    budget: [1600, 2600],
    days: 18,
    habit: { sleep: 5, clean: 2, guests: 5, pets: 5 },
    tolerance: { sleep: [4, 5], clean: [1, 3], guests: [4, 5], pets: [4, 5] },
    weights: { sleep: 4, clean: 2, guests: 4, pets: 3 },
    smokes: true,
    noSmoke: false,
    noPets: false,
    hours: 3,
    bio: "Mình có nuôi thú cưng và làm việc ban đêm, muốn tìm bạn cùng phong cách sinh hoạt.",
    interests: ["Game", "Thú cưng"],
    tone: "blue",
  },
  {
    id: "p7",
    name: "Hoài Phương",
    age: 24,
    school: "Người đi làm",
    area: "Thanh Xuân",
    budget: [2300, 3300],
    days: 11,
    habit: { sleep: 2, clean: 5, guests: 1, pets: 1 },
    tolerance: { sleep: [1, 3], clean: [4, 5], guests: [1, 2], pets: [1, 2] },
    weights: { sleep: 3, clean: 5, guests: 3, pets: 2 },
    smokes: false,
    noSmoke: true,
    noPets: true,
    hours: 8,
    bio: "Làm ở Thanh Xuân, cần tìm bạn đồng phòng khu vực gần công ty.",
    interests: ["Yoga", "Đọc sách"],
    tone: "purple",
  },
  {
    id: "p8",
    name: "Đức Long",
    age: 23,
    school: "PTIT",
    area: "Hà Đông",
    budget: [1700, 2400],
    days: 25,
    habit: { sleep: 2, clean: 4, guests: 1, pets: 1 },
    tolerance: { sleep: [1, 4], clean: [2, 5], guests: [1, 3], pets: [1, 3] },
    weights: { sleep: 3, clean: 3, guests: 2, pets: 2 },
    smokes: false,
    noSmoke: true,
    noPets: true,
    hours: 82,
    bio: "Đang tìm một bạn phòng cho học kỳ tới.",
    interests: ["Đọc sách", "Lập trình"],
    tone: "orange",
  },
  {
    id: "p9",
    name: "Ngọc Linh",
    age: 21,
    school: "PTIT",
    area: "Hà Đông",
    budget: [1700, 2500],
    days: 18,
    habit: { sleep: 3, clean: 4, guests: 2, pets: 1 },
    tolerance: { sleep: [3, 4], clean: [3, 5], guests: [1, 3], pets: [1, 3] },
    weights: { sleep: 3, clean: 4, guests: 2, pets: 2 },
    smokes: false,
    noSmoke: true,
    noPets: false,
    hours: 13,
    bio: "Đang tìm bạn nữ ở ghép và thích lịch dọn dẹp rõ ràng, trao đổi trước khi ở chung.",
    interests: ["Âm nhạc", "Chụp ảnh"],
    tone: "pink",
  },
  {
    id: "p10",
    name: "Khánh Duy",
    age: 22,
    school: "PTIT",
    area: "Hà Đông",
    budget: [1100, 1450],
    days: 15,
    habit: { sleep: 3, clean: 3, guests: 2, pets: 1 },
    tolerance: { sleep: [1, 5], clean: [2, 5], guests: [1, 4], pets: [1, 3] },
    weights: { sleep: 2, clean: 3, guests: 2, pets: 2 },
    smokes: false,
    noSmoke: false,
    noPets: false,
    hours: 5,
    bio: "Đang tìm suất phòng tiết kiệm, ngân sách khá hạn chế.",
    interests: ["Thể thao"],
    tone: "blue",
  },
].map((profile, index) => ({
  ...profile,
  hometown: ["Nghệ An", "Thanh Hóa", "Hà Nội", "Nam Định"][index % 4],
}));
const userDefaults = {
  name: "Hồ sơ mẫu",
  area: "Hà Đông",
  age: 21,
  school: "PTIT",
  hometown: "Nghệ An",
  budget: [1500, 2500],
  days: 20,
  habit: { sleep: 2, clean: 4, guests: 2, pets: 1 },
  tolerance: { sleep: [1, 4], clean: [3, 5], guests: [1, 3], pets: [1, 3] },
  weights: { sleep: 3, clean: 4, guests: 2, pets: 2 },
  smokes: false,
  noSmoke: true,
  noPets: false,
};
type DemoPage =
  "home" | "discover" | "inbox" | "house" | "referral" | "plans" | "profile";
type DemoPlan = "basic" | "advance" | "premium" | "landlord";
type DemoProfile = (typeof profiles)[number];
type DemoModal = { type: string; id?: string };
interface DemoState {
  version: number;
  page: DemoPage;
  user: typeof userDefaults;
  plan: DemoPlan;
  planUsed: number;
  wallet: number;
  referrals: { name: string; date: string; credited: number }[];
  gifts: { recipient: string; amount: number }[];
  requests: {
    id: string;
    personId: string;
    direction: string;
    status: string;
    when: string;
    messages: { mine: boolean; text: string }[];
  }[];
  roommate: string | null;
  houseDemo: boolean;
  bills: {
    id: string;
    name: string;
    amount: number;
    payer: string;
    date: string;
  }[];
  agreements: { text: string; done: boolean }[];
  activities: { text: string; at: string }[];
  toast: string;
  discovery: {
    area: string;
    maxBudget: number;
    sort: string;
    tab: string;
    term: string;
  };
  inboxTab: string;
  houseTab: string;
  modal: DemoModal | null;
}
const initial = (): DemoState => ({
  version: 2,
  page: "home",
  user: structuredClone(userDefaults),
  plan: "basic",
  planUsed: 0,
  wallet: 20000,
  referrals: [
    { name: "Bạn học A", date: "Mô phỏng", credited: 10000 },
    { name: "Bạn học B", date: "Mô phỏng", credited: 10000 },
  ],
  gifts: [],
  requests: [
    {
      id: "req1",
      personId: "p2",
      direction: "incoming",
      status: "pending",
      when: "Gần đây",
      messages: [
        {
          mine: false,
          text: "Chào bạn! Mình đang tìm người ở ghép gần PTIT, mình có thể hỏi thêm về lịch sinh hoạt không?",
        },
      ],
    },
  ],
  roommate: null,
  houseDemo: false,
  bills: [],
  agreements: [
    { text: "Thanh toán tiền phòng trước ngày 05 hàng tháng", done: true },
    { text: "Thống nhất giờ nghỉ yên tĩnh sau 23:00", done: true },
    { text: "Phân công vệ sinh theo tuần", done: false },
    { text: "Thông báo trước khi có khách ở lại", done: true },
  ],
  activities: [],
  toast: "",
  discovery: {
    area: "Hà Đông",
    maxBudget: 2600,
    sort: "score",
    tab: "eligible",
    term: "",
  },
  inboxTab: "all",
  houseTab: "expenses",
  modal: null,
});
let state: DemoState;
try {
  const parsed = JSON.parse(localStorage.getItem("roommate_80_v2"));
  state = parsed && parsed.version === 2 ? parsed : initial();
} catch (e) {
  state = initial();
}
let mobileMenu = false;
let editing = false;
const save = () => {
  try {
    localStorage.setItem(
      "roommate_80_v2",
      JSON.stringify({ ...state, modal: null }),
    );
  } catch (e) {}
};
function toast(msg: string) {
  const el = $("#toast");
  el.innerHTML = `<div class="notification" role="status"><span>${esc(msg)}</span><button aria-label="Đóng thông báo" onclick="document.querySelector('#toast').innerHTML=''">×</button></div>`;
}
function activity(text: string) {
  state.activities.unshift({
    text,
    at: new Date().toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
    }),
  });
  state.activities = state.activities.slice(0, 12);
}
const byId = (id?: string | null) => profiles.find((p) => p.id === id);
function direction(source: typeof userDefaults, target: typeof userDefaults) {
  let points = 0,
    total = 0,
    rows = [];
  for (const t of traits) {
    let val = source.habit[t.key],
      bounds = target.tolerance[t.key],
      out =
        val < bounds[0]
          ? bounds[0] - val
          : val > bounds[1]
            ? val - bounds[1]
            : 0,
      part = Math.max(0, 100 - 35 * out),
      w = target.weights[t.key];
    points += part * w;
    total += w;
    rows.push({
      key: t.key,
      name: t.name,
      score: part,
      out,
      value: val,
      range: bounds,
      weight: w,
    });
  }
  return { score: Math.round(points / total), rows };
}
function evalMatch(p: DemoProfile) {
  const a = state.user,
    b = p,
    reasons = [];
  if (a.area !== b.area) reasons.push("Khu vực tìm kiếm khác nhau");
  if (Math.max(a.budget[0], b.budget[0]) > Math.min(a.budget[1], b.budget[1]))
    reasons.push("Khoảng ngân sách không giao nhau");
  if (Math.abs(a.days - b.days) > 30)
    reasons.push("Ngày dự kiến chuyển phòng cách nhau hơn 30 ngày");
  if (a.noSmoke && b.smokes)
    reasons.push("Bạn không chấp nhận ở cùng người hút thuốc");
  if (b.noSmoke && a.smokes)
    reasons.push("Đối phương không chấp nhận ở cùng người hút thuốc");
  if (a.noPets && b.habit.pets >= 4)
    reasons.push("Bạn không chấp nhận ở cùng thú cưng");
  if (b.noPets && a.habit.pets >= 4)
    reasons.push("Đối phương không chấp nhận ở cùng thú cưng");
  if (b.hours >= 72) reasons.push("Hồ sơ quá 72 giờ chưa cập nhật trạng thái");
  const ab = direction(a, b),
    ba = direction(b, a),
    acceptance = Math.round(Math.sqrt(ab.score * ba.score)),
    approved =
      reasons.length === 0 && ab.score >= 65 && ba.score >= 65 && acceptance >= 70;
  const scoreProfile = (profile: typeof userDefaults) => ({
    school: profile.school, hometown: profile.hometown ?? "",
    budget_min: profile.budget[0], budget_max: profile.budget[1], move_days: profile.days,
    habits: profile.habit, weights: profile.weights,
  });
  const { total: score, items: parts } = scoreParts(scoreProfile(a), scoreProfile(b), acceptance);
  return {
    score,
    parts,
    ab,
    ba,
    approved,
    reasons,
    softFail: reasons.length === 0 && !approved,
  };
}
const matched = () =>
  profiles
    .map((p) => ({ ...p, ev: evalMatch(p) }))
    .sort((a, b) => b.ev.score - a.ev.score);
const eligible = () => matched().filter((p) => p.ev.approved);
const countPending = () =>
  state.requests.filter(
    (r) => r.direction === "incoming" && r.status === "pending",
  ).length;
const DEMO_PLANS: readonly {
  id: DemoPlan;
  name: string;
  sub: string;
  price: number;
  priceUnit: string;
  validity: string;
  featured?: boolean;
  features: readonly string[];
}[] = [
  {
    id: "basic",
    name: "Basic",
    sub: "Khởi đầu miễn phí",
    price: 0,
    priceUnit: "Miễn phí",
    validity: "Trong khi nhu cầu còn hiệu lực",
    features: [
      "Tạo 01 hồ sơ, 01 nhu cầu",
      "Xem giải thích matching",
      "Tối đa 05 lời mời chủ động/7 ngày",
      "Dùng checklist cơ bản",
    ],
  },
  {
    id: "advance",
    name: "Advance",
    sub: "Chủ động kết nối hơn",
    price: 79000,
    priceUnit: "30 ngày",
    validity: "30 ngày/lần mua",
    featured: true,
    features: [
      "Tối đa 20 lời mời chủ động",
      "Bộ lọc nâng cao",
      "Theo dõi kết nối",
      "Xuất 01 thỏa thuận PDF",
    ],
  },
  {
    id: "premium",
    name: "Premium",
    sub: "Trọn bộ công cụ ghép trọ",
    price: 149000,
    priceUnit: "45 ngày",
    validity: "45 ngày/lần mua",
    features: [
      "Tối đa 40 lời mời",
      "Mô phỏng 8 tình huống",
      "So sánh 03 ứng viên",
      "Xuất thỏa thuận/nhắc kiểm tra ngày 7/30",
    ],
  },
  {
    id: "landlord",
    name: "Chủ nhà",
    sub: "Dành cho chủ phòng/nhà trọ",
    price: 249000,
    priceUnit: "30 ngày",
    validity: "30 ngày/lần mua",
    features: [
      "Tối đa 05 tin chỗ trống",
      "Bảng quản lý trạng thái",
      "Nhắc xác nhận 72h",
      "Thống kê liên hệ và yêu cầu",
    ],
  },
];

const quotas: Record<DemoPlan, number> = {
  basic: 5,
  advance: 20,
  premium: 40,
  landlord: 5,
};
const planMeta = (id: string) =>
  DEMO_PLANS.find((p) => p.id === id) || DEMO_PLANS[0];
const unused = () => Math.max(0, quotas[state.plan] - state.planUsed);
function pageGo(p: DemoPage) {
  state.page = p;
  state.modal = null;
  mobileMenu = false;
  save();
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
}
function setModal(m: DemoModal | null) {
  state.modal = m;
  save();
  renderModal();
}
function badge(text: string, type = "green") {
  return `<span class="pill ${type}">${esc(text)}</span>`;
}
function avatar(p: { name: string; tone?: string }, size = 49) {
  let initials = p.name
    .split(" ")
    .map((s) => s[0])
    .slice(-2)
    .join("")
    .toUpperCase();
  return `<span class="avatar ${p.tone || ""}" style="width:${size}px;height:${size}px;border-radius:${Math.round(size * 0.29)}px">${esc(initials)}</span>`;
}
const links: [DemoPage, keyof typeof W, string][] = [
  ["home", "home", "Tổng quan"],
  ["discover", "compass", "Khám phá bạn ghép"],
  ["inbox", "inbox", "Lời mời kết nối"],
  ["house", "users", "Góc sống chung"],
  ["referral", "gift", "Giới thiệu bạn bè"],
  ["plans", "crown", "Gói dịch vụ"],
  ["profile", "user", "Hồ sơ của tôi"],
];
function navMarkup() {
  return links
    .map(
      ([id, i, label]) =>
        `<button class="navbtn ${state.page === id ? "active" : ""}" data-nav="${id}" title="${esc(label)}">${ico(i)}<span>${label}</span>${id === "inbox" && countPending() ? `<small class="count">${countPending()}</small>` : ""}</button>`,
    )
    .join("");
}
function sidebar() {
  return `<aside class="sidebar ${mobileMenu ? "open" : ""}" id="sidebar"><div class="brand"><div class="brandmark" aria-hidden="true">∞</div><div><div class="brandname">roommate<span>.match</span></div><div class="brandsub">Cùng nhà, đúng nhịp sống</div></div></div><div class="side-label">KHÔNG GIAN CỦA BẠN</div><nav class="nav" aria-label="Điều hướng chính">${navMarkup()}</nav><div class="side-bottom"><div class="side-tip"><div class="tip-icon">✨</div><strong>Hồ sơ tốt, kết nối tốt</strong><p>Ranh giới sống chung rõ ràng giúp bạn tránh những cuộc gặp không phù hợp.</p><button class="text-btn" data-nav="profile">Cập nhật hồ sơ →</button></div><div class="miniuser"><div class="avatar">BT</div><div style="min-width:0;flex:1"><b>${esc(state.user.name)}</b><span>${esc(planMeta(state.plan).name.toUpperCase())} · ${unused()} lượt còn lại</span></div><button class="text-btn" data-action="reset-ask" title="Đặt lại dữ liệu mẫu">↻</button></div></div></aside>`;
}
function shell(content: string) {
  const navLabel = links.find((l) => l[0] === state.page)?.[2] || "Tổng quan";
  const mobileLinks: [DemoPage, keyof typeof W, string][] = [
    ["home", "home", "Tổng quan"],
    ["discover", "compass", "Khám phá"],
    ["inbox", "inbox", "Lời mời"],
    ["house", "users", "Sống chung"],
    ["profile", "user", "Hồ sơ"],
  ];
  return `<div class="app">${sidebar()}<main class="main"><header class="topbar"><div style="display:flex;align-items:center;gap:10px"><button class="iconbtn mobile-toggle" data-action="mobile-menu" aria-label="Mở menu">${ico("menu")}</button><div class="breadcrumbs">RoommateMatch / <strong>${navLabel}</strong></div></div><div class="top-actions"><span class="pill green"><span class="dot"></span> BẢN XEM TRƯỚC</span><button class="iconbtn" data-nav="inbox" aria-label="Lời mời kết nối">${ico("bell")}</button><button class="iconbtn" data-nav="profile" aria-label="Hồ sơ">${ico("user")}</button></div></header><div class="content fade-in">${content}<footer class="foot"><span>© 2026 RoommateMatch · Bản xem trước ngoại tuyến.</span><span>Dữ liệu minh họa được lưu trong trình duyệt của bạn. Không có thanh toán, định danh hay chat thật.</span></footer></div></main></div><div class="mobile-nav">${mobileLinks
    .map(
      ([id, i, l]) =>
        `<button data-nav="${id}" class="${state.page === id ? "on" : ""}">${ico(i)}${l}</button>`,
    )
    .join("")}</div>`;
}
function pageHead(ey: string, title: string, sub: string, action = "") {
  return `<div class="pagehead"><div><div class="eyebrow">${ey}</div><h1>${title}</h1><p>${sub}</p></div>${action}</div>`;
}
function cardPerson(p: ReturnType<typeof matched>[number], mini = false) {
  const r = state.requests.find(
    (x) => x.personId === p.id && x.status !== "declined",
  );
  const action = r
    ? `<button class="btn btn-light btn-sm" data-nav="inbox">Đã có lời mời</button>`
    : `<button class="btn btn-primary btn-sm" data-action="invite" data-id="${p.id}" ${!p.ev.approved ? "disabled" : ""}>${ico("plus", 14)} Kết nối</button>`;
  return `<div class="person"><div class="person-top">${avatar(p)}<div class="person-title"><b>${esc(p.name)}</b><small>${esc(p.school)} · ${p.age} tuổi · ${esc(p.area)}</small></div><div class="matchscore">${p.ev.score}/100<small>điểm phù hợp</small></div></div><div class="tags"><span class="tag">${ico("wallet", 12)} ${(p.budget[0] / 1000).toFixed(1)}–${(p.budget[1] / 1000).toFixed(1)}tr/tháng</span><span class="tag">${ico("calendar", 12)} ${p.days} ngày nữa</span><span class="tag">${ico("clock", 12)} ${p.hours}h trước</span></div><p class="person-desc">${esc(p.bio)}</p><div class="person-footer"><span class="status-line"><span class="dot"></span>${p.ev.approved ? "Đủ điều kiện gợi ý" : p.ev.reasons.length ? p.ev.reasons[0] : "Khác biệt ranh giới sinh hoạt"}</span><div class="buttons"><button class="btn btn-outline btn-sm" data-action="detail" data-id="${p.id}">Chi tiết</button>${action}</div></div></div>`;
}
function homePage() {
  const m = eligible().slice(0, 3);
  const accepted = state.requests.filter((r) => r.status === "accepted").length;
  return `${pageHead("KHÔNG GIAN CỦA BẠN", "Chào mừng quay lại 👋", "Hãy tìm một người cùng nhịp sống, không chỉ cùng ngân sách.", `<button class="btn btn-outline" data-nav="profile">${ico("edit")} Sửa hồ sơ</button>`)}<section class="hero"><div class="hero-copy"><div class="eyebrow" style="color:#a0e2c8">KẾT NỐI THÔNG MINH, SỐNG CÙNG DỄ HƠN</div><h1>Ở cùng đúng người.<br/><em>Sống nhẹ hơn mỗi ngày.</em></h1><p>Khám phá những hồ sơ thực sự phù hợp với ngân sách, khu vực và ranh giới sinh hoạt của cả hai. Mọi lời mời đều cần sự đồng ý.</p><button class="btn" data-nav="discover">Khám phá người phù hợp ${ico("arrow")}</button></div><div class="hero-art"><div class="floatcard"><div class="floatrow">${avatar(profiles[0], 34)}<div><b>Minh Anh</b><small>PTIT · Hà Đông</small></div><div class="percentage">${evalMatch(profiles[0]).score}/100</div></div><div class="floatbar"><span style="width:${evalMatch(profiles[0]).score}%"></span></div></div><div class="floatcard second"><div class="floatrow">${avatar(profiles[1], 34)}<div><b>Hải Nam</b><small>ĐH Kiến trúc</small></div><div class="percentage">${evalMatch(profiles[1]).score}/100</div></div><div class="floatbar"><span style="width:${evalMatch(profiles[1]).score}%"></span></div></div></div></section><div class="grid cols-4" style="margin-top:18px"><div class="box stat"><div class="stat-icon">${ico("users", 24)}</div><div><div class="num">${eligible().length}</div><small>Hồ sơ phù hợp</small></div></div><div class="box stat"><div class="stat-icon blue">${ico("message", 24)}</div><div><div class="num">${countPending()}</div><small>Lời mời đang chờ</small></div></div><div class="box stat"><div class="stat-icon gold">${ico("zap", 24)}</div><div><div class="num">${unused()}/${quotas[state.plan]}</div><small>Lượt kết nối còn</small></div></div><div class="box stat"><div class="stat-icon">${ico("wallet", 24)}</div><div><div class="num" style="font-size:20px">${money(state.wallet)}</div><small>Room Credit mẫu</small></div></div></div><div class="twocol"><section><div class="section-title"><h2>✨ Gợi ý dành riêng cho bạn</h2><button class="text-btn" data-nav="discover">Xem tất cả ${ico("arrow", 13)}</button></div><div class="grid ${m.length > 1 ? "cols-2" : ""}">${
    m
      .slice(0, 2)
      .map((p) => cardPerson(p, true))
      .join("") ||
    `<div class="box">Chưa có hồ sơ phù hợp. Hãy điều chỉnh ranh giới và ngân sách.</div>`
  }</div></section><section><div class="section-title"><h2>Hành trình tìm bạn</h2><small>3 bước đơn giản</small></div><div class="box"><div class="steps"><div class="step"><div class="stepnum">1</div><div><b>Tạo hồ sơ lối sống</b><p>Chia sẻ thói quen, ngân sách và mức chấp nhận người khác.</p></div></div><div class="step"><div class="stepnum">2</div><div><b>So sánh hai chiều</b><p>Chỉ kết nối khi cả hai đều đủ phù hợp.</p></div></div><div class="step"><div class="stepnum">3</div><div><b>Gặp gỡ và thống nhất</b><p>Hai bên đồng ý liên hệ rồi quyết định có ở chung hay không.</p></div></div></div><div class="hr"></div>${badge(state.roommate ? "Đã xác nhận ở ghép" : "Đang tìm bạn ở ghép", state.roommate ? "green" : "yellow")}<p class="little-help" style="margin-top:10px">${state.roommate ? "Bạn có thể vào Góc sống chung để quản lý thỏa thuận và hóa đơn." : "Đừng chia sẻ giấy tờ tùy thân hoặc chuyển khoản đặt cọc khi chưa xác minh thông tin."}</p><button class="btn btn-light" data-nav="${state.roommate ? "house" : "inbox"}" style="width:100%;margin-top:8px">${state.roommate ? "Vào Góc sống chung" : "Quản lý lời mời"}</button></div></section></div><div class="section-title"><h2>💬 Hoạt động gần đây</h2></div><div class="box">${(state
    .activities.length
    ? state.activities
    : [
        { text: "Có 1 lời mời mẫu đang chờ bạn phản hồi.", at: "Mẫu" },
        {
          text: "Hệ thống đã sàng lọc hồ sơ dựa trên ranh giới hai chiều.",
          at: "Mẫu",
        },
      ]
  )
    .slice(0, 4)
    .map(
      (a) =>
        `<div class="activity"><span class="bullet"></span><div><strong>${esc(a.text)}</strong><small>${esc(a.at)}</small></div></div>`,
    )
    .join("")}</div>`;
}
function discoverPage() {
  const filtered = matched()
    .filter((p) => {
      const f = state.discovery;
      if (f.area !== "all" && p.area !== f.area) return false;
      if (p.budget[0] > f.maxBudget) return false;
      if (
        f.term &&
        !`${p.name} ${p.school} ${p.bio}`
          .toLowerCase()
          .includes(f.term.toLowerCase())
      )
        return false;
      if (f.tab === "eligible" && !p.ev.approved) return false;
      if (f.tab === "excluded" && p.ev.approved) return false;
      return true;
    })
    .sort((a, b) =>
      state.discovery.sort === "recent"
        ? a.hours - b.hours
        : state.discovery.sort === "budget"
          ? a.budget[0] - b.budget[0]
          : b.ev.score - a.ev.score,
    );
  return `${pageHead("KHÁM PHÁ", "Tìm người ở ghép phù hợp", "Sàng lọc điều kiện bắt buộc trước, tính phù hợp hai chiều sau. Bạn luôn quyết định có kết nối hay không.", `<button class="btn btn-outline" data-nav="profile">${ico("filter")} Điều chỉnh ranh giới</button>`)}<div class="box" style="padding:18px;margin-bottom:17px"><div class="filters"><div class="field"><label for="term">Tìm theo tên hoặc mô tả</label><input id="term" data-filter="term" value="${esc(state.discovery.term)}" placeholder="Ví dụ: PTIT, ngủ sớm…"/></div><div class="field"><label for="area">Khu vực</label><select id="area" data-filter="area">${["Hà Đông", "Thanh Xuân", "Cầu Giấy", "all"].map((v) => `<option value="${v}" ${state.discovery.area === v ? "selected" : ""}>${v === "all" ? "Tất cả" : v}</option>`).join("")}</select></div><div class="field"><label for="maxBudget">Ngân sách tối đa</label><select id="maxBudget" data-filter="maxBudget">${[1600, 2000, 2400, 2600, 3000, 3500, 5000].map((v) => `<option value="${v}" ${state.discovery.maxBudget == v ? "selected" : ""}>${(v / 1000).toFixed(1)} triệu</option>`).join("")}</select></div><div class="field"><label for="sort">Sắp xếp theo</label><select id="sort" data-filter="sort"><option value="score" ${state.discovery.sort === "score" ? "selected" : ""}>Phù hợp nhất</option><option value="recent" ${state.discovery.sort === "recent" ? "selected" : ""}>Mới cập nhật</option><option value="budget" ${state.discovery.sort === "budget" ? "selected" : ""}>Chi phí thấp</option></select></div></div><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><div class="segmented"><button data-filter-tab="eligible" class="${state.discovery.tab === "eligible" ? "on" : ""}">Phù hợp (${eligible().length})</button><button data-filter-tab="all" class="${state.discovery.tab === "all" ? "on" : ""}">Tất cả</button><button data-filter-tab="excluded" class="${state.discovery.tab === "excluded" ? "on" : ""}">Chưa đủ điều kiện</button></div>${badge(`${filtered.length} hồ sơ`, "gray")}</div></div>${filtered.length ? `<div class="grid cols-3">${filtered.map((p) => cardPerson(p)).join("")}</div>` : `<div class="box empty"><div class="emoji">🔎</div><b>Chưa tìm thấy hồ sơ phù hợp</b><p>Hãy thử thay đổi khu vực, ngân sách hoặc xem tất cả hồ sơ. Hồ sơ quá 72 giờ chưa cập nhật sẽ không được kết nối.</p><button class="btn btn-light" data-action="reset-filter">Xóa bộ lọc</button></div>`}<div class="note" style="margin-top:20px">${ico("info", 17)} Điểm tương thích dựa trên quy tắc và lựa chọn đã khai báo. Đây không phải đánh giá tính cách hay đảm bảo sống chung hòa hợp. Hồ sơ và thời gian hoạt động đều là dữ liệu giả lập.</div>`;
}
function inboxPage() {
  const tabs = [
    ["all", "Tất cả"],
    ["incoming", "Nhận được"],
    ["outgoing", "Đã gửi"],
    ["accepted", "Đã chấp nhận"],
  ];
  const req = state.requests.filter(
    (r) =>
      state.inboxTab === "all" ||
      (state.inboxTab === "accepted"
        ? r.status === "accepted"
        : r.direction === state.inboxTab),
  );
  return `${pageHead("KẾT NỐI HAI CHIỀU", "Lời mời kết nối", "Thông tin liên hệ chỉ được chia sẻ khi hai bên đồng ý. Mỗi kết nối đều có trạng thái minh bạch.", `<button class="btn btn-primary" data-nav="discover">${ico("plus")} Tìm thêm bạn ghép</button>`)}<div class="box"><div class="tabbar">${tabs.map(([id, l]) => `<button class="tab ${state.inboxTab === id ? "on" : ""}" data-inbox-tab="${id}">${l}</button>`).join("")}</div>${
    req.length
      ? req
          .map((r) => {
            const p = byId(r.personId);
            if (!p) return "";
            return `<div class="request">${avatar(p)}<div class="meta"><b>${esc(p.name)} ${r.direction === "incoming" ? "đã gửi lời mời cho bạn" : "· Lời mời của bạn"}</b><small>${esc(p.school)} · ${esc(p.area)} · ${esc(r.when || "Gần đây")}</small><div style="margin-top:7px">${badge(r.status === "pending" ? "Đang chờ" : r.status === "accepted" ? "Đã đồng ý" : r.status === "expired" ? "Không phản hồi" : r.status === "failed" ? "Kết nối không thành" : "Đã từ chối", r.status === "pending" ? "yellow" : r.status === "accepted" ? "green" : "gray")}</div></div><div class="actions"><button class="btn btn-outline btn-sm" data-action="detail" data-id="${p.id}">Hồ sơ</button>${r.status === "pending" && r.direction === "incoming" ? `<button class="btn btn-primary btn-sm" data-action="respond" data-id="${r.id}" data-value="accepted">Chấp nhận</button><button class="btn btn-outline btn-sm" data-action="respond" data-id="${r.id}" data-value="declined">Từ chối</button>` : ""}${r.status === "pending" && r.direction === "outgoing" ? `<button class="btn btn-light btn-sm" data-action="simulate-accept" data-id="${r.id}">Mô phỏng đồng ý</button><button class="btn btn-outline btn-sm" data-action="simulate-expired" data-id="${r.id}">Không phản hồi 48h</button>` : ""}${r.status === "accepted" ? `<button class="btn btn-primary btn-sm" data-action="chat" data-id="${r.id}">${ico("message", 14)} Trao đổi</button><button class="btn btn-outline btn-sm" data-action="simulate-failed" data-id="${r.id}">Kết nối không thành</button>` : ""}</div></div>`;
          })
          .join("")
      : `<div class="empty"><div class="emoji">📨</div><b>Chưa có lời mời ở mục này</b><p>Bạn có thể khám phá người phù hợp và gửi lời mời đầu tiên.</p></div>`
  }<div class="note" style="margin-top:16px">Lời mời và phản hồi trong phiên bản này được mô phỏng trên trình duyệt, không gửi đến người thật. Trong sản phẩm thật, phản hồi và danh tính cần được xác thực tại máy chủ.</div></div>`;
}
function housePage() {
  const mate = byId(state.roommate) || profiles[0],
    active = Boolean(state.roommate || state.houseDemo);
  if (!active)
    return `${pageHead("SAU KHI KẾT NỐI", "Góc sống chung", "Đây là nơi hỗ trợ các cặp ở ghép sau khi hai bên quyết định về chung một phòng.")}<div class="house-hero"><div class="househeader"><div class="house-icon">🏡</div><div style="flex:1"><h2 style="margin:0;font-size:20px">Không phải ghép xong là kết thúc.</h2><p style="margin:3px 0;color:#658678;font-size:12px">Thỏa thuận rõ ràng, chia chi phí minh bạch, giảm hiểu lầm khi sống cùng.</p></div></div><div class="hr"></div><div style="display:flex;gap:9px;flex-wrap:wrap"><button class="btn btn-primary" data-action="house-demo">${ico("sparkle")} Xem nhà mẫu</button><button class="btn btn-outline" data-nav="inbox">Xem lời mời đã chấp nhận</button></div></div><div class="section-title"><h2>Góc sống chung gồm những gì?</h2></div><div class="grid cols-3"><div class="box"><div class="stat-icon">${ico("receipt")}</div><h3>Chia chi phí</h3><p class="little-help">Ghi lại tiền trọ, điện nước và tự động chia phần mỗi người.</p></div><div class="box"><div class="stat-icon blue">${ico("checkcircle")}</div><h3>Thỏa thuận</h3><p class="little-help">Lịch dọn dẹp, giờ yên tĩnh, khách đến chơi và quy tắc trong phòng.</p></div><div class="box"><div class="stat-icon gold">${ico("refresh")}</div><h3>Kết nối lại</h3><p class="little-help">Khi một người chuyển đi, quay lại chế độ tìm bạn mà không phải tạo hồ sơ từ đầu.</p></div></div>`;
  let total = state.bills.reduce((a, b) => a + Number(b.amount), 0),
    mine = state.bills
      .filter((b) => b.payer === "me")
      .reduce((a, b) => a + b.amount, 0),
    other = total - mine,
    net = mine - total / 2;
  return `${pageHead("SAU KHI KẾT NỐI", "Góc sống chung", "Không cần dùng app mỗi ngày. Chỉ mở khi cần minh bạch chi phí, thỏa thuận hay tìm lại người ở ghép.", `<button class="btn btn-outline" data-action="house-end">${ico("refresh")} Quay lại chế độ tìm bạn</button>`)}<div class="house-hero"><div class="househeader"><div class="house-icon">🏡</div><div style="flex:1"><h2 style="font-size:20px;margin:0">Nhà chung của bạn và ${esc(mate.name)}</h2><p style="color:#648677;margin:4px 0 0;font-size:12px">${state.houseDemo ? "Nhà mẫu để trải nghiệm" : "Đã xác nhận kết nối"} · Hai người · Chia đều theo 50/50</p></div>${badge(state.houseDemo ? "NHÀ MẪU" : "ĐANG Ở GHÉP", "green")}</div></div><div class="grid cols-3" style="margin-top:17px"><div class="box stat"><div class="stat-icon">${ico("receipt")}</div><div><div class="num" style="font-size:20px">${money(total)}</div><small>Tổng chi phí ghi nhận</small></div></div><div class="box stat"><div class="stat-icon blue">${ico("wallet")}</div><div><div class="num" style="font-size:20px">${money(total / 2)}</div><small>Phần chi phí mỗi người</small></div></div><div class="box stat"><div class="stat-icon gold">${ico("users")}</div><div><div class="num" style="font-size:18px">${money(Math.abs(net))}</div><small>${net > 0 ? mate.name + " cần gửi lại bạn" : net < 0 ? "Bạn cần gửi lại " + mate.name : "Hai bên cân bằng"}</small></div></div></div><div class="twocol"><section><div class="section-title"><h2>Hóa đơn và chi phí</h2><button class="btn btn-primary btn-sm" data-action="add-bill">${ico("plus", 15)} Thêm khoản chi</button></div><div class="box" style="overflow:auto">${state.bills.length ? `<table class="table"><thead><tr><th>Khoản chi</th><th>Người trả</th><th class="amount">Số tiền</th><th></th></tr></thead><tbody>${state.bills.map((b) => `<tr><td>${esc(b.name)}<div style="font-size:10px;color:#9aaba0">${esc(b.date)}</div></td><td>${b.payer === "me" ? "Bạn" : esc(mate.name)}</td><td class="amount">${money(b.amount)}</td><td><button class="link" data-action="delete-bill" data-id="${b.id}" aria-label="Xóa chi phí">${ico("trash", 15)}</button></td></tr>`).join("")}</tbody></table>` : `<div class="empty"><div class="emoji">🧾</div><b>Chưa có khoản chi nào</b><p>Hãy thêm tiền phòng hoặc hóa đơn điện nước để thử cách chia 50/50.</p></div>`}</div></section><section><div class="section-title"><h2>Thỏa thuận sống chung</h2><button class="btn btn-outline btn-sm" data-action="add-agreement">${ico("plus", 15)} Thêm</button></div><div class="box"><div class="checklist">${state.agreements.map((a, i) => `<label class="checkitem"><input type="checkbox" data-agreement="${i}" ${a.done ? "checked" : ""}/><span style="${a.done ? "color:#8ba399;text-decoration:line-through" : ""}">${esc(a.text)}</span></label>`).join("")}</div><div class="note" style="margin-top:15px">Mẫu thỏa thuận là công cụ ghi nhớ, không thay thế hợp đồng thuê nhà hoặc tư vấn pháp lý.</div></div></section></div>`;
}
function referralPage() {
  return `${pageHead("LAN TỎA KẾT NỐI", "Giới thiệu bạn, nhận Room Credit", "Sau khi ghép thành công, bạn vẫn có thể giới thiệu người đang cần phòng. Credit có thể dùng sau hoặc chuyển tặng.", `<button class="btn btn-outline" data-action="copy-ref">${ico("copy")} Sao chép mã mời</button>`)}<div class="refhero"><div><div class="eyebrow" style="color:#9ee3c9">MỜI BẠN BÈ · TẠO GIÁ TRỊ THỰC</div><h2>Bạn tốt tìm nhà.<br/>Bạn nhận lời cảm ơn. 🎁</h2><p>Người được mời cần hoàn tất hồ sơ và có nhu cầu thật. Không thưởng chỉ vì nhấp liên kết.</p></div><div><div style="font-size:11px;margin-bottom:8px;color:#badccc">MÃ GIỚI THIỆU CỦA BẠN</div><div class="refcode">RM-PTIT-2026</div><button class="btn btn-sm" style="background:#8feccc;color:#174237;margin-top:11px;width:100%" data-action="copy-ref">${ico("copy", 14)} Sao chép mã</button></div></div><div class="grid cols-3" style="margin-top:17px"><div class="box stat"><div class="stat-icon">${ico("gift")}</div><div><div class="num">${state.referrals.length}</div><small>Giới thiệu đủ điều kiện (mẫu)</small></div></div><div class="box stat"><div class="stat-icon gold">${ico("wallet")}</div><div><div class="num" style="font-size:20px">${money(state.wallet)}</div><small>Số dư credit có thể dùng</small></div></div><div class="box stat"><div class="stat-icon blue">${ico("heart")}</div><div><div class="num">${state.gifts.length}</div><small>Lần chuyển tặng mô phỏng</small></div></div></div><div class="twocol"><section><div class="section-title"><h2>Quản lý lời giới thiệu</h2><button class="btn btn-light btn-sm" data-action="refer-demo">${ico("plus", 15)} Thêm người dùng mẫu</button></div><div class="box"><div class="note">${ico("info", 16)} Mỗi lượt đủ điều kiện trong demo nhận 10.000đ credit. Credit không quy đổi tiền mặt. Bạn có thể chuyển tặng cho người cần tìm phòng hoặc áp dụng khi nâng cấp.</div>${state.referrals.map((r) => `<div class="request"><div class="avatar orange" style="width:38px;height:38px">${esc(r.name.split(" ").slice(-1)[0][0] || "B")}</div><div class="meta"><b>${esc(r.name)}</b><small>${esc(r.date)}</small></div>${badge("+" + money(r.credited), "green")}</div>`).join("")}<p class="little-help">Toàn bộ danh sách trên là giao dịch minh họa; phiên bản thực tế cần quy trình xác minh chống tài khoản ảo.</p></div></section><section><div class="section-title"><h2>Dùng credit để làm gì?</h2></div><div class="box"><div class="steps"><div class="step"><div class="stepnum">1</div><div><b>Giảm phí nâng cấp</b><p>Trừ vào Advance hoặc Premium ở lần tìm kiếm hiện tại hoặc tương lai.</p></div></div><div class="step"><div class="stepnum">2</div><div><b>Chuyển tặng người cần tìm phòng</b><p>Tặng credit cho bạn bè đang trong giai đoạn tìm người ở ghép.</p></div></div><div class="step"><div class="stepnum">3</div><div><b>Không bắt buộc dùng ngay</b><p>Giữ số dư trong thời hạn ưu đãi, thay vì nhận thêm lượt ghép không cần thiết.</p></div></div></div><div class="hr"></div><button class="btn btn-primary" style="width:100%" data-action="gift-credit">${ico("gift", 15)} Chuyển tặng credit</button><button class="btn btn-outline" style="width:100%;margin-top:8px" data-nav="plans">Xem gói có thể dùng credit</button></div></section></div>`;
}
function plansPage() {
  const current = planMeta(state.plan);
  return `${pageHead("GIÁ TRỊ TRỌN GÓI", "Chọn đúng quyền lợi cho một đợt tìm bạn", "Không thu phí tháng vô thời hạn. Chỉ mua khi thực sự cần nhiều lựa chọn hoặc muốn được hỗ trợ thêm.", badge("GIÁ MINH HỌA", "yellow"))}<div class="pricing">${DEMO_PLANS.map((p) => `<div class="pricebox ${p.featured ? "featured" : ""}"><div><div class="eyebrow">${esc(p.name.toUpperCase())}</div><h2 style="margin:7px 0 4px;font-size:22px">${esc(p.name)}</h2><p class="little-help">${esc(p.sub)}</p></div><div><div class="price">${money(p.price)}<small> / ${esc(p.priceUnit)}</small></div></div><div class="price-validity">Hạn hiệu lực: <b>${esc(p.validity)}</b></div><ul class="price-list">${p.features.map((f) => `<li>${esc(f)}</li>`).join("")}</ul><button class="btn ${state.plan === p.id ? "btn-light" : p.featured ? "btn-primary" : "btn-outline"}" style="width:100%" data-action="choose-plan" data-id="${p.id}" ${state.plan === p.id ? "disabled" : ""}>${state.plan === p.id ? "Gói đang sử dụng" : "Dùng thử gói này"}</button></div>`).join("")}</div><div class="box" style="margin-top:18px"><div class="section-title" style="margin:0 0 10px"><h2>Tình trạng quyền lợi của bạn</h2>${badge(current.name.toUpperCase(), "green")}</div><div class="kv"><span>Lượt mời đã dùng</span><b>${state.planUsed} / ${quotas[state.plan]}</b></div><div class="matchbar"><span style="width:${(state.planUsed / quotas[state.plan]) * 100}%"></span></div><div class="kv"><span>Lượt còn lại</span><b>${unused()} lượt</b></div><div class="kv"><span>Credit có thể sử dụng</span><b>${money(state.wallet)}</b></div><div class="note" style="margin-top:14px">Nâng cấp và sử dụng Room Credit trong demo chỉ thay đổi dữ liệu tại trình duyệt; không có thu tiền thật hay cam kết cung cấp dịch vụ ngoài đời.</div></div>`;
}
function profilePage() {
  const u = state.user;
  const select = (name: string, label: string, current: string, entries: readonly (readonly [string, string])[]) =>
    `<div class="field"><label for="offline-${name}">${label}</label><select name="${name}" id="offline-${name}">${entries.map(([value, text]) =>
      `<option value="${esc(value)}" ${current === value ? "selected" : ""}>${esc(text)}</option>`).join("")}</select></div>`;
  const schools = select("school", "Trường và cơ sở học", catalogSchool(u.school) ?? "", [
    ["", "Chưa chọn trường"], [NO_SCHOOL, "Đang đi làm / không đi học"], [OTHER_SCHOOL, OTHER_SCHOOL],
    ...SCHOOL_CAMPUSES.map(({ value, label }) => [value, label] as const),
  ]);
  const hometowns = select("hometown", "Quê quán", catalogHometown(u.hometown ?? "") ?? "", [
    ["", "Chưa chọn tỉnh hoặc thành phố"], ...[...HOMETOWNS, ...FORMER_HOMETOWNS].map((name) => [name, name] as const),
  ]);
  const options = (n: number) =>
    Array.from(
      { length: 5 },
      (_, i) =>
        `<option value="${i + 1}" ${i + 1 === n ? "selected" : ""}>${i + 1}</option>`,
    ).join("");
  const traitControls = traits
    .map(
      (t) =>
        `<div class="trait"><div><strong>${t.symbol} ${t.name}</strong><div><small>${t.low} ↔ ${t.high}</small></div></div><span class="pill gray">${u.habit[t.key]}/5</span><div class="segmented">${[1, 2, 3, 4, 5].map((v) => `<button type="button" data-habit="${t.key}" data-value="${v}" class="${u.habit[t.key] === v ? "on" : ""}">${v}</button>`).join("")}</div></div>`,
    )
    .join("");
  const tolControls = traits
    .map(
      (t) =>
        `<div style="padding:11px 0;border-bottom:1px solid var(--line)"><div class="kv"><b>${t.symbol} ${t.name}</b><span>Ưu tiên ${u.weights[t.key]}/5</span></div><div class="range-pair"><div class="field"><label>Chấp nhận từ</label><select data-tol="${t.key}" data-edge="0">${options(u.tolerance[t.key][0])}</select></div><div class="field"><label>Đến mức</label><select data-tol="${t.key}" data-edge="1">${options(u.tolerance[t.key][1])}</select></div></div><div style="display:flex;align-items:center;gap:12px;margin-top:10px"><span class="little-help">Mức độ quan trọng</span><div class="weight">${[1, 2, 3, 4, 5].map((n) => `<button data-weight="${t.key}" data-value="${n}" class="${u.weights[t.key] === n ? "on" : ""}">${n}</button>`).join("")}</div></div></div>`,
    )
    .join("");
  return `${pageHead("HỒ SƠ CỦA BẠN", "Rõ thói quen, rõ ranh giới", "Điểm khác biệt của RoommateMatch: không chỉ hỏi bạn sống thế nào, mà còn hỏi bạn có thể chấp nhận đối phương đến đâu.", `<button class="btn btn-outline" data-action="reset-profile">${ico("refresh")} Khôi phục mẫu</button>`)}<div class="profile-layout"><section><div class="box"><div class="section-title" style="margin:0 0 20px"><h2>Thông tin và điều kiện bắt buộc</h2>${badge("Bước 1/3", "gray")}</div><form id="profile-form"><div class="field" style="margin-bottom:13px"><label for="user-name">Tên hiển thị</label><input id="user-name" name="name" value="${esc(u.name)}" maxlength="40" required/></div><div class="grid cols-2" style="gap:10px;margin-bottom:13px">${schools}${hometowns}<div class="field"><label>Khu vực muốn ở</label><select name="area">${["Hà Đông", "Thanh Xuân", "Cầu Giấy"].map((v) => `<option ${v === u.area ? "selected" : ""}>${v}</option>`).join("")}</select></div><div class="field"><label>Dự kiến chuyển vào sau (ngày)</label><input type="number" name="days" min="0" max="180" value="${u.days}" required/></div><div class="field"><label>Ngân sách từ (nghìn đồng)</label><input type="number" name="budgetMin" min="500" max="10000" step="100" value="${u.budget[0]}" required/></div><div class="field"><label>Ngân sách đến (nghìn đồng)</label><input type="number" name="budgetMax" min="500" max="10000" step="100" value="${u.budget[1]}" required/></div></div><div class="switch-row"><span>Không muốn ở cùng người hút thuốc</span><button class="switch ${u.noSmoke ? "on" : ""}" type="button" data-toggle-user="noSmoke" aria-label="Không muốn ở cùng người hút thuốc"></button></div><div class="switch-row"><span>Không muốn ở cùng người nuôi thú cưng</span><button class="switch ${u.noPets ? "on" : ""}" type="button" data-toggle-user="noPets" aria-label="Không muốn ở cùng người nuôi thú cưng"></button></div><div class="switch-row"><span>Tôi có hút thuốc</span><button class="switch ${u.smokes ? "on" : ""}" type="button" data-toggle-user="smokes" aria-label="Tôi có hút thuốc"></button></div><button class="btn btn-primary" type="submit" style="width:100%;margin-top:10px">${ico("check")} Lưu thông tin và tính lại kết quả</button></form></div><div class="box" style="margin-top:18px"><div class="section-title" style="margin:0 0 12px"><h2>Thói quen thực tế của bạn</h2>${badge("Bước 2/3", "gray")}</div><p class="little-help">1 là mức thấp nhất, 5 là mức cao nhất. Đây là mức bạn đang sinh hoạt, không phải tiêu chuẩn bạn yêu cầu người khác.</p>${traitControls}</div></section><section><div class="box"><div class="section-title" style="margin:0 0 12px"><h2>Ranh giới chấp nhận người khác</h2>${badge("Bước 3/3", "gray")}</div><p class="little-help">Thiết lập khoảng sinh hoạt bạn có thể chấp nhận. Mỗi người được chấm điểm riêng theo ưu tiên của chính họ.</p>${tolControls}<div class="note" style="margin-top:18px"><b>Cách tính:</b> Lọc khu vực, ngân sách và điều kiện loại trừ → tính điểm A chấp nhận B và B chấp nhận A → lấy trung bình hình học. Điều kiện: mỗi chiều ≥65 và tổng ≥70.</div><button class="btn btn-primary" data-nav="discover" style="width:100%;margin-top:15px">${ico("sparkle")} Xem kết quả ghép đôi mới</button></div></section></div>`;
}
function detailModal(id?: string) {
  const p = byId(id);
  if (!p) return "";
  const e = evalMatch(p);
  const row = (title: string, d: { score: number }) =>
    `<div class="metricrow"><span>${title}</span><b>${d.score}%</b></div><div class="meter"><span style="width:${d.score}%"></span></div>`;
  return `<div class="modalhead"><div><div class="eyebrow">HỒ SƠ Ở GHÉP</div><h2>${esc(p.name)} · ${e.score}/100 điểm phù hợp</h2><p>${esc(p.school)} · ${esc(p.area)} · ${p.age} tuổi</p></div><button class="close" data-action="close-modal" aria-label="Đóng">×</button></div><div class="person-top">${avatar(p, 63)}<div class="person-title"><b>${esc(p.name)}</b><small>${esc(p.bio)}</small></div></div><div class="tags" style="margin-top:13px"><span class="tag">${money(p.budget[0] * 1000)} – ${money(p.budget[1] * 1000)}</span><span class="tag">Chuyển sau ${p.days} ngày</span><span class="tag">Cập nhật ${p.hours} giờ trước</span></div><div class="hr"></div><div class="kv"><strong>Điểm phù hợp hai chiều</strong>${badge(e.approved ? "Có thể kết nối" : "Chưa đạt điều kiện", e.approved ? "green" : "yellow")}</div><div class="kv"><span>Trường và quê quán</span><b>${(e.parts.school ?? 0) + (e.parts.hometown ?? 0)} điểm điều chỉnh</b></div>${row("Bạn chấp nhận thói quen của " + p.name, e.ba)}${row(p.name + " chấp nhận thói quen của bạn", e.ab)}<div class="hr"></div><h3 style="font-size:14px;margin:0 0 10px">Chi tiết ranh giới của bạn</h3>${e.ba.rows.map((r) => `<div class="kv"><span>${esc(r.name)} · bạn chấp nhận ${r.range[0]}–${r.range[1]}, đối phương ${r.value}</span><b style="color:${r.score >= 80 ? "#118a71" : "#cb8050"}">${r.score}%</b></div>`).join("")}<div class="hr"></div>${e.reasons.length ? `<div class="note warn"><b>Chưa thể gợi ý kết nối:</b><ul style="padding-left:16px">${e.reasons.map((s) => `<li>${esc(s)}</li>`).join("")}</ul></div>` : e.softFail ? `<div class="note warn">Điểm hai chiều chưa đạt ngưỡng. Hãy trao đổi thêm về các khác biệt trước khi cân nhắc kết nối.</div>` : `<div class="note">${ico("shield", 16)} Đủ điều kiện gợi ý. Kết quả chỉ hỗ trợ lựa chọn, không thay thế cuộc gặp và thẩm định của hai bên.</div>`}<div class="modal-footer"><button class="btn btn-outline" data-action="close-modal">Đóng</button><button class="btn btn-primary" data-action="invite" data-id="${p.id}" ${!e.approved ? "disabled" : ""}>${ico("plus")} Gửi lời mời</button></div>`;
}
function modalMarkup() {
  if (!state.modal) return "";
  const m = state.modal;
  let html = "";
  if (m.type === "detail") html = detailModal(m.id);
  if (m.type === "bill")
    html = `<div class="modalhead"><div><div class="eyebrow">GÓC SỐNG CHUNG</div><h2>Thêm khoản chi mới</h2><p>Hệ thống chia đều 50/50 giữa hai người.</p></div><button class="close" data-action="close-modal">×</button></div><form id="bill-form"><div class="field" style="margin-bottom:13px"><label>Tên khoản chi</label><input name="billName" placeholder="Tiền phòng tháng 11" maxlength="60" required/></div><div class="grid cols-2" style="gap:12px"><div class="field"><label>Số tiền (đồng)</label><input type="number" name="amount" min="1000" max="100000000" step="1000" value="4000000" required/></div><div class="field"><label>Người đã thanh toán</label><select name="payer"><option value="me">Tôi đã trả</option><option value="other">Bạn cùng phòng đã trả</option></select></div></div><div class="modal-footer"><button type="button" class="btn btn-outline" data-action="close-modal">Hủy</button><button class="btn btn-primary" type="submit">Lưu khoản chi</button></div></form>`;
  if (m.type === "agreement")
    html = `<div class="modalhead"><div><div class="eyebrow">GÓC SỐNG CHUNG</div><h2>Thêm thỏa thuận</h2></div><button class="close" data-action="close-modal">×</button></div><form id="agreement-form"><div class="field"><label>Nội dung thỏa thuận</label><textarea name="agreement" rows="3" placeholder="Ví dụ: Thông báo trước 1 ngày nếu có khách đến chơi" required maxlength="180"></textarea></div><div class="modal-footer"><button type="button" class="btn btn-outline" data-action="close-modal">Hủy</button><button class="btn btn-primary" type="submit">Thêm thỏa thuận</button></div></form>`;
  if (m.type === "refer")
    html = `<div class="modalhead"><div><div class="eyebrow">MÔ PHỎNG CHƯƠNG TRÌNH GIỚI THIỆU</div><h2>Thêm một người dùng mới</h2><p>Không tạo tài khoản thật, chỉ thêm giao dịch minh họa.</p></div><button class="close" data-action="close-modal">×</button></div><form id="refer-form"><div class="field"><label>Tên người bạn muốn mô phỏng giới thiệu</label><input name="friendName" placeholder="Ví dụ: Hoàng An" maxlength="50" required/></div><div class="note" style="margin-top:13px">Trong hệ thống thật, chỉ cộng 10.000đ khi người mới hoàn tất xác minh nhu cầu. Demo này giả lập trạng thái đã đủ điều kiện.</div><div class="modal-footer"><button type="button" class="btn btn-outline" data-action="close-modal">Hủy</button><button class="btn btn-primary" type="submit">Mô phỏng xác nhận hợp lệ</button></div></form>`;
  if (m.type === "gift")
    html = `<div class="modalhead"><div><div class="eyebrow">ROOM CREDIT</div><h2>Chuyển tặng cho bạn bè</h2><p>Số dư hiện tại: ${money(state.wallet)} (credit mẫu)</p></div><button class="close" data-action="close-modal">×</button></div><form id="gift-form"><div class="field" style="margin-bottom:13px"><label>Tên người nhận (minh họa)</label><input name="recipient" placeholder="Ví dụ: Lan Anh" maxlength="50" required/></div><div class="field"><label>Số credit muốn chuyển</label><select name="amount">${[
      10000, 20000, 30000, 40000, 50000,
    ]
      .filter((a) => a <= state.wallet)
      .map((a) => `<option value="${a}">${money(a)}</option>`)
      .join(
        "",
      )}</select></div><div class="note" style="margin-top:13px">Demo chỉ ghi nhận giao dịch trên thiết bị này, không chuyển giá trị đến tài khoản thật.</div><div class="modal-footer"><button type="button" class="btn btn-outline" data-action="close-modal">Hủy</button><button class="btn btn-primary" type="submit">Mô phỏng chuyển tặng</button></div></form>`;
  if (m.type === "plan") {
    let p = m.id,
      spec = planMeta(p || "advance"),
      price = spec.price,
      usable = Math.min(state.wallet, price);
    html = `<div class="modalhead"><div><div class="eyebrow">NÂNG CẤP DEMO</div><h2>Kích hoạt gói ${esc(spec.name)}</h2><p>Hiệu lực ${esc(spec.validity)}. Không kết nối cổng thanh toán, chỉ thử hành trình nâng cấp.</p></div><button class="close" data-action="close-modal">×</button></div><div class="kv"><span>Giá gói (mô phỏng)</span><b>${money(price)}</b></div><div class="kv"><span>Room Credit dùng được</span><b style="color:var(--brand)">−${money(usable)}</b></div><div class="hr"></div><div class="kv"><b>Giá trị cần thanh toán trong thực tế</b><b>${money(price - usable)}</b></div><div class="note warn">Đây là ví dụ tính giá. Bạn có thể kích hoạt miễn phí để trải nghiệm tính năng; website không thu hoặc xử lý giao dịch thật.</div><div class="modal-footer"><button class="btn btn-outline" data-action="close-modal">Hủy</button><button class="btn btn-primary" data-action="activate-plan" data-id="${p}">${ico("check")} Kích hoạt demo</button></div>`;
  }
  if (m.type === "chat") {
    const r = state.requests.find((x) => x.id === m.id),
      p = byId(r?.personId);
    if (!r || !p) return "";
    html = `<div class="modalhead"><div><div class="eyebrow">TIN NHẮN MẪU</div><h2>Trao đổi với ${esc(p.name)}</h2><p>Chỉ lưu trong trình duyệt, không gửi cho người thật.</p></div><button class="close" data-action="close-modal">×</button></div><div class="chat">${r.messages.map((msg) => `<div class="bubble ${msg.mine ? "me" : ""}">${esc(msg.text)}</div>`).join("")}</div><form id="chat-form" class="chatbar"><input name="message" placeholder="Hỏi về lịch sinh hoạt, chi phí…" maxlength="240" required/><button class="btn btn-primary" type="submit">Gửi</button></form><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn btn-light btn-sm" data-action="simulate-reply" data-id="${r.id}">Mô phỏng trả lời</button><button class="btn btn-outline btn-sm" data-action="confirm-house" data-id="${p.id}">${ico("check", 15)} Xác nhận đã chuyển về ở chung</button></div><p class="little-help">Hãy trao đổi, gặp trực tiếp tại nơi an toàn và chỉ xác nhận ở chung sau khi tự kiểm tra điều kiện thực tế.</p>`;
  }
  if (m.type === "confirm")
    html = `<div class="modalhead"><div><div class="eyebrow">THIẾT LẬP GÓC SỐNG CHUNG</div><h2>Xác nhận đã ở ghép?</h2><p>Bạn sẽ chuyển từ chế độ tìm bạn sang quản lý sinh hoạt với ${esc(byId(m.id)?.name || "bạn cùng phòng")}.</p></div><button class="close" data-action="close-modal">×</button></div><div class="note">Dữ liệu này là mô phỏng cá nhân. Trong sản phẩm chính thức, người còn lại cũng phải xác nhận trước khi tạo nhà chung.</div><div class="modal-footer"><button class="btn btn-outline" data-action="close-modal">Để sau</button><button class="btn btn-primary" data-action="house-confirm" data-id="${m.id}">Xác nhận và mở Góc sống chung</button></div>`;
  if (m.type === "reset")
    html = `<div class="modalhead"><div><div class="eyebrow">DỮ LIỆU MẪU</div><h2>Đặt lại toàn bộ dữ liệu?</h2><p>Hồ sơ đã chỉnh sửa, lời mời, credit và hóa đơn mẫu sẽ trở về trạng thái ban đầu.</p></div><button class="close" data-action="close-modal">×</button></div><div class="modal-footer"><button class="btn btn-outline" data-action="close-modal">Hủy</button><button class="btn btn-danger" data-action="reset-confirm">Đặt lại dữ liệu mẫu</button></div>`;
  return `<div class="scrim" data-action="modal-scrim"><div class="modal" role="dialog" aria-modal="true" aria-label="Hộp thoại thao tác">${html}</div></div>`;
}
function renderModal() {
  let old = $(".scrim");
  if (old) old.remove();
  if (state.modal) document.body.insertAdjacentHTML("beforeend", modalMarkup());
}
function render() {
  let pages = {
    home: homePage,
    discover: discoverPage,
    inbox: inboxPage,
    house: housePage,
    referral: referralPage,
    plans: plansPage,
    profile: profilePage,
  };
  $("#app").innerHTML = shell((pages[state.page] || homePage)());
  renderModal();
}
function invite(id: string) {
  const p = byId(id);
  if (!p) return;
  if (!evalMatch(p).approved) {
    toast("Hồ sơ chưa đáp ứng điều kiện kết nối hai chiều.");
    return;
  }
  const existing = state.requests.find(
    (r) => r.personId === id && r.status !== "declined",
  );
  if (existing) {
    toast("Bạn đã có lời mời với hồ sơ này.");
    pageGo("inbox");
    return;
  }
  if (unused() <= 0) {
    toast("Bạn đã hết lượt mời. Xem gói dịch vụ để tiếp tục.");
    pageGo("plans");
    return;
  }
  state.requests.unshift({
    id: "req" + Date.now(),
    personId: id,
    direction: "outgoing",
    status: "pending",
    when: "Vừa gửi",
    messages: [
      {
        mine: true,
        text: "Chào bạn, mình thấy chúng ta có vài thói quen khá hợp. Mình muốn trao đổi thêm về việc ở ghép nhé!",
      },
    ],
  });
  state.planUsed++;
  activity("Bạn đã gửi lời mời kết nối cho " + p.name + ".");
  state.page = "inbox";
  save();
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
  toast("Đã tạo lời mời mô phỏng. Bạn có thể giả lập phản hồi tại đây.");
}
function handleAction(el: HTMLElement, e: MouseEvent) {
  const a = el.dataset.action,
    id = el.dataset.id;
  if (a === "close-modal") {
    setModal(null);
    return;
  }
  if (a === "modal-scrim" && el === e.target) {
    setModal(null);
    return;
  }
  if (a === "mobile-menu") {
    mobileMenu = !mobileMenu;
    render();
    return;
  }
  if (a === "detail") {
    setModal({ type: "detail", id });
    return;
  }
  if (a === "invite") {
    setModal(null);
    invite(id);
    return;
  }
  if (a === "reset-filter") {
    state.discovery = {
      area: state.user.area,
      maxBudget: 3500,
      sort: "score",
      tab: "eligible",
      term: "",
    };
    save();
    render();
    return;
  }
  if (a === "respond") {
    let r = state.requests.find((r) => r.id === id);
    if (!r) return;
    r.status = el.dataset.value;
    activity(
      (r.status === "accepted"
        ? "Bạn đã đồng ý kết nối với "
        : "Bạn đã từ chối lời mời từ ") + byId(r.personId).name,
    );
    save();
    render();
    toast(
      r.status === "accepted"
        ? "Đã chấp nhận. Bạn có thể thử nhắn tin mẫu."
        : "Đã từ chối lời mời.",
    );
    return;
  }
  if (a === "simulate-accept") {
    let r = state.requests.find((r) => r.id === id);
    if (!r) return;
    r.status = "accepted";
    r.messages.push({
      mine: false,
      text: "Chào bạn! Mình cũng muốn trao đổi để tìm hiểu thêm về lịch sinh hoạt và ngân sách nhé.",
    });
    activity("Đã mô phỏng " + byId(r.personId).name + " đồng ý kết nối.");
    save();
    render();
    toast("Đối phương đã chấp nhận (mô phỏng).");
    return;
  }
  if (a === "simulate-expired") {
    const r = state.requests.find((x) => x.id === id);
    if (!r || r.status !== "pending" || r.direction !== "outgoing") return;
    r.status = "expired";
    state.planUsed = Math.max(0, state.planUsed - 1);
    activity("Đã hoàn lượt vì lời mời không phản hồi sau 48 giờ (mô phỏng).");
    save();
    render();
    toast("Đã hoàn một lượt kết nối do không phản hồi.");
    return;
  }
  if (a === "simulate-failed") {
    const r = state.requests.find((x) => x.id === id);
    if (!r || r.status !== "accepted") return;
    r.status = "failed";
    activity(
      "Kết nối với " +
        byId(r.personId).name +
        " không thành; bạn có thể tiếp tục tìm người khác.",
    );
    save();
    render();
    toast(
      "Đã ghi nhận kết nối không thành. Bạn vẫn có thể tìm tiếp trong số lượt còn lại.",
    );
    return;
  }
  if (a === "chat") {
    setModal({ type: "chat", id });
    return;
  }
  if (a === "simulate-reply") {
    let r = state.requests.find((r) => r.id === id);
    if (!r) return;
    r.messages.push({
      mine: false,
      text: "Mình ưu tiên không gian gọn gàng và chia chi phí minh bạch. Mình có thể gặp ở nơi công cộng để trao đổi thêm nhé.",
    });
    save();
    renderModal();
    return;
  }
  if (a === "confirm-house") {
    setModal({ type: "confirm", id });
    return;
  }
  if (a === "house-confirm") {
    state.roommate = id;
    state.houseDemo = false;
    if (!state.bills.length)
      state.bills = [
        {
          id: "b1",
          name: "Tiền phòng tháng đầu",
          amount: 3600000,
          payer: "me",
          date: "Mẫu",
        },
        {
          id: "b2",
          name: "Internet",
          amount: 200000,
          payer: "other",
          date: "Mẫu",
        },
      ];
    activity("Đã tạo Góc sống chung với " + byId(id).name + ".");
    state.modal = null;
    pageGo("house");
    toast("Đã kích hoạt Góc sống chung.");
    return;
  }
  if (a === "house-demo") {
    state.houseDemo = true;
    if (!state.bills.length)
      state.bills = [
        {
          id: "b1",
          name: "Tiền phòng tháng này",
          amount: 3600000,
          payer: "me",
          date: "Mẫu",
        },
        {
          id: "b2",
          name: "Điện, nước",
          amount: 460000,
          payer: "other",
          date: "Mẫu",
        },
        {
          id: "b3",
          name: "Internet",
          amount: 200000,
          payer: "me",
          date: "Mẫu",
        },
      ];
    activity("Đã khởi tạo nhà mẫu để thử quản lý chi phí.");
    save();
    render();
    return;
  }
  if (a === "house-end") {
    state.roommate = null;
    state.houseDemo = false;
    state.bills = [];
    activity("Đã quay lại chế độ tìm bạn ở ghép.");
    save();
    render();
    toast("Đã trở lại trạng thái tìm bạn.");
    return;
  }
  if (a === "add-bill") {
    setModal({ type: "bill" });
    return;
  }
  if (a === "delete-bill") {
    state.bills = state.bills.filter((b) => b.id !== id);
    save();
    render();
    return;
  }
  if (a === "add-agreement") {
    setModal({ type: "agreement" });
    return;
  }
  if (a === "copy-ref") {
    let code = "RM-PTIT-2026";
    if (navigator.clipboard?.writeText)
      navigator.clipboard
        .writeText(code)
        .then(() => toast("Đã sao chép mã RM-PTIT-2026."))
        .catch(() => toast("Mã mời: RM-PTIT-2026"));
    else toast("Mã mời: RM-PTIT-2026");
    return;
  }
  if (a === "refer-demo") {
    setModal({ type: "refer" });
    return;
  }
  if (a === "gift-credit") {
    if (state.wallet < 10000) {
      toast("Cần ít nhất 10.000đ Room Credit để chuyển tặng.");
      return;
    }
    setModal({ type: "gift" });
    return;
  }
  if (a === "choose-plan") {
    if (id === "basic") {
      state.plan = "basic";
      state.planUsed = 0;
      activity("Đã kích hoạt lại gói Basic mẫu.");
      save();
      render();
      return;
    }
    setModal({ type: "plan", id });
    return;
  }
  if (a === "activate-plan") {
    if (id !== "advance" && id !== "premium" && id !== "landlord") return;
    const spec = planMeta(id);
    const price = spec.price,
      used = Math.min(state.wallet, price);
    state.wallet -= used;
    state.plan = id;
    state.planUsed = 0;
    activity(
      "Đã mô phỏng nâng cấp lên gói " +
        spec.name +
        " và sử dụng " +
        money(used) +
        " credit.",
    );
    state.modal = null;
    pageGo("plans");
    toast("Đã kích hoạt " + id.toUpperCase() + " trong bản xem trước.");
    return;
  }
  if (a === "reset-profile") {
    state.user = structuredClone(userDefaults);
    state.discovery.area = state.user.area;
    save();
    render();
    toast("Đã khôi phục hồ sơ mẫu.");
    return;
  }
  if (a === "reset-ask") {
    setModal({ type: "reset" });
    return;
  }
  if (a === "reset-confirm") {
    state = initial();
    mobileMenu = false;
    save();
    render();
    toast("Đã đặt lại toàn bộ dữ liệu mẫu.");
    return;
  }
  if (a === "toggle-user") {
    return;
  }
}
document.addEventListener("click", (e) => {
  if (!(e.target instanceof Element)) return;
  const nav = e.target.closest<HTMLElement>("[data-nav]");
  const link = links.find(([page]) => page === nav?.dataset.nav);
  if (link) {
    pageGo(link[0]);
    return;
  }
  const el = e.target.closest<HTMLElement>("[data-action]");
  if (el) {
    handleAction(el, e);
    return;
  }
  const hab = e.target.closest<HTMLElement>("[data-habit]");
  if (hab) {
    const habit = traits.find(({ key }) => key === hab.dataset.habit)?.key;
    if (!habit) return;
    state.user.habit[habit] = Number(hab.dataset.value);
    save();
    render();
    return;
  }
  const wei = e.target.closest<HTMLElement>("[data-weight]");
  if (wei) {
    const habit = traits.find(({ key }) => key === wei.dataset.weight)?.key;
    if (!habit) return;
    state.user.weights[habit] = Number(wei.dataset.value);
    save();
    render();
    return;
  }
  const toggle = e.target.closest<HTMLElement>("[data-toggle-user]");
  if (toggle) {
    const flag = toggle.dataset.toggleUser;
    if (flag !== "noSmoke" && flag !== "noPets" && flag !== "smokes") return;
    state.user[flag] = !state.user[flag];
    save();
    render();
    return;
  }
  const tab = e.target.closest<HTMLElement>("[data-filter-tab]");
  if (tab) {
    state.discovery.tab = tab.dataset.filterTab;
    save();
    render();
    return;
  }
  const inbox = e.target.closest<HTMLElement>("[data-inbox-tab]");
  if (inbox) {
    state.inboxTab = inbox.dataset.inboxTab;
    save();
    render();
    return;
  }
});
document.addEventListener("change", (e) => {
  const target = e.target;
  if (!(
    target instanceof HTMLInputElement || target instanceof HTMLSelectElement
  ))
    return;
  const f = target.dataset.filter;
  if (f === "maxBudget" || f === "area" || f === "sort") {
    if (f === "maxBudget") state.discovery.maxBudget = Number(target.value);
    else state.discovery[f] = target.value;
    save();
    render();
    return;
  }
  const t = traits.find(({ key }) => key === target.dataset.tol)?.key;
  if (t) {
    let r = state.user.tolerance[t],
      edge = Number(target.dataset.edge),
      val = Number(target.value);
    r[edge] = val;
    if (r[0] > r[1]) r[edge ? 0 : 1] = val;
    save();
    render();
    return;
  }
  const a = target.dataset.agreement;
  if (a !== undefined && target instanceof HTMLInputElement) {
    state.agreements[Number(a)].done = target.checked;
    save();
    render();
    return;
  }
});
document.addEventListener("input", (e) => {
  const target = e.target;
  if (target instanceof HTMLInputElement && target.dataset.filter === "term") {
    state.discovery.term = target.value;
    save();
    const start = target.selectionStart;
    render();
    let inp = $<HTMLInputElement>("#term");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(start, start);
    }
  }
});
document.addEventListener("submit", (e) => {
  const form = e.target;
  if (!(form instanceof HTMLFormElement) || !form.id) return;
  e.preventDefault();
  const data = new FormData(form);
  if (form.id === "profile-form") {
    let min = Number(data.get("budgetMin")),
      max = Number(data.get("budgetMax"));
    if (min > max) {
      toast("Ngân sách tối thiểu không được cao hơn ngân sách tối đa.");
      return;
    }
    state.user.name = String(data.get("name")).trim();
    state.user.school = catalogSchool(String(data.get("school") ?? "")) ?? "";
    state.user.hometown = catalogHometown(String(data.get("hometown") ?? "")) ?? "";
    state.user.area = String(data.get("area"));
    state.user.days = Number(data.get("days"));
    state.user.budget = [min, max];
    state.discovery.area = state.user.area;
    activity("Đã cập nhật hồ sơ và tính lại gợi ý.");
    save();
    render();
    toast("Đã lưu hồ sơ và tính lại độ phù hợp.");
    return;
  }
  if (form.id === "bill-form") {
    let amount = Number(data.get("amount"));
    if (!Number.isFinite(amount) || amount < 1000) return;
    state.bills.push({
      id: "bill" + Date.now(),
      name: String(data.get("billName")).trim().slice(0, 60),
      amount,
      payer: String(data.get("payer")),
      date: new Date().toLocaleDateString("vi-VN"),
    });
    activity("Đã thêm một khoản chi vào Góc sống chung.");
    state.modal = null;
    save();
    render();
    toast("Đã thêm hóa đơn và cập nhật chia tiền.");
    return;
  }
  if (form.id === "agreement-form") {
    const s = String(data.get("agreement")).trim();
    if (!s) return;
    state.agreements.push({ text: s, done: false });
    state.modal = null;
    save();
    render();
    return;
  }
  if (form.id === "refer-form") {
    const name = String(data.get("friendName")).trim();
    if (!name) return;
    state.referrals.push({ name, date: "Vừa mô phỏng", credited: 10000 });
    state.wallet += 10000;
    activity(
      "Đã cộng 10.000đ credit thử nghiệm cho lời giới thiệu " + name + ".",
    );
    state.modal = null;
    save();
    render();
    toast("Đã cộng 10.000đ credit mô phỏng.");
    return;
  }
  if (form.id === "gift-form") {
    let amount = Number(data.get("amount")),
      recipient = String(data.get("recipient")).trim();
    if (amount > state.wallet || amount < 10000 || !recipient) {
      toast("Số credit không hợp lệ.");
      return;
    }
    state.wallet -= amount;
    state.gifts.push({ recipient, amount });
    activity(
      "Đã mô phỏng chuyển " + money(amount) + " credit cho " + recipient + ".",
    );
    state.modal = null;
    save();
    render();
    toast("Đã tạo giao dịch chuyển tặng mô phỏng.");
    return;
  }
  if (form.id === "chat-form") {
    const r = state.requests.find((r) => r.id === state.modal?.id),
      text = String(data.get("message")).trim();
    if (!r || !text) return;
    r.messages.push({ mine: true, text: text.slice(0, 240) });
    save();
    renderModal();
    return;
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.modal) setModal(null);
});
render();
