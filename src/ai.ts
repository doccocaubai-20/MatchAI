import type { Profile, Ratings } from "./matching.js";
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { HABITS } from "./matching.js";
import { now } from "./db.js";
import type { Database } from "./queries.js";

const MODEL = "gemini-3.5-flash-lite";
const ACCOUNT_LIMIT = 5;
const GLOBAL_LIMIT = 50;
const DAY = 86400;

export const traitLabels = {
  sleep: "giờ giấc",
  clean: "mức độ gọn gàng",
  guests: "tần suất đón khách",
  pets: "sinh hoạt với thú cưng",
} as const;

export type BioFacts = Pick<
  Profile,
  "habits" | "budget_min" | "budget_max" | "move_days"
>;
type MatchFacts = {
  score: number;
  eligible: boolean;
  reasons: string[];
  traits: { label: string; withinRange: boolean }[];
};
type StarterFacts = { yours: Ratings; theirs: Ratings };
export type Assistance =
  | { task: "bio"; facts: BioFacts }
  | { task: "match"; facts: MatchFacts }
  | { task: "starter" | "questions"; facts: StarterFacts };

export type Suggestion = { text: string; source: "model" | "rules" };

function bioSummary({ move_days, budget_min, budget_max }: BioFacts) {
  const formatter = new Intl.NumberFormat("vi-VN");
  const budget = `${formatter.format(budget_min * 1000)}–${formatter.format(budget_max * 1000)} đồng/tháng`;
  const timing =
    move_days === 0
      ? "có thể chuyển vào ngay"
      : `dự kiến chuyển sau khoảng ${move_days} ngày`;
  return `Mình đang tìm bạn ở ghép, ${timing}, với ngân sách ${budget}.`;
}

function starterTopic({ yours, theirs }: StarterFacts) {
  return HABITS.reduce((best, key) =>
    Math.abs(yours[key] - theirs[key]) > Math.abs(yours[best] - theirs[best])
      ? key
      : best,
  );
}

function fallback(input: Assistance): Suggestion {
  if (input.task === "bio") {
    const { habits } = input.facts;
    const sleep =
      habits.sleep < 3
        ? "Mình thường ngủ sớm"
        : habits.sleep > 3
          ? "Mình thường ngủ muộn"
          : "Giờ ngủ của mình ở mức vừa phải";
    const clean =
      habits.clean >= 4 ? " và thích giữ không gian chung gọn gàng" : "";
    return {
      source: "rules",
      text: `${bioSummary(input.facts)} ${sleep}${clean}. Mình muốn trao đổi trước về giờ giấc, việc nhà và cách chia chi phí để cả hai thấy thoải mái.`,
    };
  }
  if (input.task === "match") {
    const { score, eligible, reasons, traits } = input.facts;
    const fits = traits
      .filter((item) => item.withinRange)
      .map((item) => item.label);
    const discuss = traits
      .filter((item) => !item.withinRange)
      .map((item) => item.label);
    const lines = [
      `Điểm tương thích theo hồ sơ là ${score}/100. ${eligible ? "Hai hồ sơ đủ điều kiện gửi lời mời." : "Hai hồ sơ hiện chưa đủ điều kiện gửi lời mời."}`,
    ];
    if (fits.length)
      lines.push(`Nằm trong khoảng bạn chấp nhận: ${fits.join(", ")}.`);
    if (reasons.length)
      lines.push(`Điều kiện cần xem lại: ${reasons.join(", ")}.`);
    lines.push(
      discuss.length
        ? `Nếu có cơ hội trao đổi, hãy hỏi cụ thể về ${discuss.join(", ")}.`
        : "Khi trò chuyện, hãy thống nhất tiền phòng, lịch dọn dẹp và thời điểm chuyển vào.",
    );
    return { source: "rules", text: lines.join("\n") };
  }
  const prompts = {
    sleep:
      "Bạn thường ngủ và thức dậy lúc mấy giờ? Mình có thể thống nhất giờ giữ yên tĩnh trước khi ở chung không?",
    clean:
      "Bạn muốn chia việc dọn dẹp và giữ khu vực chung gọn gàng như thế nào?",
    guests:
      "Bạn thường có khách đến chơi không? Mình muốn cùng thống nhất cách báo trước khi có khách.",
    pets: "Bạn mong đợi điều gì về việc nuôi thú cưng và giữ sạch khu vực chung khi ở ghép?",
  };
  const priority = starterTopic(input.facts);
  if (input.task === "questions")
    return {
      source: "rules",
      text: [
        "1. Tiền phòng, điện nước và các khoản phí khác được tính và chia như thế nào?",
        "2. Tiền cọc là bao nhiêu, ai giữ và điều kiện hoàn cọc ghi ở đâu?",
        "3. Ai đứng tên hợp đồng và cần báo trước bao lâu khi chuyển đi?",
        `4. ${prompts[priority]}`,
      ].join("\n"),
    };
  return {
    source: "rules",
    text: `Chào bạn! Mình muốn tìm hiểu thêm trước khi quyết định ở ghép. ${prompts[priority]}`,
  };
}

const instructions = {
  bio: "Viết tiếp lời giới thiệu của một người đang tìm bạn ở ghép bằng 2 câu ngôi thứ nhất, tối đa 350 ký tự. Chỉ mô tả thói quen được cung cấp và điều nên trao đổi trước khi sống chung. Bỏ qua ngân sách và ngày chuyển vào vì ứng dụng sẽ thêm riêng. Không tự bịa thông tin.",
  match:
    "Viết tối đa 3 câu ngắn: một điểm phù hợp nếu có, một điểm cần hỏi thêm, và một câu hỏi thực tế. Tôn trọng điều kiện đủ hoặc chưa đủ để gửi lời mời. Không suy đoán thông tin riêng, độ an toàn hay nêu điểm số.",
  starter:
    "Viết một tin nhắn mở đầu lịch sự, tối đa 3 câu, với một câu hỏi cụ thể theo chủ đề. Không giả định người nhận có thói quen cụ thể, không yêu cầu thông tin liên hệ, địa chỉ hoặc chuyển tiền.",
  questions:
    "Viết đúng 4 câu hỏi bằng tiếng Việt để người tìm bạn ở ghép mang đi xem phòng. Mỗi câu trên một dòng, đánh số 1–4. Hỏi lần lượt về tổng chi phí hàng tháng, điều kiện hoàn cọc, người đứng tên hợp đồng và thói quen theo chủ đề cung cấp. Không giả định câu trả lời, không nêu giá hoặc tư vấn pháp luật.",
} as const;

// Send generic writing cues. Keep account identifiers, full profiles, dates, budgets and chat inside RoommateMatch.
function writingCues(input: Assistance) {
  if (input.task === "bio") {
    const { sleep, clean } = input.facts.habits;
    return {
      gio_ngu:
        sleep < 3
          ? "thường ngủ sớm"
          : sleep > 3
            ? "thường ngủ muộn"
            : "giờ ngủ ở mức vừa phải",
      gon_gang:
        clean >= 4
          ? "thích không gian chung gọn gàng"
          : "muốn thống nhất cách dọn dẹp",
    };
  }
  if (input.task === "match")
    return {
      du_dieu_kien_gui_loi_moi: input.facts.eligible,
      chu_de: input.facts.traits,
    };
  return { chu_de: traitLabels[starterTopic(input.facts)] };
}

export function geminiEndpoint(): string {
  const raw = process.env.GEMINI_BASE_URL?.trim();
  const base = raw
    ? raw.replace(/\/+$/, "")
    : "https://generativelanguage.googleapis.com";
  return `${base}/v1beta/models/${MODEL}:generateContent`;
}

function getEnvInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

async function reserveRequest(db: Database, userId: string): Promise<boolean> {
  const accountLimit = getEnvInt("AI_ACCOUNT_LIMIT", ACCOUNT_LIMIT);
  const globalLimit = getEnvInt("AI_GLOBAL_LIMIT", GLOBAL_LIMIT);
  const day = Math.floor(now() / DAY);
  const account = createHash("sha256").update(userId).digest("hex");
  return db.write(async (tx) => {
    await tx.run("DELETE FROM ai_usage WHERE day<?", day);
    const counts = await tx.get<{ total: number; personal: number }>(
      `SELECT COALESCE(SUM(requests),0) AS total,
         COALESCE(SUM(CASE WHEN user_id=? THEN requests ELSE 0 END),0) AS personal
       FROM ai_usage WHERE day=?`,
      account,
      day,
    );
    if (
      !counts ||
      counts.total >= globalLimit ||
      counts.personal >= accountLimit
    )
      return false;
    await tx.run(
      `INSERT INTO ai_usage(day,user_id,requests) VALUES(?,?,1)
      ON CONFLICT(day,user_id) DO UPDATE SET requests=requests+1`,
      day,
      account,
    );
    return true;
  });
}

let pauseUntil = 0;

/**
 * Đặt lại trạng thái pauseUntil về 0.
 * CHỈ DÙNG TRONG TEST để cô lập trạng thái giữa các ca kiểm thử.
 * Không gọi hàm này trong bất kỳ mã nguồn ứng dụng nào (src/).
 */
export function resetAiStateForTesting(): void {
  pauseUntil = 0;
}

export function scrubPII(text: string): { text: string; removed: string[] } {
  let result = text;
  const removedSet = new Set<string>();

  // 1. Email
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  if (emailRegex.test(result)) {
    removedSet.add("email");
    result = result.replace(emailRegex, "[đã ẩn]");
  }

  // 2. URL (http/https, www., các link rút gọn như bit.ly, tinyurl, t.co, zalo.me, fb.com, facebook.com)
  const urlRegex =
    /(?:https?:\/\/[^\s]+|www\.[^\s]+|(?:bit\.ly|tinyurl\.com|t\.co|zalo\.me|fb\.com|facebook\.com)\/[^\s]+)/gi;
  if (urlRegex.test(result)) {
    removedSet.add("liên kết");
    result = result.replace(urlRegex, (match) => {
      const trailingPunct = match.match(/[.,;:?!)]+$/);
      if (trailingPunct) {
        return "[đã ẩn]" + trailingPunct[0];
      }
      return "[đã ẩn]";
    });
  }

  // 3. Số điện thoại Việt Nam (0xxxxxxxxx, +84..., 84..., có dấu cách, chấm hoặc gạch ngang xen giữa)
  // Ranh giới: không nằm giữa dãy số dài hơn, đúng độ dài "0" + 9 chữ số hoặc "84"/"+84" + 9 chữ số
  const phoneRegex =
    /(?<!\d|\+)(?:\+84|84|0)[-.\s]?[1-9](?:[-.\s]?\d){8}(?!\d)/g;
  if (phoneRegex.test(result)) {
    removedSet.add("số điện thoại");
    result = result.replace(phoneRegex, "[đã ẩn]");
  }

  // 4. Dãy từ 9 chữ số trở lên (CCCD, STK ngân hàng...)
  // Hoặc các nhóm 3-4 chữ số cách nhau bằng dấu cách, chấm, gạch ngang có tổng từ 9 chữ số trở lên,
  // và KHÔNG có "đ", "đồng", "vnd", "vnđ", "k", "tr", "triệu" theo sau.
  const currencySuffix = /^[\s]*(?:đ|đồng|vnd|vnđ|k|tr|triệu)(?:[\s.,;:?!)]|$)/i;
  const sensitivePattern = /(?<!\d[-.\s]?|\+)(?:\d{9,}|\d{3,4}(?:[-.\s]\d{3,4})+)(?![-.\s]?\d)/g;
  result = result.replace(sensitivePattern, (match, offset, fullText) => {
    const digitsOnly = match.replace(/\D/g, "");
    if (digitsOnly.length < 9) return match;

    const after = fullText.slice(offset + match.length);
    if (currencySuffix.test(after)) {
      return match;
    }

    removedSet.add("dãy số nhạy cảm");
    return "[đã ẩn]";
  });

  return { text: result, removed: Array.from(removedSet) };
}

export type ModelImagePart = {
  mimeType: string;
  data: string; // base64 without data: prefix
};

export type ModelOptions<T> = {
  task: string;
  system: string;
  payload: unknown;
  images?: ModelImagePart[];
  schema?: object;
  maxOutputTokens?: number;
  validate?: (data: unknown) => T | null;
};

export async function callModel<T = string>(
  db: Database,
  userId: string,
  options: ModelOptions<T>,
): Promise<{ data: T; source: "model" } | null> {
  const start = Date.now();
  let logged = false;

  async function logEvent(source: string, ok: number) {
    if (logged) return;
    logged = true;
    try {
      const latencyMs = Date.now() - start;
      await db.run(
        "INSERT INTO ai_events(id,task,source,ok,latency_ms,created) VALUES(?,?,?,?,?,?)",
        randomUUID(),
        options.task,
        source,
        ok,
        latencyMs,
        now(),
      );
    } catch {
      // Bọc try/catch: lỗi ghi log không được làm hỏng luồng chính
    }
  }

  // 1. Kiểm tra key
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    await logEvent("no_key", 0);
    return null;
  }

  // 2. Kiểm tra tạm dừng
  if (Date.now() < pauseUntil) {
    await logEvent("paused", 0);
    return null;
  }

  // 3. Trừ lượt (reserveRequest)
  if (!(await reserveRequest(db, userId))) {
    await logEvent("limit", 0);
    return null;
  }

  // 4. Gọi mạng
  try {
    const signal = AbortSignal.timeout(16000);
    const url = geminiEndpoint();
    const generationConfig: Record<string, unknown> = {
      maxOutputTokens: options.maxOutputTokens ?? 450,
    };
    if (options.schema) {
      generationConfig.responseMimeType = "application/json";
      generationConfig.responseSchema = options.schema;
    }
    const payloadText =
      typeof options.payload === "string"
        ? options.payload
        : JSON.stringify(options.payload);
    const userParts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [{ text: payloadText }];
    if (options.images?.length) {
      for (const img of options.images.slice(0, 2)) {
        if (img.mimeType && img.data) {
          userParts.push({
            inlineData: { mimeType: img.mimeType, data: img.data },
          });
        }
      }
    }

    const request = () =>
      fetch(url, {
        method: "POST",
        headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
        redirect: "error",
        signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: options.system }],
          },
          contents: [
            {
              role: "user",
              parts: userParts,
            },
          ],
          generationConfig,
        }),
      });

    let response: Response;
    try {
      response = await request();
    } catch (err: any) {
      const isTimeout =
        err?.name === "TimeoutError" ||
        err?.name === "AbortError" ||
        signal.aborted;
      await logEvent(isTimeout ? "timeout" : "network", 0);
      return null;
    }

    if (response.status === 503) {
      await response.body?.cancel();
      try {
        await delay(400 + Math.random() * 400, undefined, { signal });
        response = await request();
      } catch (err: any) {
        const isTimeout =
          err?.name === "TimeoutError" ||
          err?.name === "AbortError" ||
          signal.aborted;
        await logEvent(isTimeout ? "timeout" : "network", 0);
        return null;
      }
    }

    if (!response.ok) {
      console.warn("Gemini request failed", response.status);
      if ([400, 401, 403, 404, 429].includes(response.status)) {
        pauseUntil = Date.now() + 300_000;
      }
      await logEvent(`http_${response.status}`, 0);
      return null;
    }

    const completion = (await response.json()) as {
      candidates?: {
        finishReason?: string;
        content?: { parts?: { text?: unknown; thought?: boolean }[] };
      }[];
    };

    const candidate = completion.candidates?.[0];
    if (candidate?.finishReason !== "STOP") {
      console.warn("Gemini did not complete the suggestion");
      await logEvent("incomplete", 0);
      return null;
    }

    const text = candidate.content?.parts
      ?.flatMap((part) =>
        !part.thought && typeof part.text === "string" ? [part.text] : [],
      )
      .join("")
      .trim();

    if (!text) {
      await logEvent("incomplete", 0);
      return null;
    }

    let finalData: T;
    if (options.schema) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        await logEvent("invalid", 0);
        return null;
      }
      if (options.validate) {
        const valid = options.validate(parsed);
        if (valid === null || valid === undefined) {
          await logEvent("invalid", 0);
          return null;
        }
        finalData = valid;
      } else {
        finalData = parsed as T;
      }
    } else {
      if (options.validate) {
        const valid = options.validate(text);
        if (valid === null || valid === undefined) {
          await logEvent("invalid", 0);
          return null;
        }
        finalData = valid;
      } else {
        finalData = text as unknown as T;
      }
    }

    await logEvent("model", 1);
    return { data: finalData, source: "model" };
  } catch (err: any) {
    const isTimeout =
      err?.name === "TimeoutError" || err?.name === "AbortError";
    await logEvent(isTimeout ? "timeout" : "network", 0);
    return null;
  }
}

export async function suggest(
  db: Database,
  userId: string,
  input: Assistance,
): Promise<Suggestion> {
  const result = await callModel<string>(db, userId, {
    task: input.task,
    system: `Bạn là trợ lý tìm bạn ở ghép. Trả lời bằng tiếng Việt, văn bản thuần. ${instructions[input.task]}`,
    payload: writingCues(input),
    maxOutputTokens: 450,
  });

  if (!result) return fallback(input);

  const text = result.data;
  const output =
    input.task === "bio" ? bioSummary(input.facts) + " " + text : text;
  const maxLength =
    input.task === "match" || input.task === "questions" ? 1000 : 600;
  if (output.length > maxLength) {
    console.warn("Gemini suggestion exceeded the size limit");
    return fallback(input);
  }
  return { text: output, source: "model" };
}
