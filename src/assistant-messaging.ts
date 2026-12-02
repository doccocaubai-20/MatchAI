import { randomUUID } from "node:crypto";
import { now } from "./db.js";
import type { Database } from "./queries.js";
import { callModel, scrubPII } from "./ai.js";
import { stripVietnameseDiacritics } from "./assistant-knowledge.js";

export interface MessageRecipient {
  invite_id: string;
  name: string;
  created: number;
  listing_title: string | null;
}

export type AssistantMessagingResult =
  | { type: "message_recipients"; text: string; recipients: MessageRecipient[]; prompt: string }
  | {
      type: "message_draft";
      text: string;
      draft: {
        confirmation_token: string;
        invite_id: string;
        recipient_name: string;
        body: string;
        source: "model" | "rules";
        expires_at: number;
      };
    };

const topics = [
  {
    label: "lịch xem phòng",
    keywords: /\b(xem phong|xem nha|tham phong|hen gap|lich gap|sap xep lich)\b/,
    draft: "Chào bạn! Bạn có thể cho mình biết thời gian nào tiện để cùng đi xem phòng không? Mình cũng muốn trao đổi trước về khu vực và những điều hai bên cần kiểm tra khi xem phòng.",
  },
  {
    label: "ngân sách và chi phí",
    keywords: /\b(ngan sach|chi phi|tien phong|tien coc|chia tien|dien nuoc)\b/,
    draft: "Chào bạn! Mình muốn trao đổi thêm về ngân sách mỗi tháng và cách chia tiền phòng, điện nước. Bạn đang dự tính khoảng bao nhiêu và muốn thống nhất các khoản chung như thế nào?",
  },
  {
    label: "thói quen sống chung",
    keywords: /\b(thoi quen|gio giac|ve sinh|viec nha|song chung|khach|tieng on)\b/,
    draft: "Chào bạn! Mình muốn nghe thêm về thói quen sinh hoạt của bạn, nhất là giờ nghỉ và cách chia việc nhà. Bạn có nguyên tắc nào muốn hai bên thống nhất trước khi ở chung không?",
  },
];

const introduction = {
  label: "lời chào mở đầu",
  draft: "Chào bạn, mình rất vui vì hai bên đã kết nối! Bạn còn đang tìm người ở ghép không? Nếu có, mình muốn trao đổi thêm về nhu cầu tìm phòng và thời điểm chuyển vào của hai bên.",
};

export async function prepareAssistantMessage({
  db, userId, sessionId, request, inviteId, consent, recipients,
}: {
  db: Database;
  userId: string;
  sessionId: string;
  request: string;
  inviteId?: string;
  consent: boolean;
  recipients: MessageRecipient[];
}): Promise<AssistantMessagingResult> {
  const parts = request.trim().match(/^(?:(?:cho|toi|voi)\s+)?(.*?)(?:\b(?:ve|de|hoi)\s+(.+))?$/);
  const name = (parts?.[1] ?? "").trim().replace(/[,;:]$/, "");
  const topic = topics.find(({ keywords }) => keywords.test(parts?.[2] ?? "")) ?? introduction;
  const exact = name ? recipients.filter((recipient) => stripVietnameseDiacritics(recipient.name) === name) : [];
  const candidates = exact.length || !name
    ? exact
    : recipients.filter((recipient) => stripVietnameseDiacritics(recipient.name).includes(name));
  const recipient = inviteId
    ? recipients.find((item) => item.invite_id === inviteId)
    : candidates.length === 1 ? candidates[0] : undefined;
  if (!recipient) {
    const choices = candidates.length > 1 ? candidates : recipients;
    return {
      type: "message_recipients",
      text: choices.length
        ? choices.length > 10
          ? "Chọn một trong các kết nối gần đây hoặc nhập tên người bạn muốn nhắn."
          : "Chọn một cuộc kết nối đã chấp nhận để soạn tin nhắn."
        : "Bạn cần một kết nối đã được cả hai chấp nhận và còn có thể nhắn tin.",
      recipients: choices.slice(0, 10),
      prompt: `Soạn tin nhắn về ${topic.label}`,
    };
  }

  const generated = consent ? await callModel<string>(db, userId, {
    task: "assistant-message-draft",
    system: "Soạn một tin nhắn tiếng Việt ngắn, lịch sự để hai người tìm bạn ở ghép trao đổi. Chỉ dùng chủ đề đã cho, không bịa tên, lịch hẹn, số tiền hay thông tin về hai người. Không suy đoán giới tính, tuổi, tôn giáo, sức khỏe, xu hướng tính dục, dân tộc, nhân cách hoặc độ an toàn.",
    payload: { chu_de: topic.label },
    schema: { type: "OBJECT", required: ["body"], properties: { body: { type: "STRING" } } },
    validate(value) {
      if (!value || typeof value !== "object" || !("body" in value) || typeof value.body !== "string") return null;
      const message = value.body.trim();
      return message.length > 0 && message.length <= 1500 && !scrubPII(message).removed.length ? message : null;
    },
  }) : null;

  const token = randomUUID();
  const created = now();
  const expires = created + 15 * 60;
  await db.write(async (tx) => {
    await tx.run("DELETE FROM assistant_actions WHERE user_id=? AND expires<=?", userId, created);
    await tx.run(
      "INSERT INTO assistant_actions(id,user_id,action_type,target_id,payload,created,expires) VALUES(?,?,?,?,?,?,?)",
      token, userId, "send_message", recipient.invite_id, sessionId, created, expires,
    );
  });
  return {
    type: "message_draft",
    text: "Bạn có thể sửa bản nháp trước khi xác nhận gửi.",
    draft: {
      confirmation_token: token, invite_id: recipient.invite_id, recipient_name: recipient.name,
      body: generated?.data ?? topic.draft, source: generated ? "model" : "rules", expires_at: expires,
    },
  };
}
