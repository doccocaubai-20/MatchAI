import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { test, type TestContext } from "node:test";
import sharp from "sharp";
import { createClient } from "@libsql/client";
import { LoginTicket, OAuth2Client } from "google-auth-library";
import { openDatabase } from "../src/db.js";
import {
  backupWithoutStudentImages,
  clearDemo,
  createAdmin,
} from "../src/manage.js";
import { pairDemoAccount, parsePairDemoArgs } from "../src/pair-demo.js";
import { importPilot } from "../src/import-cloud.js";
import { initializeCloudSchema } from "../src/cloud-db.js";
import { batchedCloudQueries, cloudQueries, localQueries } from "../src/queries.js";
import { DEFAULT_H, DEFAULT_T, DEFAULT_W } from "../src/matching.js";
import { SCHEMA } from "../src/schema.js";
import { createApp } from "../src/server.js";
import {
  STUDENT_IMAGE_LIMIT,
  STUDENT_REVIEW_WINDOW,
} from "../src/student-verification.js";

const password = "Password12345";

async function setup(
  t: TestContext,
  production = false,
  prepare?: (filename: string) => void,
) {
  const root = await mkdtemp(join(tmpdir(), "roommate-test-"));
  const filename = join(root, "roommate.db");
  prepare?.(filename);
  const { app, database } = createApp(filename, production);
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

type Session = Awaited<
  ReturnType<typeof setup>
>["session"] extends () => infer S
  ? S
  : never;
type Me = {
  user: { id: string; referral_code: string };
  limits: { remaining: number; plan: string };
};
type WithId = { id: string };
type InviteResponse = { invites: (WithId & { status: string })[] };

async function register(call: Session, name: string, referral?: string) {
  const email = name.toLowerCase().replaceAll(" ", "-") + "@test.local";
  await call("POST", "/register", { name, email, password, referral });
  return await call<Me>("GET", "/me");
}

async function profile(call: Session, name: string, extra: object = {}, status = 200) {
  await call("PUT", "/profile", {
    name,
    age: 21,
    school: "PTIT",
    area: "Hà Đông",
    budget_min: 1500,
    budget_max: 2500,
    move_days: 15,
    bio: "Mình thích không gian yên tĩnh, sạch sẽ.",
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
  }, status);
}

test("Google sign-in binds callbacks to their browser and never links by email alone", async (t) => {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addressInfo = server.address();
  assert(addressInfo && typeof addressInfo === "object");
  const origin = `http://127.0.0.1:${addressInfo.port}`;
  const config = {
    GOOGLE_CLIENT_ID: "roommate-test-id",
    GOOGLE_CLIENT_SECRET: "roommate-test-secret",
    GOOGLE_OAUTH_REDIRECT_URI: origin + "/api/auth/google/callback",
  };
  for (const [key, value] of Object.entries(config)) {
    const before = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (before === undefined) delete process.env[key];
      else process.env[key] = before;
    });
  }
  const { app, database } = createApp(":memory:");
  server.on("request", app);
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    database.db.close();
  });
  const exchanges = new Map<string, { nonce: string; challenge: string; subject: string; email: string }>();
  t.mock.method(OAuth2Client.prototype, "getToken", async ({ code, codeVerifier }: { code: string; codeVerifier: string }) => {
    const exchange = exchanges.get(code);
    assert(exchange);
    assert.equal(createHash("sha256").update(codeVerifier).digest("base64url"), exchange.challenge);
    return { tokens: { id_token: code } };
  });
  t.mock.method(OAuth2Client.prototype, "verifyIdToken", async ({ idToken, audience }: { idToken: string; audience: string }) => {
    assert.equal(audience, config.GOOGLE_CLIENT_ID);
    const exchange = exchanges.get(idToken);
    assert(exchange);
    return new LoginTicket("", {
      iss: "https://accounts.google.com", aud: audience, iat: 1, exp: 2,
      sub: exchange.subject, email: exchange.email, email_verified: true,
      nonce: exchange.nonce, name: "Google User",
    });
  });
  function browser() {
    const cookies = new Map<string, string>();
    return async (path: string, payload?: object) => {
      const headers = {
        origin,
        "content-type": "application/json",
        cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join("; "),
      };
      const response = await fetch(origin + "/api" + path, {
        method: payload ? "POST" : "GET", headers, body: payload && JSON.stringify(payload), redirect: "manual",
      });
      for (const cookie of response.headers.getSetCookie()) {
        const [key, value] = cookie.split(";")[0].split("=");
        if (value) cookies.set(key, value);
        else cookies.delete(key);
      }
      return response;
    };
  }
  type Browser = ReturnType<typeof browser>;
  async function start(call: Browser, intent: string, extra = {}) {
    const response = await call("/auth/google", { intent, ...extra });
    assert.equal(response.status, 200, await response.clone().text());
    const consent = new URL((await response.json()).url);
    assert.equal(consent.origin, "https://accounts.google.com");
    assert.equal(consent.searchParams.get("code_challenge_method"), "S256");
    assert.equal(consent.searchParams.get("redirect_uri"), config.GOOGLE_OAUTH_REDIRECT_URI);
    return consent.searchParams;
  }
  function callback(params: URLSearchParams, subject: string, email: string) {
    const code = String(exchanges.size + 1);
    const nonce = params.get("nonce");
    const challenge = params.get("code_challenge");
    assert(nonce && challenge);
    exchanges.set(code, { nonce, challenge, subject, email });
    return "/auth/google/callback?" + new URLSearchParams({ code, state: params.get("state")! });
  }
  const user = browser();
  const other = browser();
  const address = "google-user@example.test";
  assert.deepEqual(await (await user("/auth/providers")).json(), { google: true });
  assert.equal((await user("/auth/google", { intent: "register" })).status, 400);
  const missing = callback(await start(user, "login"), "google-user", address);
  assert.equal((await user(missing)).headers.get("location"), "/?google=register");
  const signup = callback(await start(user, "register", { adult: true }), "google-user", address);
  assert.equal((await other(signup)).headers.get("location"), "/?google=expired");
  assert.equal((await user(signup)).headers.get("location"), "/?google=ok");
  assert.equal((await user(signup)).headers.get("location"), "/?google=expired");
  const created = await (await user("/me")).json();
  assert.deepEqual(created.auth, { password: false, google: true });
  assert.equal(created.profile.profile_complete, false);
  await user("/logout", {});
  const signin = callback(await start(user, "login"), "google-user", address);
  assert.equal((await user(signin)).headers.get("location"), "/?google=ok");
  assert.equal((await (await user("/me")).json()).user.id, created.user.id);
  const wrongDelete = callback(await start(user, "delete"), "other-google", "someone@example.test");
  assert.equal((await user(wrongDelete)).headers.get("location"), "/?google=different");
  const deletePath = callback(await start(user, "delete"), "google-user", address);
  assert.equal((await user(deletePath)).headers.get("location"), "/?google=deleted");
  assert.equal((await user("/me")).status, 401);
  assert.equal(database.db.prepare("SELECT COUNT(*) AS n FROM google_accounts").get()?.n, 0);

  const existing = browser();
  const email = "existing@example.test";
  assert.equal((await existing("/register", { name: "Existing Account", email, password })).status, 200);
  const before = (await (await existing("/me")).json()).user.id;
  const collision = callback(await start(other, "login"), "existing-google", email);
  assert.equal((await other(collision)).headers.get("location"), "/?google=existing");
  assert.equal((await other("/me")).status, 401);
  assert.equal((await existing("/auth/google", { intent: "link", password: "Wrong password" })).status, 403);
  const link = callback(await start(existing, "link", { password }), "existing-google", email);
  assert.equal((await existing(link)).headers.get("location"), "/?google=linked");
  const linked = callback(await start(other, "login"), "existing-google", email);
  assert.equal((await other(linked)).headers.get("location"), "/?google=ok");
  assert.equal((await (await other("/me")).json()).user.id, before);
});

test("cohabitation scenarios are optional, private and compared only when both answered", async (t) => {
  const { session } = await setup(t);
  const a = session(), b = session(), c = session();
  await register(a, "Scenario Alice");
  const bMe = await register(b, "Scenario Bob");
  const cMe = await register(c, "Scenario Carol");
  const answers = { quiet: 1, chores: 2, food: 3 };
  await profile(a, "Scenario Alice", { lifestyle_answers: answers });
  await profile(b, "Scenario Bob", { lifestyle_answers: { quiet: 1, chores: 1 } });
  await profile(c, "Scenario Carol");
  await profile(a, "Scenario Alice", { lifestyle_answers: { quiet: 4 } }, 400);
  await profile(a, "Scenario Alice", { lifestyle_answers: { unknown: 1 } }, 400);
  await profile(a, "Scenario Alice");
  const own = await a<{ lifestyle_answers: object }>("GET", "/account/export");
  assert.deepEqual(own.lifestyle_answers, answers);
  const { profiles } = await a<{
    profiles: { id: string; match: { score: number }; lifestyle: object; lifestyle_answers?: unknown }[];
  }>("GET", "/discover");
  const bob = profiles.find((p) => p.id === bMe.user.id);
  assert(bob);
  // Thành phần tình huống ở mức trung tính. Cùng trường cộng 4 điểm.
  assert.equal(bob.match.score, 87);
  assert.deepEqual(bob.lifestyle, { aligned: 1, compared: 2, discuss: ["chores"] });
  assert.equal(bob.lifestyle_answers, undefined);
  assert.deepEqual(profiles.find((p) => p.id === cMe.user.id)?.lifestyle, {
    aligned: 0, compared: 0, discuss: [],
  });
  await profile(a, "Scenario Alice", { lifestyle_answers: {} });
  assert.deepEqual((await a<{ lifestyle_answers: object }>("GET", "/me")).lifestyle_answers, {});
});

test("public room listings protect profile fields and connect through existing invitations", async (t) => {
  const { session, database } = await setup(t);
  const owner = session(), peer = session(), guest = session();
  const ownerMe = await register(owner, "Listing Owner");
  await register(peer, "Listing Peer");
  const draft = {
    kind: "has-room", title: "Tìm một bạn ở ghép gần PTIT", area: "Hà Đông",
    price: 1800000, slots: 2, move_in: "2026-12-01",
    description: "Phòng gần trường, cần bàn trước cách chia điện nước.", publish: true,
  };
  await guest("PUT", "/listings/mine", draft, 401);
  await owner("PUT", "/listings/mine", draft, 409);
  await profile(owner, "Listing Owner", { active: false });
  await owner("PUT", "/listings/mine", { ...draft, publish: false }, 400);
  await owner("PUT", "/listings/mine", { ...draft, move_in: "2026-02-30" }, 400);
  const { id } = await owner<WithId>("PUT", "/listings/mine", draft);
  const path = `/listings/${id}`;
  const publicView = await guest<{ listing: Record<string, unknown> }>("GET", path);
  assert.equal(publicView.listing.author, "Listing Owner");
  assert.equal(publicView.listing.slots, 2);
  for (const field of ["user_id", "email", "habits", "search_text"])
    assert(!(field in publicView.listing));
  const search = (query: string) => guest<{ listings: WithId[] }>("GET", "/listings?" + query);
  assert.deepEqual((await search("q=" + encodeURIComponent("HÀ ĐÔNG"))).listings.map((row) => row.id), [id]);
  assert.equal((await search("kind=seek-together&max_price=1700000")).listings.length, 0);
  await guest("POST", path + "/invite", {}, 401);
  await peer("POST", path + "/invite", {}, 404);
  await profile(peer, "Listing Peer", { area: "Thanh Xuân" });
  await peer("POST", "/invites", { to_id: ownerMe.user.id }, 409);
  await owner("POST", path + "/invite", {}, 400);
  const invite = await peer<WithId>("POST", path + "/invite", {});
  await peer("POST", path + "/invite", {}, 409);
  await peer("GET", `/invites/${invite.id}/messages`, undefined, 403);
  const inbox = await owner<{ invites: { listing_title: string }[] }>("GET", "/invites");
  assert.equal(inbox.invites[0].listing_title, draft.title);
  await owner("POST", `/invites/${invite.id}/respond`, { status: "accepted" });
  await peer("POST", `/invites/${invite.id}/messages`, { body: "Mình muốn hỏi về phòng." });
  await peer("POST", path + "/report", { reason: "Thông tin phòng cần được kiểm tra." });
  await owner("DELETE", "/listings/mine");
  await guest("GET", path, undefined, 404);
  await peer("POST", path + "/invite", {}, 404);
  assert.equal((await owner<WithId>("PUT", "/listings/mine", { ...draft, kind: "seek-together" })).id, id);
  database.db.prepare("UPDATE room_listings SET updated=0 WHERE id=?").run(id);
  await guest("GET", path, undefined, 404);
  await owner("DELETE", "/account", { password });
  assert.equal(database.db.prepare("SELECT COUNT(*) AS n FROM room_listings").get()?.n, 0);
});

test("hometown is optional and discovery matches Vietnamese names without accents", async (t) => {
  const { session } = await setup(t);
  const viewer = session(), first = session(), second = session(), legacy = session();
  const viewerMe = await register(viewer, "Hometown Viewer");
  const firstMe = await register(first, "Hometown First");
  const secondMe = await register(second, "Hometown Second");
  await register(legacy, "Hometown Legacy");
  await profile(viewer, "Hometown Viewer");
  await profile(first, "Hometown First", { hometown: "  Đắk   Lắk  " });
  await profile(second, "Hometown Second", { hometown: "Nghệ An" });
  await profile(legacy, "Hometown Legacy");
  await profile(first, "Hometown First");
  await profile(first, "Hometown First", { hometown: 123 }, 400);
  await profile(first, "Hometown First", { hometown: "Địa phương tự nhập" }, 400);
  await profile(first, "Hometown First", { school: "Trường tự nhập" }, 400);
  const search = async (hometown: string) => (await viewer<{
    profiles: (WithId & { hometown: string; match: { score: number } })[];
  }>("GET", "/discover?" + new URLSearchParams({ hometown }))).profiles;
  const [result] = await search("DAK LAK");
  assert.equal(result.id, firstMe.user.id);
  assert.equal(result.hometown, "Đắk Lắk");
  assert.equal(result.match.score, 87);
  assert.deepEqual((await search("nghe an")).map((item) => item.id), [secondMe.user.id]);
  assert.equal((await search("")).length, 3);
  await first("POST", "/blocks", { user_id: viewerMe.user.id });
  assert.deepEqual(await search("Đắk Lắk"), []);
  await profile(second, "Hometown Second", { hometown: " " });
  assert.deepEqual(await search("Nghệ An"), []);
});

test("school and hometown adjust scores without overriding eligibility or awarding perfect matches", async (t) => {
  const { session, database } = await setup(t);
  const viewer = session(), same = session(), nearby = session(), far = session();
  await register(viewer, "Ranking Viewer");
  const sameUser = await register(same, "Ranking Same");
  const nearbyUser = await register(nearby, "Ranking Nearby");
  const farUser = await register(far, "Ranking Far");
  await profile(viewer, "Ranking Viewer", { school: "PTIT", hometown: "Nghệ An" });
  await profile(same, "Ranking Same", { school: "Học viện Công nghệ Bưu chính Viễn thông", hometown: "nghe an" });
  await profile(nearby, "Ranking Nearby", { school: "ĐH Kiến trúc", hometown: "Thanh Hóa" });
  await profile(far, "Ranking Far", { school: "NEU" });
  const discover = () => viewer<{ profiles: Array<{
    id: string;
    match: { score: number; eligible: boolean; parts: { school: number | null; hometown: number | null } };
  }> }>("GET", "/discover");
  const { profiles } = await discover();
  assert.deepEqual(profiles.map(({ id }) => id), [sameUser.user.id, nearbyUser.user.id, farUser.user.id]);
  assert.deepEqual(profiles.map(({ match }) => [match.score, match.parts.school, match.parts.hometown]), [
    [89, 4, 2], [86, 3, 0], [79, -4, null],
  ]);
  assert(profiles.every(({ match }) => match.eligible && match.score < 100));

  database.db.prepare("UPDATE profiles SET school=? WHERE user_id=?").run("Tên trường cũ ngoài danh mục", farUser.user.id);
  await profile(far, "Ranking Far", { school: "Tên trường cũ ngoài danh mục" });
  assert.equal((await discover()).profiles.find(({ id }) => id === farUser.user.id)?.match.parts.school, null);
  await profile(far, "Ranking Far", { school: "Tên mới ngoài danh mục" }, 400);
  await profile(same, "Ranking Same", { school: "PTIT", hometown: "Nghệ An", budget_min: 5000, budget_max: 6000 });
  assert(!(await discover()).profiles.some(({ id }) => id === sameUser.user.id));
});

test("registration, matching, invitations, chat, shared expenses and account data", async (t) => {
  const { session } = await setup(t);
  const a = session();
  const b = session();
  const c = session();
  const guest = session();
  const aMe = await register(a, "Alice");
  const bMe = await register(b, "Bob", aMe.user.referral_code);
  await register(c, "Carol");
  assert.equal(aMe.limits.remaining, 5);
  await guest("GET", "/me", undefined, 401);
  await a("GET", "/discover", undefined, 400);
  await profile(a, "Minh Anh");
  await profile(b, "Hải Nam");
  await profile(c, "Thu Hà");
  const matches = await a<{
    profiles: {
      id: string;
      match: { eligible: boolean; score: number; detail_you: unknown[] };
    }[];
  }>("GET", "/discover");
  const bob = matches.profiles.find(({ id }) => id === bMe.user.id);
  assert(bob?.match.eligible);
  assert.equal(bob.match.score, 87);
  assert.equal(bob.match.detail_you.length, 4);
  assert(!("detail_other" in bob.match));
  const invitation = await a<WithId>("POST", "/invites", {
    to_id: bMe.user.id,
  });
  const messages = `/invites/${invitation.id}/messages`;
  await a("GET", messages, undefined, 403);
  assert.equal(
    (await b<InviteResponse>("GET", "/invites")).invites[0].status,
    "pending",
  );
  await c(
    "POST",
    `/invites/${invitation.id}/respond`,
    { status: "accepted" },
    403,
  );
  await b("POST", `/invites/${invitation.id}/respond`, { status: "accepted" });
  await a("POST", messages, { body: "Chào bạn!" });
  await b("POST", messages, { body: "Chào bạn, cùng trao đổi nhé." });
  assert.equal(
    (await a<{ messages: unknown[] }>("GET", messages)).messages.length,
    2,
  );
  await c("GET", messages, undefined, 404);
  await guest("GET", messages, undefined, 401);
  const house = await a<WithId>("POST", "/households", {
    invite_id: invitation.id,
  });
  assert(
    (await b<{ houses: WithId[] }>("GET", "/households")).houses.some(
      ({ id }) => id === house.id,
    ),
  );
  await c("GET", `/households/${house.id}`, undefined, 404);
  await a("POST", `/households/${house.id}/expenses`, {
    title: "Tiền nhà",
    amount: 4000000,
    payer_id: aMe.user.id,
  });
  await b("POST", `/households/${house.id}/expenses`, {
    title: "Điện nước",
    amount: 400000,
    payer_id: bMe.user.id,
  });
  assert.equal(
    (await a<{ balance: number }>("GET", `/households/${house.id}`)).balance,
    1800000,
  );
  assert.equal(
    (await b<{ balance: number }>("GET", `/households/${house.id}`)).balance,
    -1800000,
  );
  await b("POST", `/households/${house.id}/agreements`, {
    title: "Giữ yên tĩnh sau 23 giờ",
  });
  assert.equal(
    (await a<{ agreements: unknown[] }>("GET", `/households/${house.id}`))
      .agreements.length,
    1,
  );
  await a("POST", "/blocks", { user_id: bMe.user.id });
  assert.equal(
    (await b<{ can_message: boolean }>("GET", messages)).can_message,
    false,
  );
  await b("POST", messages, { body: "Tin nhắn bị chặn" }, 403);
  assert.equal(
    (await a<{ account: { id: string } }>("GET", "/account/export")).account.id,
    aMe.user.id,
  );
  await a("POST", "/logout");
  await a("GET", "/me", undefined, 401);
  await a("POST", "/login", { email: "alice@test.local", password });
  await a("DELETE", "/account", { password });
  await a("GET", "/me", undefined, 401);
});

test("admin reviews, credits, support and suspension", async (t) => {
  const { session, database } = await setup(t);
  const admin = session();
  const a = session();
  const b = session();
  assert(
    await createAdmin(database, "Kiểm duyệt", "admin@test.local", password),
  );
  await admin("POST", "/login", { email: "admin@test.local", password });
  const aMe = await register(a, "Referral");
  const bMe = await register(b, "Referred", aMe.user.referral_code);
  await profile(a, "Người giới thiệu");
  await profile(b, "Người được giới thiệu");
  await a("GET", "/admin/overview", undefined, 403);
  await a("GET", "/admin/users", undefined, 403);
  await a("POST", `/admin/users/${bMe.user.id}/ban`, { banned: true }, 403);
  const directory = (query = "") =>
    admin<{
      total: number;
      page: number;
      page_size: number;
      users: (WithId & {
        email: string;
        banned: number;
        is_admin: number;
        profile_visible: number;
      })[];
    }>("GET", "/admin/users" + query);
  const lookup = await directory("?q=REFERRED%40TEST.LOCAL&page=9");
  assert.equal(lookup.total, 1);
  assert.equal(lookup.page, 1);
  assert.equal(lookup.users[0].id, bMe.user.id);
  assert.equal(lookup.users[0].profile_visible, 1);
  assert(!("pw_hash" in lookup.users[0]));
  assert.equal(
    (await directory("?q=" + encodeURIComponent("Người giới thiệu"))).users[0]
      .id,
    aMe.user.id,
  );
  const adminId = (await admin<Me>("GET", "/me")).user.id;
  await admin("POST", `/admin/users/${adminId}/ban`, { banned: true }, 403);
  assert(
    await createAdmin(
      database,
      "Admin khác",
      "other-admin@test.local",
      password,
    ),
  );
  const otherAdmin = (await directory("?q=other-admin")).users[0];
  await admin(
    "POST",
    `/admin/users/${otherAdmin.id}/ban`,
    { banned: true },
    403,
  );
  const { rewards } = await admin<{ rewards: WithId[] }>(
    "GET",
    "/admin/overview",
  );
  await admin("POST", "/admin/reward/" + rewards[0].id, { action: "approve" });
  assert.equal(
    (await a<{ credits: number }>("GET", "/referrals")).credits,
    10000,
  );
  await a("POST", "/referrals/gift", {
    recipient_code: bMe.user.referral_code,
    amount: 10000,
  });
  assert.equal(
    (await b<{ credits: number }>("GET", "/referrals")).credits,
    10000,
  );
  await b("POST", "/plans/request", {
    plan: "advance",
    credit_to_apply: 10000,
    note: "Cần nâng cấp",
  });
  const { plans } = await admin<{
    plans: (WithId & { credit_to_apply: number })[];
  }>("GET", "/admin/overview");
  assert.equal(plans[0].credit_to_apply, 10000);
  await admin("POST", "/admin/plan/" + plans[0].id, { action: "approve" });
  assert.equal((await b<Me>("GET", "/me")).limits.plan, "advance");
  assert.equal((await b<{ credits: number }>("GET", "/plans")).credits, 0);
  const ticket = await a<WithId>("POST", "/support", {
    title: "Không thấy kết quả",
    category: "matching",
    body: "Tôi đã điền hồ sơ mà chưa thấy ai phù hợp.",
  });
  await b("GET", "/support/" + ticket.id, undefined, 403);
  await admin("POST", `/support/${ticket.id}/reply`, {
    body: "Bạn thử nới khoảng ngân sách.",
  });
  assert.equal(
    (await a<{ replies: unknown[] }>("GET", "/support/" + ticket.id)).replies
      .length,
    1,
  );
  await admin("POST", `/admin/support/${ticket.id}/close`);
  assert.equal(
    (await a<{ ticket: { status: string } }>("GET", "/support/" + ticket.id))
      .ticket.status,
    "closed",
  );
  await a("POST", "/reports", {
    user_id: bMe.user.id,
    reason: "Đăng sai thông tin liên lạc công khai",
  });
  const { reports } = await admin<{ reports: WithId[] }>(
    "GET",
    "/admin/overview",
  );
  await admin("POST", "/admin/report/" + reports[0].id);
  await admin(
    "POST",
    `/admin/users/${bMe.user.id}/ban`,
    { banned: "false" },
    400,
  );
  await admin("POST", `/admin/users/${bMe.user.id}/ban`, { banned: true });
  await b("GET", "/me", undefined, 401);
  assert.equal((await directory("?status=locked")).users[0].id, bMe.user.id);
  await b("POST", "/login", { email: "referred@test.local", password }, 403);
  await admin("POST", `/admin/users/${bMe.user.id}/ban`, { banned: false });
  assert.equal((await directory("?status=locked")).total, 0);
  await b("POST", "/login", { email: "referred@test.local", password });
  assert.equal((await directory("?q=referred")).users[0].profile_visible, 0);
  await b("POST", "/renew");
  assert.equal((await directory("?q=referred")).users[0].profile_visible, 1);
});

test("saved profiles respect visibility, filters and blocking", async (t) => {
  const { session, database } = await setup(t);
  const a = session();
  const b = session();
  const c = session();
  const aMe = await register(a, "Saver");
  const bMe = await register(b, "Saved Peer");
  await register(c, "Other Peer");
  for (const [call, name] of [
    [a, "Saver"],
    [b, "Saved Peer"],
    [c, "Other Peer"],
  ] as const)
    await profile(call, name);
  const path = "/saved-profiles/" + bMe.user.id;
  await a("PUT", "/saved-profiles/" + aMe.user.id, undefined, 400);
  await a("PUT", path);
  await a("PUT", path);
  const matches = (call: Session, query: string) =>
    call<{ profiles: { id: string; saved: boolean }[] }>(
      "GET",
      "/discover?" + query,
    );
  assert.deepEqual(
    (await matches(a, "saved=true")).profiles.map((p) => [p.id, p.saved]),
    [[bMe.user.id, true]],
  );
  assert.equal((await matches(c, "saved=true")).profiles.length, 0);
  assert.equal((await matches(a, "verified=true")).profiles.length, 0);
  database.run(
    "INSERT INTO student_verifications(id,user_id,name,school,status,created) VALUES(?,?,?,?,?,?)",
    "verified-peer",
    bMe.user.id,
    "Saved Peer",
    "PTIT",
    "approved",
    1,
  );
  assert.deepEqual(
    (await matches(a, "verified=true")).profiles.map((p) => p.id),
    [bMe.user.id],
  );
  await a("DELETE", path);
  assert.equal((await matches(a, "saved=true")).profiles.length, 0);
  await a("PUT", path);
  await b("POST", "/blocks", { user_id: aMe.user.id });
  assert.equal((await matches(a, "saved=true")).profiles.length, 0);
  await a("PUT", path, undefined, 404);
});

test("connection activity tracks reads and private meeting decisions", async (t) => {
  const { session } = await setup(t);
  const a = session(),
    b = session(),
    stranger = session();
  const aMe = await register(a, "Proposer");
  const bMe = await register(b, "Recipient");
  await register(stranger, "Stranger");
  await profile(a, "Proposer");
  await profile(b, "Recipient");
  const invite = await a<WithId>("POST", "/invites", { to_id: bMe.user.id });
  const base = "/invites/" + invite.id;
  const activity = (call: Session) =>
    call<{ incoming: number; unread: number; meetings: number }>(
      "GET",
      "/activity",
    );
  assert.equal((await activity(b)).incoming, 1);
  const proposal = {
    starts_at: Math.floor(Date.now() / 1000) + 86400,
    location: "Sảnh thư viện",
    note: "Gặp để trao đổi.",
  };
  await a("POST", base + "/meetings", proposal, 403);
  await b("POST", base + "/respond", { status: "accepted" });
  assert.equal((await activity(b)).incoming, 0);
  const msg = await a<WithId>("POST", base + "/messages", {
    body: "Chào bạn!",
  });
  assert.equal((await activity(a)).unread, 0);
  assert.equal((await activity(b)).unread, 1);
  await stranger("PUT", base + "/read", { message_id: msg.id }, 404);
  await b("PUT", base + "/read", { message_id: "wrong" }, 404);
  await b("PUT", base + "/read", { message_id: msg.id });
  await b("PUT", base + "/read", { message_id: msg.id });
  assert.equal((await activity(b)).unread, 0);
  await stranger("POST", base + "/meetings", proposal, 404);
  const meeting = await a<WithId>("POST", base + "/meetings", proposal);
  assert.equal((await activity(b)).meetings, 1);
  assert.equal((await activity(a)).meetings, 0);
  const meetingPath = base + "/meetings/" + meeting.id;
  await a("POST", base + "/meetings", proposal, 409);
  await a("POST", meetingPath, { status: "confirmed" }, 403);
  await stranger("GET", base + "/messages", undefined, 404);
  await b("POST", meetingPath, { status: "confirmed" });
  assert.equal((await activity(b)).meetings, 0);
  const getMeeting = async () =>
    (await a<{ meetings: { status: string }[] }>("GET", base + "/messages"))
      .meetings[0];
  assert.equal((await getMeeting()).status, "confirmed");
  await b("POST", "/blocks", { user_id: aMe.user.id });
  assert.equal((await getMeeting()).status, "cancelled");
  await a("POST", base + "/meetings", proposal, 403);
});

test("assistant validates consent and access, minimizes Gemini data, and caps requests", async (t) => {
  const { session } = await setup(t);
  const a = session(),
    b = session(),
    stranger = session();
  const aMe = await register(a, "Assistant Alice");
  const bMe = await register(b, "Assistant Bob");
  await register(stranger, "Assistant Stranger");
  await profile(a, "Assistant Alice");
  await profile(b, "Assistant Bob");
  await profile(stranger, "Assistant Stranger");
  const invite = await a<WithId>("POST", "/invites", { to_id: bMe.user.id });
  const draft = {
    habits: DEFAULT_H,
    budget_min: 1700,
    budget_max: 2400,
    move_days: 42,
  };
  await a("POST", "/ai/bio", draft, 400);
  await a("POST", "/ai/starter", { consent: true, invite_id: invite.id }, 403);
  await b("POST", "/invites/" + invite.id + "/respond", { status: "accepted" });
  await stranger(
    "POST",
    "/ai/starter",
    { consent: true, invite_id: invite.id },
    404,
  );

  const originalKey = process.env.GEMINI_API_KEY;
  const originalFetch = globalThis.fetch;
  t.after(() => {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
    globalThis.fetch = originalFetch;
  });
  delete process.env.GEMINI_API_KEY;
  type Suggestion = { text: string; source: string };
  const bio = () =>
    a<Suggestion>("POST", "/ai/bio", {
      ...draft,
      consent: true,
      bio: "SHOULD_NOT_LEAVE_APP",
    });
  assert.equal((await bio()).source, "rules");
  const questions = () => a<Suggestion>("POST", "/ai/questions", {
    consent: true,
    invite_id: invite.id,
  });
  const fallbackQuestions = await questions();
  assert.equal(fallbackQuestions.source, "rules");
  assert.equal(fallbackQuestions.text.split("\n").length, 4);
  assert.match(fallbackQuestions.text, /hoàn cọc/);
  await stranger("POST", "/ai/questions", { consent: true, invite_id: invite.id }, 404);

  process.env.GEMINI_API_KEY = "fixture-key";
  const prompts: string[] = [];
  globalThis.fetch = async (input, init) => {
    if (!String(input).startsWith("https://generativelanguage.googleapis.com/"))
      return originalFetch(input, init);
    assert.equal(
      new Headers(init?.headers).get("x-goog-api-key"),
      "fixture-key",
    );
    prompts.push(String(init?.body));
    if (prompts.length === 1) return new Response(null, { status: 503 });
    return Response.json({
      candidates: [
        { finishReason: "STOP", content: { parts: [{ text: "Gợi ý thử." }] } },
      ],
    });
  };
  const bioResult = await bio();
  assert.equal(bioResult.source, "model");
  assert.match(bioResult.text, /42 ngày/);
  assert.equal(prompts.length, 2);
  assert.equal(
    (
      await a<Suggestion>("POST", "/ai/match", {
        consent: true,
        profile_id: bMe.user.id,
      })
    ).source,
    "model",
  );
  assert.equal(
    (
      await a<Suggestion>("POST", "/ai/starter", {
        consent: true,
        invite_id: invite.id,
      })
    ).source,
    "model",
  );
  assert.equal((await questions()).source, "model");
  await Promise.all([bio(), bio(), bio()]);
  assert.equal(prompts.length, 6);
  assert.doesNotMatch(
    prompts.join("\n"),
    /SHOULD_NOT_LEAVE_APP|Assistant Alice|Assistant Bob|1700|2400|42 ngày|PTIT|Hà Đông/,
  );
  assert(!prompts.join("\n").includes(aMe.user.id));
  assert(!prompts.join("\n").includes(invite.id));
  await b("POST", "/blocks", { user_id: aMe.user.id });
  await a("POST", "/ai/match", { consent: true, profile_id: bMe.user.id }, 404);
  await a("POST", "/ai/starter", { consent: true, invite_id: invite.id }, 403);
  await a("POST", "/ai/questions", { consent: true, invite_id: invite.id }, 403);
});

test("server assets, cross-origin rejection, and SQLite backup restoration", async (t) => {
  const { url, session, database, root } = await setup(t, true);
  const home = await fetch(url);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /\/static\/app\.js/);
  const script = await fetch(url + "/static/app.js");
  assert.equal(script.status, 200);
  assert.match(await script.text(), /RoommateMatch/);
  assert.equal((await fetch(url + "/api/docs")).status, 404);
  const denied = await fetch(url + "/api/login", {
    method: "POST",
    headers: { Origin: "https://other.test" },
  });
  assert.equal(denied.status, 403);
  const me = await register(session(), "Backup");
  const filename = join(root, "copy.db");
  await backup(database.db, filename);
  const restored = openDatabase(filename);
  try {
    assert(restored.get("SELECT 1 FROM users WHERE id=?", me.user.id));
  } finally {
    restored.db.close();
  }
});

test("existing accounts and older SQLite columns migrate in place", async (t) => {
  const { session, database } = await setup(t, false, (filename) => {
    const db = new DatabaseSync(filename);
    try {
      db.exec(
        SCHEMA.replace(
          ",preferred_gender TEXT DEFAULT 'Không quan trọng'",
          "",
        ).replace(", credit_to_apply INTEGER NOT NULL DEFAULT 0", "")
          .replace(/ document_type TEXT NOT NULL DEFAULT 'student_card'\s+CHECK\(document_type IN \([^\n]+\)\),\n/, ""),
      );
      // This fixture hash was produced by the original Python Argon2 password hasher.
      const legacyHash =
        "$argon2id$v=19$m=65536,t=2,p=2$OxpKDGGv2r9rLD9S4QOdYw$PTItRNt2l+n3BA/C+1WAdVTfX3Eluu2Gf7N4VFMVp0E";
      db.prepare(
        `INSERT INTO users(id,email,pw_hash,name,created,referral_code,plan_start,plan_end)
        VALUES(?,?,?,?,?,?,?,?)`,
      ).run(
        "legacy",
        "legacyff@example.test",
        legacyHash,
        "Tài khoản cũ",
        1,
        "RMLEGACY",
        1,
        1,
      );
      db.prepare(
        "INSERT INTO profiles(user_id,habits,tolerances,weights,updated,confirmed) VALUES(?,?,?,?,?,?)",
      ).run(
        "legacy",
        JSON.stringify(DEFAULT_H),
        JSON.stringify(DEFAULT_T),
        JSON.stringify(DEFAULT_W),
        1,
        1,
      );
      db.prepare(
        `INSERT INTO student_verifications(id,user_id,name,school,status,created)
         VALUES('legacy-card','legacy','Tài khoản cũ','','approved',1)`,
      ).run();
    } finally {
      db.close();
    }
  });
  const call = session();
  await call("POST", "/login", {
    email: "legacyﬀ@example.test",
    password: "LegacyFixture123",
  });
  const me = await call<
    Me & { profile: { habits: typeof DEFAULT_H; preferred_gender: string } }
  >("GET", "/me");
  assert.equal(me.user.id, "legacy");
  assert.deepEqual(me.profile.habits, DEFAULT_H);
  assert.equal(me.profile.preferred_gender, "Không quan trọng");
  assert.deepEqual(
    await call("GET", "/student-verification"),
    {
      request: {
        id: "legacy-card", name: "Tài khoản cũ", school: "", document_type: "student_card",
        status: "approved", created: 1, reviewed: null,
      },
      profile_matches: true,
    },
  );
  assert(
    database
      .all<{ name: string }>("PRAGMA table_info(plan_requests)")
      .some(({ name }) => name === "credit_to_apply"),
  );
});

test("student card upload, private review, badge, expiry and image-free backup", async (t) => {
  const { session, url, database, root } = await setup(t);
  const student = session();
  const peer = session();
  const admin = session();
  const person = await register(student, "Student");
  await register(peer, "Peer");
  await profile(student, "Student");
  await profile(peer, "Peer");
  assert(
    await createAdmin(database, "Reviewer", "reviewer@test.local", password),
  );
  await admin("POST", "/login", { email: "reviewer@test.local", password });

  async function cookie(email: string) {
    const response = await fetch(url + "/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie")!.split(";")[0];
  }

  const studentCookie = await cookie("student@test.local");
  const adminCookie = await cookie("reviewer@test.local");
  const photo = new Uint8Array(
    await sharp({
      create: { width: 800, height: 450, channels: 3, background: "#daeada" },
    })
      .png()
      .withMetadata({ exif: { IFD0: { Artist: "test-only" } } })
      .toBuffer(),
  );
  const upload = (
    image: Uint8Array<ArrayBuffer>,
    mime = "image/png",
    consent = "true",
    documentType?: string,
  ) =>
    fetch(url + "/api/student-verification", {
      method: "PUT",
      headers: {
        Cookie: studentCookie,
        "Content-Type": mime,
        "X-Student-Card-Consent": consent,
        ...(documentType ? { "X-Verification-Document-Type": documentType } : {}),
      },
      body: image,
    });
  const status = () =>
    student<{ request: WithId & { status: string; document_type: string }; profile_matches: boolean }>(
      "GET",
      "/student-verification",
    );
  const image = (id: string, sessionCookie?: string) =>
    fetch(url + "/api/admin/student-verifications/" + id + "/image", {
      headers: sessionCookie ? { Cookie: sessionCookie } : {},
    });
  const review = (id: string, action: "approve" | "reject", code = 200) =>
    admin(
      "POST",
      "/admin/student-verifications/" + id + "/review",
      { action },
      code,
    );
  const badge = async () => {
    const { profiles } = await peer<{
      profiles: { id: string; student_verified: boolean }[];
    }>("GET", "/discover");
    return profiles.find(({ id }) => id === person.user.id)?.student_verified;
  };

  assert.equal((await upload(photo, "image/png", "false")).status, 400);
  assert.equal((await upload(photo, "image/png", "true", "passport")).status, 400);
  assert.equal((await upload(photo, "image/gif")).status, 415);
  assert.equal((await upload(new Uint8Array([137, 80, 78, 71]))).status, 400);
  assert.equal(
    (await upload(new Uint8Array(STUDENT_IMAGE_LIMIT + 1))).status,
    413,
  );
  assert.equal((await upload(photo)).status, 201);
  assert.equal((await upload(photo)).status, 409);
  let { request } = await status();
  assert.equal(request.status, "pending");
  assert.equal(request.document_type, "student_card");
  assert(!("image" in request));
  assert.equal(await badge(), false);
  await peer("GET", "/admin/student-verifications", undefined, 403);
  await peer("DELETE", "/student-verification/" + request.id, undefined, 404);
  assert.equal((await image(request.id)).status, 401);
  assert.equal((await image(request.id, studentCookie)).status, 403);
  assert.equal((await image(request.id, adminCookie)).status, 200);
  const response = await image(request.id, adminCookie);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  assert.match(response.headers.get("content-type") ?? "", /image\/jpeg/);
  assert.equal(
    (await sharp(Buffer.from(await response.arrayBuffer())).metadata()).exif,
    undefined,
  );

  const snapshot = join(root, "backup.db");
  await backupWithoutStudentImages(database, snapshot);
  const copy = openDatabase(snapshot);
  try {
    const row = copy.get<{ status: string; image: null }>(
      "SELECT status,image FROM student_verifications",
    );
    assert.equal(row?.status, "expired");
    assert.equal(row.image, null);
  } finally {
    copy.db.close();
  }

  await review(request.id, "reject");
  assert.equal((await status()).request.status, "rejected");
  assert.equal((await image(request.id, adminCookie)).status, 404);
  assert.equal((await upload(photo)).status, 201);
  ({ request } = await status());
  await review(request.id, "approve");
  await review(request.id, "approve", 404);
  assert.equal(await badge(), true);
  assert.equal((await image(request.id, adminCookie)).status, 404);
  assert.equal(
    database.get<{ image: null }>("SELECT image FROM student_verifications")
      ?.image,
    null,
  );
  await profile(student, "Student Updated");
  assert.equal(await badge(), false);
  assert.equal((await upload(photo)).status, 201);
  ({ request } = await status());
  database.run(
    "UPDATE student_verifications SET created=created-?",
    STUDENT_REVIEW_WINDOW,
  );
  assert.equal((await image(request.id, adminCookie)).status, 404);
  assert.equal((await status()).request.status, "expired");
  assert.equal(
    database.get<{ image: null }>("SELECT image FROM student_verifications")
      ?.image,
    null,
  );
  assert.equal((await upload(photo)).status, 201);
  ({ request } = await status());
  await student("DELETE", "/student-verification/" + request.id);
  assert.equal((await image(request.id, adminCookie)).status, 404);
  assert.equal((await upload(photo, "image/png", "true", "enrollment_certificate")).status, 201);
  ({ request } = await status());
  assert.equal(request.document_type, "enrollment_certificate");
  const queue = await admin<{ requests: { id: string; document_type: string }[] }>("GET", "/admin/student-verifications");
  assert.equal(queue.requests.find(({ id }) => id === request.id)?.document_type, "enrollment_certificate");
  await review(request.id, "approve");
  assert.equal(await badge(), true);
  await student("DELETE", "/student-verification/" + request.id);

  await profile(student, "Student Updated", { school: "Đi làm" });
  assert.equal((await upload(photo, "image/png", "true", "enrollment_certificate")).status, 400);
  assert.equal((await upload(photo, "image/png", "true", "citizen_id")).status, 201);
  ({ request } = await status());
  assert.equal(request.document_type, "citizen_id");
  assert.equal((await image(request.id, studentCookie)).status, 403);
  await profile(student, "Student Updated", { school: "PTIT" });
  await review(request.id, "approve");
  assert.equal((await status()).profile_matches, true);
  assert.equal(await badge(), false);
  assert.equal((await image(request.id, adminCookie)).status, 404);
  await profile(student, "Student Renamed");
  assert.equal((await status()).profile_matches, false);
  assert.equal((await upload(photo, "image/png", "true", "citizen_id")).status, 201);
  ({ request } = await status());
  await student("DELETE", "/account", { password });
  assert.equal((await image(request.id, adminCookie)).status, 404);
});

test("cloud migration preserves accounts and rolls back incomplete transactions", async () => {
  const source = openDatabase(":memory:");
  const client = createClient({ url: ":memory:" });
  const cloud = cloudQueries(client);
  try {
    const oldSchema = SCHEMA.replace(/ document_type TEXT NOT NULL DEFAULT 'student_card'\s+CHECK\(document_type IN \([^\n]+\)\),\n/, "");
    await client.executeMultiple(oldSchema);
    await initializeCloudSchema(client);
    await initializeCloudSchema(client);
    assert(
      await createAdmin(
        source,
        "Pilot owner",
        "pilot-owner@example.test",
        password,
      ),
    );
    const owner = source.get<{ id: string }>("SELECT id FROM users")!;
    source.run(
      "INSERT INTO sessions VALUES(?,?,?,?)",
      "old-session",
      owner.id,
      9999999999,
      1,
    );
    source.run(
      `INSERT INTO student_verifications(id,user_id,name,school,status,image,created)
      VALUES(?,?,?,?,'pending',?,?)`,
      "review",
      owner.id,
      "Pilot owner",
      "School",
      new Uint8Array([1, 2, 3]),
      1,
    );
    assert.equal(await importPilot(source.db, cloud), 1);
    assert.equal(await cloud.count("SELECT COUNT(*) FROM sessions"), 0);
    assert.deepEqual(
      await cloud.get("SELECT status,image FROM student_verifications"),
      { status: "expired", image: null },
    );
    await assert.rejects(
      importPilot(source.db, cloud),
      /already contains accounts/,
    );
    await assert.rejects(
      cloud.write(async (tx) => {
        await tx.run("UPDATE users SET name='Rolled back'");
        throw Error("Force rollback");
      }),
      /Force rollback/,
    );
    assert.deepEqual(await cloud.get("SELECT name FROM users"), {
      name: "Pilot owner",
    });
  } finally {
    source.db.close();
    client.close();
  }
});

test("forgot password requires confirm_password, revokes sessions, rejects reuse/expiry, and rate-limits", async (t) => {
  const sentEmails: { to: string[]; subject: string; text: string; html: string }[] = [];
  const mailStub = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    sentEmails.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ id: "stub-mail-id" }));
  });
  mailStub.listen(0, "127.0.0.1");
  await once(mailStub, "listening");
  const mailAddr = mailStub.address();
  assert(mailAddr && typeof mailAddr === "object");

  const prevEnv = {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    MAIL_FROM: process.env.MAIL_FROM,
    RESEND_API_URL: process.env.RESEND_API_URL,
    APP_BASE_URL: process.env.APP_BASE_URL,
  };
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.MAIL_FROM = "RoommateMatch <noreply@test.local>";
  process.env.RESEND_API_URL = `http://127.0.0.1:${mailAddr.port}/emails`;

  t.after(async () => {
    for (const [key, value] of Object.entries(prevEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await new Promise<void>((resolve, reject) =>
      mailStub.close((err) => (err ? reject(err) : resolve())),
    );
  });

  const { url, database, session } = await setup(t);
  process.env.APP_BASE_URL = url;

  const anon = session();
  await anon(
    "POST",
    "/register",
    {
      name: "Mismatch Register",
      email: "mismatch@test.local",
      password,
      confirm_password: "DifferentPassword99",
    },
    400,
  );

  const user = session();
  const userEmail = "reset-user@test.local";
  await user(
    "POST",
    "/register",
    {
      name: "Reset User",
      email: userEmail,
      password,
      confirm_password: password,
    },
  );
  await user("GET", "/me", undefined, 200);

  const missingEmail = await anon<{ ok: boolean; message: string }>(
    "POST",
    "/auth/forgot-password",
    { email: "nobody@test.local" },
  );
  assert.equal(missingEmail.ok, true);
  assert.equal(sentEmails.length, 0);

  const forgotRes = await anon<{ ok: boolean; delivery: string; message: string }>(
    "POST",
    "/auth/forgot-password",
    { email: userEmail },
  );
  assert.equal(forgotRes.ok, true);
  assert.equal(forgotRes.delivery, "email");
  assert.equal(forgotRes.message, missingEmail.message);
  assert.equal(sentEmails.length, 1);

  const match = sentEmails[0].text.match(/token=([A-Za-z0-9_-]+)/);
  assert(match, "Reset email should contain ?auth=reset&token=...");
  const resetToken = decodeURIComponent(match[1]);

  const invalidStatus = await anon<{ valid: boolean; status: string }>(
    "GET",
    "/auth/reset-password?token=short",
  );
  assert.equal(invalidStatus.valid, false);
  assert.equal(invalidStatus.status, "invalid");

  const validStatus = await anon<{ valid: boolean; status: string }>(
    "GET",
    `/auth/reset-password?token=${encodeURIComponent(resetToken)}`,
  );
  assert.equal(validStatus.valid, true);
  assert.equal(validStatus.status, "valid");

  const nextPassword = "NewStrongPassword2026";
  await anon("POST", "/auth/reset-password", { token: resetToken, password: nextPassword }, 400);
  await anon(
    "POST",
    "/auth/reset-password",
    { token: resetToken, password: nextPassword, confirm_password: "NotMatchingPassword1" },
    400,
  );
  await anon(
    "POST",
    "/auth/reset-password",
    { token: resetToken, password: "weak", confirm_password: "weak" },
    400,
  );

  const stillValid = await anon<{ valid: boolean; status: string }>(
    "GET",
    `/auth/reset-password?token=${encodeURIComponent(resetToken)}`,
  );
  assert.equal(stillValid.valid, true);

  const done = await anon<{ ok: boolean }>("POST", "/auth/reset-password", {
    token: resetToken,
    password: nextPassword,
    confirm_password: nextPassword,
  });
  assert.equal(done.ok, true);

  // Active session must be revoked after password reset
  await user("GET", "/me", undefined, 401);

  // Old password rejected, new password succeeds
  const loginCheck = session();
  await loginCheck("POST", "/login", { email: userEmail, password }, 401);
  await loginCheck("POST", "/login", { email: userEmail, password: nextPassword }, 200);
  await loginCheck("GET", "/me", undefined, 200);

  // Reusing the consumed token must fail
  const reusedStatus = await anon<{ valid: boolean; status: string }>(
    "GET",
    `/auth/reset-password?token=${encodeURIComponent(resetToken)}`,
  );
  assert.equal(reusedStatus.valid, false);
  assert.equal(reusedStatus.status, "used");
  await anon(
    "POST",
    "/auth/reset-password",
    { token: resetToken, password: "AnotherPassword2027", confirm_password: "AnotherPassword2027" },
    400,
  );

  // 2nd and 3rd forgot-password requests succeed; test expiry on 3rd, then 4th is rate-limited
  await anon("POST", "/auth/forgot-password", { email: userEmail });
  await anon("POST", "/auth/forgot-password", { email: userEmail });
  assert.equal(sentEmails.length, 3);
  const expiredMatch = sentEmails[2].text.match(/token=([A-Za-z0-9_-]+)/);
  assert(expiredMatch);
  const expiredToken = decodeURIComponent(expiredMatch[1]);
  const expiredHash = createHash("sha256").update(expiredToken).digest("hex");
  database.run("UPDATE email_tokens SET expires=? WHERE token_hash=?", 1, expiredHash);

  const expiredStatus = await anon<{ valid: boolean; status: string }>(
    "GET",
    `/auth/reset-password?token=${encodeURIComponent(expiredToken)}`,
  );
  assert.equal(expiredStatus.valid, false);
  assert.equal(expiredStatus.status, "expired");
  await anon(
    "POST",
    "/auth/reset-password",
    { token: expiredToken, password: "AnotherPassword2028", confirm_password: "AnotherPassword2028" },
    410,
  );

  await anon("POST", "/auth/forgot-password", { email: userEmail }, 429);
});

test("pairDemoAccount sets up accepted match, chat messages, signed agreement, and household cleanly on SQLite & batched Turso", async (t) => {
  assert.deepEqual(
    parsePairDemoArgs(["npbn2006@gmail.com", "--force"]),
    { email: "npbn2006@gmail.com", partnerEmail: undefined },
  );
  assert.deepEqual(
    parsePairDemoArgs(["--email=npbn2006@gmail.com", "--partner=other@test.local"]),
    { email: "npbn2006@gmail.com", partnerEmail: "other@test.local" },
  );

  const { database, session } = await setup(t);
  const queries = localQueries(database);
  const user = session();
  await register(user, "Demo Target");

  const first = await pairDemoAccount(queries, { email: "demo-target@test.local" });
  assert.equal(first.partner.created, true);
  assert.equal(first.messagesAdded, 3);
  assert.equal(first.agreementEffective, true);

  // Verify through HTTP endpoints as the logged-in user
  const invitesRes = await user<InviteResponse>("GET", "/invites");
  assert.equal(invitesRes.invites.length, 1);
  assert.equal(invitesRes.invites[0].status, "accepted");
  const inviteId = invitesRes.invites[0].id;

  const msgRes = await user<{ messages: { body: string }[] }>(
    "GET",
    `/invites/${inviteId}/messages`,
  );
  assert.equal(msgRes.messages.length, 3);

  const agRes = await user<{
    is_effective: boolean;
    my_signature: boolean;
    other_signature: boolean;
    clauses: unknown[];
  }>("GET", `/invites/${inviteId}/agreement`);
  assert.equal(agRes.is_effective, true);
  assert.equal(agRes.my_signature, true);
  assert.equal(agRes.other_signature, true);
  assert.equal(agRes.clauses.length, 7);

  const housesRes = await user<{ houses: WithId[] }>("GET", "/households");
  assert.equal(housesRes.houses.length, 1);
  const houseDetail = await user<{
    move_in: { confirmed: boolean };
    agreements: unknown[];
    expenses: unknown[];
  }>("GET", `/households/${housesRes.houses[0].id}`);
  assert.equal(houseDetail.move_in.confirmed, true);
  assert.equal(houseDetail.agreements.length, 2);
  assert.equal(houseDetail.expenses.length, 1);

  // Idempotent second run does not duplicate messages or households
  const second = await pairDemoAccount(queries, { email: "demo-target@test.local" });
  assert.equal(second.partner.created, false);
  assert.equal(second.messagesAdded, 0);
  assert.equal(second.inviteId, first.inviteId);
  assert.equal(second.householdId, first.householdId);

  // clearDemo removes the demo partner cleanly without violating foreign keys
  const cleared = await clearDemo(queries, { force: true });
  assert.equal(cleared.ok, true);
  assert.equal((await user<InviteResponse>("GET", "/invites")).invites.length, 0);

  // Verify batchedCloudQueries compatibility (Turso batch transaction semantics)
  const cloudClient = createClient({ url: ":memory:" });
  try {
    await initializeCloudSchema(cloudClient);
    const cloudDb = batchedCloudQueries(cloudClient);
    const ts = Math.floor(Date.now() / 1000);
    await cloudDb.run(
      `INSERT INTO users(id,email,pw_hash,name,is_admin,created,referral_code,plan_start,plan_end)
       VALUES(?,?,?,?,0,?,?,?,?)`,
      "cloud-target",
      "npbn2006@gmail.com",
      "hash",
      "Cloud Target",
      ts,
      "RMCLOUD1",
      ts,
      ts + 86400 * 30,
    );
    const cloudPaired = await pairDemoAccount(cloudDb, { email: "npbn2006@gmail.com" });
    assert.equal(cloudPaired.partner.created, true);
    assert.equal(cloudPaired.messagesAdded, 3);
    assert.equal(cloudPaired.agreementEffective, true);
    assert.equal(await cloudDb.count("SELECT COUNT(*) FROM messages"), 3);
    assert.equal(await cloudDb.count("SELECT COUNT(*) FROM agreement_signatures"), 2);
    assert.equal(await cloudDb.count("SELECT COUNT(*) FROM move_ins"), 2);
  } finally {
    cloudClient.close();
  }
});

test("subscription plans expose 4 tiers, enforce 7-day Basic rolling window, and activate Premium (45d) & Landlord (30d)", async (t) => {
  const { database, session } = await setup(t);
  await createAdmin(database, "Admin Plans", "admin-plans@test.local", password);
  const admin = session();
  await admin("POST", "/login", { email: "admin-plans@test.local", password });

  const seeker = session();
  const seekerMe = await register(seeker, "Plan Seeker");
  const partner = session();
  const partnerMe = await register(partner, "Plan Partner");

  // 1. GET /plans returns all 4 configured plans
  const catalog = await seeker<{
    plans: Array<{
      id: string;
      name: string;
      price: number;
      invites: number;
      invite_window_days: number;
      period_days: number | null;
      validity_label: string;
    }>;
  }>("GET", "/plans");
  assert.deepEqual(
    catalog.plans.map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      invites: p.invites,
      invite_window_days: p.invite_window_days,
      period_days: p.period_days,
    })),
    [
      { id: "basic", name: "Basic", price: 0, invites: 5, invite_window_days: 7, period_days: null },
      { id: "advance", name: "Advance", price: 79000, invites: 20, invite_window_days: 30, period_days: 30 },
      { id: "premium", name: "Premium", price: 149000, invites: 40, invite_window_days: 45, period_days: 45 },
      { id: "landlord", name: "Chủ nhà", price: 249000, invites: 5, invite_window_days: 7, period_days: 30 },
    ],
  );

  // 2. Basic 7-day rolling window ignores accepted invites older than 7 days
  const nowTs = Math.floor(Date.now() / 1000);
  database.run(
    "INSERT INTO invites(id, from_id, to_id, status, created, updated) VALUES(?,?,?,?,?,?)",
    "old-basic-inv",
    seekerMe.user.id,
    partnerMe.user.id,
    "accepted",
    nowTs - 8 * 86400,
    nowTs - 8 * 86400,
  );
  const meWithOld = await seeker<Me & { limits: { used: number; limit: number } }>("GET", "/me");
  assert.equal(meWithOld.limits.used, 0);
  assert.equal(meWithOld.limits.remaining, 5);

  for (let i = 1; i <= 5; i++) {
    const dummyId = "plan-dummy-" + i;
    database.run(
      `INSERT INTO users(id,email,pw_hash,name,is_admin,created,referral_code,plan_start,plan_end)
       VALUES(?,?,?,?,0,?,?,?,?)`,
      dummyId,
      `plan-dummy-${i}@test.local`,
      "hash",
      `Dummy ${i}`,
      nowTs,
      `RMDUM${i}00`,
      nowTs,
      nowTs + 30 * 86400,
    );
    database.run(
      "INSERT INTO invites(id, from_id, to_id, status, created, updated) VALUES(?,?,?,?,?,?)",
      "recent-basic-inv-" + i,
      seekerMe.user.id,
      dummyId,
      "accepted",
      nowTs - i * 3600,
      nowTs - i * 3600,
    );
  }
  const meExhausted = await seeker<Me & { limits: { used: number; limit: number } }>("GET", "/me");
  assert.equal(meExhausted.limits.used, 5);
  assert.equal(meExhausted.limits.remaining, 0);

  // 3. Reject invalid plan or excessive credit against tier price
  await seeker("POST", "/plans/request", { plan: "basic", credit_to_apply: 0 }, 400);
  await seeker("POST", "/plans/request", { plan: "advance", credit_to_apply: 80000 }, 400);

  // 4. Premium upgrade gives 40 invites and 45-day validity
  await seeker("POST", "/plans/request", { plan: "premium", credit_to_apply: 0, note: "Tìm gấp 45 ngày" });
  const ov1 = await admin<{ plans: WithId[] }>("GET", "/admin/overview");
  assert.equal(ov1.plans.length, 1);
  await admin("POST", "/admin/plan/" + ov1.plans[0].id, { action: "approve" });

  const afterPremium = await seeker<
    Me & { limits: { used: number; limit: number; invite_window_days: number; period_days: number } }
  >("GET", "/me");
  assert.equal(afterPremium.limits.plan, "premium");
  assert.equal(afterPremium.limits.limit, 40);
  assert.equal(afterPremium.limits.used, 0);
  assert.equal(afterPremium.limits.remaining, 40);
  assert.equal(afterPremium.limits.invite_window_days, 45);
  assert.equal(afterPremium.limits.period_days, 45);
  const premRow = database.get<{ plan_start: number; plan_end: number }>(
    "SELECT plan_start, plan_end FROM users WHERE id=?",
    seekerMe.user.id,
  );
  assert.equal(premRow!.plan_end - premRow!.plan_start, 45 * 86400);

  // 5. Landlord ("Chủ nhà") upgrade gives 5 invites / 7 days and 30-day validity
  await partner("POST", "/plans/request", { plan: "landlord", credit_to_apply: 0, note: "Đăng tin phòng trọ" });
  const ov2 = await admin<{ plans: WithId[] }>("GET", "/admin/overview");
  assert.equal(ov2.plans.length, 1);
  await admin("POST", "/admin/plan/" + ov2.plans[0].id, { action: "approve" });

  const afterLandlord = await partner<
    Me & { limits: { used: number; limit: number; invite_window_days: number; period_days: number } }
  >("GET", "/me");
  assert.equal(afterLandlord.limits.plan, "landlord");
  assert.equal(afterLandlord.limits.limit, 5);
  assert.equal(afterLandlord.limits.remaining, 5);
  assert.equal(afterLandlord.limits.invite_window_days, 7);
  assert.equal(afterLandlord.limits.period_days, 30);
  const landlordRow = database.get<{ plan_start: number; plan_end: number }>(
    "SELECT plan_start, plan_end FROM users WHERE id=?",
    partnerMe.user.id,
  );
  assert.equal(landlordRow!.plan_end - landlordRow!.plan_start, 30 * 86400);
});
