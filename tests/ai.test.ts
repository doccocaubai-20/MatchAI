import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { test, type TestContext } from "node:test";
import { openDatabase } from "../src/db.js";
import { localQueries } from "../src/queries.js";
import {
  callModel,
  geminiEndpoint,
  resetAiStateForTesting,
  scrubPII,
  suggest,
} from "../src/ai.js";
import { DEFAULT_H } from "../src/matching.js";

type StubRequest = {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
  body: string;
  json?: any;
};

type StubResponse = {
  status?: number;
  headers?: Record<string, string>;
  body?: any;
};

export async function startGeminiStub(
  handler: (req: StubRequest) => StubResponse | Promise<StubResponse>,
) {
  const requests: StubRequest[] = [];
  const server = http.createServer(async (req, res) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", async () => {
      let json: any;
      try {
        json = JSON.parse(raw);
      } catch {}
      const recorded: StubRequest = {
        method: req.method ?? "POST",
        url: req.url ?? "/",
        headers: req.headers,
        body: raw,
        json,
      };
      requests.push(recorded);
      try {
        const resp = await handler(recorded);
        const status = resp.status ?? 200;
        const headers = resp.headers ?? { "Content-Type": "application/json" };
        res.writeHead(status, headers);
        const bodyStr =
          typeof resp.body === "string"
            ? resp.body
            : JSON.stringify(resp.body ?? {});
        res.end(bodyStr);
      } catch (err: any) {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end(err?.message ?? "Internal Server Error");
      }
    });
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    requests,
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}

function createTestDb(t: TestContext) {
  const connection = openDatabase(":memory:");
  t.after(() => connection.db.close());
  return localQueries(connection);
}

function restoreEnv(t: TestContext) {
  const saved = { ...process.env };
  t.after(() => {
    process.env = { ...saved };
    resetAiStateForTesting();
  });
  resetAiStateForTesting();
}

test("geminiEndpoint handles trailing slashes and unset env correctly", (t) => {
  restoreEnv(t);

  delete process.env.GEMINI_BASE_URL;
  assert.equal(
    geminiEndpoint(),
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
  );

  process.env.GEMINI_BASE_URL = "";
  assert.equal(
    geminiEndpoint(),
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
  );

  process.env.GEMINI_BASE_URL = "   ";
  assert.equal(
    geminiEndpoint(),
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
  );

  process.env.GEMINI_BASE_URL = "http://127.0.0.1:9090";
  assert.equal(
    geminiEndpoint(),
    "http://127.0.0.1:9090/v1beta/models/gemini-3.5-flash-lite:generateContent",
  );

  process.env.GEMINI_BASE_URL = "http://127.0.0.1:9090///";
  assert.equal(
    geminiEndpoint(),
    "http://127.0.0.1:9090/v1beta/models/gemini-3.5-flash-lite:generateContent",
  );
});

test("callModel returns valid data and logs ai_events when stub returns matching schema", async (t) => {
  restoreEnv(t);
  const db = createTestDb(t);

  type Extracted = { budget: number; area: string };
  const stub = await startGeminiStub(() => ({
    body: {
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [{ text: JSON.stringify({ budget: 2000, area: "Hà Đông" }) }],
          },
        },
      ],
    },
  }));
  t.after(() => stub.close());

  process.env.GEMINI_BASE_URL = stub.baseUrl;
  process.env.GEMINI_API_KEY = "test-api-key";

  const result = await callModel<Extracted>(db, "user-alice", {
    task: "test_schema_ok",
    system: "Trích xuất hồ sơ",
    payload: { raw: "Tìm phòng Hà Đông 2 triệu" },
    schema: {
      type: "object",
      properties: { budget: { type: "number" }, area: { type: "string" } },
      required: ["budget", "area"],
    },
    validate: (data: any) => {
      if (typeof data?.budget === "number" && typeof data?.area === "string") {
        return data as Extracted;
      }
      return null;
    },
  });

  assert(result !== null);
  assert.equal(result.source, "model");
  assert.deepEqual(result.data, { budget: 2000, area: "Hà Đông" });
  assert.equal(stub.requests.length, 1);
  assert.equal(stub.requests[0].headers["x-goog-api-key"], "test-api-key");

  // Kiểm tra bảng ai_events
  const events = await db.all<{ task: string; source: string; ok: number; latency_ms: number }>(
    "SELECT task, source, ok, latency_ms FROM ai_events WHERE task=?",
    "test_schema_ok",
  );
  assert.equal(events.length, 1);
  assert.equal(events[0].source, "model");
  assert.equal(events[0].ok, 1);
  assert(events[0].latency_ms >= 0);
});

test("callModel returns null and logs invalid when JSON is malformed or validation fails", async (t) => {
  restoreEnv(t);
  const db = createTestDb(t);

  let responseText = "Not a JSON text";
  const stub = await startGeminiStub(() => ({
    body: {
      candidates: [
        {
          finishReason: "STOP",
          content: { parts: [{ text: responseText }] },
        },
      ],
    },
  }));
  t.after(() => stub.close());

  process.env.GEMINI_BASE_URL = stub.baseUrl;
  process.env.GEMINI_API_KEY = "test-api-key";

  // Case 1: JSON không parse được
  const res1 = await callModel(db, "user-1", {
    task: "test_malformed_json",
    system: "system",
    payload: {},
    schema: { type: "object" },
  });
  assert.equal(res1, null);
  const ev1 = await db.all<{ source: string; ok: number }>(
    "SELECT source, ok FROM ai_events WHERE task=?",
    "test_malformed_json",
  );
  assert.equal(ev1.length, 1);
  assert.equal(ev1[0].source, "invalid");
  assert.equal(ev1[0].ok, 0);

  // Case 2: JSON hợp lệ nhưng validate trả null
  responseText = JSON.stringify({ budget: "hai trieu" });
  const res2 = await callModel(db, "user-2", {
    task: "test_validate_fail",
    system: "system",
    payload: {},
    schema: { type: "object" },
    validate: (data: any) => (typeof data?.budget === "number" ? data : null),
  });
  assert.equal(res2, null);
  const ev2 = await db.all<{ source: string; ok: number }>(
    "SELECT source, ok FROM ai_events WHERE task=?",
    "test_validate_fail",
  );
  assert.equal(ev2.length, 1);
  assert.equal(ev2[0].source, "invalid");
  assert.equal(ev2[0].ok, 0);
});

test("callModel pauses on HTTP 429 and does not send network request on next call", async (t) => {
  restoreEnv(t);
  const db = createTestDb(t);

  const stub = await startGeminiStub(() => ({
    status: 429,
    body: { error: { message: "Quota exceeded" } },
  }));
  t.after(() => stub.close());

  process.env.GEMINI_BASE_URL = stub.baseUrl;
  process.env.GEMINI_API_KEY = "test-api-key";

  // Lần 1: gặp 429
  const res1 = await callModel(db, "user-pause-1", {
    task: "test_429",
    system: "system",
    payload: {},
  });
  assert.equal(res1, null);
  assert.equal(stub.requests.length, 1);

  const ev1 = await db.all<{ source: string; ok: number }>(
    "SELECT source, ok FROM ai_events WHERE task=?",
    "test_429",
  );
  assert.equal(ev1.length, 1);
  assert.equal(ev1[0].source, "http_429");
  assert.equal(ev1[0].ok, 0);

  // Lần 2: trong thời gian pause (5 phút) -> không gửi request tới stub
  const res2 = await callModel(db, "user-pause-2", {
    task: "test_paused_call",
    system: "system",
    payload: {},
  });
  assert.equal(res2, null);
  assert.equal(stub.requests.length, 1); // Vẫn chỉ là 1 request từ lần trước!

  const ev2 = await db.all<{ source: string; ok: number }>(
    "SELECT source, ok FROM ai_events WHERE task=?",
    "test_paused_call",
  );
  assert.equal(ev2.length, 1);
  assert.equal(ev2[0].source, "paused");
  assert.equal(ev2[0].ok, 0);
});

test("callModel returns null and logs no_key when GEMINI_API_KEY is missing, empty or whitespace", async (t) => {
  restoreEnv(t);
  const db = createTestDb(t);

  const stub = await startGeminiStub(() => ({ body: {} }));
  t.after(() => stub.close());
  process.env.GEMINI_BASE_URL = stub.baseUrl;

  // Case d: không có key
  delete process.env.GEMINI_API_KEY;
  const resD = await callModel(db, "user-no-key", {
    task: "test_no_key",
    system: "sys",
    payload: {},
  });
  assert.equal(resD, null);
  assert.equal(stub.requests.length, 0);
  const evD = await db.all<{ source: string; ok: number }>(
    "SELECT source, ok FROM ai_events WHERE task=?",
    "test_no_key",
  );
  assert.equal(evD.length, 1);
  assert.equal(evD[0].source, "no_key");
  assert.equal(evD[0].ok, 0);

  // Case e1: key rỗng ""
  process.env.GEMINI_API_KEY = "";
  const resE1 = await callModel(db, "user-empty-key", {
    task: "test_empty_key",
    system: "sys",
    payload: {},
  });
  assert.equal(resE1, null);
  assert.equal(stub.requests.length, 0);
  const evE1 = await db.all<{ source: string; ok: number }>(
    "SELECT source, ok FROM ai_events WHERE task=?",
    "test_empty_key",
  );
  assert.equal(evE1.length, 1);
  assert.equal(evE1[0].source, "no_key");

  // Case e2: key chỉ có khoảng trắng "   "
  process.env.GEMINI_API_KEY = "   ";
  const resE2 = await callModel(db, "user-space-key", {
    task: "test_space_key",
    system: "sys",
    payload: {},
  });
  assert.equal(resE2, null);
  assert.equal(stub.requests.length, 0);
  const evE2 = await db.all<{ source: string; ok: number }>(
    "SELECT source, ok FROM ai_events WHERE task=?",
    "test_space_key",
  );
  assert.equal(evE2.length, 1);
  assert.equal(evE2[0].source, "no_key");
});

test("callModel enforces AI_ACCOUNT_LIMIT and logs limit", async (t) => {
  restoreEnv(t);
  const db = createTestDb(t);

  const stub = await startGeminiStub(() => ({
    body: {
      candidates: [
        {
          finishReason: "STOP",
          content: { parts: [{ text: "Trả lời thành công." }] },
        },
      ],
    },
  }));
  t.after(() => stub.close());

  process.env.GEMINI_BASE_URL = stub.baseUrl;
  process.env.GEMINI_API_KEY = "valid-key";
  process.env.AI_ACCOUNT_LIMIT = "2"; // Đặt giới hạn 2 lượt cho tài khoản

  // Lần 1: thành công
  const res1 = await callModel(db, "user-limit-check", {
    task: "task_limit_1",
    system: "sys",
    payload: {},
  });
  assert(res1 !== null);
  assert.equal(res1.source, "model");

  // Lần 2: thành công
  const res2 = await callModel(db, "user-limit-check", {
    task: "task_limit_2",
    system: "sys",
    payload: {},
  });
  assert(res2 !== null);
  assert.equal(res2.source, "model");

  // Lần 3: vượt hạn mức (đã dùng 2 / 2) -> trả null, không gửi mạng
  const res3 = await callModel(db, "user-limit-check", {
    task: "task_limit_3",
    system: "sys",
    payload: {},
  });
  assert.equal(res3, null);
  assert.equal(stub.requests.length, 2);

  const ev3 = await db.all<{ source: string; ok: number }>(
    "SELECT source, ok FROM ai_events WHERE task=?",
    "task_limit_3",
  );
  assert.equal(ev3.length, 1);
  assert.equal(ev3[0].source, "limit");
  assert.equal(ev3[0].ok, 0);
});

test("suggest() returns rules when no key and model when stub returns text", async (t) => {
  restoreEnv(t);
  const db = createTestDb(t);

  const stub = await startGeminiStub(() => ({
    body: {
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [{ text: "Mình là người hòa đồng, tôn trọng không gian chung." }],
          },
        },
      ],
    },
  }));
  t.after(() => stub.close());

  process.env.GEMINI_BASE_URL = stub.baseUrl;

  const input = {
    task: "bio" as const,
    facts: {
      habits: DEFAULT_H,
      budget_min: 1500,
      budget_max: 2500,
      move_days: 15,
    },
  };

  // 1. Không có key -> fallback rules
  delete process.env.GEMINI_API_KEY;
  const fallbackRes = await suggest(db, "user-bio-1", input);
  assert.equal(fallbackRes.source, "rules");
  assert.match(fallbackRes.text, /ngân sách/);

  // 2. Có key -> dùng model
  process.env.GEMINI_API_KEY = "test-key";
  const modelRes = await suggest(db, "user-bio-1", input);
  assert.equal(modelRes.source, "model");
  assert.match(modelRes.text, /Mình là người hòa đồng/);
});

test("requests sent to Gemini stub do not contain user identifiers or PII", async (t) => {
  restoreEnv(t);
  const db = createTestDb(t);

  const stub = await startGeminiStub(() => ({
    body: {
      candidates: [
        {
          finishReason: "STOP",
          content: { parts: [{ text: "Nội dung phản hồi" }] },
        },
      ],
    },
  }));
  t.after(() => stub.close());

  process.env.GEMINI_BASE_URL = stub.baseUrl;
  process.env.GEMINI_API_KEY = "test-key";

  const userId = "alice-secret-user-id-9999";
  const userName = "Nguyễn Thị Thu Hà";
  const userEmail = "thuha.ptit@gmail.com";

  await suggest(db, userId, {
    task: "bio",
    facts: {
      habits: DEFAULT_H,
      budget_min: 2000,
      budget_max: 3000,
      move_days: 10,
    },
  });

  assert.equal(stub.requests.length, 1);
  const requestBody = stub.requests[0].body;

  assert(!requestBody.includes(userId));
  assert(!requestBody.includes(userName));
  assert(!requestBody.includes(userEmail));
});

test("scrubPII filters emails, URLs, phones, long numbers and preserves prices/times/years", () => {
  const cases: {
    input: string;
    expectedText: string;
    expectedRemoved: string[];
  }[] = [
    // 1. SĐT dạng dấu chấm
    {
      input: "Liên hệ qua 0912.345.678 khi bạn rảnh",
      expectedText: "Liên hệ qua [đã ẩn] khi bạn rảnh",
      expectedRemoved: ["số điện thoại"],
    },
    // 2. SĐT dạng +84 có dấu gạch ngang
    {
      input: "Nhắn Zalo số +84-912-345-678 nhé",
      expectedText: "Nhắn Zalo số [đã ẩn] nhé",
      expectedRemoved: ["số điện thoại"],
    },
    // 3. SĐT dạng 09xx có khoảng trắng
    {
      input: "Số điện thoại của mình là 0912 345 678",
      expectedText: "Số điện thoại của mình là [đã ẩn]",
      expectedRemoved: ["số điện thoại"],
    },
    // 4. SĐT dạng +84 có khoảng trắng
    {
      input: "Gọi cho mình +84 912 345 678 lúc nào cũng được",
      expectedText: "Gọi cho mình [đã ẩn] lúc nào cũng được",
      expectedRemoved: ["số điện thoại"],
    },
    // 5. SĐT dạng 84 viết liền hoặc gạch ngang
    {
      input: "Hoặc số 84912345678 trao đổi thêm",
      expectedText: "Hoặc số [đã ẩn] trao đổi thêm",
      expectedRemoved: ["số điện thoại"],
    },
    // 6. Email cá nhân
    {
      input: "Gửi chi tiết hợp đồng qua email nguyenvana@gmail.com giúp mình",
      expectedText: "Gửi chi tiết hợp đồng qua email [đã ẩn] giúp mình",
      expectedRemoved: ["email"],
    },
    // 7. URL Facebook / Nhóm
    {
      input: "Link bài viết: https://facebook.com/groups/oghep/posts/123456789.",
      expectedText: "Link bài viết: [đã ẩn].",
      expectedRemoved: ["liên kết"],
    },
    // 8. URL rút gọn (bit.ly, zalo.me)
    {
      input: "Xem ảnh phòng ở bit.ly/phong-tro hoặc kết bạn zalo.me/g/roommate2026",
      expectedText: "Xem ảnh phòng ở [đã ẩn] hoặc kết bạn [đã ẩn]",
      expectedRemoved: ["liên kết"],
    },
    // 9. Dãy số từ 9 chữ số trở lên (STK ngân hàng, CCCD)
    {
      input: "Số CCCD 001201012345, STK Vietcombank 190365789123456",
      expectedText: "Số CCCD [đã ẩn], STK Vietcombank [đã ẩn]",
      expectedRemoved: ["dãy số nhạy cảm"],
    },
    // 10. Giá tiền, tiền cọc và số phòng phải giữ NGUYÊN (yêu cầu chi tiết mục 5)
    {
      input: "Tiền cọc 840.000đ, tiền phòng 1.500.000 đồng, phòng 0912",
      expectedText: "Tiền cọc 840.000đ, tiền phòng 1.500.000 đồng, phòng 0912",
      expectedRemoved: [],
    },
    // 11. Các dạng giá tiền viết tắt, giờ giấc, năm phải giữ NGUYÊN
    {
      input: "Giá 2tr5 hoặc 2-3tr, 1,5 triệu vào lúc 23:00 năm 2026",
      expectedText: "Giá 2tr5 hoặc 2-3tr, 1,5 triệu vào lúc 23:00 năm 2026",
      expectedRemoved: [],
    },
    // 12. Hỗn hợp nhiều loại PII trong cùng 1 đoạn
    {
      input: "Em là sinh viên, liên hệ em qua 0987.654.321 hoặc sv@ptit.edu.vn, link fb.com/myprofile. Cọc 1.500.000 đồng.",
      expectedText: "Em là sinh viên, liên hệ em qua [đã ẩn] hoặc [đã ẩn], link [đã ẩn]. Cọc 1.500.000 đồng.",
      expectedRemoved: ["email", "liên kết", "số điện thoại"],
    },
    // 13. STK viết cách quãng bằng khoảng trắng hoặc gạch ngang
    {
      input: "STK 1234 5678 9012 VCB",
      expectedText: "STK [đã ẩn] VCB",
      expectedRemoved: ["dãy số nhạy cảm"],
    },
    {
      input: "Số tài khoản 1234-5678-9012",
      expectedText: "Số tài khoản [đã ẩn]",
      expectedRemoved: ["dãy số nhạy cảm"],
    },
    // 14. Số tiền lớn có đ/đồng theo sau phải giữ NGUYÊN
    {
      input: "Giá bán 1.500.000.000đ hoặc 2.500.000 đồng",
      expectedText: "Giá bán 1.500.000.000đ hoặc 2.500.000 đồng",
      expectedRemoved: [],
    },
  ];

  for (const c of cases) {
    const res = scrubPII(c.input);
    assert.equal(res.text, c.expectedText, `Sai khi scrub text: "${c.input}"`);
    for (const item of c.expectedRemoved) {
      assert(
        res.removed.includes(item),
        `Thiếu nhãn "${item}" trong removed của câu: "${c.input}"`,
      );
    }
    if (c.expectedRemoved.length === 0) {
      assert.equal(
        res.removed.length,
        0,
        `Không được có nhãn removed khi câu an toàn: "${c.input}", nhận được: ${JSON.stringify(res.removed)}`,
      );
    }
  }
});
