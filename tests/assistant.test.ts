import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { DEFAULT_H, DEFAULT_T, DEFAULT_W } from "../src/matching.js";
import { createApp } from "../src/server.js";
import { resetAiStateForTesting } from "../src/ai.js";
import type { AssistantResult } from "../src/assistant-service.js";

const password = "Password12345";

// node --test isolates each test file in its own process.
delete process.env.GEMINI_API_KEY;
delete process.env.GEMINI_BASE_URL;

async function setup(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "roommate-assistant-test-"));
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
        `${method} ${path} ${JSON.stringify(json)}`,
      );
      const setCookie = response.headers.get("Set-Cookie");
      if (setCookie) cookie = setCookie.split(";")[0];
      return json as T;
    };
  }

  return { url, database, root, session };
}

type Session = Awaited<ReturnType<typeof setup>>["session"] extends () => infer S
  ? S
  : never;
type Me = {
  user: { id: string; name: string; referral_code: string };
  limits: { remaining: number; plan: string };
};

async function register(call: Session, name: string) {
  const email = name.toLowerCase().replaceAll(" ", "-") + "@test.local";
  await call("POST", "/register", { name, email, password });
  return await call<Me>("GET", "/me");
}

async function setProfile(
  call: Session,
  name: string,
  area = "Cầu Giấy",
  budget_min = 1500,
  budget_max = 2800,
  extra: object = {},
) {
  await call("PUT", "/profile", {
    name,
    age: 22,
    school: "PTIT",
    area,
    budget_min,
    budget_max,
    move_days: 15,
    bio: "Tìm bạn ở ghép văn minh, sạch sẽ tại " + area,
    gender: "Không công khai",
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: false,
    active: true,
    habits: DEFAULT_H,
    tolerances: DEFAULT_T,
    weights: DEFAULT_W,
    ...extra,
  });
}

test("Assistant: Guest asks 'Lời mời hết hạn khi nào?' and receives accurate answer with sources", async (t) => {
  const { session } = await setup(t);
  const guest = session();

  // Test with full accents
  const res1 = await guest<AssistantResult>("POST", "/assistant/chat", {
    message: "Lời mời hết hạn khi nào?",
  });
  assert.equal(res1.type, "answer");
  assert.match(res1.text, /48 giờ/i);
  assert(res1.sources.length > 0);
  assert(res1.sources.some((s) => s.url.includes("inbox") || s.source.includes("Kết nối")));

  // Test without accents
  const res2 = await guest<AssistantResult>("POST", "/assistant/chat", {
    message: "loi moi het han khi nao?",
  });
  assert.equal(res2.type, "answer");
  assert.match(res2.text, /48 giờ/i);
  assert(res2.sources.length > 0);
});

test("Assistant: Distinguishes current vs planned features (Góc sống chung day 7/30 vs check-in not open)", async (t) => {
  const { session } = await setup(t);
  const guest = session();

  const res = await guest<AssistantResult>("POST", "/assistant/chat", {
    message: "Góc sống chung có tính năng gì và khảo sát check-in đã mở chưa?",
  });
  assert.equal(res.type, "answer");
  assert.match(res.text, /ngày thứ 7|ngày 7/i);
  assert.match(res.text, /chưa mở|dự kiến/i);
  assert(res.sources.length > 0);
});

test("Assistant: Out of scope product question reports no confirmed information", async (t) => {
  const { session } = await setup(t);
  const guest = session();

  const res = await guest<AssistantResult>("POST", "/assistant/chat", {
    message: "Thời tiết hôm nay ở Paris thế nào, có mưa không?",
  });
  assert.equal(res.type, "answer");
  assert.match(res.text, /chưa (có|tìm thấy) thông tin xác nhận/i);
});

test("Assistant: Guest asking for account actions receives login_required prompt", async (t) => {
  const { session } = await setup(t);
  const guest = session();

  // Quota
  const resQuota = await guest<AssistantResult>("POST", "/assistant/chat", {
    message: "Xem lượt mời còn lại của tôi",
  });
  assert.equal(resQuota.type, "login_required");
  assert(resQuota.needs_login);

  // Search
  const resSearch = await guest<AssistantResult>("POST", "/assistant/chat", {
    message: "Tìm bạn ở ghép Cầu Giấy dưới 3 triệu",
  });
  assert.equal(resSearch.type, "login_required");
  assert(resSearch.needs_login);

  // Save
  const resSave = await guest<AssistantResult>("POST", "/assistant/chat", {
    message: "Lưu người thứ hai",
  });
  assert.equal(resSave.type, "login_required");
  assert(resSave.needs_login);

  // Invite
  const resInvite = await guest<AssistantResult>("POST", "/assistant/chat", {
    message: "Gửi lời mời cho người thứ hai",
  });
  assert.equal(resInvite.type, "login_required");
  assert(resInvite.needs_login);
});

test("Assistant: Logged-in user checks remaining invite quota accurately from server", async (t) => {
  const { session } = await setup(t);
  const userSession = session();
  await register(userSession, "Minh Anh");

  const res = await userSession<AssistantResult>("POST", "/assistant/chat", {
    message: "Tôi còn bao nhiêu lượt mời kết nối?",
  });

  assert.equal(res.type, "quota");
  assert.equal(res.quota.plan, "basic");
  assert.equal(res.quota.limit, 5);
  assert.equal(res.quota.used, 0);
  assert.equal(res.quota.remaining, 5);
  assert.match(res.text, /5\/5|5 lượt/i);
});

test("Assistant: Search profiles matches /discover logic and reports unsupported criteria", async (t) => {
  const { session } = await setup(t);
  const aliceSession = session();
  const bobSession = session();
  const charlieSession = session();

  await register(aliceSession, "Alice User");
  await setProfile(aliceSession, "Alice User", "Cầu Giấy", 1500, 2800);

  const bob = await register(bobSession, "Bob User");
  await setProfile(bobSession, "Bob User", "Cầu Giấy", 1600, 2600);

  const charlie = await register(charlieSession, "Charlie User");
  await setProfile(charlieSession, "Charlie User", "Cầu Giấy", 1800, 2900);

  // Compare assistant search with /discover endpoint
  const discoverResult = await aliceSession<{ profiles: Array<{ id: string; name: string }> }>(
    "GET",
    "/discover?area=Cầu Giấy&max_budget=3000",
  );
  assert.equal(discoverResult.profiles.length, 2);

  const res = await aliceSession<AssistantResult>("POST", "/assistant/chat", {
    message: "Tìm bạn ở ghép Cầu Giấy dưới 3 triệu không hút thuốc có điều hòa nuôi mèo",
  });

  assert.equal(res.type, "search_results");
  assert.equal(res.filters.area, "Cầu Giấy");
  assert.equal(res.filters.max_budget, 3000);
  assert.equal(res.profiles.length, 2);
  assert.equal(res.profiles[0].id, discoverResult.profiles[0].id);
  assert.equal(res.profiles[1].id, discoverResult.profiles[1].id);

  // Verify unsupported criteria are reported
  assert(res.unsupported_criteria !== undefined);
  assert(res.unsupported_criteria.includes("điều hòa"));
  assert(res.unsupported_criteria.includes("nuôi mèo"));
  assert.match(res.text, /chưa được hỗ trợ lọc trực tiếp/i);
});

test("Assistant: 'Lưu người thứ hai' saves the exact profile from chat results and handles ambiguity", async (t) => {
  const { session } = await setup(t);
  const aliceSession = session();
  const bobSession = session();
  const charlieSession = session();

  await register(aliceSession, "Alice User");
  await setProfile(aliceSession, "Alice User", "Cầu Giấy", 1500, 2800);

  const bobMe = await register(bobSession, "Bob Hà");
  await setProfile(bobSession, "Bob Hà", "Cầu Giấy", 1600, 2600);

  const charlieMe = await register(charlieSession, "Charlie Linh");
  await setProfile(charlieSession, "Charlie Linh", "Cầu Giấy", 1800, 2700);

  // Search first
  const searchRes = await aliceSession<AssistantResult>("POST", "/assistant/chat", {
    message: "Tìm bạn ở ghép Cầu Giấy dưới 3 triệu",
  });
  assert.equal(searchRes.type, "search_results");
  assert.equal(searchRes.profiles.length, 2);
  const secondProfile = searchRes.profiles[1];

  // Ambiguous reference: index out of bounds
  const ambigRes = await aliceSession<AssistantResult>("POST", "/assistant/chat", {
    message: "Lưu người thứ năm",
    search_token: searchRes.search_token,
  });
  assert.equal(ambigRes.type, "ask_clarification");
  assert.match(ambigRes.text, /chưa xác định/i);

  // Save the second person
  const saveRes = await aliceSession<AssistantResult>("POST", "/assistant/chat", {
    message: "Lưu người thứ hai",
    search_token: searchRes.search_token,
  });
  assert.equal(saveRes.type, "save_result");
  assert.equal(saveRes.saved_profile.id, secondProfile.id);
  assert.match(saveRes.text, new RegExp(secondProfile.name));

  // Verify it appears in /saved-profiles query
  const savedDiscover = await aliceSession<{ profiles: Array<{ id: string }> }>(
    "GET",
    "/discover?saved=true",
  );
  assert(savedDiscover.profiles.some((p) => p.id === secondProfile.id));
});

test("Assistant: Send invite preview, confirmation card, double-click protection (idempotency)", async (t) => {
  const { session } = await setup(t);
  const aliceSession = session();
  const bobSession = session();

  await register(aliceSession, "Alice User");
  await setProfile(aliceSession, "Alice User", "Cầu Giấy", 1500, 2800);

  const bobMe = await register(bobSession, "Bob User");
  await setProfile(bobSession, "Bob User", "Cầu Giấy", 1600, 2600);

  // Search profiles
  const searchRes = await aliceSession<AssistantResult>("POST", "/assistant/chat", {
    message: "Tìm bạn ở ghép Cầu Giấy dưới 3 triệu",
  });
  assert.equal(searchRes.type, "search_results");
  assert.equal(searchRes.profiles.length, 1);
  const bobItem = searchRes.profiles[0];

  // Request invite preview
  const previewRes = await aliceSession<AssistantResult>("POST", "/assistant/chat", {
    message: "Gửi lời mời cho người thứ nhất",
    search_token: searchRes.search_token,
  });
  assert.equal(previewRes.type, "invite_preview");
  assert.equal(previewRes.preview.recipient_id, bobItem.id);
  assert.equal(previewRes.preview.cost, 1);
  assert.equal(previewRes.preview.remaining_after, 4);

  // Verify invite does NOT exist yet in /invites
  const beforeInvites = await aliceSession<{ invites: any[] }>("GET", "/invites");
  assert.equal(beforeInvites.invites.length, 0);

  // User clicks "Xác nhận gửi"
  const token = previewRes.preview.confirmation_token;
  const confirm1 = await aliceSession<{ ok: boolean; invite_id?: string; already_processed?: boolean }>(
    "POST",
    "/assistant/confirm-invite",
    { confirmation_token: token },
  );
  assert.equal(confirm1.ok, true);
  assert(confirm1.invite_id);

  // Verify invite now exists in /invites
  const afterInvites = await aliceSession<{ invites: any[] }>("GET", "/invites");
  assert.equal(afterInvites.invites.length, 1);
  assert.equal(afterInvites.invites[0].to_id, bobItem.id);
  assert.equal(afterInvites.invites[0].status, "pending");

  // Verify remaining quota is decremented to 4
  const meAfter = await aliceSession<Me>("GET", "/me");
  assert.equal(meAfter.limits.remaining, 4);

  // Repeated click (bấm lặp) with the SAME confirmation token
  const confirm2 = await aliceSession<{ ok: boolean; already_processed?: boolean }>(
    "POST",
    "/assistant/confirm-invite",
    { confirmation_token: token },
  );
  assert.equal(confirm2.ok, true);
  assert.equal(confirm2.already_processed, true);

  // Verify still only ONE invite exists and quota was NOT debited again
  const afterDoubleInvites = await aliceSession<{ invites: any[] }>("GET", "/invites");
  assert.equal(afterDoubleInvites.invites.length, 1);
  const meFinal = await aliceSession<Me>("GET", "/me");
  assert.equal(meFinal.limits.remaining, 4);
});

test("Assistant: Rejects invite when quota is exhausted or profile is hidden", async (t) => {
  const { session, database } = await setup(t);
  const aliceSession = session();
  const bobSession = session();

  const aMe = await register(aliceSession, "Alice Exhausted");
  await setProfile(aliceSession, "Alice Exhausted", "Cầu Giấy", 1500, 2800);

  const bMe = await register(bobSession, "Bob Target");
  await setProfile(bobSession, "Bob Target", "Cầu Giấy", 1600, 2600);

  // Manually consume all 5 invites in DB
  const nowTs = Math.floor(Date.now() / 1000);
  for (let i = 1; i <= 5; i++) {
    const dummyId = "dummy_" + i;
    database.run(
      "INSERT OR IGNORE INTO users(id, email, pw_hash, name, created, referral_code, plan_start, plan_end) VALUES(?,?,?,?,?,?,?,?)",
      dummyId,
      `dummy${i}@test.local`,
      "hash",
      `Dummy ${i}`,
      nowTs,
      `DUMMY${i}`,
      nowTs,
      nowTs + 30 * 86400,
    );
    database.run(
      "INSERT INTO invites(id, from_id, to_id, status, created, updated) VALUES(?,?,?,?,?,?)",
      "inv_" + i,
      aMe.user.id,
      dummyId,
      "pending",
      nowTs,
      nowTs,
    );
  }

  // Check quota is 0
  const quotaRes = await aliceSession<AssistantResult>("POST", "/assistant/chat", {
    message: "Xem lượt mời",
  });
  assert.equal(quotaRes.type, "quota");
  assert.equal(quotaRes.quota.remaining, 0);

  const search = await aliceSession<AssistantResult>("POST", "/assistant/chat", {
    message: "Tìm bạn ở ghép Cầu Giấy dưới 3 triệu",
  });
  assert.equal(search.type, "search_results");
  assert(search.search_token);

  const inviteRes = await aliceSession<AssistantResult>("POST", "/assistant/chat", {
    message: "Gửi lời mời cho người thứ nhất",
    search_token: search.search_token,
  });
  assert.equal(inviteRes.type, "error");
  assert.match(inviteRes.text, /hết lượt mời/i);

  // When profile is inactive / hidden
  await database.run("UPDATE profiles SET active=0 WHERE user_id=?", bMe.user.id);
  const saveInactive = await aliceSession<AssistantResult>("POST", "/assistant/chat", {
    message: "Lưu người thứ nhất",
    search_token: search.search_token,
  });
  assert.equal(saveInactive.type, "error");
  assert.match(saveInactive.text, /không còn hiển thị/i);
});

test("Assistant: Public product questions use current plan limits and listing documentation", async (t) => {
  const { session, url } = await setup(t);
  const guest = session();
  const listings = await guest<AssistantResult>("POST", "/assistant/chat", { message: "Tin ở ghép là gì?" });
  assert.equal(listings.type, "answer");
  assert.equal(listings.sources[0]?.url, "/api/assistant/help/listings");

  const invites = await guest<AssistantResult>("POST", "/assistant/chat", { message: "Lời mời hết hạn khi nào?" });
  assert.equal(invites.type, "answer");
  const source = await fetch(url + invites.sources[0].url, { redirect: "manual" });
  assert.equal(source.status, 200);
  assert.match(source.headers.get("content-type") ?? "", /text\/html/);
  assert.match(await source.text(), /48 giờ/);
  assert.equal((await fetch(url + "/api/assistant/help/invalid-topic")).status, 404);

  const plans = await guest<AssistantResult>("POST", "/assistant/chat", { message: "Gói Basic có mấy lượt?" });
  assert.equal(plans.type, "answer");
  assert.match(plans.text, /Basic \(0đ\):.*5 lời mời chủ động\/7 ngày/i);
  assert.match(plans.text, /Advance \(79\.000đ\):.*20 lời mời/i);
  assert.match(plans.text, /Premium \(149\.000đ\):.*40 lời mời/i);
  assert.match(plans.text, /Chủ nhà \(249\.000đ\):.*05 tin chỗ trống/i);
});

test("Assistant: A follow-up changes the area and keeps the filters from an empty result", async (t) => {
  const { session } = await setup(t);
  const alice = session();
  const bob = session();
  await register(alice, "Alice Followup");
  await setProfile(alice, "Alice Followup", "Hà Đông");
  const bobMe = await register(bob, "Bob Followup");
  await setProfile(bob, "Bob Followup", "Hà Đông");

  const first = await alice<AssistantResult>("POST", "/assistant/chat", {
    message: "Tìm bạn ở ghép Cầu Giấy dưới 3 triệu, không hút thuốc",
  });
  assert.equal(first.type, "search_results");
  assert.deepEqual(first.profiles, []);
  assert(first.search_token);
  const message = "Còn Hà Đông thì sao?";
  const foreign = await bob<AssistantResult>("POST", "/assistant/chat", { message, search_token: first.search_token });
  assert.equal(foreign.type, "ask_clarification");
  const revised = await alice<AssistantResult>("POST", "/assistant/chat", { message, search_token: first.search_token });
  assert.equal(revised.type, "search_results");
  assert.equal(revised.filters.area, "Hà Đông");
  assert.equal(revised.filters.max_budget, 3000);
  assert.deepEqual(revised.profiles.map(({ id }) => id), [bobMe.user.id]);
  assert(revised.unsupported_criteria?.includes("hút thuốc"));

  const lowerBudget = await alice<AssistantResult>("POST", "/assistant/chat", {
    message: "Còn dưới 1 triệu thì sao?", search_token: revised.search_token,
  });
  assert.equal(lowerBudget.type, "search_results");
  assert.equal(lowerBudget.filters.area, "Hà Đông");
  assert.equal(lowerBudget.filters.max_budget, 1000);
  assert.deepEqual(lowerBudget.profiles, []);
});

test("Assistant: A search-and-save command saves the first result from that search", async (t) => {
  const { session } = await setup(t);
  const alice = session();
  const bob = session();
  await register(alice, "Alice Combined");
  await setProfile(alice, "Alice Combined");
  const bobMe = await register(bob, "Bob Combined");
  await setProfile(bob, "Bob Combined");
  const first = await alice<AssistantResult>("POST", "/assistant/chat", {
    message: "Tìm bạn ở ghép Hà Đông rồi lưu người đầu tiên",
  });
  assert.equal(first.type, "search_results");
  assert.equal(first.saved_profile, undefined);
  assert.match(first.text, /chưa có hồ sơ để lưu/i);

  const result = await alice<AssistantResult>("POST", "/assistant/chat", {
    message: "Tìm bạn ở ghép Cầu Giấy dưới 3 triệu rồi lưu người đầu tiên",
    search_token: first.search_token,
  });
  assert.equal(result.type, "search_results");
  assert.equal(result.profiles[0].id, bobMe.user.id);
  assert.equal(result.profiles[0].saved, true);
  assert.equal(result.saved_profile?.id, bobMe.user.id);
  assert.match(result.text, /đã lưu/i);
  const saved = await alice<{ profiles: Array<{ id: string }> }>("GET", "/discover?saved=true");
  assert.deepEqual(saved.profiles.map(({ id }) => id), [bobMe.user.id]);
});

test("Assistant: Old cards retain their targets and search tokens belong to the current session", async (t) => {
  const { session } = await setup(t);
  const alice = session();
  const bob = session();
  const charlie = session();
  await register(alice, "Alice Viewer");
  await setProfile(alice, "Alice Viewer");
  const bobMe = await register(bob, "Bob One");
  await setProfile(bob, "Minh Nguyễn", "Cầu Giấy", 1600, 2600);
  const charlieMe = await register(charlie, "Charlie Two");
  await setProfile(charlie, "Minh Nguyễn", "Cầu Giấy", 2400, 2800);

  const first = await alice<AssistantResult>("POST", "/assistant/chat", {
    message: "Tìm bạn ở ghép Cầu Giấy dưới 3 triệu",
  });
  assert.equal(first.type, "search_results");
  assert(first.search_token);
  const oldIndex = first.profiles.find((profile) => profile.id === charlieMe.user.id)?.index;
  assert(oldIndex);

  const second = await alice<AssistantResult>("POST", "/assistant/chat", {
    message: "Tìm bạn ở ghép Cầu Giấy dưới 2 triệu",
  });
  assert.equal(second.type, "search_results");
  assert.deepEqual(second.profiles.map((p) => p.id), [bobMe.user.id]);

  const ambiguous = await alice<AssistantResult>("POST", "/assistant/chat", {
    message: "Lưu Minh Nguyễn", search_token: first.search_token,
  });
  assert.equal(ambiguous.type, "ask_clarification");
  const saved = await alice<AssistantResult>("POST", "/assistant/chat", {
    message: `Lưu người thứ ${oldIndex}`, search_token: first.search_token,
  });
  assert.equal(saved.type, "save_result");
  assert.equal(saved.saved_profile.id, charlieMe.user.id);

  const fromAnotherSession = session();
  await fromAnotherSession("POST", "/login", {
    email: "alice-viewer@test.local", password,
  });
  const wrongSession = await fromAnotherSession<AssistantResult>("POST", "/assistant/chat", {
    message: "Lưu người thứ nhất", search_token: first.search_token,
  });
  assert.equal(wrongSession.type, "ask_clarification");
  await alice("POST", "/assistant/chat", { message: 123 }, 400);
  await alice("POST", "/assistant/chat", { message: "Tìm bạn", search_token: [] }, 400);
});

test("Assistant: Gemini requires consent, receives only projected terms, and can fall back", async (t) => {
  const { session } = await setup(t);
  const userSession = session();
  await register(userSession, "Alice Gemini");
  await setProfile(userSession, "Alice Gemini");

  resetAiStateForTesting();
  const calls: string[] = [];
  let unavailable = false;
  const stub = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString("utf8");
    calls.push(body);
    if (unavailable) {
      res.writeHead(500).end();
      return;
    }
    const result = body.includes("Diễn giải yêu cầu tìm hồ sơ")
      ? { sort: "newest" }
      : { answer: "Lời mời kết nối sẽ hết hạn sau 48 giờ." };
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(result) }] } }],
    }));
  });
  stub.listen(0, "127.0.0.1");
  await once(stub, "listening");
  const address = stub.address();
  assert(address && typeof address === "object");
  process.env.GEMINI_API_KEY = "test-gemini-key";
  process.env.GEMINI_BASE_URL = `http://127.0.0.1:${address.port}`;
  t.after(async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_BASE_URL;
    resetAiStateForTesting();
    await new Promise<void>((resolve, reject) =>
      stub.close((error) => error ? reject(error) : resolve()),
    );
  });

  const message = "Lời mời hết hạn khi nào? Nguyễn Văn Test 0987654321 secret@example.com";
  const noConsent = await userSession<AssistantResult>("POST", "/assistant/chat", { message });
  assert.equal(noConsent.type, "answer");
  assert.equal(noConsent.source, "rules");
  assert.equal(calls.length, 0);

  const ai = await userSession<AssistantResult>("POST", "/assistant/chat", { message, consent: true });
  assert.equal(ai.type, "answer");
  assert.equal(ai.source, "model");
  assert.equal(ai.privacy_filtered, true);
  assert.match(ai.text, /48 giờ/i);
  assert.equal(calls.length, 1);
  assert.doesNotMatch(calls[0], /0987654321|secret@example.com|Nguyễn Văn Test|nguyen van test/i);

  const search = await userSession<AssistantResult>("POST", "/assistant/chat", {
    message: "Tìm bạn Cầu Giấy mới đăng, không hút thuốc", consent: true,
  });
  assert.equal(search.type, "search_results");
  assert.equal(search.filters.sort, "newest");
  assert(search.unsupported_criteria?.includes("hút thuốc"));
  assert.equal(calls.length, 2);

  unavailable = true;
  const fallback = await userSession<AssistantResult>("POST", "/assistant/chat", { message, consent: true });
  assert.equal(fallback.type, "answer");
  assert.equal(fallback.source, "rules");
  assert.match(fallback.text, /48 giờ/i);
  assert(fallback.sources.length > 0);
  assert.equal(calls.length, 3);
});
