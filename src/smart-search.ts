import { callModel, scrubPII } from "./ai.js";
import { stripVietnameseDiacritics } from "./assistant-knowledge.js";
import { evaluate, type LifestyleMatch, type Profile } from "./matching.js";
import type { Database } from "./queries.js";
import type { PassCategory, RoomListingType } from "../browser/api-types.js";

export type SmartSearchScope = "discover" | "listings" | "pass";

export interface SmartSearchFilters {
  area?: string;
  max_budget?: number; // in thousands (for discover)
  max_price?: number; // in full VND (for listings/pass)
  listing_type?: RoomListingType | "";
  category?: PassCategory | "";
  free_only?: boolean;
  verified?: boolean;
  q?: string;
}

export interface SmartSearchResult {
  filters: SmartSearchFilters;
  chips: string[];
  summary: string;
}

const AREA_ALIASES: Array<{ area: string; pattern: RegExp }> = [
  { area: "Hà Đông", pattern: /\b(ha dong|mo lao|van quan|kien truc|buu chinh|ptit|an ninh|yen nghia|to huu|van phu)\b/ },
  { area: "Thanh Xuân", pattern: /\b(thanh xuan|trieu khuc|nguyen trai|khuat duy tien|nhan chinh|tu nhien|xa hoi nhan van|khxhnv)\b/ },
  { area: "Cầu Giấy", pattern: /\b(cau giay|xuan thuy|dich vong|mai dich|quoc gia|su pham|bao chi|thuong mai|ngoai ngu|trung hoa|tran duy hung)\b/ },
];

function extractMoneyVnd(norm: string): number | undefined {
  // Match "2tr5", "2.5tr", "2,5 trieu", "3 trieu", "500k", "2500k"
  const compact = norm.match(/\b(\d{1,2})\s*(?:tr|trieu)\s*(\d)\b/);
  if (compact) {
    return Number(compact[1]) * 1_000_000 + Number(compact[2]) * 100_000;
  }
  const decTr = norm.match(/\b(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:tr|trieu)\b/);
  if (decTr) {
    return Math.round(parseFloat(decTr[1].replace(",", ".")) * 1_000_000);
  }
  const kVal = norm.match(/\b(\d{2,5})\s*k\b/);
  if (kVal) {
    return Number(kVal[1]) * 1000;
  }
  return undefined;
}

export function parseSmartQueryByRules(
  scope: SmartSearchScope,
  rawQuery: string,
): SmartSearchResult {
  const clean = scrubPII(rawQuery).text.trim();
  const norm = stripVietnameseDiacritics(clean);
  const filters: SmartSearchFilters = {};
  const chips: string[] = [];

  const matchedArea = AREA_ALIASES.find((a) => a.pattern.test(norm));
  if (matchedArea) {
    filters.area = matchedArea.area;
    chips.push(matchedArea.area);
  }

  const amountVnd = extractMoneyVnd(norm);
  if (amountVnd && amountVnd >= 50_000 && amountVnd <= 30_000_000) {
    if (scope === "discover") {
      const k = Math.max(300, Math.min(30000, Math.round(amountVnd / 1000)));
      filters.max_budget = k;
      chips.push(`≤ ${(k / 1000).toFixed(k % 1000 === 0 ? 0 : 1)}tr/tháng`);
    } else {
      filters.max_price = amountVnd;
      chips.push(
        amountVnd >= 1_000_000
          ? `≤ ${(amountVnd / 1_000_000).toFixed(amountVnd % 1_000_000 === 0 ? 0 : 1)}tr`
          : `≤ ${Math.round(amountVnd / 1000)}k`,
      );
    }
  }

  if (scope === "discover") {
    if (/\b(xac minh|the sinh vien|uy tin)\b/.test(norm)) {
      filters.verified = true;
      chips.push("Đã xác minh");
    }
    // Extract meaningful keyword cue for text search if specific school/habit mentioned
    const schoolHint = clean.match(
      /(?:kiến trúc|bưu chính|ptit|bách khoa|kinh tế|quốc gia|sư phạm|thương mại|báo chí|tự nhiên|ngoại thương|công nghiệp|thủy lợi)/i,
    );
    if (schoolHint) {
      filters.q = schoolHint[0];
      chips.push(schoolHint[0]);
    }
  } else if (scope === "listings") {
    if (/\b(sang nhuong|nhuong phong|tim nguoi thay|chuyen nhuong)\b/.test(norm)) {
      filters.listing_type = "sublease";
      chips.push("Sang nhượng");
    } else if (/\b(nguyen phong|nguyen can|studio|phong rieng|thue rieng)\b/.test(norm)) {
      filters.listing_type = "full-room";
      chips.push("Thuê nguyên phòng");
    } else if (/\b(o ghep|tim ban ghep|ghep phong)\b/.test(norm)) {
      filters.listing_type = "roommate";
      chips.push("Tìm bạn ở ghép");
    }
    const kw = clean.match(
      /(?:mỗ lao|văn quán|triều khúc|xuân thủy|hồ đắc di|nguyễn trãi|kiến trúc|bưu chính|ptit|điều hòa|ban công|thang máy|chung cư mini)/i,
    );
    if (kw) {
      filters.q = kw[0];
      if (!chips.some((c) => c.toLowerCase() === kw[0].toLowerCase())) chips.push(kw[0]);
    } else if (matchedArea) {
      filters.q = matchedArea.area;
    }
  } else if (scope === "pass") {
    if (/\b(tang|mien phi|0d|0 dong|free)\b/.test(norm)) {
      filters.free_only = true;
      chips.push("Đồ tặng 0đ");
    }
    if (/\b(tu lanh|quat|may giat|dieu hoa|am sieu toc|may say)\b/.test(norm)) {
      filters.category = "appliance";
      chips.push("Đồ điện gia dụng");
    } else if (/\b(ban hoc|ghe|den ban|man hinh|gia sach|ke sach)\b/.test(norm)) {
      filters.category = "study";
      chips.push("Góc học tập");
    } else if (/\b(noi|bep|chao|bat|chen|gia up bat|noi com)\b/.test(norm)) {
      filters.category = "kitchen";
      chips.push("Đồ bếp");
    } else if (/\b(giuong|tu quan ao|dem|ke giay|gia phoi|tu vai|ban tra)\b/.test(norm)) {
      filters.category = "furniture";
      chips.push("Nội thất");
    } else if (/\b(guong|tham|den ngu|rem|decor|tranh)\b/.test(norm)) {
      filters.category = "decor";
      chips.push("Trang trí");
    }
    const itemKw = clean.match(
      /(?:tủ lạnh|bàn học|ghế|quạt|bếp từ|nồi cơm|giá phơi|kệ|đệm|gương|đèn|màn hình|tủ vải)/i,
    );
    if (itemKw) {
      filters.q = itemKw[0];
      chips.push(itemKw[0]);
    } else if (matchedArea) {
      filters.q = matchedArea.area;
    }
  }

  // Fallback raw keyword if no structured chip extracted
  if (!chips.length && clean.length >= 2) {
    filters.q = clean.slice(0, 60);
    chips.push(filters.q);
  }

  return {
    filters,
    chips,
    summary: chips.length
      ? `Đang lọc theo: ${chips.join(" · ")}`
      : "Hiển thị tất cả kết quả phù hợp.",
  };
}

export async function parseSmartQuery(
  db: Database,
  userId: string | null,
  scope: SmartSearchScope,
  rawQuery: string,
): Promise<SmartSearchResult> {
  const ruleRes = parseSmartQueryByRules(scope, rawQuery);
  // Only invoke Gemini if query is rich/long and rule parser only fell back to raw q
  const clean = scrubPII(rawQuery).text.trim();
  const needsModel =
    Boolean(userId) &&
    clean.length >= 16 &&
    ruleRes.chips.length <= 1 &&
    Object.keys(ruleRes.filters).length <= 1;

  if (!needsModel || !userId) return ruleRes;

  const ai = await callModel<SmartSearchFilters>(db, userId, {
    task: "smart-search",
    system: `Chuyển câu tìm kiếm tiếng Việt tự nhiên thành bộ lọc JSON cho trang "${scope}".
Chỉ điền trường có căn cứ rõ ràng từ câu người dùng:
- area: "Hà Đông" | "Thanh Xuân" | "Cầu Giấy" (nếu có)
- max_budget: số nguyên nghìn đồng (300..30000, chỉ cho discover)
- max_price: số nguyên đồng (50000..30000000, cho listings/pass)
- listing_type: "roommate" | "full-room" | "sublease" (chỉ cho listings)
- category: "furniture" | "appliance" | "kitchen" | "study" | "decor" | "other" (chỉ cho pass)
- free_only: boolean (chỉ cho pass)
- verified: boolean (chỉ cho discover)
- q: từ khóa ngắn <= 40 ký tự (chỉ khi cần)`,
    payload: { scope, query: clean.slice(0, 200) },
    schema: {
      type: "OBJECT",
      properties: {
        area: { type: "STRING" },
        max_budget: { type: "INTEGER" },
        max_price: { type: "INTEGER" },
        listing_type: { type: "STRING" },
        category: { type: "STRING" },
        free_only: { type: "BOOLEAN" },
        verified: { type: "BOOLEAN" },
        q: { type: "STRING" },
      },
    },
    maxOutputTokens: 240,
    validate(val) {
      if (!val || typeof val !== "object") return null;
      const o = val as Record<string, unknown>;
      const out: SmartSearchFilters = {};
      if (
        typeof o.area === "string" &&
        ["Hà Đông", "Thanh Xuân", "Cầu Giấy"].includes(o.area)
      ) {
        out.area = o.area;
      }
      if (
        scope === "discover" &&
        typeof o.max_budget === "number" &&
        o.max_budget >= 300 &&
        o.max_budget <= 30000
      ) {
        out.max_budget = Math.round(o.max_budget);
      }
      if (
        scope !== "discover" &&
        typeof o.max_price === "number" &&
        o.max_price >= 50_000 &&
        o.max_price <= 30_000_000
      ) {
        out.max_price = Math.round(o.max_price);
      }
      if (
        scope === "listings" &&
        (o.listing_type === "roommate" ||
          o.listing_type === "full-room" ||
          o.listing_type === "sublease")
      ) {
        out.listing_type = o.listing_type;
      }
      if (
        scope === "pass" &&
        typeof o.category === "string" &&
        ["furniture", "appliance", "kitchen", "study", "decor", "other"].includes(o.category)
      ) {
        out.category = o.category as PassCategory;
      }
      if (scope === "pass" && o.free_only === true) out.free_only = true;
      if (scope === "discover" && o.verified === true) out.verified = true;
      if (typeof o.q === "string" && o.q.trim().length >= 2) {
        out.q = o.q.trim().slice(0, 40);
      }
      return Object.keys(out).length ? out : null;
    },
  });

  if (!ai) return ruleRes;

  const chips: string[] = [];
  const f = ai.data;
  if (f.area) chips.push(f.area);
  if (f.max_budget) chips.push(`≤ ${(f.max_budget / 1000).toFixed(1)}tr/tháng`);
  if (f.max_price) chips.push(`≤ ${Math.round(f.max_price / 1000)}k`);
  if (f.free_only) chips.push("Đồ tặng 0đ");
  if (f.verified) chips.push("Đã xác minh");
  if (f.q) chips.push(f.q);

  return {
    filters: f,
    chips,
    summary: chips.length
      ? `Đang lọc theo: ${chips.join(" · ")}`
      : ruleRes.summary,
  };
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

const KNOWN_AREAS = ["Hà Đông", "Thanh Xuân", "Cầu Giấy"] as const;

export function computeDiscoverWhatIf(
  me: Profile,
  candidates: Array<{ profile: Profile; lifestyle?: LifestyleMatch | null }>,
  currentEligibleCount: number,
): DiscoverWhatIfOption[] {
  const options: DiscoverWhatIfOption[] = [];

  const countEligible = (tweaked: Profile) => {
    let n = 0;
    for (const c of candidates) {
      if (evaluate(tweaked, c.profile, c.lifestyle).eligible) n++;
    }
    return n;
  };

  // 1. Expand budget_max by +300k
  if (me.budget_max <= 29700) {
    const plusBudget: Profile = { ...me, budget_max: me.budget_max + 300 };
    const delta = countEligible(plusBudget) - currentEligibleCount;
    if (delta > 0) {
      options.push({
        id: "budget_plus_300",
        label: `Nới ngân sách thêm 300k/tháng`,
        added_count: delta,
        action: { type: "profile_nudge", max_budget: me.budget_max + 300, field: "budget_max" },
      });
    }
  }

  // 2. Relax sleep tolerance by ±1
  const [sLo, sHi] = me.tolerances.sleep;
  if (sLo > 1 || sHi < 5) {
    const tweaked: Profile = {
      ...me,
      tolerances: {
        ...me.tolerances,
        sleep: [Math.max(1, sLo - 1), Math.min(5, sHi + 1)],
      },
    };
    const delta = countEligible(tweaked) - currentEligibleCount;
    if (delta > 0) {
      options.push({
        id: "relax_sleep",
        label: "Linh hoạt giờ ngủ thêm 1 nấc",
        added_count: delta,
        action: { type: "profile_nudge", field: "tolerances.sleep" },
      });
    }
  }

  // 3. Relax clean tolerance by ±1
  const [cLo, cHi] = me.tolerances.clean;
  if (cLo > 1 || cHi < 5) {
    const tweaked: Profile = {
      ...me,
      tolerances: {
        ...me.tolerances,
        clean: [Math.max(1, cLo - 1), Math.min(5, cHi + 1)],
      },
    };
    const delta = countEligible(tweaked) - currentEligibleCount;
    if (delta > 0) {
      options.push({
        id: "relax_clean",
        label: "Linh hoạt mức gọn gàng thêm 1 nấc",
        added_count: delta,
        action: { type: "profile_nudge", field: "tolerances.clean" },
      });
    }
  }

  // 4. Check neighboring areas
  for (const area of KNOWN_AREAS) {
    if (area === me.area) continue;
    const tweaked: Profile = { ...me, area };
    const countInArea = countEligible(tweaked);
    if (countInArea > 0) {
      options.push({
        id: `area_${stripVietnameseDiacritics(area).replace(/\s+/g, "_")}`,
        label: `Xem thêm ở khu vực ${area}`,
        added_count: countInArea,
        action: { type: "filter", area },
      });
    }
  }

  return options.sort((a, b) => b.added_count - a.added_count).slice(0, 4);
}
