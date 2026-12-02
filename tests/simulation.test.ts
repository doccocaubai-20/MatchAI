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
import { pairDemoAccount } from "../src/pair-demo.js";
import { localQueries } from "../src/queries.js";
import type { SimulationState } from "../browser/api-types.js";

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
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}

async function setupServer(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "roommate-sim-test-"));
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
  return await call<{ user: { id: string } }>("GET", "/me");
}

async function createProfile(call: Session, name: string, extra: object = {}) {
  await call("PUT", "/profile", {
    name,
    age: 20,
    school: "Bách Khoa",
    area: "Hà Đông",
    budget_min: 1800,
    budget_max: 2800,
    move_days: 7,
    bio: "Sinh viên năm 3 tìm bạn ở ghép nghiêm túc.",
    gender: "Nam",
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
    active: true,
    habits: DEFAULT_H,
    tolerances: DEFAULT_T,
    weights: DEFAULT_W,
    ...extra,
  });
}

test("Access control: strangers cannot access simulation and answers are hidden until submitted", async (t) => {
  const { session } = await setupServer(t);
  const userA = session();
  const userB = session();
  const stranger = session();

  const aMe = await register(userA, "Alice Access");
  const bMe = await register(userB, "Bob Access");
  await register(stranger, "Stranger Access");

  await createProfile(userA, "Alice Access");
  await createProfile(userB, "Bob Access");
  await createProfile(stranger, "Stranger Access");

  // Invite sent but not yet accepted
  const invite = await userA<{ id: string }>("POST", "/invites", {
    to_id: bMe.user.id,
  });

  // Cannot access simulation before invite is accepted
  await userA("GET", `/invites/${invite.id}/simulation`, undefined, 403);
  await userA("POST", `/invites/${invite.id}/simulation`, {}, 403);

  // Bob accepts invite
  await userB("POST", `/invites/${invite.id}/respond`, { status: "accepted" });

  // Stranger still cannot access accepted invite
  await stranger("GET", `/invites/${invite.id}/simulation`, undefined, 404);
  await stranger("POST", `/invites/${invite.id}/simulation`, {}, 404);
  await stranger(
    "POST",
    `/invites/${invite.id}/simulation/answer`,
    { answers: [] },
    404,
  );

  // Alice can view simulation (initially null)
  const initial = await userA<SimulationState>(
    "GET",
    `/invites/${invite.id}/simulation`,
  );
  assert.equal(initial.simulation, null);
  assert.equal(initial.can_start, true);

  // Alice starts simulation
  const started = await userA<SimulationState>(
    "POST",
    `/invites/${invite.id}/simulation`,
    {},
  );
  assert(started.simulation);
  assert.equal(started.simulation.status, "open");
  assert.equal(started.simulation.items.length, 3);
  assert.equal(started.my_answer, null);
  assert.equal(started.other_answered, false);

  // Bob answers first
  const bobAnswers = [
    { option_idx: 0, note: "Mình muốn quy định rõ giờ giấc" },
    { option_idx: 1, note: "" },
    { option_idx: 2, note: "Chia tiền sòng phẳng" },
  ];
  await userB(
    "POST",
    `/invites/${invite.id}/simulation/answer`,
    { answers: bobAnswers },
  );

  // Alice checks simulation: she sees Bob has answered, BUT Bob's answers are HIDDEN!
  const aliceView = await userA<SimulationState>(
    "GET",
    `/invites/${invite.id}/simulation`,
  );
  assert.equal(aliceView.simulation?.status, "open");
  assert.equal(aliceView.my_answer, null);
  assert.equal(aliceView.other_answered, true);
  assert.equal(aliceView.other_answer, null); // STRICT PRIVACY CHECK!
});

test("Fallback mediation: functions fully when GEMINI_API_KEY is not set", async (t) => {
  const savedKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  resetAiStateForTesting();
  t.after(() => {
    if (savedKey !== undefined) process.env.GEMINI_API_KEY = savedKey;
    resetAiStateForTesting();
  });

  const { session, database } = await setupServer(t);
  const userA = session();
  const userB = session();

  const aMe = await register(userA, "Alice Fallback");
  const bMe = await register(userB, "Bob Fallback");

  await createProfile(userA, "Alice Fallback", {
    habits: { sleep: 1, clean: 5, guests: 1, pets: 1 },
  });
  await createProfile(userB, "Bob Fallback", {
    habits: { sleep: 5, clean: 2, guests: 4, pets: 1 },
  });

  const invite = await userA<{ id: string }>("POST", "/invites", {
    to_id: bMe.user.id,
  });
  await userB("POST", `/invites/${invite.id}/respond`, { status: "accepted" });

  // Start simulation without API key -> uses rule-based fallback scenarios
  const started = await userA<SimulationState>(
    "POST",
    `/invites/${invite.id}/simulation`,
    {},
  );
  assert(started.simulation);
  assert.equal(started.simulation.status, "open");
  assert.equal(started.simulation.items.length, 3);
  // Rule-based fallback scenarios
  const items = started.simulation.items;
  assert(items.every((it) => it.topic && it.situation && it.options.length === 3));

  // Cannot start another simulation while one is open
  await userA("POST", `/invites/${invite.id}/simulation`, {}, 409);

  // Both users submit answers
  const aliceAnswers = [
    { option_idx: 0, note: "Ưu tiên ngủ sớm lúc 22h" },
    { option_idx: 1, note: "Dọn dẹp sáng Chủ nhật" },
    { option_idx: 0, note: "Chia đôi tiền điện nước" },
  ];
  await userA(
    "POST",
    `/invites/${invite.id}/simulation/answer`,
    { answers: aliceAnswers },
  );

  const bobAnswers = [
    { option_idx: 0, note: "Đồng ý tắt đèn sau 23h" },
    { option_idx: 0, note: "Ai bày ra người nấy dọn" },
    { option_idx: 1, note: "Người dùng điều hòa nhiều trả 60%" },
  ];
  const completed = await userB<SimulationState>(
    "POST",
    `/invites/${invite.id}/simulation/answer`,
    { answers: bobAnswers },
  );

  assert.equal(completed.simulation?.status, "completed");
  assert.equal(completed.simulation.source, "rules");
  assert(completed.simulation.result);
  const result = completed.simulation.result;
  assert(Array.isArray(result.agreed));
  assert(Array.isArray(result.differences));
  assert(Array.isArray(result.compromises));
  assert.equal(result.compromises.length, 3);

  // Situation 1 had both option 0 -> should be in agreed!
  assert(result.agreed.includes(items[0].topic));
  // Situation 2 had options 1 vs 0 -> should be in differences!
  assert(result.differences.some((d) => d.topic === items[1].topic));

  // Both users now see the complete answers and mediation results
  const aliceFinal = await userA<SimulationState>(
    "GET",
    `/invites/${invite.id}/simulation`,
  );
  assert.equal(aliceFinal.simulation?.status, "completed");
  assert.equal(aliceFinal.simulation.source, "rules");
  assert(aliceFinal.other_answer);
  assert.equal(aliceFinal.can_redo, true);
  assert.equal(aliceFinal.count, 1);

  // Requirement: API response must NOT contain "Người 1" / "Người 2" strings
  // Alice (from_id) should see "Bạn" and Bob's name
  const aSimJson = JSON.stringify(aliceFinal.simulation);
  assert(!aSimJson.includes("Người 1"), "Must not include 'Người 1'");
  assert(!aSimJson.includes("Người 2"), "Must not include 'Người 2'");
  assert(aSimJson.includes("Bạn"), "Must include 'Bạn'");
  assert(aSimJson.includes("Bob Fallback"), "Must include Bob's name");

  // Bob (to_id) should see "Bạn" and Alice's name
  const bobFinal = await userB<SimulationState>(
    "GET",
    `/invites/${invite.id}/simulation`,
  );
  const bSimJson = JSON.stringify(bobFinal.simulation);
  assert(!bSimJson.includes("Người 1"), "Bob's view must not include 'Người 1'");
  assert(!bSimJson.includes("Người 2"), "Bob's view must not include 'Người 2'");
  assert(bSimJson.includes("Bạn"), "Bob's view must include 'Bạn'");
  assert(bSimJson.includes("Alice Fallback"), "Bob's view must include Alice's name");
});

test("Gemini stub: successfully generates scenarios and mediates with PII scrubbed", async (t) => {
  const savedKey = process.env.GEMINI_API_KEY;
  const savedBase = process.env.GEMINI_BASE_URL;
  process.env.GEMINI_API_KEY = "test-gemini-key";
  resetAiStateForTesting();

  // Setup Gemini Stub
  let stubCallCount = 0;
  const stub = await startGeminiStub((req) => {
    stubCallCount++;
    const system = req.json?.systemInstruction?.parts?.[0]?.text ?? "";
    const userPrompt = req.json?.contents?.[0]?.parts?.[0]?.text ?? "";

    if (system.includes("mô phỏng sinh hoạt")) {
      // Task: sim-scenarios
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
                      items: [
                        {
                          topic: "Giờ yên tĩnh",
                          situation:
                            "Phòng trọ 25m2 tại Cầu Giấy, một bạn thường làm đồ án muộn đến 1h sáng trong khi bạn kia 6h30 phải dậy thực tập.",
                          options: [
                            "Sau 23h tắt đèn lớn, bật đèn bàn và đeo tai nghe",
                            "Ai thức muộn học bài nên ra phòng khách sinh hoạt chung",
                            "Sinh hoạt bình thường nhưng không nói to, gọi điện sau 23h",
                          ],
                        },
                        {
                          topic: "Phân chia việc nhà",
                          situation:
                            "Cuối tuần cả hai bạn đều có lịch học nhóm, phòng trọ còn bát đĩa tồn từ tối qua và bồn rửa bị tắc nhẹ.",
                          options: [
                            "Chia cố định: bạn A rửa bát, bạn B lau sàn nhà",
                            "Hẹn chung sáng Chủ nhật cả hai cùng dọn dẹp trong 30 phút",
                            "Nguyên tắc ai bày người đó dọn ngay sau khi ăn",
                          ],
                        },
                        {
                          topic: "Chi phí sinh hoạt",
                          situation:
                            "Tiền điện tháng 6 tăng gấp đôi do bật điều hòa 18 độ, trong khi một bạn đi học cả ngày chỉ về ngủ đêm.",
                          options: [
                            "Chia đôi 50-50 mọi chi phí điện nước và mạng",
                            "Người ở phòng ban ngày đóng 60%, người đi vắng đóng 40%",
                            "Thống nhất bật điều hòa ở mức 26 độ từ 22h đêm đến 6h sáng",
                          ],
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
    }

    if (system.includes("tư vấn hòa giải")) {
      // Task: sim-mediate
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
                      agreed: ["Giờ yên tĩnh"],
                      differences: [
                        {
                          topic: "Phân chia việc nhà",
                          summary:
                            "Người 1 muốn phân công cố định còn Người 2 muốn làm cùng lúc sáng Chủ nhật.",
                        },
                        {
                          topic: "Chi phí sinh hoạt",
                          summary:
                            "Người 1 muốn chia đôi 50-50, Người 2 muốn chia 60-40 theo mức dùng.",
                        },
                      ],
                      compromises: [
                        {
                          topic: "Giờ yên tĩnh",
                          proposal:
                            "Duy trì quy định tắt đèn trần lúc 23:00, đeo tai nghe và dùng đèn học chống chói.",
                        },
                        {
                          topic: "Phân chia việc nhà",
                          proposal:
                            "Người 1 phụ trách bồn rửa và rác, Người 2 phụ trách lau sàn; sáng Chủ nhật dành 20 phút kiểm tra chung.",
                        },
                        {
                          topic: "Chi phí sinh hoạt",
                          proposal:
                            "Tiền điện tháng nóng người dùng ban ngày hỗ trợ thêm 100.000đ, các chi phí khác chia đều 50/50.",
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
    }

    return { status: 400, body: { error: "Unknown task" } };
  });

  process.env.GEMINI_BASE_URL = stub.baseUrl;

  t.after(async () => {
    if (savedKey !== undefined) process.env.GEMINI_API_KEY = savedKey;
    else delete process.env.GEMINI_API_KEY;
    if (savedBase !== undefined) process.env.GEMINI_BASE_URL = savedBase;
    else delete process.env.GEMINI_BASE_URL;
    resetAiStateForTesting();
    await stub.close();
  });

  const { session, database } = await setupServer(t);
  const userA = session();
  const userB = session();

  const aMe = await register(userA, "Alice Model");
  const bMe = await register(userB, "Bob Model");

  await createProfile(userA, "Alice Model");
  await createProfile(userB, "Bob Model");

  const invite = await userA<{ id: string }>("POST", "/invites", {
    to_id: bMe.user.id,
  });
  await userB("POST", `/invites/${invite.id}/respond`, { status: "accepted" });

  // 1. Generate scenarios via model
  const started = await userA<SimulationState>(
    "POST",
    `/invites/${invite.id}/simulation`,
    {},
  );
  assert(started.simulation);
  assert.equal(started.simulation.status, "open");
  assert.equal(started.simulation.source, null);
  assert.equal(started.simulation.items.length, 3);
  assert.match(started.simulation.items[0].situation, /Cầu Giấy/);

  // Check request sent to Gemini stub: no user IDs, names, or emails
  const scenarioReq = stub.requests[0];
  assert(scenarioReq);
  const reqStr = JSON.stringify(scenarioReq.json);
  assert(!reqStr.includes(aMe.user.id));
  assert(!reqStr.includes(bMe.user.id));
  assert(!reqStr.includes("Alice Model"));
  assert(!reqStr.includes("Bob Model"));

  // 2. Both users answer, including private notes with PII (phone number and email)
  const aNotes = "Liên hệ mình qua 0987654321 hoặc alice@test.com khi cần";
  const bNotes = "Nhắn Zalo 0912345678 cho mình";

  await userA(
    "POST",
    `/invites/${invite.id}/simulation/answer`,
    {
      answers: [
        { option_idx: 0, note: aNotes },
        { option_idx: 0, note: "Ghi chú việc nhà" },
        { option_idx: 0, note: "Ghi chú chi phí" },
      ],
    },
  );

  const completed = await userB<SimulationState>(
    "POST",
    `/invites/${invite.id}/simulation/answer`,
    {
      answers: [
        { option_idx: 0, note: bNotes },
        { option_idx: 1, note: "" },
        { option_idx: 1, note: "" },
      ],
    },
  );

  assert.equal(completed.simulation?.status, "completed");
  assert.equal(completed.simulation.source, "model");
  assert(completed.simulation.result);
  assert.equal(completed.simulation.result.agreed.length, 1);
  assert.equal(completed.simulation.result.differences.length, 2);
  assert.equal(completed.simulation.result.compromises.length, 3);

  // Check mediation request sent to Gemini stub:
  const mediateReq = stub.requests[1];
  assert(mediateReq);
  const mediateStr = JSON.stringify(mediateReq.json);

  // MUST NOT contain raw phone numbers or emails (scrubPII check!)
  assert(!mediateStr.includes("0987654321"));
  assert(!mediateStr.includes("0912345678"));
  assert(!mediateStr.includes("alice@test.com"));
  assert(mediateStr.includes("[đã ẩn]")); // scrubPII replaced with [đã ẩn]

  // MUST NOT contain real user names or IDs
  assert(!mediateStr.includes(aMe.user.id));
  assert(!mediateStr.includes(bMe.user.id));
  assert(!mediateStr.includes("Alice Model"));
  assert(!mediateStr.includes("Bob Model"));

  // Verify ai_events logged in database
  const aiEvents = await database.all<{ task: string; ok: number }>(
    "SELECT task, ok FROM ai_events WHERE task IN ('sim-scenarios', 'sim-mediate')",
  );
  assert.equal(aiEvents.length, 2);
  assert(aiEvents.every((e) => e.ok === 1));
});

test("Messages include lifestyle comparison and demo peers auto-complete cohabitation simulations", async (t) => {
  const savedKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  resetAiStateForTesting();
  t.after(() => {
    if (savedKey !== undefined) process.env.GEMINI_API_KEY = savedKey;
    resetAiStateForTesting();
  });

  const { session, database } = await setupServer(t);
  const userA = session();

  await register(userA, "Demo Runner");
  await createProfile(userA, "Demo Runner", {
    lifestyle_answers: {
      quiet: 1,
      chores: 1,
      overnight: 1,
      belongings: 1,
      expenses: 1,
    },
  });

  const paired = await pairDemoAccount(localQueries(database), { email: "demo-runner@test.local" });
  const msgRes = await userA<{
    messages: { body: string }[];
    lifestyle?: { aligned: number; compared: number; discuss: string[] };
  }>("GET", `/invites/${paired.inviteId}/messages`);

  assert.equal(msgRes.messages.length, 3);
  assert.deepEqual(msgRes.lifestyle, {
    aligned: 3,
    compared: 5,
    discuss: ["overnight", "expenses"],
  });
  assert.equal((msgRes.lifestyle as Record<string, unknown>).other_answers, undefined);

  const started = await userA<SimulationState>(
    "POST",
    `/invites/${paired.inviteId}/simulation`,
    {},
  );
  assert.equal(started.simulation?.status, "open");
  assert.equal(started.simulation?.items.length, 3);

  const submitted = await userA<SimulationState>(
    "POST",
    `/invites/${paired.inviteId}/simulation/answer`,
    {
      answers: [
        { option_idx: 0, note: "Ưu tiên giữ yên tĩnh sau 22h30" },
        { option_idx: 1, note: "" },
        { option_idx: 0, note: "Chia tiền theo hóa đơn hàng tháng" },
      ],
    },
  );

  assert.equal(submitted.simulation?.status, "completed");
  assert(submitted.simulation.result);
  assert.equal(submitted.simulation.result.agreed.length, 1);
  assert.equal(submitted.simulation.result.differences.length, 2);
  assert.equal(submitted.simulation.result.compromises.length, 3);
  assert.equal(submitted.other_answered, true);
  assert.equal(submitted.my_answer?.length, 3);
  assert.equal(submitted.other_answer?.length, 3);
});
