import sharp from "sharp";
import { callModel, scrubPII } from "./ai.js";
import type { Database } from "./queries.js";
import {
  PASS_CATEGORIES,
  PASS_CONDITIONS,
  ROOM_AMENITIES,
  ROOM_STYLES,
} from "./marketplace.js";
import type { PassCategory, PassCondition } from "../browser/api-types.js";

export const PHOTO_MAX_BYTES = 4 * 1024 * 1024;
export const PHOTO_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export async function prepareMarketplacePhoto(
  input: Buffer,
  contentType: string,
): Promise<{ data: Buffer; mime: "image/jpeg" } | null> {
  if (!input || !input.length || input.length > PHOTO_MAX_BYTES) return null;
  if (!(PHOTO_MIME_TYPES as readonly string[]).includes(contentType)) return null;
  try {
    const img = sharp(input, { limitInputPixels: 24_000_000, failOn: "none" });
    const meta = await img.metadata();
    const expected =
      contentType === "image/jpeg"
        ? "jpeg"
        : contentType === "image/png"
          ? "png"
          : "webp";
    if (meta.format !== expected || (meta.pages ?? 1) > 1) return null;
    const data = await img
      .autoOrient()
      .resize({ width: 960, height: 720, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer();
    if (!data.length || data.length > 450_000) return null;
    return { data, mime: "image/jpeg" };
  } catch {
    return null;
  }
}

export interface VisionListingDraft {
  title: string;
  room_style: string;
  amenities: string[];
  description: string;
  tip: string;
  source: "model" | "rules";
}

export interface VisionPassDraft {
  title: string;
  category: PassCategory;
  condition: PassCondition;
  suggested_min: number;
  suggested_max: number;
  description: string;
  tip: string;
  source: "model" | "rules";
}

export async function visionFillListing(
  db: Database,
  userId: string,
  imageBuffer: Buffer,
  mime: string,
  note = "",
): Promise<VisionListingDraft | null> {
  const prepared = await prepareMarketplacePhoto(imageBuffer, mime);
  if (!prepared) return null;

  const safeNote = scrubPII(note).text.trim().slice(0, 200);
  const ai = await callModel<{
    title: string;
    room_style: string;
    amenities: string[];
    description: string;
    tip: string;
  }>(db, userId, {
    task: "vision-listing",
    system: `Bạn nhìn ảnh một căn phòng trọ/chung cư mini ở Việt Nam để giúp người đăng điền nhanh tin phòng.
Chỉ mô tả những gì thực sự thấy trong ảnh (không bịa diện tích, giá tiền hay địa chỉ).
room_style PHẢI là một trong: ${ROOM_STYLES.join(", ")} (hoặc rỗng nếu không rõ).
amenities chỉ chọn từ danh sách: ${ROOM_AMENITIES.join(", ")}.
Viết tiêu đề gọn (10–80 ký tự) và mô tả 2–3 câu tự nhiên như người thật, không chèn SĐT hay địa chỉ cụ thể.`,
    payload: { ghi_chu_them: safeNote || null },
    images: [{ mimeType: prepared.mime, data: prepared.data.toString("base64") }],
    schema: {
      type: "OBJECT",
      required: ["title", "room_style", "amenities", "description", "tip"],
      properties: {
        title: { type: "STRING" },
        room_style: { type: "STRING" },
        amenities: { type: "ARRAY", items: { type: "STRING" } },
        description: { type: "STRING" },
        tip: { type: "STRING" },
      },
    },
    maxOutputTokens: 450,
    validate(val) {
      if (!val || typeof val !== "object") return null;
      const obj = val as Record<string, unknown>;
      const title = typeof obj.title === "string" ? obj.title.trim().slice(0, 95) : "";
      const description =
        typeof obj.description === "string" ? obj.description.trim().slice(0, 600) : "";
      if (title.length < 6 || description.length < 15) return null;
      if (scrubPII(title + "\n" + description).removed.length > 0) return null;
      const room_style =
        typeof obj.room_style === "string" &&
        (ROOM_STYLES as readonly string[]).includes(obj.room_style.trim())
          ? obj.room_style.trim()
          : "";
      const amenities = Array.isArray(obj.amenities)
        ? Array.from(
            new Set(
              obj.amenities
                .filter((x): x is string => typeof x === "string")
                .map((x) => x.trim())
                .filter((x) => (ROOM_AMENITIES as readonly string[]).includes(x)),
            ),
          )
        : [];
      const tip =
        typeof obj.tip === "string" && obj.tip.trim()
          ? obj.tip.trim().slice(0, 180)
          : "Nhớ bổ sung thêm giá điện nước, tiền cọc và diện tích để người xem dễ quyết định.";
      return { title, room_style, amenities, description, tip };
    },
  });

  if (ai) {
    return { ...ai.data, source: "model" };
  }

  return {
    title: safeNote
      ? `Phòng trọ gọn gàng — ${safeNote.slice(0, 50)}`
      : "Phòng trọ sáng sủa, sạch sẽ cần tìm bạn ở ghép",
    room_style: "Phòng trọ khép kín",
    amenities: [],
    description: safeNote
      ? `Phòng thực tế như hình đính kèm. ${safeNote}. Bạn quan tâm có thể nhắn để hẹn qua xem trực tiếp và trao đổi thêm về điện nước, giờ giấc.`
      : "Phòng thực tế như hình đính kèm, không gian gọn gàng, phù hợp sinh viên hoặc người đi làm trẻ. Nhắn mình để hẹn xem phòng trực tiếp nhé.",
    tip: "Hãy tick thêm các tiện nghi có sẵn, giá điện/nước và tiền cọc để tin đầy đủ hơn.",
    source: "rules",
  };
}

export async function visionFillPass(
  db: Database,
  userId: string,
  imageBuffer: Buffer,
  mime: string,
  note = "",
): Promise<VisionPassDraft | null> {
  const prepared = await prepareMarketplacePhoto(imageBuffer, mime);
  if (!prepared) return null;

  const safeNote = scrubPII(note).text.trim().slice(0, 200);
  const ai = await callModel<{
    title: string;
    category: PassCategory;
    condition: PassCondition;
    suggested_min: number;
    suggested_max: number;
    description: string;
    tip: string;
  }>(db, userId, {
    task: "vision-pass",
    system: `Bạn nhìn ảnh một món đồ sinh viên/phòng trọ tại Hà Nội để giúp người dùng đăng lên Chợ Pass đồ.
category PHẢI là một trong: ${PASS_CATEGORIES.join(", ")}.
condition PHẢI là một trong: ${PASS_CONDITIONS.join(", ")}.
suggested_min và suggested_max là giá pass lại hợp lý bằng VNĐ (bội số 10000, từ 0 đến 15000000).
Viết tiêu đề rõ tên món đồ (6–80 ký tự) và mô tả 2–3 câu tự nhiên, trung thực tình trạng thấy trong ảnh, không chèn SĐT hay đòi cọc.`,
    payload: { ghi_chu_them: safeNote || null },
    images: [{ mimeType: prepared.mime, data: prepared.data.toString("base64") }],
    schema: {
      type: "OBJECT",
      required: [
        "title",
        "category",
        "condition",
        "suggested_min",
        "suggested_max",
        "description",
        "tip",
      ],
      properties: {
        title: { type: "STRING" },
        category: { type: "STRING" },
        condition: { type: "STRING" },
        suggested_min: { type: "INTEGER" },
        suggested_max: { type: "INTEGER" },
        description: { type: "STRING" },
        tip: { type: "STRING" },
      },
    },
    maxOutputTokens: 450,
    validate(val) {
      if (!val || typeof val !== "object") return null;
      const obj = val as Record<string, unknown>;
      const title = typeof obj.title === "string" ? obj.title.trim().slice(0, 95) : "";
      const description =
        typeof obj.description === "string" ? obj.description.trim().slice(0, 600) : "";
      const category = obj.category as PassCategory;
      const condition = obj.condition as PassCondition;
      if (
        title.length < 4 ||
        description.length < 15 ||
        !PASS_CATEGORIES.includes(category) ||
        !PASS_CONDITIONS.includes(condition)
      ) {
        return null;
      }
      if (scrubPII(title + "\n" + description).removed.length > 0) return null;
      const rawMin = Number(obj.suggested_min);
      const rawMax = Number(obj.suggested_max);
      const suggested_min =
        condition === "free"
          ? 0
          : Number.isFinite(rawMin) && rawMin >= 10_000
            ? Math.min(15_000_000, Math.round(rawMin / 10_000) * 10_000)
            : 150_000;
      const suggested_max =
        condition === "free"
          ? 0
          : Number.isFinite(rawMax) && rawMax >= suggested_min
            ? Math.min(15_000_000, Math.round(rawMax / 10_000) * 10_000)
            : suggested_min + 100_000;
      const tip =
        typeof obj.tip === "string" && obj.tip.trim()
          ? obj.tip.trim().slice(0, 180)
          : "Nên ghi thêm kích thước hoặc thời gian đã dùng để người mua chốt nhanh hơn.";
      return {
        title,
        category,
        condition,
        suggested_min,
        suggested_max,
        description,
        tip,
      };
    },
  });

  if (ai) {
    return { ...ai.data, source: "model" };
  }

  return {
    title: safeNote ? safeNote.slice(0, 80) : "Đồ dùng phòng trọ cần pass lại",
    category: "other",
    condition: "good",
    suggested_min: 150_000,
    suggested_max: 350_000,
    description: safeNote
      ? `Mình cần pass lại ${safeNote} như hình chụp thực tế, đồ vẫn dùng ổn. Bạn quan tâm nhắn mình hẹn qua xem trực tiếp nhé.`
      : "Mình chuyển phòng nên pass lại món đồ như hình chụp thực tế, còn dùng tốt. Ưu tiên qua xem và lấy trực tiếp quanh khu vực.",
    tip: "Kiểm tra lại tên món, giá muốn pass và khu vực lấy đồ trước khi đăng.",
    source: "rules",
  };
}

export interface ContractFlag {
  level: "high" | "medium" | "ok";
  title: string;
  detail: string;
  ask: string;
}

export interface ContractScanResult {
  overall_level: "safe" | "caution" | "warning";
  summary: string;
  flags: ContractFlag[];
  questions: string[];
  removed_pii: string[];
  source: "model" | "rules";
}

export function scanContractByRules(cleanText: string): {
  flags: ContractFlag[];
  questions: string[];
} {
  const flags: ContractFlag[] = [];
  const questions: string[] = [];
  const lower = cleanText.toLowerCase();

  // 1. Electricity price check
  const elecMatch = lower.match(
    /điện[^\n,.]{0,30}?(\d(?:[.,]\d{1,3})?)\s*(k|nghìn|ngàn|000|đ)?/i,
  );
  if (elecMatch) {
    let val = parseFloat(elecMatch[1].replace(",", "."));
    if (val < 10) val = val * 1000;
    else if (val >= 100 && val < 1000) val = val * 10;
    if (val >= 4100) {
      flags.push({
        level: "high",
        title: `Giá điện cao (${Math.round(val).toLocaleString("vi-VN")}đ/số)`,
        detail:
          "Mức này cao hơn mặt bằng phòng trọ Hà Nội (3.500–4.000đ/kWh). Mùa hè bật điều hòa có thể đội thêm 300k–600k/tháng.",
        ask: "Giá điện này có đồng hồ riêng cho từng phòng không, và có thương lượng giảm theo giá nhà nước được không?",
      });
    } else if (val >= 2500 && val <= 4000) {
      flags.push({
        level: "ok",
        title: `Giá điện hợp lý (${Math.round(val).toLocaleString("vi-VN")}đ/số)`,
        detail: "Nằm trong khoảng phổ biến cho phòng trọ / CCMN tại Hà Nội.",
        ask: "Nhớ chụp chỉ số công-tơ điện ngày bàn giao phòng.",
      });
    }
  } else if (cleanText.length > 20) {
    flags.push({
      level: "medium",
      title: "Chưa thấy ghi rõ đơn giá điện",
      detail: "Nếu hợp đồng không ghi đơn giá điện/nước cụ thể, rất dễ phát sinh tranh cãi tháng đầu.",
      ask: "Đơn giá điện, nước, wifi, vệ sinh và gửi xe cụ thể mỗi tháng là bao nhiêu?",
    });
  }

  // 2. Deposit forfeiture / excessive deposit
  if (
    /(?:mất\s*(?:toàn\s*bộ\s*)?cọc|không\s*hoàn\s*(?:lại\s*)?cọc|tịch\s*thu\s*cọc)/i.test(
      lower,
    )
  ) {
    flags.push({
      level: "high",
      title: "Điều khoản mất cọc chặt",
      detail:
        "Hợp đồng nhắc tới việc không hoàn cọc nếu nghỉ sớm nhưng cần xem rõ trường hợp bạn tìm được người sang nhượng thay thế.",
      ask: "Nếu mình báo trước 30 ngày hoặc tự tìm người vào thay thế thì có được hoàn đủ tiền cọc không?",
    });
  }
  if (/(?:cọc\s*(?:2|3|hai|ba)\s*tháng|đặt\s*cọc\s*(?:2|3)\s*tháng)/i.test(lower)) {
    flags.push({
      level: "medium",
      title: "Tiền cọc từ 2 tháng trở lên",
      detail:
        "Đặt cọc 2–3 tháng khiến bạn bị chôn vốn lớn. Cần ghi rõ ngày hoàn cọc tối đa sau khi trả phòng.",
      ask: "Tiền cọc được hoàn lại ngay khi bàn giao chìa khóa hay sau bao nhiêu ngày?",
    });
  }

  // 3. Unilateral rent increase
  if (
    /(?:tự\s*(?:ý\s*)?(?:điều\s*chỉnh|tăng)\s*giá|thay\s*đổi\s*giá\s*thuê\s*bất\s*cứ|tăng\s*giá\s*không\s*cần)/i.test(
      lower,
    )
  ) {
    flags.push({
      level: "high",
      title: "Nguy cơ chủ nhà tăng giá giữa hợp đồng",
      detail: "Điều khoản cho phép điều chỉnh giá thuê trước khi hết hạn hợp đồng rất bất lợi cho người thuê.",
      ask: "Giá thuê có được cam kết giữ cố định trong suốt thời hạn hợp đồng không?",
    });
  }

  // 4. Long notice period
  if (/(?:báo\s*trước\s*(?:45|60|2\s*tháng|hai\s*tháng))/i.test(lower)) {
    flags.push({
      level: "medium",
      title: "Thời gian báo trước trả phòng khá dài",
      detail: "Thông thường phòng trọ yêu cầu báo trước 15–30 ngày; mức 45–60 ngày dễ làm bạn mất cọc khi đổi lịch đột xuất.",
      ask: "Có thể chỉnh thời gian báo trước trả phòng về 30 ngày không?",
    });
  }

  // 5. Missing handover checklist / vague repair clause
  if (
    /(?:hư\s*hỏng|bồi\s*thường|đền\s*bù)/i.test(lower) &&
    !/(?:biên\s*bản\s*bàn\s*giao|hiện\s*trạng\s*ban\s*đầu)/i.test(lower)
  ) {
    flags.push({
      level: "medium",
      title: "Có điều khoản đền bù nhưng chưa nêu biên bản bàn giao",
      detail: "Nếu không quay video/ký biên bản hiện trạng đồ cũ lúc nhận phòng, lúc trả phòng rất dễ bị trừ cọc oan.",
      ask: "Lúc nhận phòng hai bên có ký biên bản hiện trạng đồ đạc và chụp ảnh kèm theo không?",
    });
  }

  // 6. Reasonable clauses
  if (/(?:báo\s*trước\s*(?:15|30)\s*ngày|cọc\s*1\s*tháng|một\s*tháng\s*cọc)/i.test(lower)) {
    flags.push({
      level: "ok",
      title: "Mức cọc / thời gian báo trước tiêu chuẩn",
      detail: "Cọc 1 tháng và báo trước 15–30 ngày là mức thông dụng, hợp lý cho người thuê.",
      ask: "Nhớ ghi rõ thời hạn hoàn trả tiền cọc (thường trong 3–7 ngày sau bàn giao).",
    });
  }

  if (!flags.length) {
    flags.push({
      level: "medium",
      title: "Nội dung còn ngắn — chưa đủ các điều khoản quan trọng",
      detail:
        "Đoạn văn hiện chưa nêu đủ 4 mục cốt lõi: giá điện nước, điều kiện hoàn cọc, thời hạn báo trước và trách nhiệm sửa chữa đồ dùng.",
      ask: "Yêu cầu ghi đủ giá điện/nước/phí dịch vụ và điều kiện hoàn cọc thành văn bản trước khi đóng tiền.",
    });
  }

  for (const f of flags) {
    if (f.ask && !questions.includes(f.ask)) questions.push(f.ask);
  }
  if (questions.length < 3) {
    questions.push(
      "Ai chịu chi phí sửa chữa nếu điều hòa, nóng lạnh hoặc đường ống hỏng do xuống cấp tự nhiên?",
    );
  }

  return { flags: flags.slice(0, 6), questions: questions.slice(0, 5) };
}

export async function scanRentalContract(
  db: Database,
  userId: string,
  input: { text?: string; imageBuffer?: Buffer; mime?: string },
): Promise<ContractScanResult> {
  const scrubbed = scrubPII(input.text ?? "");
  const cleanText = scrubbed.text.trim().slice(0, 3500);
  let preparedImg: { data: Buffer; mime: "image/jpeg" } | null = null;
  if (input.imageBuffer && input.mime) {
    preparedImg = await prepareMarketplacePhoto(input.imageBuffer, input.mime);
  }

  const ruleRes = cleanText ? scanContractByRules(cleanText) : { flags: [], questions: [] };

  const ai = await callModel<{
    overall_level: "safe" | "caution" | "warning";
    summary: string;
    flags: ContractFlag[];
    questions: string[];
  }>(db, userId, {
    task: "contract-scan",
    system: `Bạn giúp sinh viên và người đi làm trẻ tại Việt Nam đọc nhanh điều khoản hợp đồng thuê trọ hoặc bảng giá phòng để phát hiện điểm bất lợi / phí ẩn.
Lưu ý: Đây là hỗ trợ tham khảo thực tế (không thay thế tư vấn pháp lý chính thức).
Trả về JSON gồm:
- overall_level: "safe" (khá ổn), "caution" (có điểm cần làm rõ), hoặc "warning" (có điều khoản bất lợi rõ).
- summary: 1-2 câu tóm tắt ngắn gọn, dễ hiểu bằng tiếng Việt.
- flags: 2-5 mục (level: "high" | "medium" | "ok", title <= 70 ký tự, detail <= 180 ký tự, ask <= 160 ký tự là câu hỏi lịch sự để hỏi chủ nhà).
- questions: 3-4 câu hỏi ngắn người thuê nên chốt trước khi ký.
Không bịa thông tin không có trong văn bản/ảnh, không trả về SĐT hay CCCD.`,
    payload: {
      noi_dung_dieu_khoan: cleanText || "Xem ảnh hợp đồng / bảng phí đính kèm.",
    },
    images: preparedImg
      ? [{ mimeType: preparedImg.mime, data: preparedImg.data.toString("base64") }]
      : undefined,
    schema: {
      type: "OBJECT",
      required: ["overall_level", "summary", "flags", "questions"],
      properties: {
        overall_level: { type: "STRING" },
        summary: { type: "STRING" },
        flags: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            required: ["level", "title", "detail", "ask"],
            properties: {
              level: { type: "STRING" },
              title: { type: "STRING" },
              detail: { type: "STRING" },
              ask: { type: "STRING" },
            },
          },
        },
        questions: { type: "ARRAY", items: { type: "STRING" } },
      },
    },
    maxOutputTokens: 900,
    validate(val) {
      if (!val || typeof val !== "object") return null;
      const o = val as Record<string, unknown>;
      const overall = o.overall_level;
      if (overall !== "safe" && overall !== "caution" && overall !== "warning") return null;
      const summary = typeof o.summary === "string" ? o.summary.trim().slice(0, 280) : "";
      if (summary.length < 10) return null;
      const rawFlags = Array.isArray(o.flags) ? o.flags : [];
      const flags: ContractFlag[] = rawFlags
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === "object"))
        .map((f) => ({
          level:
            f.level === "high" || f.level === "medium" || f.level === "ok"
              ? (f.level as "high" | "medium" | "ok")
              : "medium",
          title: String(f.title ?? "").trim().slice(0, 80),
          detail: String(f.detail ?? "").trim().slice(0, 220),
          ask: String(f.ask ?? "").trim().slice(0, 180),
        }))
        .filter((f) => f.title.length >= 4 && f.detail.length >= 8)
        .slice(0, 6);
      const questions = (Array.isArray(o.questions) ? o.questions : [])
        .filter((q): q is string => typeof q === "string" && q.trim().length >= 8)
        .map((q) => q.trim().slice(0, 180))
        .slice(0, 5);
      if (!flags.length) return null;
      return { overall_level: overall, summary, flags, questions };
    },
  });

  if (ai) {
    // Ensure high-risk rule flags are never dropped
    const existingTitles = new Set(ai.data.flags.map((f) => f.title.toLowerCase()));
    const mergedFlags = [...ai.data.flags];
    for (const rf of ruleRes.flags) {
      if (rf.level === "high" && !existingTitles.has(rf.title.toLowerCase())) {
        mergedFlags.unshift(rf);
      }
    }
    const overall_level = mergedFlags.some((f) => f.level === "high")
      ? "warning"
      : ai.data.overall_level;
    return {
      overall_level,
      summary: ai.data.summary,
      flags: mergedFlags.slice(0, 6),
      questions: ai.data.questions.length ? ai.data.questions : ruleRes.questions,
      removed_pii: scrubbed.removed,
      source: "model",
    };
  }

  const finalFlags = ruleRes.flags.length
    ? ruleRes.flags
    : [
        {
          level: "medium" as const,
          title: "Chưa đọc được chữ từ ảnh",
          detail:
            "Bạn có thể dán thêm các dòng chính về giá điện, tiền cọc và thời gian báo trước để kiểm tra kỹ hơn.",
          ask: "Chốt rõ bằng văn bản đơn giá điện/nước, phí dịch vụ và điều kiện hoàn cọc trước khi chuyển tiền.",
        },
      ];
  const hasHigh = finalFlags.some((f) => f.level === "high");
  const hasMedium = finalFlags.some((f) => f.level === "medium");
  const overall_level = hasHigh ? "warning" : hasMedium ? "caution" : "safe";
  const summary = hasHigh
    ? "Phát hiện một vài điều khoản bất lợi về tiền cọc hoặc giá điện — nên hỏi lại chủ nhà trước khi ký."
    : hasMedium
      ? "Còn vài điểm cần làm rõ thêm về chi phí và biên bản bàn giao để tránh mất cọc về sau."
      : "Các điều khoản cơ bản bạn cung cấp nhìn chung khá rõ ràng và nằm ở mức phổ biến.";

  return {
    overall_level,
    summary,
    flags: finalFlags,
    questions: ruleRes.questions.length
      ? ruleRes.questions
      : [
          "Giá điện, nước, internet và phí dịch vụ mỗi tháng tính cụ thể thế nào?",
          "Nếu báo trước 30 ngày hoặc tìm người sang nhượng thì có được hoàn đủ cọc không?",
          "Hai bên có ký biên bản hiện trạng đồ đạc khi bàn giao phòng không?",
        ],
    removed_pii: scrubbed.removed,
    source: "rules",
  };
}
