import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { test, type TestContext } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createApp } from "../src/server.js";
import { resetAiStateForTesting } from "../src/ai.js";
import { DEFAULT_H, DEFAULT_T, DEFAULT_W } from "../src/matching.js";
import type { AgreementState, SimulationState } from "../browser/api-types.js";

const password = "Password12345";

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

async function startGeminiStub(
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
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}

async function setupServer(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "roommate-agreement-test-"));
  const filename = join(root, "roommate.db");
  const { app, database } = createApp(filename, false);
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    database.db.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  const url = `http://127.0.0.1:${address.port}`;

  function session() {
    let cookie: string | undefined;
    return async function call<T = unknown>(
      method: string,
      path: string,
      payload?: object,
      status = 200,
    ): Promise<T> {
      const headers = new Headers();
      if (cookie) headers.set("Cookie", cookie);
      if (payload) headers.set("Content-Type", "application/json");
      const response = await fetch(url + "/api" + path, {
        method,
        headers,
        body: payload && JSON.stringify(payload),
      });
      const json = await response.json();
      assert.equal(
        response.status,
        status,
        `${method} ${path} -> ${response.status}: ${JSON.stringify(json)}`,
      );
      const setCookie = response.headers.get("Set-Cookie");
      if (setCookie) cookie = setCookie.split(";")[0];
      return json as T;
    };
  }

  return { session, database, url };
}

type Session = ReturnType<Awaited<ReturnType<typeof setupServer>>["session"]>;

async function register(call: Session, name: string) {
  const email = name.toLowerCase().replaceAll(" ", "-") + "@test.local";
  await call("POST", "/register", { name, email, password });
  return await call<{ user: { id: string; name: string } }>("GET", "/me");
}

async function setProfile(call: Session, name: string, habits: any) {
  await call("PUT", "/profile", {
    name,
    age: 21,
    school: "Đại học Bách Khoa",
    area: "Hà Đông",
    budget_min: 1500,
    budget_max: 2500,
    move_days: 15,
    bio: "Sinh viên năm 3 cần tìm bạn ở ghép nghiêm túc.",
    gender: "Nam",
    preferred_gender: "Nam",
    habits: { ...DEFAULT_H, ...habits },
    tolerances: DEFAULT_T,
    weights: DEFAULT_W,
    smoking: 0,
    no_smoking: 1,
    pets: 0,
    no_pets: 1,
    active: 1,
  });
}

test("Access control: strangers cannot access or sign agreement", async (t) => {
  const { session } = await setupServer(t);
  const userA = session();
  const userB = session();
  const userC = session();

  const aMe = await register(userA, "Alice Access");
  const bMe = await register(userB, "Bob Access");
  const cMe = await register(userC, "Charlie Stranger");

  await setProfile(userA, "Alice Access", { sleep: 2, clean: 4 });
  await setProfile(userB, "Bob Access", { sleep: 4, clean: 2 });
  await setProfile(userC, "Charlie Stranger", { sleep: 3, clean: 3 });

  // A invites B and B accepts
  await userA("POST", "/invites", { to_id: bMe.user.id });
  const bInvites = await userB<{ invites: Array<{ id: string; from_id: string }> }>("GET", "/invites");
  const invite = bInvites.invites.find((i) => i.from_id === aMe.user.id)!;
  await userB("POST", `/invites/${invite.id}/respond`, { status: "accepted" });

  // Charlie tries to access agreement for this invite -> 404
  await userC("GET", `/invites/${invite.id}/agreement`, undefined, 404);
  await userC("POST", `/invites/${invite.id}/agreement/generate`, {}, 404);
  await userC("POST", `/invites/${invite.id}/agreement/sign`, { version: 1 }, 404);
});

test("Agreement lifecycle with fallback (no key): draft, sign both, edit resets signatures, 409 on outdated version", async (t) => {
  const savedKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  resetAiStateForTesting();

  t.after(() => {
    if (savedKey) process.env.GEMINI_API_KEY = savedKey;
    resetAiStateForTesting();
  });

  const { session } = await setupServer(t);
  const userA = session();
  const userB = session();

  const aMe = await register(userA, "Alice Agreement");
  const bMe = await register(userB, "Bob Agreement");

  await setProfile(userA, "Alice Agreement", { sleep: 1, clean: 5 });
  await setProfile(userB, "Bob Agreement", { sleep: 5, clean: 1 });

  await userA("POST", "/invites", { to_id: bMe.user.id });
  const bInvites = await userB<{ invites: Array<{ id: string; from_id: string }> }>("GET", "/invites");
  const invite = bInvites.invites.find((i) => i.from_id === aMe.user.id)!;
  await userB("POST", `/invites/${invite.id}/respond`, { status: "accepted" });

  // 1. Initially, no agreement doc exists
  const initial = await userA<AgreementState>("GET", `/invites/${invite.id}/agreement`);
  assert.equal(initial.doc, null);
  assert.equal(initial.can_generate, true);

  // 2. Alice generates agreement doc using fallback
  const drafted = await userA<AgreementState>("POST", `/invites/${invite.id}/agreement/generate`, {});
  assert(drafted.doc);
  assert.equal(drafted.doc.version, 1);
  assert.equal(drafted.doc.source, "rules");
  assert(drafted.clauses.length >= 6);
  assert.equal(drafted.my_signature, false);
  assert.equal(drafted.other_signature, false);
  assert.equal(drafted.is_effective, false);

  // Verify essential clauses are included in fallback
  const topics = drafted.clauses.map((c) => c.topic.toLowerCase());
  assert(topics.some((t) => t.includes("chi phí") || t.includes("điện")), "Must include electricity/expense clause");
  assert(topics.some((t) => t.includes("hạn thanh toán") || t.includes("thanh toán")), "Must include payment deadline");
  assert(topics.some((t) => t.includes("dọn dẹp") || t.includes("vệ sinh")), "Must include cleaning schedule");
  assert(topics.some((t) => t.includes("yên tĩnh")), "Must include quiet hours");
  assert(topics.some((t) => t.includes("khách")), "Must include guest policy");
  assert(topics.some((t) => t.includes("chuyển đi")), "Must include move out notice");

  // 3. Alice signs version 1
  const afterAliceSigns = await userA<AgreementState>("POST", `/invites/${invite.id}/agreement/sign`, { version: 1 });
  assert.equal(afterAliceSigns.my_signature, true);
  assert.equal(afterAliceSigns.other_signature, false);
  assert.equal(afterAliceSigns.is_effective, false);

  // Bob checks agreement
  const bobView = await userB<AgreementState>("GET", `/invites/${invite.id}/agreement`);
  assert.equal(bobView.my_signature, false);
  assert.equal(bobView.other_signature, true);
  assert.equal(bobView.is_effective, false);

  // 4. Bob also signs version 1 -> is_effective becomes true!
  const afterBobSigns = await userB<AgreementState>("POST", `/invites/${invite.id}/agreement/sign`, { version: 1 });
  assert.equal(afterBobSigns.my_signature, true);
  assert.equal(afterBobSigns.other_signature, true);
  assert.equal(afterBobSigns.is_effective, true);

  // 5. Alice modifies a clause -> version increments to 2, old signatures are deleted!
  const updatedClauses = [...drafted.clauses];
  updatedClauses[0] = {
    topic: "Chi phí & Điện nước",
    clause: "Chia đều tiền phòng và tiền điện tính theo công tơ riêng",
    detail: "Mỗi phòng lắp công tơ phụ, dùng bao nhiêu trả bấy nhiêu trước ngày 05.",
    source: "user",
  };

  const afterEdit = await userA<AgreementState>("PUT", `/invites/${invite.id}/agreement`, {
    clauses: updatedClauses,
  });
  assert.equal(afterEdit.doc?.version, 2);
  assert.equal(afterEdit.version, 2);
  assert.equal(afterEdit.my_signature, false, "Signature must be reset after edit");
  assert.equal(afterEdit.other_signature, false, "Other signature must be reset after edit");
  assert.equal(afterEdit.is_effective, false, "Agreement cannot be effective until both re-sign");

  // 6. Bob attempts to sign outdated version 1 -> 409 Conflict
  await userB("POST", `/invites/${invite.id}/agreement/sign`, { version: 1 }, 409);

  // 7. Both sign version 2 -> becomes effective again!
  await userA("POST", `/invites/${invite.id}/agreement/sign`, { version: 2 });
  const finalBob = await userB<AgreementState>("POST", `/invites/${invite.id}/agreement/sign`, { version: 2 });
  assert.equal(finalBob.is_effective, true);
  assert.equal(finalBob.version, 2);
});

test("Gemini stub: drafts agreement clauses with task agreement-draft", async (t) => {
  const savedKey = process.env.GEMINI_API_KEY;
  const savedBase = process.env.GEMINI_BASE_URL;
  process.env.GEMINI_API_KEY = "test-gemini-key";
  resetAiStateForTesting();

  let agreementReq: StubRequest | undefined;

  const stub = await startGeminiStub(async (req) => {
    agreementReq = req;
    return {
      status: 200,
      body: {
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    clauses: [
                      {
                        topic: "Chi phí & Điện nước",
                        clause: "Chia đều tiền nhà và chi phí dịch vụ 50/50",
                        detail: "Tiền điện, nước, internet chia đều 50/50 thanh toán trước ngày 05 hàng tháng.",
                      },
                      {
                        topic: "Hạn thanh toán",
                        clause: "Chuyển khoản tiền phòng đúng hạn",
                        detail: "Chuyển khoản tiền phòng trước ngày 05 hàng tháng cho đại diện nộp chủ trọ.",
                      },
                      {
                        topic: "Lịch dọn dẹp",
                        clause: "Luân phiên dọn vệ sinh vào cuối tuần",
                        detail: "Quét lau phòng và cọ nhà vệ sinh sáng Chủ nhật hàng tuần từ 9:00 đến 10:00.",
                      },
                      {
                        topic: "Giờ yên tĩnh",
                        clause: "Giữ yên lặng từ 23:00 đến 06:30",
                        detail: "Sau 23:00 sử dụng tai nghe, ra hành lang nghe điện thoại, không bật đèn sáng phòng ngủ.",
                      },
                      {
                        topic: "Khách qua đêm",
                        clause: "Báo trước ít nhất 4 tiếng khi có khách",
                        detail: "Khách ở lại qua đêm tối đa 1 người, không quá 2 đêm mỗi tháng và cần bạn cùng phòng đồng ý.",
                      },
                      {
                        topic: "Báo trước khi chuyển đi",
                        clause: "Cam kết báo trước 30 ngày",
                        detail: "Thông báo trước tối thiểu 30 ngày nếu chuyển đi để cùng tìm người thay thế và nhận lại cọc.",
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      },
    };
  });

  process.env.GEMINI_BASE_URL = stub.baseUrl;

  t.after(async () => {
    await stub.close();
    if (savedKey) process.env.GEMINI_API_KEY = savedKey;
    else delete process.env.GEMINI_API_KEY;
    if (savedBase) process.env.GEMINI_BASE_URL = savedBase;
    else delete process.env.GEMINI_BASE_URL;
    resetAiStateForTesting();
  });

  const { session, database } = await setupServer(t);
  const userA = session();
  const userB = session();

  const aMe = await register(userA, "Alice Model Draft");
  const bMe = await register(userB, "Bob Model Draft");

  await setProfile(userA, "Alice Model Draft", { sleep: 1, clean: 5 });
  await setProfile(userB, "Bob Model Draft", { sleep: 5, clean: 1 });

  await userA("POST", "/invites", { to_id: bMe.user.id });
  const bInvites = await userB<{ invites: Array<{ id: string; from_id: string }> }>("GET", "/invites");
  const invite = bInvites.invites.find((i) => i.from_id === aMe.user.id)!;
  await userB("POST", `/invites/${invite.id}/respond`, { status: "accepted" });

  // Generate agreement using Gemini stub
  const drafted = await userA<AgreementState>("POST", `/invites/${invite.id}/agreement/generate`, {});
  assert(drafted.doc);
  assert.equal(drafted.doc.source, "model");
  assert.equal(drafted.clauses.length, 6);

  // Check request sent to stub: MUST NOT contain user IDs, real names or emails
  assert(agreementReq);
  const reqStr = JSON.stringify(agreementReq.json);
  assert(!reqStr.includes(aMe.user.id));
  assert(!reqStr.includes(bMe.user.id));
  assert(!reqStr.includes("Alice Model Draft"));
  assert(!reqStr.includes("Bob Model Draft"));

  // Check ai_events logged
  const aiEvents = await database.all<{ task: string; ok: number }>(
    "SELECT * FROM ai_events WHERE task='agreement-draft'",
  );
  assert.equal(aiEvents.length, 1);
  assert.equal(aiEvents[0].ok, 1);
});
