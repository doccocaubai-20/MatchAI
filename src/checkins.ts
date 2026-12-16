import { callModel, scrubPII } from "./ai.js";
import type { Database } from "./queries.js";

export const CHECKIN_KINDS = ["day7", "day30", "change"] as const;
export type CheckinKind = (typeof CHECKIN_KINDS)[number];

export const CHECKIN_ISSUES = [
  { id: "ac_electric", label: "Điều hòa và tiền điện" },
  { id: "sleep_noise", label: "Giờ ngủ, đèn và tiếng ồn" },
  { id: "cleaning", label: "Dọn dẹp và giữ khu vực chung" },
  { id: "guests_partner", label: "Bạn bè / người yêu ghé phòng" },
  { id: "shared_money", label: "Chia tiền và đồ dùng chung" },
  { id: "schedule_change", label: "Đổi lịch học / ca làm" },
  { id: "pets_belongings", label: "Thú cưng hoặc đồ cá nhân" },
  { id: "moving_out", label: "Dự định chuyển đi / tìm người thay" },
] as const;

export type CheckinIssueId = (typeof CHECKIN_ISSUES)[number]["id"];
const ISSUE_LABELS = new Map<string, string>(
  CHECKIN_ISSUES.map((x) => [x.id, x.label]),
);

export interface CheckinProposal {
  topic: string;
  clause: string;
  detail: string;
}

export interface CheckinMediationOutput {
  summary: string;
  proposals: CheckinProposal[];
  source: "model" | "rules";
}

const RULE_PROPOSALS: Record<CheckinIssueId, CheckinProposal> = {
  ac_electric: {
    topic: "Điều hòa và tiền điện",
    clause: "Thống nhất mức nhiệt 26–27°C kèm quạt và chốt lại cách chia nếu dùng lệch rõ rệt.",
    detail: "Kiểm tra số công-tơ giữa tháng để cả hai chủ động điều chỉnh, tránh sốc hóa đơn cuối tháng.",
  },
  sleep_noise: {
    topic: "Giờ nghỉ và ánh sáng",
    clause: "Sau 23h dùng tai nghe, tắt đèn chính và chỉ bật đèn bàn hướng riêng.",
    detail: "Nếu có tuần ôn thi hoặc làm đêm đột xuất, báo trước trong ngày để người kia chuẩn bị.",
  },
  cleaning: {
    topic: "Lịch dọn dẹp chung",
    clause: "Đồ ăn/bát đĩa dọn trong ngày; khu vực chung chia lượt dọn cố định mỗi cuối tuần.",
    detail: "Nếu bận đột xuất có thể nhắn đổi lượt sang hôm sau thay vì để tồn qua nhiều ngày.",
  },
  guests_partner: {
    topic: "Khách và người thân ghé phòng",
    clause: "Báo trước ít nhất 2–3 giờ trước khi đón khách và hỏi ý kiến cả hai nếu có nhu cầu ngủ lại.",
    detail: "Giữ tối đa số buổi khách ghé trong tuần để đảm bảo không gian nghỉ ngơi riêng tư.",
  },
  shared_money: {
    topic: "Chi phí chung",
    clause: "Ghi khoản chi chung ngay trong tuần và chốt đối soát vào một ngày cố định cuối tháng.",
    detail: "Đồ dùng tiêu hao mua theo thỏa thuận chung, tránh tự mua đồ đắt rồi mới chia.",
  },
  schedule_change: {
    topic: "Điều chỉnh theo lịch mới",
    clause: "Cập nhật lại khung giờ yên tĩnh và lượt vệ sinh theo ca học/ca làm mới của cả hai.",
    detail: "Thử áp dụng lịch mới trong 7 ngày rồi nhắn nhanh xem có cần tinh chỉnh thêm không.",
  },
  pets_belongings: {
    topic: "Đồ cá nhân và không gian chung",
    clause: "Phân rõ góc đồ cá nhân và thống nhất trước khi mang thêm đồ lớn hoặc thú cưng về phòng.",
    detail: "Mọi thay đổi ảnh hưởng không gian chung đều cần cả hai đồng thuận trước.",
  },
  moving_out: {
    topic: "Chuyển đi và tìm người thay",
    clause: "Báo trước tối thiểu 30 ngày và cùng phối hợp tìm người ở thay phù hợp điều kiện phòng.",
    detail: "Đối soát đủ hóa đơn điện nước theo chỉ số công-tơ và bàn giao đồ chung trước ngày rời đi.",
  },
};

export async function mediateCheckin(
  db: Database,
  userId: string,
  input: {
    kind: CheckinKind;
    triggerNote: string;
    existingAgreements: string[];
    answerA: { mood: number; issues: string[]; note: string };
    answerB: { mood: number; issues: string[]; note: string };
  },
): Promise<CheckinMediationOutput> {
  const validIssuesA = input.answerA.issues.filter((i) => ISSUE_LABELS.has(i));
  const validIssuesB = input.answerB.issues.filter((i) => ISSUE_LABELS.has(i));
  const allIssues = Array.from(new Set([...validIssuesA, ...validIssuesB])) as CheckinIssueId[];
  const avgMood = (input.answerA.mood + input.answerB.mood) / 2;

  const noteA = scrubPII(input.answerA.note).text.trim().slice(0, 320);
  const noteB = scrubPII(input.answerB.note).text.trim().slice(0, 320);
  const triggerClean = scrubPII(input.triggerNote).text.trim().slice(0, 200);

  const ai = await callModel<{
    summary: string;
    proposals: CheckinProposal[];
  }>(db, userId, {
    task: "checkin-mediate",
    system: `Bạn đóng vai người trung gian lịch sự giúp hai bạn đang ở ghép cùng nhau nhìn lại trải nghiệm sống chung.
Nguyên tắc bắt buộc:
- Tuyệt đối KHÔNG trích nguyên văn lời phàn nàn gay gắt hay chỉ trích cá nhân, KHÔNG nêu đích danh ai than phiền ai.
- Diễn đạt mềm mỏng, hướng giải pháp thực tế, trung lập để hai người đỡ ngại khi mở lời.
- Trả về JSON:
  + summary: 2–3 câu tiếng Việt ngắn gọn nêu mặt ổn định hiện tại và các điểm cả hai nên tinh chỉnh nhẹ.
  + proposals: 1–3 đề xuất điều khoản cập nhật (topic <= 45 ký tự, clause <= 140 ký tự, detail <= 180 ký tự).`,
    payload: {
      loai_checkin: input.kind,
      boi_canh: triggerClean || null,
      thoa_thuan_dang_co: input.existingAgreements.slice(0, 8),
      muc_thoai_mai_hai_ben: [input.answerA.mood, input.answerB.mood],
      chu_de_can_dieu_chinh: allIssues.map((id) => ISSUE_LABELS.get(id)),
      ghi_chu_an_danh: [noteA || null, noteB || null].filter(Boolean),
    },
    schema: {
      type: "OBJECT",
      required: ["summary", "proposals"],
      properties: {
        summary: { type: "STRING" },
        proposals: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            required: ["topic", "clause", "detail"],
            properties: {
              topic: { type: "STRING" },
              clause: { type: "STRING" },
              detail: { type: "STRING" },
            },
          },
        },
      },
    },
    maxOutputTokens: 700,
    validate(val) {
      if (!val || typeof val !== "object") return null;
      const o = val as Record<string, unknown>;
      const summary = typeof o.summary === "string" ? o.summary.trim().slice(0, 420) : "";
      if (summary.length < 15) return null;
      const rawProps = Array.isArray(o.proposals) ? o.proposals : [];
      const proposals: CheckinProposal[] = rawProps
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
        .map((p) => ({
          topic: String(p.topic ?? "").trim().slice(0, 50),
          clause: String(p.clause ?? "").trim().slice(0, 160),
          detail: String(p.detail ?? "").trim().slice(0, 200),
        }))
        .filter((p) => p.topic.length >= 3 && p.clause.length >= 10)
        .slice(0, 3);
      if (scrubPII(summary).removed.length > 0) return null;
      return { summary, proposals };
    },
  });

  if (ai) {
    return { ...ai.data, source: "model" };
  }

  // Deterministic, neutral Vietnamese mediation fallback
  const issueNames = allIssues.map((id) => ISSUE_LABELS.get(id)).filter(Boolean);
  let summary = "";
  if (!issueNames.length && avgMood >= 4) {
    summary =
      "Cả hai đều đang thấy khá thoải mái với nếp sinh hoạt hiện tại. Hai bạn cứ giữ nhịp trao đổi ngắn định kỳ để duy trì sự dễ chịu này.";
  } else if (!issueNames.length) {
    summary =
      "Chưa có điểm vướng lớn nào được chọn, nhưng mức thoải mái vẫn còn chỗ có thể cải thiện. Hai bạn nên dành 5 phút nói nhanh về điều muốn làm dễ thở hơn trong tuần tới.";
  } else {
    summary = `Nhịp sống chung của hai bạn nhìn chung vẫn có nền tốt, chỉ cần tinh chỉnh nhẹ quanh ${issueNames.slice(0, 3).join(", ")}. Dưới đây là gợi ý điều khoản cụ thể để cả hai bấm xác nhận mà không cần tranh luận dài dòng.`;
  }

  const proposals: CheckinProposal[] = allIssues.length
    ? allIssues.slice(0, 3).map((id) => RULE_PROPOSALS[id])
    : [
        {
          topic: "Duy trì nhịp trao đổi",
          clause: "Giữ thói quen nhắn nhanh nếu tuần nào lịch học/làm thay đổi để cả hai chủ động.",
          detail: "Có thể mở lại Check-in bất cứ lúc nào khi phát sinh thay đổi mới.",
        },
      ];

  return { summary, proposals, source: "rules" };
}
