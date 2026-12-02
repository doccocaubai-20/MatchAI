import { HABITS } from "./matching.js";
import { callModel, scrubPII } from "./ai.js";
import type { Database } from "./queries.js";

export type Habit = (typeof HABITS)[number];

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

export interface ExtractedProfileResult {
  draft: ExtractedProfileDraft;
  evidence: Record<string, string>;
  removed: string[];
  source: "model" | "rules";
}

export const extractProfileSchema = {
  type: "object",
  properties: {
    area: {
      type: "string",
      enum: ["Hà Đông", "Thanh Xuân", "Cầu Giấy"],
      nullable: true,
    },
    budget_min: { type: "integer", nullable: true },
    budget_max: { type: "integer", nullable: true },
    move_days: { type: "integer", nullable: true },
    smoking: { type: "boolean", nullable: true },
    no_smoking: { type: "boolean", nullable: true },
    pets: { type: "boolean", nullable: true },
    no_pets: { type: "boolean", nullable: true },
    habits: {
      type: "object",
      nullable: true,
      properties: {
        sleep: { type: "integer", nullable: true },
        clean: { type: "integer", nullable: true },
        guests: { type: "integer", nullable: true },
        pets: { type: "integer", nullable: true },
      },
    },
    tolerances: {
      type: "object",
      nullable: true,
      properties: {
        sleep: {
          type: "array",
          nullable: true,
          items: { type: "integer" },
        },
        clean: {
          type: "array",
          nullable: true,
          items: { type: "integer" },
        },
        guests: {
          type: "array",
          nullable: true,
          items: { type: "integer" },
        },
        pets: {
          type: "array",
          nullable: true,
          items: { type: "integer" },
        },
      },
    },
    evidence: {
      type: "object",
      nullable: true,
      properties: {
        area: { type: "string", nullable: true },
        budget_min: { type: "string", nullable: true },
        budget_max: { type: "string", nullable: true },
        move_days: { type: "string", nullable: true },
        smoking: { type: "string", nullable: true },
        no_smoking: { type: "string", nullable: true },
        pets: { type: "string", nullable: true },
        no_pets: { type: "string", nullable: true },
        "habits.sleep": { type: "string", nullable: true },
        "habits.clean": { type: "string", nullable: true },
        "habits.guests": { type: "string", nullable: true },
        "habits.pets": { type: "string", nullable: true },
        "tolerances.sleep": { type: "string", nullable: true },
        "tolerances.clean": { type: "string", nullable: true },
        "tolerances.guests": { type: "string", nullable: true },
        "tolerances.pets": { type: "string", nullable: true },
      },
    },
  },
};

export const EXTRACT_SYSTEM_PROMPT = `Bạn là trợ lý trích xuất hồ sơ tìm bạn ở ghép từ văn bản tự do do người dùng cung cấp.
Nhiệm vụ của bạn là đọc kỹ đoạn văn bản và trích xuất các trường thông tin vào đúng cấu trúc JSON đã định sẵn.

CÁC NGUYÊN TẮC BẢO MẬT & ĐẠO ĐỨC BẮT BUỘC:
1. CẤM TUYỆT ĐỐI suy đoán giới tính, tuổi, nhân cách, độ an toàn, tôn giáo, dân tộc, xu hướng tính dục của bất kỳ ai.
2. KHÔNG CÓ BẰNG CHỨNG THÌ TRẢ NULL: Mọi trường đều có thể là null. Trường nào không được người dùng nêu rõ trong văn bản thì BẮT BUỘC trả về giá trị null. Tuyệt đối không tự bịa đặt hay đoán mò.
3. BẰNG CHỨNG (evidence): Với mỗi trường có giá trị trích xuất khác null, bạn phải trích nguyên văn một đoạn ngắn (không quá 80 ký tự) từ văn bản làm bằng chứng vào object evidence. CHỈ dùng đúng tên khóa dạng 'habits.sleep', 'habits.clean', 'habits.guests', 'habits.pets', 'tolerances.sleep'... (KHÔNG dùng 'sleep', 'clean', 'guests').

QUY TẮC QUY ĐỔI GIÁ TRỊ:
- Khu vực ("area"): Chỉ chấp nhận 1 trong 3 giá trị: "Hà Đông", "Thanh Xuân", "Cầu Giấy" (nếu không thuộc 3 quận này thì trả null).
  + "Hà Đông": Hà Đông, Mỗ Lao, Văn Quán, Học viện Bưu chính, PTIT, Bưu chính viễn thông...
  + "Thanh Xuân": Thanh Xuân, Nguyễn Trãi, Nhân Chính, KHTN, Nhân Văn, USSH, HUS...
  + "Cầu Giấy": Cầu Giấy, Xuân Thủy, Dịch Vọng, Nghĩa Tân, ĐHQG, VNU, Sư phạm, HNUE...
- Ngân sách ("budget_min", "budget_max"): Đơn vị nghìn đồng (300 đến 30000).
  + "2tr", "2 triệu" = 2000
  + "1tr5", "1.5 triệu" = 1500
  + "500k" = 500
  + "1.5 - 2tr", "1tr5 - 2tr" => budget_min: 1500, budget_max: 2000
  + "dưới 3 triệu", "tối đa 3tr" => budget_min: null, budget_max: 3000
  + "từ 2 triệu", "trên 2tr" => budget_min: 2000, budget_max: null
  + Giá phòng chia người: Nếu có "chia đôi", "chia 2", "2 người ở", "ở 2 người" đi kèm giá phòng thì chia giá cho 2 (ví dụ: "phòng 3tr5 chia đôi" => budget 1750; "phòng 4 triệu ở 2 người" => budget 2000). Nếu có "chia 3", "3 người ở" thì chia 3. Nếu đã ghi rõ "/người" hoặc "mỗi người" thì giữ nguyên giá.
- Thời điểm chuyển vào ("move_days"): Số ngày nữa có thể chuyển vào (0 đến 365).
  + "ở ngay", "chuyển vào ngay", "vào ở luôn" = 0
  + "sau 1 tuần" = 7
  + "sau 2 tuần" = 14
  + "sau 1 tháng" = 30
- Hút thuốc (boolean hoặc null):
  + "không hút thuốc" => no_smoking: true, smoking: false
  + "có hút thuốc" => smoking: true, no_smoking: false
- Thú cưng:
  + "không nuôi thú cưng", "mình không nuôi pet" => pets: false, KHÔNG đặt no_pets (để null), KHÔNG đặt habits.pets (để null).
  + "không muốn ở với người nuôi thú cưng", "dị ứng lông chó mèo", "không chơi pet", "không nhận pet" => no_pets: true, tolerances.pets: [1, 2].
  + "có nuôi mèo/chó" => pets: true, habits.pets: 5.
- Thói quen sinh hoạt ("habits"): Thang 1-5 (nguyên hoặc null):
  + "sleep": 1 = ngủ trước 22h, 2 = ngủ 22h-23h, 3 = ngủ 23h-0h, 4 = thức khuya (0h-1h), 5 = sau 1h sáng / cú đêm.
  + "clean": 1 = bừa bộn / lâu mới dọn, 2 = vài ngày dọn 1 lần, 3 = dọn hôm sau, 4 = sạch sẽ / gọn gàng / ngăn nắp / dọn trong ngày, 5 = rất ngăn nắp / dọn ngay sau khi dùng / kỹ tính.
  + "guests": 1 = gần như không có khách, 2 = hiếm khi đón bạn, 3 = thỉnh thoảng có bạn đến, 4 = hay rủ bạn về phòng chơi, 5 = khách thường xuyên / thích tụ tập.
  + "pets": 1 = không chịu được thú cưng, 2 = không thích, 3 = bình thường, 4 = thích thú cưng, 5 = rất thích / đang nuôi thú cưng.
- Khoảng chấp nhận ("tolerances"): [lo, hi] với 1 <= lo <= hi <= 5 cho người ở cùng nếu người dùng có yêu cầu cụ thể (ví dụ "tìm bạn ngủ sớm" => [1, 2], "tìm bạn sạch sẽ" => [3, 5], "không dẫn bạn về" => [1, 2]). Không có yêu cầu thì trả null.`;

export function parsePriceToken(raw: string): number | null {
  const t = raw.trim().toLowerCase().replace(/\s+/g, "");
  // e.g. 1tr5, 1tr500, 2tr5
  const trSplit = t.match(/^(\d+)tr(\d+)?$/);
  if (trSplit) {
    const main = parseInt(trSplit[1], 10) * 1000;
    if (!trSplit[2]) return main;
    const frac = trSplit[2];
    if (frac.length === 1) return main + parseInt(frac, 10) * 100;
    if (frac.length === 2) return main + parseInt(frac, 10) * 10;
    return main + parseInt(frac.slice(0, 3), 10);
  }

  // e.g. 1.5tr, 1,5tr, 2tr, 2.5 triệu, 2 triệu
  const mTri = t.match(/^(\d+(?:[.,]\d+)?)(?:tr|triệu)?$/);
  if (mTri) {
    const val = parseFloat(mTri[1].replace(",", "."));
    if (!isNaN(val)) {
      if (val <= 50) return Math.round(val * 1000);
      if (val >= 300 && val <= 30000) return Math.round(val);
    }
  }

  // e.g. 2000k, 500k
  const mK = t.match(/^(\d+)k$/);
  if (mK) {
    return parseInt(mK[1], 10);
  }

  // e.g. 2000000 or 2.000.000
  const mRaw = t.replace(/[.,]/g, "");
  if (/^\d{6,8}$/.test(mRaw)) {
    return Math.round(parseInt(mRaw, 10) / 1000);
  }

  return null;
}

export function extractProfileByRules(text: string): {
  draft: ExtractedProfileDraft;
  evidence: Record<string, string>;
} {
  const draft: ExtractedProfileDraft = {
    area: null,
    budget_min: null,
    budget_max: null,
    move_days: null,
    smoking: null,
    no_smoking: null,
    pets: null,
    no_pets: null,
    habits: null,
    tolerances: null,
  };
  const evidence: Record<string, string> = {};

  // 1. Khu vực
  const hdMatch = text.match(
    /(?:Hà Đông|Ha Dong|Mỗ Lao|Mo Lao|Văn Quán|Van Quan|Học viện Bưu chính|Bưu chính viễn thông|Bưu chính|PTIT|\bHĐ\b|\bHD\b)/i,
  );
  const txMatch = text.match(
    /(?:Thanh Xuân|Thanh Xuan|Nguyễn Trãi|Nguyen Trai|Nhân Chính|Nhan Chinh|\bKHTN\b|\bKhoa học tự nhiên\b|\bNhân Văn\b|\bUSSH\b|\bHUS\b)/i,
  );
  const cgMatch = text.match(
    /(?:Cầu Giấy|Cau Giay|Xuân Thủy|Xuan Thuy|Dịch Vọng|Dich Vong|Nghĩa Tân|Nghia Tan|\bĐHQG\b|\bDHQG\b|\bVNU\b|\bSư phạm\b|\bHNUE\b)/i,
  );

  if (hdMatch) {
    draft.area = "Hà Đông";
    evidence["area"] = hdMatch[0].slice(0, 80);
  } else if (txMatch) {
    draft.area = "Thanh Xuân";
    evidence["area"] = txMatch[0].slice(0, 80);
  } else if (cgMatch) {
    draft.area = "Cầu Giấy";
    evidence["area"] = cgMatch[0].slice(0, 80);
  }

  // 2. Giá
  // Kiểm tra chia đôi / chia 2 / 2 người ở vs /người / mỗi người
  const isPerPerson = /(?:\/|\bmỗi\s*|\b1\s*)người|\/ng\b|\/bạn\b/i.test(text);
  let divisor = 1;
  if (!isPerPerson) {
    if (/(?:chia\s*đôi|chia\s*2|2\s*người\s*ở|ở\s*2\s*người)/i.test(text)) {
      divisor = 2;
    } else if (/(?:chia\s*3|3\s*người\s*ở|ở\s*3\s*người)/i.test(text)) {
      divisor = 3;
    }
  }

  // 2.1 Range: "1.5-2tr", "2-2,5tr", "1tr5-2tr", "1.5 - 2 triệu", "1 - 2tr", "tầm 1.5 đến 2tr"
  const rangeMatch = text.match(
    /(?:tầm|khoảng|từ)?\s*(\d+(?:[.,]\d+)?\s*(?:tr\d*|triệu|k)?)\s*(?:-|–|đến|tới|\.\.)\s*(\d+(?:[.,]\d+)?\s*(?:tr\d*|triệu|k)?)/i,
  );
  // 2.2 Upper bound: "dưới 3 triệu", "tối đa 3tr", "< 3tr"
  const upperMatch = text.match(
    /(?:dưới|tối đa|<|<=|không quá)\s*(\d+(?:[.,]\d+)?\s*(?:tr\d*|triệu|k)?)/i,
  );
  // 2.3 Lower bound: "từ 2 triệu", "trên 1tr5", "tối thiểu 2tr"
  const lowerBoundMatch = text.match(
    /(?:từ|trên|>|>=|tối thiểu)\s*(\d+(?:[.,]\d+)?\s*(?:tr\d*|triệu|k)?)/i,
  );
  // 2.4 Single price: "2tr", "2 triệu", "1tr5", "3tr5", "2,5tr", "khoảng 2 triệu", "tầm 1tr5"
  const singleMatch = text.match(
    /(?:giá|ngân sách|tầm|khoảng|phòng)?\s*(\d+tr\d*|\d+(?:[.,]\d+)?\s*(?:triệu|tr)|\d{3,4}\s*k)/i,
  );

  if (rangeMatch) {
    let p1 = parsePriceToken(rangeMatch[1]);
    let p2 = parsePriceToken(rangeMatch[2]);
    if (p1 !== null && p2 !== null) {
      if (p1 > p2) [p1, p2] = [p2, p1];
      p1 = Math.round(p1 / divisor);
      p2 = Math.round(p2 / divisor);
      p1 = Math.max(300, Math.min(30000, p1));
      p2 = Math.max(300, Math.min(30000, p2));
      draft.budget_min = p1;
      draft.budget_max = p2;
      evidence["budget_min"] = rangeMatch[0].slice(0, 80);
      evidence["budget_max"] = rangeMatch[0].slice(0, 80);
    }
  } else if (upperMatch) {
    const p = parsePriceToken(upperMatch[1]);
    if (p !== null) {
      const divided = Math.round(p / divisor);
      draft.budget_max = Math.max(300, Math.min(30000, divided));
      evidence["budget_max"] = upperMatch[0].slice(0, 80);
    }
  } else if (lowerBoundMatch) {
    const p = parsePriceToken(lowerBoundMatch[1]);
    if (p !== null) {
      const divided = Math.round(p / divisor);
      draft.budget_min = Math.max(300, Math.min(30000, divided));
      evidence["budget_min"] = lowerBoundMatch[0].slice(0, 80);
    }
  } else if (singleMatch) {
    const p = parsePriceToken(singleMatch[1]);
    if (p !== null) {
      const divided = Math.round(p / divisor);
      const clamped = Math.max(300, Math.min(30000, divided));
      draft.budget_min = clamped;
      draft.budget_max = clamped;
      evidence["budget_min"] = singleMatch[0].slice(0, 80);
      evidence["budget_max"] = singleMatch[0].slice(0, 80);
    }
  }

  // 3. Move days
  const moveImmediate = text.match(
    /(?:ở ngay|chuyển vào ngay|chuyển ngay|vào ở luôn|vào luôn|ở luôn)/i,
  );
  const moveAfterDays = text.match(/(?:sau|khoảng)?\s*(\d+)\s*ngày/i);
  const moveAfterWeeks = text.match(/(?:sau|khoảng)?\s*(\d+)\s*tuần/i);
  const moveAfterMonth = text.match(/1\s*tháng/i);

  if (moveImmediate) {
    draft.move_days = 0;
    evidence["move_days"] = moveImmediate[0].slice(0, 80);
  } else if (moveAfterDays) {
    const days = parseInt(moveAfterDays[1], 10);
    if (!isNaN(days)) {
      draft.move_days = Math.max(0, Math.min(365, days));
      evidence["move_days"] = moveAfterDays[0].slice(0, 80);
    }
  } else if (moveAfterWeeks) {
    const weeks = parseInt(moveAfterWeeks[1], 10);
    if (!isNaN(weeks)) {
      draft.move_days = Math.max(0, Math.min(365, weeks * 7));
      evidence["move_days"] = moveAfterWeeks[0].slice(0, 80);
    }
  } else if (moveAfterMonth) {
    draft.move_days = 30;
    evidence["move_days"] = moveAfterMonth[0].slice(0, 80);
  }

  // 4. Hút thuốc
  const noSmokeMatch = text.match(
    /(?:không|ko|k)\s*(?:hút\s*thuốc|thuốc\s*lá)|không\s*thuốc/i,
  );
  const smokeMatch = text.match(/(?<!không |ko |k )có\s*hút\s*thuốc/i);

  if (noSmokeMatch) {
    draft.no_smoking = true;
    draft.smoking = false;
    evidence["no_smoking"] = noSmokeMatch[0].slice(0, 80);
    evidence["smoking"] = noSmokeMatch[0].slice(0, 80);
  } else if (smokeMatch) {
    draft.smoking = true;
    draft.no_smoking = false;
    evidence["smoking"] = smokeMatch[0].slice(0, 80);
  }

  // 5. Thú cưng
  // 5.1 Không chấp nhận người nuôi thú cưng (no_pets: true, tolerances.pets = [1, 2])
  const rejectPetsMatch = text.match(
    /(?:không\s*(?:muốn\s*ở\s*(?:với|cùng)\s*người\s*nuôi|nhận|chơi)\s*(?:chó|mèo|thú\s*cưng|pet)|dị\s*ứng\s*(?:lông\s*)?(?:chó|mèo|thú\s*cưng)|không\s*nuôi\s*thú\s*cưng\s*chung)/i,
  );
  // 5.2 Bản thân có nuôi thú cưng (pets: true, habits.pets = 5)
  const hasPetsMatch = text.match(
    /(?:có\s*nuôi|đang\s*nuôi|mang\s*theo|có\s*(?:\d+\s*(?:bé|con)\s*)?(?:mèo|chó))\s*(?:chó|mèo|thú\s*cưng|pet)?/i,
  );
  // 5.3 Bản thân không nuôi thú cưng (pets: false, không đặt no_pets, không đặt habits.pets)
  const noPetsSelfMatch = text.match(
    /(?:không|ko|k|mình\s*không|mình\s*k|em\s*không)\s*nuôi\s*(?:thú\s*cưng|pet|chó|mèo)/i,
  );

  const habits: ExtractedHabits = {};
  let hasHabits = false;
  const tols: ExtractedTolerances = {};
  let hasTols = false;

  if (rejectPetsMatch) {
    draft.no_pets = true;
    tols.pets = [1, 2];
    hasTols = true;
    evidence["no_pets"] = rejectPetsMatch[0].slice(0, 80);
    evidence["tolerances.pets"] = rejectPetsMatch[0].slice(0, 80);
  }

  if (hasPetsMatch) {
    draft.pets = true;
    habits.pets = 5;
    hasHabits = true;
    evidence["pets"] = hasPetsMatch[0].slice(0, 80);
    evidence["habits.pets"] = hasPetsMatch[0].slice(0, 80);
  } else if (noPetsSelfMatch && !rejectPetsMatch) {
    draft.pets = false;
    evidence["pets"] = noPetsSelfMatch[0].slice(0, 80);
  }

  // 6. Thói quen
  // 6.1 Sleep
  const sleepEarly = text.match(
    /(?:ngủ\s*sớm|trước\s*22h|trước\s*23h|dậy\s*sớm)/i,
  );
  const sleepLate = text.match(
    /(?:thức\s*khuya|thức\s*đêm|cú\s*đêm|ngủ\s*muộn|sau\s*1h|ngủ\s*trễ)/i,
  );

  if (sleepEarly) {
    habits.sleep = 2;
    evidence["habits.sleep"] = sleepEarly[0].slice(0, 80);
    hasHabits = true;
  } else if (sleepLate) {
    habits.sleep = 4;
    evidence["habits.sleep"] = sleepLate[0].slice(0, 80);
    hasHabits = true;
  }

  // 6.2 Clean
  const cleanVery = text.match(
    /(?:rất\s*sạch\s*sẽ|cực\s*kỳ\s*sạch\s*sẽ|kỹ\s*tính)/i,
  );
  const cleanNormal = text.match(
    /(?:sạch\s*sẽ|gọn\s*gàng|ngăn\s*nắp|ưa\s*sạch\s*sẽ|thích\s*sạch\s*sẽ)/i,
  );

  if (cleanVery) {
    habits.clean = 5;
    evidence["habits.clean"] = cleanVery[0].slice(0, 80);
    hasHabits = true;
  } else if (cleanNormal) {
    habits.clean = 4;
    evidence["habits.clean"] = cleanNormal[0].slice(0, 80);
    hasHabits = true;
  }

  // 6.3 Guests
  const guestsOften = text.match(
    /(?:hay\s*rủ\s*bạn\s*về|thỉnh\s*thoảng\s*rủ\s*bạn|thích\s*tụ\s*tập|hay\s*dẫn\s*bạn\s*về)/i,
  );
  const guestsRare = text.match(
    /(?:ít\s*khi\s*có\s*khách|không\s*dẫn\s*bạn\s*về|không\s*tụ\s*tập|hạn\s*chế\s*khách|không\s*đưa\s*người\s*lạ\s*về)/i,
  );

  if (guestsOften) {
    habits.guests = 4;
    evidence["habits.guests"] = guestsOften[0].slice(0, 80);
    hasHabits = true;
  } else if (guestsRare) {
    habits.guests = 1;
    evidence["habits.guests"] = guestsRare[0].slice(0, 80);
    hasHabits = true;
  }

  if (hasHabits) {
    draft.habits = habits;
  }

  // 7. Tolerances
  const tolSleep = text.match(/(?:tìm|yêu cầu)\s*bạn\s*ngủ\s*sớm/i);
  if (tolSleep) {
    tols.sleep = [1, 2];
    evidence["tolerances.sleep"] = tolSleep[0].slice(0, 80);
    hasTols = true;
  }
  const tolClean = text.match(/(?:tìm|yêu cầu)\s*bạn\s*(?:sạch\s*sẽ|gọn\s*gàng)/i);
  if (tolClean) {
    tols.clean = [3, 5];
    evidence["tolerances.clean"] = tolClean[0].slice(0, 80);
    hasTols = true;
  }
  const tolGuests = text.match(/(?:không|hạn chế)\s*(?:dẫn\s*bạn|tụ\s*tập|khách)/i);
  if (tolGuests && !guestsOften) {
    tols.guests = [1, 2];
    evidence["tolerances.guests"] = tolGuests[0].slice(0, 80);
    hasTols = true;
  }

  if (hasTols) {
    draft.tolerances = tols;
  }

  return { draft, evidence };
}

export function sanitizeProfileDraft(
  raw: any,
): { draft: ExtractedProfileDraft; evidence: Record<string, string> } {
  const draft: ExtractedProfileDraft = {
    area: null,
    budget_min: null,
    budget_max: null,
    move_days: null,
    smoking: null,
    no_smoking: null,
    pets: null,
    no_pets: null,
    habits: null,
    tolerances: null,
  };
  const evidence: Record<string, string> = {};

  if (!raw || typeof raw !== "object") {
    return { draft, evidence };
  }

  // 1. area
  if (raw.area === "Hà Đông" || raw.area === "Thanh Xuân" || raw.area === "Cầu Giấy") {
    draft.area = raw.area;
  }

  // 2. budget
  let bmin = typeof raw.budget_min === "number" ? Math.round(raw.budget_min) : null;
  let bmax = typeof raw.budget_max === "number" ? Math.round(raw.budget_max) : null;
  if (bmin !== null) bmin = Math.max(300, Math.min(30000, bmin));
  if (bmax !== null) bmax = Math.max(300, Math.min(30000, bmax));
  if (bmin !== null && bmax !== null && bmin > bmax) {
    [bmin, bmax] = [bmax, bmin];
  }
  draft.budget_min = bmin;
  draft.budget_max = bmax;

  // 3. move_days
  if (typeof raw.move_days === "number") {
    draft.move_days = Math.max(0, Math.min(365, Math.round(raw.move_days)));
  }

  // 4. smoking & pets flags
  if (typeof raw.smoking === "boolean") draft.smoking = raw.smoking;
  if (typeof raw.no_smoking === "boolean") draft.no_smoking = raw.no_smoking;
  if (typeof raw.pets === "boolean") draft.pets = raw.pets;
  if (typeof raw.no_pets === "boolean") draft.no_pets = raw.no_pets;

  // 5. habits
  if (raw.habits && typeof raw.habits === "object") {
    const habits: ExtractedHabits = {};
    let hasAny = false;
    for (const k of HABITS) {
      if (typeof raw.habits[k] === "number") {
        habits[k] = Math.max(1, Math.min(5, Math.round(raw.habits[k])));
        hasAny = true;
      }
    }
    if (hasAny) draft.habits = habits;
  }

  // 6. tolerances
  if (raw.tolerances && typeof raw.tolerances === "object") {
    const tols: ExtractedTolerances = {};
    let hasAny = false;
    for (const k of HABITS) {
      const val = raw.tolerances[k];
      if (
        Array.isArray(val) &&
        val.length >= 2 &&
        typeof val[0] === "number" &&
        typeof val[1] === "number"
      ) {
        let lo = Math.max(1, Math.min(5, Math.round(val[0])));
        let hi = Math.max(1, Math.min(5, Math.round(val[1])));
        if (lo > hi) [lo, hi] = [hi, lo];
        tols[k] = [lo, hi];
        hasAny = true;
      }
    }
    if (hasAny) draft.tolerances = tols;
  }

  // 7. evidence: chuẩn hóa và chỉ giữ 1 khóa duy nhất cho mỗi trường
  if (raw.evidence && typeof raw.evidence === "object") {
    const keyMap: Record<string, string> = {
      sleep: "habits.sleep",
      "habits.sleep": "habits.sleep",
      clean: "habits.clean",
      "habits.clean": "habits.clean",
      guests: "habits.guests",
      "habits.guests": "habits.guests",
      pets_habit: "habits.pets",
      "habits.pets": "habits.pets",
      pets: "pets",
      no_pets: "no_pets",
      smoking: "smoking",
      no_smoking: "no_smoking",
      area: "area",
      budget_min: "budget_min",
      budget_max: "budget_max",
      move_days: "move_days",
      "tolerances.sleep": "tolerances.sleep",
      "tolerances.clean": "tolerances.clean",
      "tolerances.guests": "tolerances.guests",
      "tolerances.pets": "tolerances.pets",
    };

    for (const [k, v] of Object.entries(raw.evidence)) {
      const targetKey = keyMap[k];
      if (targetKey && typeof v === "string" && v.trim()) {
        evidence[targetKey] = v.trim().slice(0, 80);
      }
    }
  }

  return { draft, evidence };
}

export async function extractProfile(
  c: Database,
  userId: string,
  rawText: string,
): Promise<ExtractedProfileResult> {
  const { text: cleanText, removed } = scrubPII(rawText);

  const modelResult = await callModel<ExtractedProfileDraft>(c, userId, {
    task: "extract-profile",
    system: EXTRACT_SYSTEM_PROMPT,
    payload: { text: cleanText },
    schema: extractProfileSchema,
    maxOutputTokens: 600,
    validate: (parsed: any) => {
      if (!parsed || typeof parsed !== "object") return null;
      return parsed as ExtractedProfileDraft;
    },
  });

  if (modelResult) {
    const sanitized = sanitizeProfileDraft(modelResult.data);
    return {
      draft: sanitized.draft,
      evidence: sanitized.evidence,
      removed,
      source: "model",
    };
  }

  const ruleResult = extractProfileByRules(cleanText);
  return {
    draft: ruleResult.draft,
    evidence: ruleResult.evidence,
    removed,
    source: "rules",
  };
}
