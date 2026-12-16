import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { initializeCloudSchema } from "../src/cloud-db.js";
import { now } from "../src/db.js";
import { DEFAULT_H, DEFAULT_T, DEFAULT_W } from "../src/matching.js";
import { hashPilotCode } from "../src/pilot.js";
import { createApp } from "../src/server.js";

const TEST_PASSWORD = "Password12345";

async function setup(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "roommate-pilot-test-"));
  const filename = join(root, "pilot.db");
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

    async function callWithHeaders<T = Record<string, unknown>>(
      method: string,
      path: string,
      payload?: object,
      status = 200,
    ): Promise<{ json: T; headers: Headers }> {
      const headers = new Headers();
      if (cookie) headers.set("Cookie", cookie);
      if (payload !== undefined) headers.set("Content-Type", "application/json");
      const response = await fetch(url + "/api" + path, {
        method,
        headers,
        body: payload !== undefined ? JSON.stringify(payload) : undefined,
      });
      const json = await response.json();
      assert.equal(
        response.status,
        status,
        `${method} ${path} ${JSON.stringify(json)}`,
      );
      const setCookie = response.headers.get("Set-Cookie");
      if (setCookie) cookie = setCookie.split(";")[0];
      return { json: json as T, headers: response.headers };
    }

    async function call<T = Record<string, unknown>>(
      method: string,
      path: string,
      payload?: object,
      status = 200,
    ): Promise<T> {
      return (await callWithHeaders<T>(method, path, payload, status)).json;
    }

    return Object.assign(call, { raw: callWithHeaders });
  }

  return { database, session };
}

type Session = ReturnType<Awaited<ReturnType<typeof setup>>["session"]>;
type Me = { user: { id: string; email: string; name: string } };

async function register(call: Session, name: string, slug: string) {
  const email = `${slug}@pilot.test`;
  await call("POST", "/register", { name, email, password: TEST_PASSWORD });
  return call<Me>("GET", "/me");
}

async function savePublicProfile(call: Session, name: string, extra: object = {}) {
  await call("PUT", "/profile", {
    name,
    age: 20,
    school: "Học viện Công nghệ Bưu chính Viễn thông",
    area: "Hà Đông",
    budget_min: 1800,
    budget_max: 2600,
    move_days: 30,
    gender: "Nam",
    preferred_gender: "Không quan trọng",
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: false,
    habits: DEFAULT_H,
    tolerances: DEFAULT_T,
    weights: DEFAULT_W,
    bio: "Hồ sơ công khai ban đầu tại Hà Đông",
    ...extra,
  });
}

test("Pilot invite check: POST only (no GET fallback), Referrer-Policy no-referrer, hashed storage, zero leak", async (t) => {
  const { database, session } = await setup(t);
  const admin = session();
  const guest = session();
  const participant = session();

  const adminMe = await register(admin, "Quan Tri Pilot", "admin-codes");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  const participantMe = await register(participant, "Sinh Vien A", "student-a");
  const legacyEventsBefore = database.count("SELECT COUNT(*) FROM events");

  const created = await admin<{
    id: string;
    code: string;
    label: string;
    area: string;
    active: boolean;
    expires: number | null;
    created: number;
  }>("POST", "/admin/pilot/codes", {
    label: "Đợt thử Hà Đông 1",
    area: "Hà Đông",
    expires_in_days: 14,
  });

  assert(created.id);
  assert(created.code.length >= 24);
  assert.equal(created.area, "Hà Đông");
  assert.equal(created.active, true);
  assert(created.expires !== null && created.expires > created.created);

  // Raw code is never stored in DB; only SHA-256 hash is persisted.
  const storedRow = database.get<{
    id: string;
    code_hash: string;
    label: string;
    area: string;
  }>("SELECT id, code_hash, label, area FROM pilot_access_codes WHERE id=?", created.id);
  assert(storedRow);
  assert.equal(storedRow.code_hash, hashPilotCode(created.code));
  assert(!JSON.stringify(storedRow).includes(created.code));

  // Old GET /api/pilot/invite/:code route is completely removed (404, no invite_opened event).
  await guest("GET", `/pilot/invite/${created.code}`, undefined, 404);
  assert.equal(
    database.count("SELECT COUNT(*) FROM pilot_events WHERE event_name='invite_opened'"),
    0,
  );

  // Enroll a consented participant first to verify invite check never leaks participant info.
  await participant("POST", "/pilot/consent", {
    invite_code: created.code,
    consent: true,
  });

  // Valid POST invite check works for guest, sets Referrer-Policy: no-referrer & Cache-Control: no-store.
  const guestCheck = await guest.raw<{
    valid: boolean;
    area_default: string;
    purpose: string;
    data_notice: string;
    disclosure: string;
  }>("POST", "/pilot/invite/check", { invite_code: created.code });
  assert.equal(guestCheck.headers.get("referrer-policy"), "no-referrer");
  assert.equal(guestCheck.headers.get("cache-control"), "no-store");
  assert.equal(guestCheck.json.valid, true);
  assert.equal(guestCheck.json.area_default, "Hà Đông");
  assert(guestCheck.json.purpose.length > 0);
  assert(guestCheck.json.data_notice.length > 0);
  assert(guestCheck.json.disclosure.length > 0);

  const openedJson = JSON.stringify(guestCheck.json);
  assert(!openedJson.includes(created.code));
  assert(!openedJson.includes(storedRow.code_hash));
  assert(!openedJson.includes(participantMe.user.id));
  assert(!openedJson.includes(participantMe.user.name));
  assert(!openedJson.includes(participantMe.user.email));
  assert(!openedJson.includes(adminMe.user.id));
  assert(!openedJson.includes("participants"));

  // Logged-in user check binds invite_opened event to that user_id.
  const userCheck = await participant.raw("POST", "/pilot/invite/check", {
    invite_code: created.code,
  });
  assert.equal(userCheck.headers.get("referrer-policy"), "no-referrer");

  const openEvents = database.all<{
    event_name: string;
    user_id: string | null;
    access_code_id: string | null;
    metadata: string;
  }>(
    "SELECT event_name, user_id, access_code_id, metadata FROM pilot_events WHERE event_name='invite_opened' ORDER BY rowid ASC",
  );
  assert.equal(openEvents.length, 2);
  assert.equal(openEvents[0].user_id, null);
  assert.equal(openEvents[0].access_code_id, created.id);
  assert.equal(openEvents[1].user_id, participantMe.user.id);
  assert.equal(openEvents[1].access_code_id, created.id);
  assert(!JSON.stringify(openEvents).includes(created.code));

  // Missing or non-string invite_code -> 422, no event, still no-referrer.
  const badPayload = await guest.raw("POST", "/pilot/invite/check", {}, 422);
  assert.equal(badPayload.headers.get("referrer-policy"), "no-referrer");

  // Invalid, malformed, empty, deactivated, and expired codes return uniform 404 and log no invite_opened event.
  const invalidRes = await guest.raw<{ detail: string }>(
    "POST",
    "/pilot/invite/check",
    { invite_code: "invalid-code-does-not-exist-12345" },
    404,
  );
  assert.equal(invalidRes.headers.get("referrer-policy"), "no-referrer");
  const shortRes = await guest<{ detail: string }>(
    "POST",
    "/pilot/invite/check",
    { invite_code: "bad" },
    404,
  );
  const emptyRes = await guest<{ detail: string }>(
    "POST",
    "/pilot/invite/check",
    { invite_code: "   " },
    404,
  );
  assert.equal(invalidRes.json.detail, shortRes.detail);
  assert.equal(invalidRes.json.detail, emptyRes.detail);
  assert(!JSON.stringify(invalidRes.json).includes(participantMe.user.name));

  // Deactivated code returns 404.
  database.run("UPDATE pilot_access_codes SET active=0 WHERE id=?", created.id);
  const inactiveRes = await guest<{ detail: string }>(
    "POST",
    "/pilot/invite/check",
    { invite_code: created.code },
    404,
  );
  assert.equal(inactiveRes.detail, invalidRes.json.detail);

  // Re-activate but expire code -> returns 404.
  database.run(
    "UPDATE pilot_access_codes SET active=1, expires=? WHERE id=?",
    now() - 10,
    created.id,
  );
  const expiredRes = await guest<{ detail: string }>(
    "POST",
    "/pilot/invite/check",
    { invite_code: created.code },
    404,
  );
  assert.equal(expiredRes.detail, invalidRes.json.detail);

  assert.equal(
    database.count("SELECT COUNT(*) FROM pilot_events WHERE event_name='invite_opened'"),
    2,
  );
  // Pilot actions never write to legacy events table.
  assert.equal(database.count("SELECT COUNT(*) FROM events"), legacyEventsBefore);
});

test("Pilot auth, admin access, banned user exclusion, and cross-user isolation", async (t) => {
  const { database, session } = await setup(t);
  const guest = session();
  const admin = session();
  const userA = session();
  const userB = session();

  const adminMe = await register(admin, "Admin Auth", "admin-auth");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  const aMe = await register(userA, "Nguoi Dung A", "user-a");
  const bMe = await register(userB, "Nguoi Dung B", "user-b");

  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: "Test Auth",
  });

  // Unauthenticated access blocked.
  await guest("GET", "/pilot/status", undefined, 401);
  await guest("POST", "/pilot/consent", { invite_code: code, consent: true }, 401);
  await guest("POST", "/admin/pilot/codes", { label: "Unauthorized" }, 401);
  await guest("GET", "/admin/pilot/participants", undefined, 401);

  // Non-admin cannot create codes or view participants.
  await userA("POST", "/admin/pilot/codes", { label: "Forbidden" }, 403);
  await userA("GET", "/admin/pilot/participants", undefined, 403);

  // User A attempting to pass userB's user_id only records consent for user A.
  await userA("POST", "/pilot/consent", {
    user_id: bMe.user.id,
    invite_code: code,
    consent: true,
  });

  const statusA = await userA<{ enrolled: boolean; consent_status: string }>("GET", "/pilot/status");
  const statusB = await userB<{
    enrolled: boolean;
    consent_status: string;
    consent_at: number | null;
  }>("GET", "/pilot/status");
  assert.equal(statusA.enrolled, true);
  assert.equal(statusA.consent_status, "accepted");
  assert.equal(statusB.enrolled, false);
  assert.equal(statusB.consent_status, "pending");
  assert.equal(statusB.consent_at, null);

  let adminList = await admin<{ participants: { user_id: string }[]; total: number }>(
    "GET",
    "/admin/pilot/participants",
  );
  assert.equal(adminList.total, 1);
  assert.equal(adminList.participants[0].user_id, aMe.user.id);

  // Banned user is blocked on Pilot endpoints (403) and excluded from admin list.
  database.run("UPDATE users SET banned=1 WHERE id=?", aMe.user.id);
  await userA("GET", "/pilot/status", undefined, 403);
  await userA("POST", "/pilot/consent", { consent: false }, 403);
  adminList = await admin<{ participants: { user_id: string }[]; total: number }>(
    "GET",
    "/admin/pilot/participants",
  );
  assert.equal(adminList.total, 0);
});

test("Pilot consent lifecycle: declined vs withdrawn, preserved first_accepted_at, idempotency, stale-code withdrawal", async (t) => {
  const { database, session } = await setup(t);
  const admin = session();
  const student = session();
  const studentExpired = session();

  const adminMe = await register(admin, "Admin Consent", "admin-consent");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  const studentMe = await register(student, "Ban Sinh Vien", "student-consent");
  const expiredMe = await register(studentExpired, "Ban Het Han", "student-expired");
  const legacyEventsBefore = database.count("SELECT COUNT(*) FROM events");

  const created = await admin<{ id: string; code: string }>("POST", "/admin/pilot/codes", {
    label: "Đợt PTIT 1",
  });

  type StatusPayload = {
    enrolled: boolean;
    consent_status: string;
    consent_at: number | null;
    first_accepted_at: number | null;
    withdrawn_at: number | null;
    access_code_id: string | null;
    updated: number | null;
  };

  // Initial status is pending before any decision.
  const initial = await student<StatusPayload>("GET", "/pilot/status");
  assert.deepEqual(initial, {
    enrolled: false,
    consent_status: "pending",
    consent_at: null,
    first_accepted_at: null,
    withdrawn_at: null,
    access_code_id: null,
    updated: null,
  });

  // Input validation checks.
  await student("POST", "/pilot/consent", { invite_code: created.code, consent: "yes" }, 422);
  await student("POST", "/pilot/consent", { consent: true }, 400);
  await student("POST", "/pilot/consent", { consent: false }, 400);
  await student("POST", "/pilot/consent", { invite_code: "wrong-code-123456", consent: true }, 404);

  // Initial decline (pending -> declined): first_accepted_at and withdrawn_at stay null.
  const declined = await student<StatusPayload>("POST", "/pilot/consent", {
    invite_code: created.code,
    consent: false,
  });
  assert.equal(declined.enrolled, true);
  assert.equal(declined.consent_status, "declined");
  assert.equal(declined.first_accepted_at, null);
  assert.equal(declined.withdrawn_at, null);
  assert.equal(declined.access_code_id, created.id);
  assert(declined.consent_at !== null && declined.consent_at > 0);

  // Repeating decline does not inflate events or flip status to withdrawn.
  const declinedRepeat = await student<StatusPayload>("POST", "/pilot/consent", {
    invite_code: created.code,
    consent: false,
  });
  assert.deepEqual(declinedRepeat, declined);

  let adminList = await admin<{ participants: Record<string, unknown>[]; total: number }>(
    "GET",
    "/admin/pilot/participants",
  );
  assert.equal(adminList.total, 0);

  // Accept consent (declined -> accepted): sets first_accepted_at and appears in admin list without email.
  const accepted = await student<StatusPayload>("POST", "/pilot/consent", { consent: true });
  assert.equal(accepted.consent_status, "accepted");
  assert(accepted.first_accepted_at !== null && accepted.first_accepted_at === accepted.consent_at);
  assert.equal(accepted.withdrawn_at, null);

  // Repeating accept is idempotent (no duplicate event).
  const acceptedRepeat = await student<StatusPayload>("POST", "/pilot/consent", { consent: true });
  assert.deepEqual(acceptedRepeat, accepted);
  // Passing an invalid code while already accepted still returns 404 rather than silently succeeding.
  await student("POST", "/pilot/consent", { invite_code: "wrong-code-123456", consent: true }, 404);

  adminList = await admin<{ participants: Record<string, unknown>[]; total: number }>(
    "GET",
    "/admin/pilot/participants",
  );
  assert.equal(adminList.total, 1);
  assert.equal(adminList.participants[0].user_id, studentMe.user.id);
  assert.equal(adminList.participants[0].consent_status, "accepted");
  assert.equal(adminList.participants[0].first_accepted_at, accepted.first_accepted_at);
  assert(!("email" in adminList.participants[0]));

  // Shift first_accepted_at earlier in DB to prove withdrawal and re-acceptance never overwrite it.
  const originalFirstAccepted = accepted.first_accepted_at - 300;
  database.run(
    "UPDATE pilot_participants SET first_accepted_at=? WHERE user_id=?",
    originalFirstAccepted,
    studentMe.user.id,
  );

  // Deactivate the invite code, then withdraw EVEN WHEN passing the deactivated invite_code.
  database.run("UPDATE pilot_access_codes SET active=0 WHERE id=?", created.id);
  const withdrawn = await student<StatusPayload>("POST", "/pilot/consent", {
    invite_code: created.code,
    consent: false,
  });
  assert.equal(withdrawn.consent_status, "withdrawn");
  assert.equal(withdrawn.first_accepted_at, originalFirstAccepted);
  assert(withdrawn.withdrawn_at !== null && withdrawn.withdrawn_at > originalFirstAccepted);

  // Repeating withdrawal (with or without stale code) is idempotent and adds no extra event.
  const withdrawnRepeat = await student<StatusPayload>("POST", "/pilot/consent", {
    invite_code: created.code,
    consent: false,
  });
  assert.deepEqual(withdrawnRepeat, withdrawn);
  const withdrawnRepeatNoCode = await student<StatusPayload>("POST", "/pilot/consent", {
    consent: false,
  });
  assert.deepEqual(withdrawnRepeatNoCode, withdrawn);

  adminList = await admin<{ participants: Record<string, unknown>[]; total: number }>(
    "GET",
    "/admin/pilot/participants",
  );
  assert.equal(adminList.total, 0);

  // Cannot re-grant consent using deactivated code (neither implicitly nor explicitly).
  await student("POST", "/pilot/consent", { consent: true }, 404);
  await student("POST", "/pilot/consent", { invite_code: created.code, consent: true }, 404);

  // With a new active code, student can re-accept while preserving original first_accepted_at.
  const secondCode = await admin<{ id: string; code: string }>("POST", "/admin/pilot/codes", {
    label: "Đợt PTIT 2",
  });
  const reAccepted = await student<StatusPayload>("POST", "/pilot/consent", {
    invite_code: secondCode.code,
    consent: true,
  });
  assert.equal(reAccepted.consent_status, "accepted");
  assert.equal(reAccepted.access_code_id, secondCode.id);
  assert.equal(reAccepted.first_accepted_at, originalFirstAccepted);
  assert.equal(reAccepted.withdrawn_at, null);

  // Verify exact non-inflated event log with previous/next transition metadata.
  const events = database.all<{ event_name: string; metadata: string }>(
    "SELECT event_name, metadata FROM pilot_events WHERE user_id=? ORDER BY rowid ASC",
    studentMe.user.id,
  );
  assert.deepEqual(
    events.map((e) => ({ name: e.event_name, meta: JSON.parse(e.metadata) })),
    [
      { name: "consent_declined", meta: { previous_status: "pending", next_status: "declined" } },
      { name: "consent_accepted", meta: { previous_status: "declined", next_status: "accepted" } },
      { name: "consent_withdrawn", meta: { previous_status: "accepted", next_status: "withdrawn" } },
      { name: "consent_accepted", meta: { previous_status: "withdrawn", next_status: "accepted" } },
    ],
  );

  // Also test withdrawal when the invite code is EXPIRED (passing expired code still allows withdrawal, blocks re-accept).
  const expCode = await admin<{ id: string; code: string }>("POST", "/admin/pilot/codes", {
    label: "Mã sắp hết hạn",
  });
  const expAccepted = await studentExpired<StatusPayload>("POST", "/pilot/consent", {
    invite_code: expCode.code,
    consent: true,
  });
  database.run(
    "UPDATE pilot_access_codes SET expires=? WHERE id=?",
    now() - 30,
    expCode.id,
  );
  const expWithdrawn = await studentExpired<StatusPayload>("POST", "/pilot/consent", {
    invite_code: expCode.code,
    consent: false,
  });
  assert.equal(expWithdrawn.consent_status, "withdrawn");
  assert.equal(expWithdrawn.first_accepted_at, expAccepted.first_accepted_at);
  await studentExpired("POST", "/pilot/consent", { invite_code: expCode.code, consent: true }, 404);
  await studentExpired("POST", "/pilot/consent", { consent: true }, 404);
  assert.equal(
    database.count("SELECT COUNT(*) FROM pilot_events WHERE user_id=? AND event_name='consent_withdrawn'", expiredMe.user.id),
    1,
  );

  // No Pilot action wrote into legacy events table.
  assert.equal(database.count("SELECT COUNT(*) FROM events"), legacyEventsBefore);
});

test("Pilot isolation: new Pilot user never becomes public or appears in /discover or assistant", async (t) => {
  const { database, session } = await setup(t);
  const admin = session();
  const viewer = session();
  const pilotUser = session();

  const adminMe = await register(admin, "Admin Isolation", "admin-iso-new");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  await register(viewer, "Nguoi Xem Cong Khai", "viewer-new");
  await savePublicProfile(viewer, "Nguoi Xem Cong Khai");

  const pilotMe = await register(pilotUser, "Ho So Pilot Rieng", "pilot-only");
  const beforeProfile = database.get<Record<string, unknown>>(
    "SELECT * FROM profiles WHERE user_id=?",
    pilotMe.user.id,
  );
  assert(beforeProfile);
  assert.equal(beforeProfile.profile_complete, 0);

  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: "Co Lap Moi",
  });
  await pilotUser("POST", "/pilot/invite/check", { invite_code: code });
  await pilotUser("POST", "/pilot/consent", { invite_code: code, consent: true });

  // Underlying legacy profiles row must remain untouched.
  const afterProfile = database.get<Record<string, unknown>>(
    "SELECT * FROM profiles WHERE user_id=?",
    pilotMe.user.id,
  );
  assert.deepEqual(afterProfile, beforeProfile);

  // Must not appear in /api/discover (normal or show_ineligible).
  const discover = await viewer<{ profiles: { id: string; name: string }[] }>(
    "GET",
    "/discover?show_ineligible=true",
  );
  assert(!discover.profiles.some((p) => p.id === pilotMe.user.id));
  assert(!JSON.stringify(discover).includes(pilotMe.user.id));
  assert(!JSON.stringify(discover).includes("Ho So Pilot Rieng"));

  // Must not appear in assistant search.
  const assistant = await viewer<Record<string, unknown>>("POST", "/assistant/chat", {
    message: "Tìm bạn ở ghép Hà Đông dưới 3 triệu",
  });
  assert(!JSON.stringify(assistant).includes(pilotMe.user.id));
  assert(!JSON.stringify(assistant).includes("Ho So Pilot Rieng"));
});

test("Pilot isolation: existing public profile stays unchanged and leaks zero Pilot data", async (t) => {
  const { database, session } = await setup(t);
  const admin = session();
  const viewer = session();
  const existingUser = session();

  const adminMe = await register(admin, "Admin Existing", "admin-iso-existing");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  await register(viewer, "Nguoi Xem Cu", "viewer-existing");
  await savePublicProfile(viewer, "Nguoi Xem Cu");

  const existingMe = await register(existingUser, "Lan Ho So Cu", "existing-public");
  await savePublicProfile(existingUser, "Lan Ho So Cu", {
    bio: "Hồ sơ công khai trước khi tham gia Pilot",
  });

  const beforeProfile = database.get<Record<string, unknown>>(
    "SELECT * FROM profiles WHERE user_id=?",
    existingMe.user.id,
  );
  assert(beforeProfile);
  assert.equal(beforeProfile.active, 1);
  assert.equal(beforeProfile.profile_complete, 1);

  const beforeDiscover = await viewer<{ profiles: Record<string, unknown>[] }>(
    "GET",
    "/discover?area=H%C3%A0%20%C4%90%C3%B4ng",
  );
  const foundBefore = beforeDiscover.profiles.find((p) => p.id === existingMe.user.id);
  assert(foundBefore, "Existing public profile should be visible in /api/discover before Pilot");

  const secretLabel = "Ma Bi Mat Dot Thu Ha Dong";
  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: secretLabel,
  });

  // Perform Pilot actions (check invite, accept, withdraw, re-accept).
  await existingUser("POST", "/pilot/invite/check", { invite_code: code });
  await existingUser("POST", "/pilot/consent", { invite_code: code, consent: true });
  await existingUser("POST", "/pilot/consent", { consent: false });
  await existingUser("POST", "/pilot/consent", { invite_code: code, consent: true });

  // Existing profiles row must be 100% identical (active, profile_complete, bio, updated, confirmed unchanged).
  const afterProfile = database.get<Record<string, unknown>>(
    "SELECT * FROM profiles WHERE user_id=?",
    existingMe.user.id,
  );
  assert.deepEqual(afterProfile, beforeProfile);

  // Existing public profile continues to behave normally in /api/discover without leaking Pilot data.
  const discover = await viewer<{ profiles: Record<string, unknown>[] }>(
    "GET",
    "/discover?area=H%C3%A0%20%C4%90%C3%B4ng",
  );
  const found = discover.profiles.find((p) => p.id === existingMe.user.id);
  assert(found, "Existing public profile should keep its legacy visibility in /api/discover");
  assert.deepEqual(found, foundBefore);
  const discoverJson = JSON.stringify(discover);
  for (const forbidden of [
    "consent_status",
    "consent_at",
    "first_accepted_at",
    "withdrawn_at",
    "access_code_id",
    "pilot_participants",
    secretLabel,
    code,
  ]) {
    assert(!discoverJson.includes(forbidden), `Unexpected Pilot field in /discover: ${forbidden}`);
  }

  // Existing public profile also behaves normally in assistant without leaking Pilot data.
  const assistant = await viewer<Record<string, unknown>>("POST", "/assistant/chat", {
    message: "Tìm bạn ở ghép Hà Đông dưới 3 triệu",
  });
  const assistantJson = JSON.stringify(assistant);
  assert(
    assistantJson.includes(existingMe.user.id),
    "Existing public profile should keep its legacy visibility in assistant search",
  );
  for (const forbidden of [
    "consent_status",
    "consent_at",
    "first_accepted_at",
    "withdrawn_at",
    "access_code_id",
    "pilot_participants",
    secretLabel,
    code,
  ]) {
    assert(!assistantJson.includes(forbidden), `Unexpected Pilot field in assistant: ${forbidden}`);
  }
});

test("Pilot additive schema works idempotently with initializeCloudSchema on in-memory libSQL", async () => {
  const client = createClient({ url: ":memory:" });
  try {
    await initializeCloudSchema(client);
    await initializeCloudSchema(client);
    const tables = await client.execute(
      `SELECT name FROM sqlite_master
       WHERE type='table' AND name IN ('pilot_access_codes','pilot_participants','pilot_events')
       ORDER BY name ASC`,
    );
    assert.deepEqual(
      tables.rows.map((r) => r.name),
      ["pilot_access_codes", "pilot_events", "pilot_participants"],
    );
    const cols = await client.execute("PRAGMA table_info(pilot_participants)");
    const colNames = cols.rows.map((r) => String(r.name));
    assert(colNames.includes("first_accepted_at"));
    assert(colNames.includes("withdrawn_at"));
  } finally {
    client.close();
  }
});
