/** Gửi email xác thực / đặt lại mật khẩu qua Resend REST API hoặc ghi log ở môi trường phát triển. */

export type MailDeliveryMode = "email" | "console" | "unavailable";

export interface ResetEmailPayload {
  email: string;
  name: string;
  resetUrl: string;
  production: boolean;
}

const DEFAULT_RESEND_URL = "https://api.resend.com/emails";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return char;
    }
  });
}

function mailConfig() {
  const apiKey = process.env.RESEND_API_KEY?.trim() ?? "";
  const from = process.env.MAIL_FROM?.trim() ?? "";
  const endpoint = process.env.RESEND_API_URL?.trim() || DEFAULT_RESEND_URL;
  return { apiKey, from, endpoint };
}

export function emailDeliveryMode(production: boolean): MailDeliveryMode {
  const { apiKey, from } = mailConfig();
  if (apiKey && from) return "email";
  return production ? "unavailable" : "console";
}

export async function sendPasswordResetEmail(payload: ResetEmailPayload): Promise<void> {
  const { apiKey, from, endpoint } = mailConfig();
  if (!apiKey || !from) {
    if (!payload.production) {
      console.log(
        `[Quên mật khẩu - Dev] Email: ${payload.email} | Liên kết đặt lại (30 phút): ${payload.resetUrl}`,
      );
    }
    return;
  }

  const safeName = escapeHtml(payload.name || "bạn");
  const safeUrl = escapeHtml(payload.resetUrl);
  const subject = "Đặt lại mật khẩu RoommateMatch";
  const text = [
    `Chào ${payload.name || "bạn"},`,
    "",
    "Bạn (hoặc ai đó) vừa yêu cầu đặt lại mật khẩu cho tài khoản RoommateMatch.",
    "Mở liên kết dưới đây trong vòng 30 phút để nhập và xác nhận mật khẩu mới:",
    payload.resetUrl,
    "",
    "Nếu không phải bạn yêu cầu, hãy bỏ qua email này. Mật khẩu hiện tại vẫn được giữ nguyên.",
  ].join("\n");

  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 540px; margin: 0 auto; color: #11211d; line-height: 1.6;">
      <h2 style="color: #062e27; margin-bottom: 12px;">Đặt lại mật khẩu RoommateMatch</h2>
      <p>Chào <strong>${safeName}</strong>,</p>
      <p>Bạn vừa yêu cầu đặt lại mật khẩu cho tài khoản RoommateMatch. Bấm vào nút bên dưới (có hiệu lực trong <strong>30 phút</strong>, dùng một lần) để nhập và xác nhận mật khẩu mới:</p>
      <p style="margin: 22px 0;">
        <a href="${safeUrl}" style="display: inline-block; background: #0d7a67; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 20px; border-radius: 10px;">
          Đặt lại mật khẩu mới
        </a>
      </p>
      <p style="font-size: 13px; color: #4b5e58;">Nếu nút không hoạt động, hãy sao chép đường dẫn sau vào trình duyệt:<br>
        <span style="word-break: break-all;">${safeUrl}</span>
      </p>
      <p style="font-size: 12px; color: #64748b;">Nếu bạn không yêu cầu thao tác này, vui lòng bỏ qua email.</p>
    </div>
  `.trim();

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [payload.email],
        subject,
        text,
        html,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      console.error(`Resend request failed with HTTP ${response.status}`);
    }
  } catch (error) {
    console.error(
      "Không thể gửi email đặt lại mật khẩu",
      error instanceof Error ? error.name : "unknown",
    );
  }
}
