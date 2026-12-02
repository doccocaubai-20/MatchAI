import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { DEFAULT_H, DEFAULT_T, DEFAULT_W } from "../src/matching.js";
import { createApp, INVITE_DECLINE_REASONS } from "../src/server.js";
import { createAdmin } from "../src/manage.js";

const password = "Password12345";

async function setup(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "roommate-feedback-test-"));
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
  return { url, database, session };
}

type Session = Awaited<ReturnType<typeof setup>>["session"] extends () => infer S
  ? S
  : never;
type Me = {
  user: { id: string; referral_code: string };
};
type WithId = { id: string };

async function register(call: Session, name: string) {
  const email = name.toLowerCase().replaceAll(" ", "-") + "@test.local";
  await call("POST", "/register", { name, email, password });
  return await call<Me>("GET", "/me");
}

async function saveProfile(call: Session, name: string) {
  await call("PUT", "/profile", {
    name,
    age: 21,
    school: "PTIT",
    area: "Hà Đông",
    budget_min: 1500,
    budget_max: 2500,
    move_days: 10,
    gender: "Nam",
    preferred_gender: "Không quan trọng",
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: false,
    habits: DEFAULT_H,
    tolerances: DEFAULT_T,
    weights: DEFAULT_W,
    bio: "Test bio",
  });
}

test("invite feedback: decline with/without reasons, validation, privacy, and admin aggregation", async (t) => {
  const { database, session } = await setup(t);

  const admin = session();
  const a = session();
  const b = session();
  const c = session();

  assert(await createAdmin(database, "Quản trị viên", "admin@test.local", password));
  await admin("POST", "/login", { email: "admin@test.local", password });

  const aMe = await register(a, "User A");
  const bMe = await register(b, "User B");
  const cMe = await register(c, "User C");

  await saveProfile(a, "User A");
  await saveProfile(b, "User B");
  await saveProfile(c, "User C");

  // Tạo lời mời từ A gửi B
  const inv1 = await a<WithId>("POST", "/invites", { to_id: bMe.user.id });

  // 1. Người gửi lời mời (A) không thể tự gửi lý do từ chối (403)
  await a(
    "POST",
    `/invites/${inv1.id}/respond`,
    { status: "declined", reasons: ["sleep"] },
    403,
  );
  // Kiểm tra lời mời vẫn pending
  const inv1Check = await database.get<{ status: string }>(
    "SELECT status FROM invites WHERE id=?",
    inv1.id,
  );
  assert.equal(inv1Check?.status, "pending");

  // 2. Lý do sai mã, trùng lặp hoặc quá 4 lý do → 400 và KHÔNG từ chối
  await b(
    "POST",
    `/invites/${inv1.id}/respond`,
    { status: "declined", reasons: ["invalid_code"] },
    400,
  );
  await b(
    "POST",
    `/invites/${inv1.id}/respond`,
    { status: "declined", reasons: ["sleep", "sleep"] },
    400,
  );
  await b(
    "POST",
    `/invites/${inv1.id}/respond`,
    {
      status: "declined",
      reasons: ["sleep", "clean", "guests", "pets", "noise"],
    },
    400,
  );
  // Trạng thái vẫn là pending
  const inv1StillPending = await database.get<{ status: string }>(
    "SELECT status FROM invites WHERE id=?",
    inv1.id,
  );
  assert.equal(inv1StillPending?.status, "pending");

  // 3. Từ chối có lý do hợp lệ
  await b("POST", `/invites/${inv1.id}/respond`, {
    status: "declined",
    reasons: ["sleep", "clean"],
  });
  const inv1Declined = await database.get<{ status: string }>(
    "SELECT status FROM invites WHERE id=?",
    inv1.id,
  );
  assert.equal(inv1Declined?.status, "declined");

  const feedback1 = await database.get<{
    invite_id: string;
    user_id: string;
    reasons: string;
  }>("SELECT * FROM invite_feedback WHERE invite_id=?", inv1.id);
  assert.ok(feedback1);
  assert.equal(feedback1.user_id, bMe.user.id);
  assert.deepEqual(JSON.parse(feedback1.reasons), ["sleep", "clean"]);

  // 4. Người gửi lời mời không thấy lý do qua API
  const aInvites = await a<{
    invites: Array<Record<string, unknown>>;
  }>("GET", "/invites");
  const aSeenInv1 = aInvites.invites.find((i) => i.id === inv1.id);
  assert.ok(aSeenInv1);
  assert.equal(aSeenInv1.status, "declined");
  assert.equal(aSeenInv1.reasons, undefined);
  assert.equal(aSeenInv1.feedback, undefined);

  // 5. Từ chối KHÔNG có lý do (không gửi hoặc gửi mảng rỗng)
  const inv2 = await a<WithId>("POST", "/invites", { to_id: cMe.user.id });
  await c("POST", `/invites/${inv2.id}/respond`, {
    status: "declined",
    reasons: [],
  });
  const inv2Declined = await database.get<{ status: string }>(
    "SELECT status FROM invites WHERE id=?",
    inv2.id,
  );
  assert.equal(inv2Declined?.status, "declined");
  const feedback2 = await database.get(
    "SELECT * FROM invite_feedback WHERE invite_id=?",
    inv2.id,
  );
  assert.equal(feedback2, undefined);

  // 6. User thường gọi GET /api/admin/invite-feedback-stats → 403
  await a("GET", "/admin/invite-feedback-stats", undefined, 403);
  await b("GET", "/admin/invite-feedback-stats", undefined, 403);

  // 7. Dưới 5 phản hồi → reasons rỗng và enough = false
  type FeedbackStats = {
    total: number;
    reasons: Array<{ code: string; label: string; count: number }>;
    enough: boolean;
  };
  const statsBefore5 = await admin<FeedbackStats>(
    "GET",
    "/admin/invite-feedback-stats",
  );
  assert.equal(statsBefore5.total, 1);
  assert.equal(statsBefore5.enough, false);
  assert.deepEqual(statsBefore5.reasons, []);

  // 8. Tạo thêm các phản hồi để đạt từ 5 phản hồi trở lên → đếm đúng
  // Cần thêm 4 phản hồi có lý do nữa:
  // inv3: user D -> E (sleep, noise)
  // inv4: user F -> G (sleep, budget)
  // inv5: user H -> I (clean, budget)
  // inv6: user J -> K (sleep, not_feeling)
  const names = [
    ["User D", "User E"],
    ["User F", "User G"],
    ["User H", "User I"],
    ["User J", "User K"],
  ];
  const payloads = [
    ["sleep", "noise"],
    ["sleep", "budget"],
    ["clean", "budget"],
    ["sleep", "not_feeling"],
  ];

  for (let i = 0; i < names.length; i++) {
    const s1 = session();
    const s2 = session();
    const u1 = await register(s1, names[i][0]);
    const u2 = await register(s2, names[i][1]);
    await saveProfile(s1, names[i][0]);
    await saveProfile(s2, names[i][1]);
    const inv = await s1<WithId>("POST", "/invites", { to_id: u2.user.id });
    await s2("POST", `/invites/${inv.id}/respond`, {
      status: "declined",
      reasons: payloads[i],
    });
  }

  // Tổng cộng: 1 (ban đầu: sleep, clean) + 4 = 5 feedbacks
  // Thống kê mong đợi:
  // sleep: 1 + 1 + 1 + 0 + 1 = 4
  // clean: 1 + 0 + 0 + 1 + 0 = 2
  // budget: 0 + 0 + 1 + 1 + 0 = 2
  // noise: 0 + 1 + 0 + 0 + 0 = 1
  // not_feeling: 0 + 0 + 0 + 0 + 1 = 1
  // các mã khác: 0
  const statsAfter5 = await admin<FeedbackStats>(
    "GET",
    "/admin/invite-feedback-stats",
  );
  assert.equal(statsAfter5.total, 5);
  assert.equal(statsAfter5.enough, true);
  assert.ok(statsAfter5.reasons.length > 0);

  // Kiểm tra sắp xếp giảm dần theo count
  for (let i = 0; i < statsAfter5.reasons.length - 1; i++) {
    assert.ok(
      statsAfter5.reasons[i].count >= statsAfter5.reasons[i + 1].count,
      `reasons should be sorted descending by count: ${statsAfter5.reasons[i].code} (${statsAfter5.reasons[i].count}) vs ${statsAfter5.reasons[i + 1].code} (${statsAfter5.reasons[i + 1].count})`,
    );
  }

  const findReason = (code: string) =>
    statsAfter5.reasons.find((r) => r.code === code);

  assert.equal(findReason("sleep")?.count, 4);
  assert.equal(findReason("clean")?.count, 2);
  assert.equal(findReason("budget")?.count, 2);
  assert.equal(findReason("noise")?.count, 1);
  assert.equal(findReason("not_feeling")?.count, 1);
  assert.equal(findReason("pets")?.count, 0);
  assert.equal(findReason("sleep")?.label, INVITE_DECLINE_REASONS.sleep);
});
