import type { Database, Queries } from "./queries.js";
import { callModel, scrubPII } from "./ai.js";
import type { SimulationMediationResult } from "./simulation.js";

export interface AgreementClause {
  topic: string;
  clause: string;
  detail: string;
  source?: "model" | "preset" | "user";
}

export interface AgreementDocRow {
  id: string;
  invite_id: string;
  clauses: string;
  version: number;
  source: string;
  created: number;
  updated: number;
}

export interface AgreementSignatureRow {
  doc_id: string;
  user_id: string;
  version: number;
  signed_at: number;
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

export const PRESET_CLAUSES: AgreementClause[] = [
  {
    topic: "Chi phí và điện nước",
    clause: "Chia đều tiền phòng, điện nước và internet hàng tháng",
    detail:
      "Tiền phòng, điện, nước và internet chia đều 50/50. Nếu dùng điều hòa nhiều vào mùa hè, người dùng ban ngày hỗ trợ thêm 15% tổng hóa đơn điện.",
    source: "preset",
  },
  {
    topic: "Hạn thanh toán",
    clause: "Thanh toán tiền thuê phòng và các sinh hoạt phí đúng hạn",
    detail:
      "Chuyển khoản tiền phòng trước ngày 05 hàng tháng. Tiền điện nước và các chi phí chung thanh toán trong vòng 24 giờ sau khi chủ nhà gửi hóa đơn.",
    source: "preset",
  },
  {
    topic: "Lịch dọn dẹp và vệ sinh",
    clause: "Phân công dọn vệ sinh phòng và khu vực chung định kỳ",
    detail:
      "Đổ rác mỗi tối trước 20:00. Luân phiên cọ rửa nhà vệ sinh và quét lau sàn nhà vào sáng Chủ nhật hàng tuần, thời lượng khoảng 30-45 phút.",
    source: "preset",
  },
  {
    topic: "Giờ yên tĩnh và nghỉ ngơi",
    clause: "Giữ không gian yên tĩnh từ 23:00 đến 06:30 sáng hôm sau",
    detail:
      "Khung giờ 23:00 - 06:30: đeo tai nghe khi nghe nhạc, xem phim hoặc học bài; gọi điện thoại thì ra ngoài hành lang; đi nhẹ nói khẽ.",
    source: "preset",
  },
  {
    topic: "Khách đến chơi và qua đêm",
    clause: "Báo trước khi có bạn bè đến và quy định lưu trú qua đêm",
    detail:
      "Khách đến chơi ban ngày cần báo trước trên nhóm chat ít nhất 2 giờ. Khách ở lại qua đêm tối đa 1 người, không quá 2 đêm/tháng và cần sự đồng thuận của cả hai.",
    source: "preset",
  },
  {
    topic: "Đồ dùng chung và nấu ăn",
    clause: "Tôn trọng tài sản riêng và giữ gìn đồ dùng chung sạch sẽ",
    detail:
      "Đồ cá nhân (máy sấy, mỹ phẩm, đồ đắt tiền) cần hỏi trước khi mượn. Nồi cơm, gia vị dùng chung thì chia tiền mua định kỳ; nấu ăn xong dọn rửa ngay trong ngày.",
    source: "preset",
  },
  {
    topic: "Báo trước khi chuyển đi",
    clause: "Cam kết thời gian ở và thông báo trước khi rời phòng trọ",
    detail:
      "Báo trước ít nhất 30 ngày nếu có kế hoạch chuyển đi để cùng tìm người thay thế hoặc chuẩn bị trả phòng cho chủ nhà, tránh mất tiền đặt cọc.",
    source: "preset",
  },
];

const AGREEMENT_SCHEMA = {
  type: "OBJECT",
  properties: {
    clauses: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          topic: { type: "STRING" },
          clause: { type: "STRING" },
          detail: { type: "STRING" },
        },
        required: ["topic", "clause", "detail"],
      },
    },
  },
  required: ["clauses"],
};

const AGREEMENT_SYSTEM = `Bạn là chuyên gia hòa giải và xây dựng văn hóa sống chung cho sinh viên và người trẻ thuê trọ tại Hà Nội.
Nhiệm vụ: Soạn thảo bản Thỏa thuận sống chung gồm từ 6 đến 10 điều khoản thực tế, công bằng và có thể đo lường được.

Quy tắc bắt buộc:
1. Độc lập và đầy đủ: Phải bao gồm các chủ đề thiết yếu (Chia tiền điện nước, Hạn thanh toán, Lịch dọn dẹp, Giờ yên tĩnh, Khách qua đêm, Báo trước khi chuyển đi), đồng thời tích hợp các điểm đồng thuận và giải pháp dung hòa từ kết quả mô phỏng (nếu có).
2. Độ dài:
   - "clause": Tiêu đề điều khoản ngắn gọn, súc tích (≤ 160 ký tự).
   - "detail": Chi tiết cụ thể, đo lường được (giờ giấc rõ ràng, tần suất, số tiền hoặc cách thức báo trước, ≤ 200 ký tự).
3. Giọng văn trung lập, bình đẳng, tôn trọng hai bên, không phán xét ai đúng ai sai.
4. TUYỆT ĐỐI KHÔNG suy đoán giới tính, độ tuổi, tôn giáo, tính cách, hoặc độ an toàn của người dùng.
5. Không sử dụng tên riêng hoặc thông tin cá nhân.
6. Trả về đúng JSON theo cấu trúc schema yêu cầu.`;

function validateAgreementDraft(data: unknown): { clauses: AgreementClause[] } | null {
  if (!data || typeof data !== "object") return null;
  const c = data as Record<string, unknown>;
  if (!Array.isArray(c.clauses)) return null;
  if (c.clauses.length < 5 || c.clauses.length > 15) return null;

  const clauses: AgreementClause[] = [];
  for (const item of c.clauses) {
    if (!item || typeof item !== "object") return null;
    const clause = item as Record<string, unknown>;
    if (typeof clause.topic !== "string" || !clause.topic.trim()) return null;
    if (typeof clause.clause !== "string" || !clause.clause.trim()) return null;
    if (typeof clause.detail !== "string" || !clause.detail.trim()) return null;
    clauses.push({
      topic: clause.topic.trim(),
      clause: clause.clause.trim(),
      detail: clause.detail.trim(),
    });
  }
  return { clauses };
}

export function buildFallbackClauses(
  simResult: SimulationMediationResult | null,
): AgreementClause[] {
  const result: AgreementClause[] = PRESET_CLAUSES.map((c) => ({ ...c }));

  if (simResult && Array.isArray(simResult.compromises)) {
    for (const comp of simResult.compromises) {
      if (!comp.topic || !comp.proposal) continue;
      const t = comp.topic.toLowerCase();

      // Find best match among standard clauses
      const matched = result.find((item) => {
        const it = item.topic.toLowerCase();
        return (
          it.includes(t) ||
          t.includes(it) ||
          (t.includes("tiền") && it.includes("chi phí")) ||
          (t.includes("điện") && it.includes("chi phí")) ||
          (t.includes("vệ sinh") && it.includes("dọn dẹp")) ||
          (t.includes("yên tĩnh") && it.includes("yên tĩnh")) ||
          (t.includes("khách") && it.includes("khách")) ||
          (t.includes("đồ dùng") && it.includes("đồ dùng"))
        );
      });

      if (matched) {
        matched.detail = comp.proposal.slice(0, 200);
      } else {
        // If it's a distinct topic like "Thú cưng" or "Không gian riêng"
        result.push({
          topic: comp.topic,
          clause: `Thống nhất về ${comp.topic.toLowerCase()}`,
          detail: comp.proposal.slice(0, 200),
          source: "preset",
        });
      }
    }
  }

  return result.slice(0, 10);
}

export async function generateAgreementDoc(
  db: Database,
  userId: string,
  simResult: SimulationMediationResult | null,
  habitDiffsSummary: string,
): Promise<{ clauses: AgreementClause[]; source: "model" | "rules" }> {
  const payload = {
    dong_thuan_truoc_do: simResult?.agreed ?? [],
    khac_biet_can_dung_hoa: (simResult?.differences ?? []).map((d) => ({
      chủ_đề: d.topic,
      nội_dung: scrubPII(d.summary).text,
    })),
    de_xuat_dung_hoa: (simResult?.compromises ?? []).map((c) => ({
      chủ_đề: c.topic,
      đề_xuất: scrubPII(c.proposal).text,
    })),
    thong_tin_lech_thoi_quen: scrubPII(habitDiffsSummary).text,
  };

  const modelResult = await callModel<{ clauses: AgreementClause[] }>(
    db,
    userId,
    {
      task: "agreement-draft",
      system: AGREEMENT_SYSTEM,
      payload,
      schema: AGREEMENT_SCHEMA,
      maxOutputTokens: 1200,
      validate: validateAgreementDraft,
    },
  );

  if (modelResult && modelResult.data && Array.isArray(modelResult.data.clauses)) {
    const cleanedClauses: AgreementClause[] = modelResult.data.clauses.map(
      (c) => ({
        topic: String(c.topic).trim().slice(0, 50),
        clause: String(c.clause).trim().slice(0, 160),
        detail: String(c.detail).trim().slice(0, 200),
        source: "model",
      }),
    );
    return { clauses: cleanedClauses, source: "model" };
  }

  return {
    clauses: buildFallbackClauses(simResult),
    source: "rules",
  };
}

export function personalizeClauses(
  clauses: AgreementClause[],
  viewerIsFrom: boolean,
  otherName: string,
): AgreementClause[] {
  const other = otherName.trim() || "Bạn cùng phòng";

  return clauses.map((c) => {
    let detail = c.detail;
    let clause = c.clause;

    const replaceText = (raw: string) => {
      if (!raw) return raw;
      let text = raw;
      if (viewerIsFrom) {
        text = text
          .replace(/\bNgười 1\b/gu, "Bạn")
          .replace(/\bngười 1\b/gu, "bạn")
          .replace(/\bBên 1\b/gu, "Bạn")
          .replace(/\bNgười 2\b/gu, other)
          .replace(/\bngười 2\b/gu, other)
          .replace(/\bBên 2\b/gu, other);
      } else {
        text = text
          .replace(/\bNgười 2\b/gu, "Bạn")
          .replace(/\bngười 2\b/gu, "bạn")
          .replace(/\bBên 2\b/gu, "Bạn")
          .replace(/\bNgười 1\b/gu, other)
          .replace(/\bngười 1\b/gu, other)
          .replace(/\bBên 1\b/gu, other);
      }
      return text.replace(/(^|[.!?]\s+)(bạn\b)/gu, (_, p) => p + "Bạn");
    };

    return {
      ...c,
      clause: replaceText(clause),
      detail: replaceText(detail),
    };
  });
}
