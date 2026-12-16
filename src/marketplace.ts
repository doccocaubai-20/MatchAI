import { callModel, scrubPII } from "./ai.js";
import type { Database } from "./queries.js";
import { riskRules, type RiskResult } from "./risk.js";
import type {
  PassCategory,
  PassCondition,
  PassStatus,
  RoomListingSpecs,
  RoomListingType,
} from "../browser/api-types.js";

export const ROOM_LISTING_TYPES: readonly RoomListingType[] = [
  "roommate",
  "full-room",
  "sublease",
] as const;

export const ROOM_STYLES = [
  "Phòng trọ khép kín",
  "Chung cư mini",
  "Căn hộ chung cư",
  "Nhà nguyên căn",
  "KTX / Sleepbox",
] as const;

export const ROOM_AMENITIES = [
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

export const ROOM_RULES = [
  "Giờ giấc tự do",
  "Không chung chủ",
  "Nấu ăn tự do",
  "Được nuôi thú cưng",
  "Hạn chế khách qua đêm",
] as const;

export const PASS_CATEGORIES: readonly PassCategory[] = [
  "furniture",
  "appliance",
  "kitchen",
  "study",
  "decor",
  "other",
] as const;

export const PASS_CONDITIONS: readonly PassCondition[] = [
  "like-new",
  "good",
  "used",
  "free",
] as const;

export const PASS_STATUSES: readonly PassStatus[] = [
  "available",
  "reserved",
  "sold",
] as const;

export interface RoomListingSpecsRow {
  listing_id: string;
  listing_type: RoomListingType;
  deposit: number | null;
  electric_price: string;
  water_price: string;
  service_fee: number | null;
  area_m2: number | null;
  room_style: string;
  private_bathroom: number | null;
  amenities: string;
  house_rules: string;
  updated: number;
}

function safeStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

export function hydrateRoomSpecs(row?: RoomListingSpecsRow | null): RoomListingSpecs | undefined {
  if (!row) return undefined;
  return {
    listing_type: ROOM_LISTING_TYPES.includes(row.listing_type) ? row.listing_type : "roommate",
    deposit: row.deposit ?? null,
    electric_price: row.electric_price || "",
    water_price: row.water_price || "",
    service_fee: row.service_fee ?? null,
    area_m2: row.area_m2 ?? null,
    room_style: row.room_style || "",
    private_bathroom: row.private_bathroom === null ? null : Boolean(row.private_bathroom),
    amenities: safeStringArray(row.amenities),
    house_rules: safeStringArray(row.house_rules),
  };
}

export function computeListingMeta(
  price: number,
  specs?: RoomListingSpecs | null,
): {
  estimated_monthly_total: number;
  missing_to_ask: string[];
} {
  const serviceFee = specs?.service_fee && specs.service_fee > 0 ? specs.service_fee : 0;
  const estimated_monthly_total = price + serviceFee;
  const missing: string[] = [];

  if (!specs || specs.deposit === null || specs.deposit === undefined) {
    missing.push("Tiền cọc và điều kiện hoàn cọc");
  }
  if (!specs?.electric_price?.trim()) {
    missing.push("Giá điện mỗi số");
  }
  if (!specs?.water_price?.trim()) {
    missing.push("Cách tính tiền nước");
  }
  if (!specs || specs.private_bathroom === null || specs.private_bathroom === undefined) {
    missing.push("Nhà vệ sinh riêng hay chung");
  }
  if (!specs?.house_rules?.length) {
    missing.push("Giờ đóng cổng và quy định khách");
  }

  return { estimated_monthly_total, missing_to_ask: missing };
}

export function evaluatePassRisk(title: string, description: string, pickupNote = ""): RiskResult {
  const combined = `${title}\n${description}\n${pickupNote}`.trim();
  // Pass undefined for price so normal low-priced student items (50k-500k) don't trip room-rent heuristics
  return riskRules(combined, undefined);
}

const DEFAULT_BASE_PRICE: Record<PassCategory, [number, number]> = {
  furniture: [600_000, 1_500_000],
  appliance: [900_000, 2_400_000],
  kitchen: [300_000, 800_000],
  study: [350_000, 1_200_000],
  decor: [250_000, 700_000],
  other: [200_000, 600_000],
};

const CONDITION_RATIO: Record<PassCondition, [number, number]> = {
  "like-new": [0.62, 0.78],
  good: [0.42, 0.58],
  used: [0.22, 0.38],
  free: [0, 0],
};

const CONDITION_TEXT: Record<PassCondition, string> = {
  "like-new": "còn rất mới, dùng giữ gìn",
  good: "còn tốt, hoạt động ổn định",
  used: "đã dùng một thời gian nhưng vẫn dùng bình thường",
  free: "tặng lại miễn phí cho bạn nào cần",
};

function round10k(n: number) {
  return Math.max(0, Math.round(n / 10_000) * 10_000);
}

export async function suggestPassHelper(
  db: Database,
  userId: string,
  input: {
    title: string;
    category: PassCategory;
    condition: PassCondition;
    original_price?: number | null;
    months_used?: number | null;
    area?: string;
    consent?: boolean;
  },
): Promise<{
  suggested_min: number;
  suggested_max: number;
  description: string;
  tip: string;
  source: "model" | "rules";
}> {
  const { title, category, condition, original_price, months_used, area, consent } = input;
  let suggested_min = 0;
  let suggested_max = 0;

  if (condition !== "free") {
    const [rMin, rMax] = CONDITION_RATIO[condition];
    const ageFactor =
      typeof months_used === "number" && months_used > 12
        ? Math.max(0.75, 1 - (months_used - 12) * 0.015)
        : 1;
    if (typeof original_price === "number" && original_price >= 50_000) {
      suggested_min = round10k(original_price * rMin * ageFactor);
      suggested_max = round10k(original_price * rMax * ageFactor);
    } else {
      const [baseLo, baseHi] = DEFAULT_BASE_PRICE[category];
      suggested_min = round10k(baseLo * rMin * ageFactor);
      suggested_max = round10k(baseHi * rMax * ageFactor);
    }
    if (suggested_max < suggested_min) suggested_max = suggested_min;
  }

  const usedText =
    typeof months_used === "number" && months_used > 0
      ? `Mình đã dùng khoảng ${months_used} tháng`
      : "Đồ mình đang dùng ổn";
  const areaText = area?.trim() ? ` khu vực ${area.trim()}` : "";
  const ruleDescription =
    condition === "free"
      ? `Mình chuyển phòng nên muốn tặng lại ${title.trim()} (${CONDITION_TEXT[condition]}). Bạn nào qua lấy trực tiếp${areaText} thì nhắn mình hẹn giờ nhé.`
      : `Mình cần pass lại ${title.trim()}, tình trạng ${CONDITION_TEXT[condition]}. ${usedText}, hiện không còn nhu cầu nên để lại giá mềm cho bạn nào cần. Ưu tiên qua xem và lấy trực tiếp${areaText}, có thể thương lượng nhẹ nếu lấy sớm.`;

  const tip =
    condition === "free"
      ? "Ghi rõ khung giờ bạn ở nhà để người nhận chủ động qua lấy, tránh hẹn rồi lỡ."
      : "Đồ sinh viên dưới 500k thường bay nhanh trong 2–3 ngày nếu ghi rõ kích thước và tình trạng thật, không đòi cọc trước.";

  if (consent) {
    const safeTitle = scrubPII(title).text.slice(0, 100);
    const safeArea = scrubPII(area ?? "").text.slice(0, 60);
    const ai = await callModel<{ description: string }>(db, userId, {
      task: "pass-helper",
      system:
        "Viết 2-3 câu mô tả ngắn, tự nhiên như sinh viên Hà Nội đăng pass đồ chuyển trọ. Không màu mè, không emoji, không bịa thông số kỹ thuật hay thương hiệu không có trong đầu vào, không chèn số điện thoại hay yêu cầu đặt cọc.",
      payload: {
        ten_mon: safeTitle,
        tinh_trang: CONDITION_TEXT[condition],
        so_thang_da_dung: months_used ?? null,
        khu_vuc: safeArea || null,
        mien_phi: condition === "free",
      },
      schema: {
        type: "OBJECT",
        required: ["description"],
        properties: { description: { type: "STRING" } },
      },
      maxOutputTokens: 260,
      validate(val) {
        if (!val || typeof val !== "object" || !("description" in val)) return null;
        const text = typeof val.description === "string" ? val.description.trim() : "";
        if (text.length < 15 || text.length > 600) return null;
        if (scrubPII(text).removed.length > 0) return null;
        return { description: text };
      },
    });
    if (ai) {
      return {
        suggested_min,
        suggested_max,
        description: ai.data.description,
        tip,
        source: "model",
      };
    }
  }

  return {
    suggested_min,
    suggested_max,
    description: ruleDescription,
    tip,
    source: "rules",
  };
}
