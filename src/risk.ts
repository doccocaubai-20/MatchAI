import type { Database } from "./queries.js";
import { callModel } from "./ai.js";

export type RiskLevel = "none" | "low" | "medium" | "high";

export interface RiskResult {
  level: RiskLevel;
  reasons: string[];
}

export interface ListingRiskEvaluation extends RiskResult {
  source: "rules" | "model" | "ai+rules";
}

export const LEVEL_RANKS: Record<RiskLevel, number> = {
  none: 0,
  low: 1,
  medium: 2,
  high: 3,
};

// 1. Advance deposit or transfer before viewing
const ADVANCE_DEPOSIT_REGEX =
  /(?:chuyển\s*cọc\s*trước|ck\s*cọc\s*trước|ck\s*trước|đặt\s*cọc\s*online|cọc\s*online|chuyển\s*(?:khoản|tiền)?\s*trước\s*để\s*giữ|cọc\s*giữ\s*(?:chỗ|phòng)|chuyển\s*cọc\s*giữ\s*(?:chỗ|phòng))/i;
const DEPOSIT_BEFORE_VIEW_REGEX =
  /(?:chuyển|ck|gửi|đặt)\s*(?:tiền\s*)?(?:cọc|khoản)?\s*(?:trước\s*khi|khi\s*chưa)\s*(?:đến|tới|qua)?\s*(?:xem|gặp)/i;
const HOLD_ROOM_REGEX =
  /(?:cọc|ck|chuyển\s*(?:khoản|tiền)?|phí)\s*(?:để\s*)?giữ\s*(?:chỗ|phòng)/i;
const HOLD_ROOM_BEFORE_VIEW =
  /(?:giữ\s*chỗ|giữ\s*phòng)\s*(?:trước|online)/i;
const NEGATION_DEPOSIT =
  /(?:không\s*cần|chưa\s*cần|chưa\s*phải)\s*(?:chuyển|ck|cọc|đặt\s*cọc)/i;

// 2. Bank account or bank name with money transfer demand
const BANK_NAMES =
  /\b(?:vcb|vietcombank|mbbank|mb\s*bank|techcombank|tcb|vietinbank|bidv|acb|tpbank|vpbank|vib|agribank|sacombank|shb|hdbank|msb|seabank|ocb)\b/i;
const ACCOUNT_NUMBER = /(?:stk|số\s*tài\s*khoản)\s*[:\s]*\d{4,}/i;
const MONEY_TRANSFER_DEMAND =
  /(?:chuyển\s*(?:tiền|khoản|cọc)?|ck|gửi\s*tiền|bắn\s*tiền)/i;

// 3. OTP request
const OTP_REGEX =
  /(?:mã|gửi|nhập|xin|đọc|cung\s*cấp)\s*(?:mã\s*)?(?:otp|xác\s*thực|xác\s*minh)|mã\s*otp/i;

// 4. Shortened links
const SHORT_LINK_REGEX =
  /\b(?:bit\.ly|tinyurl\.com|t\.co|cutt\.ly|shorturl\.at|gg\.gg)\/[a-zA-Z0-9_\-]+/i;

// 5. Artificial urgency / pressure
const URGENCY_REGEX =
  /(?:chỉ\s*còn\s*hôm\s*nay|người\s*khác\s*đang\s*(?:hỏi|xem|cọc|định\s*thuê)|gấp\s*trong\s*ngày|chốt\s*(?:ngay|gấp)\s*kẻo\s*(?:hết|mất)|chậm\s*là\s*hết|nhiều\s*người\s*đang\s*hỏi)/i;

// 6. Immediate off-platform communication (Telegram / Zalo)
const OFF_PLATFORM_REGEX =
  /(?:inbox|nhắn|qua|chuyển\s*sang|add|kết\s*bạn|liên\s*hệ)\s*(?:qua\s*)?(?:telegram|tele|zalo)\s*(?:ngay|luôn|gấp)/i;
const OFF_PLATFORM_HANDLE =
  /(?:telegram|tele|zalo)\s*[:\s]*@?[a-zA-Z0-9_]{3,}.*(?:ngay|luôn|gấp)/i;
const OFF_PLATFORM_QUICK =
  /(?:qua|add|nhắn)\s*(?:zalo|telegram|tele)\s*(?:ngay|luôn)/i;

// 7. Abnormally low price with deposit demand
const LUXURY_CHEAP_REGEX =
  /(?:chung\s*cư|cao\s*cấp|full\s*đồ|đầy\s*đủ\s*tiện\s*nghi).*(?:300k|400k|500k|600k|700k|800k)/i;
const HAS_DEPOSIT_OR_HOLD = /(?:cọc|ck|chuyển|giữ\s*chỗ)/i;

export function riskRules(text: string, price?: number): RiskResult {
  const reasons: string[] = [];
  let maxLevel: RiskLevel = "none";

  function flag(level: RiskLevel, reason: string) {
    if (!reasons.includes(reason)) {
      reasons.push(reason);
    }
    if (LEVEL_RANKS[level] > LEVEL_RANKS[maxLevel]) {
      maxLevel = level;
    }
  }

  const str = text ?? "";

  // 1. Advance deposit or transfer before viewing
  const isNegatedDeposit = NEGATION_DEPOSIT.test(str);
  if (!isNegatedDeposit) {
    if (
      ADVANCE_DEPOSIT_REGEX.test(str) ||
      DEPOSIT_BEFORE_VIEW_REGEX.test(str) ||
      HOLD_ROOM_REGEX.test(str) ||
      HOLD_ROOM_BEFORE_VIEW.test(str)
    ) {
      flag("high", "Có yêu cầu chuyển tiền hoặc đặt cọc trước khi xem phòng");
    }
  }

  // 2. Bank account or bank name with money transfer demand
  const hasAccount = ACCOUNT_NUMBER.test(str);
  const hasBankName = BANK_NAMES.test(str);
  const hasTransferDemand = MONEY_TRANSFER_DEMAND.test(str);
  if (
    (hasAccount && hasTransferDemand) ||
    (hasBankName && hasAccount) ||
    (hasBankName && hasTransferDemand && /\d{4,}/.test(str))
  ) {
    flag("high", "Có thông tin tài khoản ngân hàng kèm yêu cầu chuyển tiền");
  }

  // 3. OTP request
  if (OTP_REGEX.test(str)) {
    flag("high", "Yêu cầu cung cấp mã OTP hoặc thông tin xác thực");
  }

  // 4. Shortened links
  if (SHORT_LINK_REGEX.test(str)) {
    flag("medium", "Chứa liên kết rút gọn tiềm ẩn rủi ro");
  }

  // 5. Artificial urgency / pressure
  if (URGENCY_REGEX.test(str)) {
    flag("medium", "Tạo áp lực thời gian gấp gáp");
  }

  // 6. Immediate off-platform communication (Telegram / Zalo)
  if (
    OFF_PLATFORM_REGEX.test(str) ||
    OFF_PLATFORM_HANDLE.test(str) ||
    OFF_PLATFORM_QUICK.test(str)
  ) {
    flag("medium", "Đề nghị chuyển sang kênh liên lạc ngoài ứng dụng");
  }

  // 7. Abnormally low price with deposit demand
  const isCheapPriceWithDeposit =
    typeof price === "number" &&
    price > 0 &&
    price < 1_000_000 &&
    HAS_DEPOSIT_OR_HOLD.test(str);
  const isLuxuryCheapWithDeposit =
    LUXURY_CHEAP_REGEX.test(str) && HAS_DEPOSIT_OR_HOLD.test(str);
  if (isCheapPriceWithDeposit || isLuxuryCheapWithDeposit) {
    flag("high", "Giá thuê thấp bất thường so với tiện ích kèm yêu cầu đặt cọc");
  }

  return {
    level: maxLevel,
    reasons,
  };
}

export const riskListingSchema = {
  type: "OBJECT",
  properties: {
    level: {
      type: "STRING",
      enum: ["none", "low", "medium", "high"],
    },
    reasons: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
  },
  required: ["level", "reasons"],
};

export const RISK_LISTING_SYSTEM = `Bạn là chuyên gia an toàn thông tin rà soát tin đăng tìm phòng trọ/ở ghép tại Việt Nam.
Nhiệm vụ: Phát hiện các dấu hiệu lừa đảo, rủi ro tài chính hoặc hành vi phi pháp.
Các rủi ro cần cảnh báo:
- Yêu cầu chuyển khoản, đặt cọc giữ chỗ trước khi người thuê được xem phòng trực tiếp
- Cung cấp số tài khoản ngân hàng đòi chuyển tiền trước
- Yêu cầu cung cấp mã OTP, thông tin tài khoản ngân hàng
- Chứa link rút gọn (bit.ly, tinyurl...) hoặc link mờ ám
- Tạo áp lực thời gian gấp gáp (chỉ còn hôm nay, ép chốt ngay kẻo hết)
- Ép chuyển sang kênh liên lạc ngoài ứng dụng (Telegram, Zalo...) ngay lập tức
- Giá thuê rẻ bất thường so với mô tả cao cấp kèm yêu cầu đặt cọc

Thang đánh giá:
- "none": Tin bình thường, không có dấu hiệu rủi ro. Các thỏa thuận tiền cọc thông thường khi ký hợp đồng thuê là hoàn toàn hợp lệ.
- "low": Có chi tiết cần lưu ý nhẹ nhưng chưa đủ dấu hiệu lừa đảo.
- "medium": Có dấu hiệu nghi ngờ cần cảnh báo người thuê thận trọng.
- "high": Dấu hiệu rủi ro cao hoặc lừa đảo tài chính rõ ràng.

Quy định:
- reasons: Mảng các câu tiếng Việt ngắn gọn, trung tính mô tả rủi ro (ví dụ: "Có yêu cầu chuyển tiền trước khi xem phòng"). Không phán xét nhân cách người đăng tin.
- Nếu không có rủi ro, trả về level: "none" và reasons: [].`;

export async function evaluateListingRisk(
  db: Database,
  userId: string,
  title: string,
  description: string,
  price?: number,
): Promise<ListingRiskEvaluation> {
  const fullText = `${title}\n${description}`.trim();
  const rules = riskRules(fullText, price);

  // AI evaluation
  let aiLevel: RiskLevel = "none";
  let aiReasons: string[] = [];
  let aiSuccess = false;

  try {
    const raw = await callModel<{ level: string; reasons: string[] }>(
      db,
      userId,
      {
        task: "risk-listing",
        system: RISK_LISTING_SYSTEM,
        payload: { title, description },
        schema: riskListingSchema,
        maxOutputTokens: 300,
        validate: (parsed: any) => {
          if (
            parsed &&
            typeof parsed === "object" &&
            ["none", "low", "medium", "high"].includes(parsed.level) &&
            Array.isArray(parsed.reasons)
          ) {
            return parsed;
          }
          return null;
        },
      },
    );
    if (raw?.data) {
      aiLevel = raw.data.level as RiskLevel;
      aiReasons = raw.data.reasons
        .filter((r: unknown) => typeof r === "string" && (r as string).trim().length > 0)
        .map((r: string) => (r as string).trim());
      aiSuccess = true;
    }
  } catch {
    // Fall back to rules on any error
  }

  if (!aiSuccess) {
    return {
      level: rules.level,
      reasons: rules.reasons,
      source: "rules",
    };
  }

  // Combine levels taking the higher level
  const rulesRank = LEVEL_RANKS[rules.level];
  const aiRank = LEVEL_RANKS[aiLevel];
  const maxRank = Math.max(rulesRank, aiRank);
  const finalLevel =
    (Object.keys(LEVEL_RANKS) as RiskLevel[]).find(
      (lvl) => LEVEL_RANKS[lvl] === maxRank,
    ) ?? "none";

  const allReasons = Array.from(new Set([...rules.reasons, ...aiReasons]));

  let source: "rules" | "model" | "ai+rules" = "rules";
  if (rulesRank > 0 && aiRank > 0) {
    source = "ai+rules";
  } else if (aiRank > rulesRank) {
    source = "model";
  } else {
    source = "rules";
  }

  return {
    level: finalLevel,
    reasons: allReasons,
    source,
  };
}
