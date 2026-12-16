import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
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
       WHERE type='table' AND name IN ('pilot_access_codes','pilot_participants','pilot_profiles','pilot_matches','pilot_ab_assignments','pilot_shortage_notes','pilot_invites','pilot_skips','pilot_events')
       ORDER BY name ASC`,
    );
    assert.deepEqual(
      tables.rows.map((r) => r.name),
      [
        "pilot_ab_assignments",
        "pilot_access_codes",
        "pilot_events",
        "pilot_invites",
        "pilot_matches",
        "pilot_participants",
        "pilot_profiles",
        "pilot_shortage_notes",
        "pilot_skips",
      ],
    );
    const cols = await client.execute("PRAGMA table_info(pilot_participants)");
    const colNames = cols.rows.map((r) => String(r.name));
    assert(colNames.includes("first_accepted_at"));
    assert(colNames.includes("withdrawn_at"));
    const profileCols = await client.execute("PRAGMA table_info(pilot_profiles)");
    const profileColNames = profileCols.rows.map((r) => String(r.name));
    for (const required of [
      "housing_status",
      "move_in_days",
      "budget_min",
      "budget_max",
      "area",
      "habits",
      "tolerances",
      "smoking",
      "no_smoking",
      "pets",
      "no_pets",
      "completed_at",
    ]) {
      assert(profileColNames.includes(required), `Missing pilot_profiles column: ${required}`);
    }
    const matchCols = await client.execute("PRAGMA table_info(pilot_matches)");
    const matchColNames = matchCols.rows.map((r) => String(r.name));
    for (const required of [
      "id",
      "participant_id",
      "candidate_id",
      "fit_points",
      "difference_notes",
      "suggested_question",
      "admin_note",
      "display_order",
      "created_by",
      "created",
      "updated",
    ]) {
      assert(matchColNames.includes(required), `Missing pilot_matches column: ${required}`);
    }
  } finally {
    client.close();
  }
});

function samplePilotProfile(overrides: Record<string, unknown> = {}) {
  return {
    housing_status: "need_room",
    move_in_days: 15,
    budget_min: 1800,
    budget_max: 2500,
    area: "Hà Đông",
    habits: DEFAULT_H,
    tolerances: DEFAULT_T,
    gender: "Nam",
    preferred_gender: "Không quan trọng",
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: false,
    must_have_note: "Cần chỗ để xe máy và giờ giấc yên tĩnh sau 23h",
    school: "PTIT Hà Đông",
    bio: "Sinh viên năm 3 muốn tìm bạn ở ghép gọn gàng",
    ...overrides,
  };
}

test("Pilot profile access control: requires accepted consent, self-only access, admin-only listing", async (t) => {
  const { database, session } = await setup(t);
  const guest = session();
  const admin = session();
  const userA = session();
  const userB = session();
  const userDeclined = session();

  const adminMe = await register(admin, "Admin Profile Auth", "admin-prof-auth");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  const aMe = await register(userA, "Ban A Pilot", "prof-a");
  const bMe = await register(userB, "Ban B Pilot", "prof-b");
  await register(userDeclined, "Ban Tu Choi", "prof-declined");

  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: "Dot 2b Auth",
  });

  // Guest blocked on user and admin profile endpoints.
  await guest("GET", "/pilot/profile", undefined, 401);
  await guest("PUT", "/pilot/profile", samplePilotProfile(), 401);
  await guest("GET", "/admin/pilot/profiles", undefined, 401);

  // Non-admin blocked on admin profile listing.
  await userA("GET", "/admin/pilot/profiles", undefined, 403);

  // Pending (not consented) user cannot read or write Pilot profile (even with invalid body -> 403 first).
  await userA("GET", "/pilot/profile", undefined, 403);
  await userA("PUT", "/pilot/profile", samplePilotProfile(), 403);
  await userA("PUT", "/pilot/profile", { bad: true }, 403);

  // Declined user cannot read or write Pilot profile.
  await userDeclined("POST", "/pilot/consent", { invite_code: code, consent: false });
  await userDeclined("GET", "/pilot/profile", undefined, 403);
  await userDeclined("PUT", "/pilot/profile", samplePilotProfile(), 403);

  // Accepted users start with an empty profile and can only access/modify their own record.
  await userA("POST", "/pilot/consent", { invite_code: code, consent: true });
  await userB("POST", "/pilot/consent", { invite_code: code, consent: true });

  const emptyA = await userA<{ profile: unknown; profile_complete: boolean }>("GET", "/pilot/profile");
  assert.deepEqual(emptyA, { profile: null, profile_complete: false });

  // User A attempting to pass userB's user_id only saves user A's own profile.
  const savedA = await userA<{
    profile: { user_id: string; bio: string };
    profile_complete: boolean;
  }>("PUT", "/pilot/profile", samplePilotProfile({ user_id: bMe.user.id, bio: "Ho so rieng cua A" }));
  assert.equal(savedA.profile_complete, true);
  assert.equal(savedA.profile.user_id, aMe.user.id);
  assert.equal(savedA.profile.bio, "Ho so rieng cua A");

  // User B still has an empty profile and cannot read A's profile via query parameter.
  const readB = await userB<{ profile: unknown; profile_complete: boolean }>(
    "GET",
    `/pilot/profile?user_id=${aMe.user.id}`,
  );
  assert.deepEqual(readB, { profile: null, profile_complete: false });
});

test("Pilot profile validation: defaults area to Ha Dong, enforces allowed areas and field constraints", async (t) => {
  const { database, session } = await setup(t);
  const admin = session();
  const student = session();

  const adminMe = await register(admin, "Admin Valid", "admin-prof-valid");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  await register(student, "Sinh Vien Kiem Tra", "prof-valid");

  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: "Dot 2b Validation",
  });
  await student("POST", "/pilot/consent", { invite_code: code, consent: true });

  // Omitting area defaults to Hà Đông.
  const noAreaPayload = samplePilotProfile();
  delete (noAreaPayload as Record<string, unknown>).area;
  const savedDefault = await student<{ profile: { area: string } }>(
    "PUT",
    "/pilot/profile",
    noAreaPayload,
  );
  assert.equal(savedDefault.profile.area, "Hà Đông");

  // Thanh Xuân and Cầu Giấy are accepted.
  for (const allowedArea of ["Thanh Xuân", "Cầu Giấy"]) {
    const saved = await student<{ profile: { area: string } }>(
      "PUT",
      "/pilot/profile",
      samplePilotProfile({ area: allowedArea }),
    );
    assert.equal(saved.profile.area, allowedArea);
  }

  // Invalid inputs must be rejected with 422.
  const invalidPayloads: [string, Record<string, unknown>][] = [
    ["unsupported area", samplePilotProfile({ area: "Ba Đình" })],
    ["empty area", samplePilotProfile({ area: "   " })],
    ["invalid housing_status", samplePilotProfile({ housing_status: "hotel" })],
    ["negative move_in_days", samplePilotProfile({ move_in_days: -1 })],
    ["float move_in_days", samplePilotProfile({ move_in_days: 10.5 })],
    ["string move_in_days", samplePilotProfile({ move_in_days: "15" })],
    ["budget_min below 300", samplePilotProfile({ budget_min: 200 })],
    ["budget_min > budget_max", samplePilotProfile({ budget_min: 3000, budget_max: 2000 })],
    ["budget_max > 30000", samplePilotProfile({ budget_max: 35000 })],
    ["missing habit key", samplePilotProfile({ habits: { sleep: 2, clean: 3, guests: 2 } })],
    ["habit out of range", samplePilotProfile({ habits: { ...DEFAULT_H, sleep: 6 } })],
    ["inverted tolerance", samplePilotProfile({ tolerances: { ...DEFAULT_T, sleep: [4, 2] } })],
    ["non-boolean smoking", samplePilotProfile({ smoking: 1 })],
    ["contradictory smoking", samplePilotProfile({ smoking: true, no_smoking: true })],
    ["contradictory pets", samplePilotProfile({ pets: true, no_pets: true })],
    ["invalid gender", samplePilotProfile({ gender: "Alien" })],
    ["invalid preferred_gender", samplePilotProfile({ preferred_gender: "Chỉ nam" })],
    ["must_have_note too long", samplePilotProfile({ must_have_note: "a".repeat(301) })],
    ["school too long", samplePilotProfile({ school: "b".repeat(121) })],
    ["bio too long", samplePilotProfile({ bio: "c".repeat(501) })],
  ];

  for (const [label, payload] of invalidPayloads) {
    await student("PUT", "/pilot/profile", payload, 422);
    assert(label.length > 0);
  }
});

test("Pilot profile lifecycle: once-only profile_completed, admin no-email & ban filter, atomic delete on withdraw", async (t) => {
  const { database, session } = await setup(t);
  const admin = session();
  const student = session();
  const bannedStudent = session();

  const adminMe = await register(admin, "Admin Lifecycle", "admin-prof-life");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  const studentMe = await register(student, "Minh Thu Nghiem", "student-life");
  const bannedMe = await register(bannedStudent, "Ban Bi Khoa", "student-banned-prof");
  const legacyEventsBefore = database.count("SELECT COUNT(*) FROM events");

  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: "Dot 2b Lifecycle",
  });
  await student("POST", "/pilot/consent", { invite_code: code, consent: true });
  await bannedStudent("POST", "/pilot/consent", { invite_code: code, consent: true });

  const privateNote = "Ghi-chu-bi-mat-khong-luu-event-777";
  const privateBio = "Gioi-thieu-rieng-khong-luu-event-888";
  const privateSchool = "Hoc-vien-bi-mat-999";

  // First save creates profile and emits profile_completed once with zero profile content in metadata.
  const firstSave = await student<{
    profile: { completed_at: number; created: number; updated: number; area: string };
    profile_complete: boolean;
  }>(
    "PUT",
    "/pilot/profile",
    samplePilotProfile({
      must_have_note: privateNote,
      bio: privateBio,
      school: privateSchool,
    }),
  );
  assert.equal(firstSave.profile_complete, true);

  await bannedStudent("PUT", "/pilot/profile", samplePilotProfile({ area: "Thanh Xuân" }));

  // Repeated reads and updates must NOT emit duplicate profile_completed events.
  await student("GET", "/pilot/profile");
  await student("GET", "/pilot/profile");
  const secondSave = await student<{
    profile: { completed_at: number; created: number; updated: number; budget_max: number };
  }>(
    "PUT",
    "/pilot/profile",
    samplePilotProfile({
      budget_max: 2900,
      must_have_note: privateNote,
      bio: privateBio,
      school: privateSchool,
    }),
  );
  assert.equal(secondSave.profile.budget_max, 2900);
  assert.equal(secondSave.profile.completed_at, firstSave.profile.completed_at);
  assert.equal(secondSave.profile.created, firstSave.profile.created);

  const completedEvents = database.all<{ event_name: string; metadata: string }>(
    "SELECT event_name, metadata FROM pilot_events WHERE user_id=? AND event_name='profile_completed'",
    studentMe.user.id,
  );
  assert.equal(completedEvents.length, 1);
  assert.equal(completedEvents[0].metadata, "{}");

  // Ban the second user -> blocked from profile endpoints and excluded from admin lists.
  database.run("UPDATE users SET banned=1 WHERE id=?", bannedMe.user.id);
  await bannedStudent("GET", "/pilot/profile", undefined, 403);
  await bannedStudent("PUT", "/pilot/profile", samplePilotProfile(), 403);

  // Admin sees only accepted, non-banned profiles and NEVER receives emails.
  let adminProfiles = await admin<{ profiles: Record<string, unknown>[]; total: number }>(
    "GET",
    "/admin/pilot/profiles",
  );
  assert.equal(adminProfiles.total, 1);
  assert.equal(adminProfiles.profiles[0].user_id, studentMe.user.id);
  assert.equal(adminProfiles.profiles[0].budget_max, 2900);
  assert.equal(adminProfiles.profiles[0].consent_status, "accepted");
  assert(!("email" in adminProfiles.profiles[0]));
  assert(!JSON.stringify(adminProfiles).includes("@pilot.test"));

  const adminParticipants = await admin<{
    participants: { user_id: string; profile_complete: boolean }[];
    total: number;
  }>("GET", "/admin/pilot/participants");
  assert.equal(adminParticipants.total, 1);
  assert.equal(adminParticipants.participants[0].user_id, studentMe.user.id);
  assert.equal(adminParticipants.participants[0].profile_complete, true);

  // Withdraw consent -> deletes pilot_profiles row immediately in same transaction and excludes from admin.
  const withdrawn = await student<{
    consent_status: string;
    first_accepted_at: number | null;
    withdrawn_at: number | null;
  }>("POST", "/pilot/consent", { consent: false });
  assert.equal(withdrawn.consent_status, "withdrawn");
  assert(withdrawn.first_accepted_at !== null);
  assert(withdrawn.withdrawn_at !== null);

  assert.equal(
    database.count("SELECT COUNT(*) FROM pilot_profiles WHERE user_id=?", studentMe.user.id),
    0,
  );
  await student("GET", "/pilot/profile", undefined, 403);
  await student("PUT", "/pilot/profile", samplePilotProfile(), 403);

  adminProfiles = await admin<{ profiles: Record<string, unknown>[]; total: number }>(
    "GET",
    "/admin/pilot/profiles",
  );
  assert.equal(adminProfiles.total, 0);
  const adminParticipantsAfter = await admin<{ total: number }>("GET", "/admin/pilot/participants");
  assert.equal(adminParticipantsAfter.total, 0);

  // Verify ALL pilot_events (profile_completed & consent_withdrawn) contain zero profile content.
  const allUserEvents = database.all<{ event_name: string; metadata: string }>(
    "SELECT event_name, metadata FROM pilot_events WHERE user_id=?",
    studentMe.user.id,
  );
  const allEventsJson = JSON.stringify(allUserEvents);
  for (const leak of [privateNote, privateBio, privateSchool, "need_room", "2900", "Hà Đông"]) {
    assert(!allEventsJson.includes(leak), `Profile content leaked into pilot_events: ${leak}`);
  }
  assert(allUserEvents.some((e) => e.event_name === "consent_withdrawn"));

  // Re-accept with an active code -> profile starts completely empty (deleted data is not restored).
  await student("POST", "/pilot/consent", { invite_code: code, consent: true });
  const afterReaccept = await student<{ profile: unknown; profile_complete: boolean }>(
    "GET",
    "/pilot/profile",
  );
  assert.deepEqual(afterReaccept, { profile: null, profile_complete: false });

  // Completing a fresh profile after re-accept does not duplicate profile_completed count for the user.
  await student("PUT", "/pilot/profile", samplePilotProfile({ area: "Cầu Giấy" }));
  assert.equal(
    database.count(
      "SELECT COUNT(*) FROM pilot_events WHERE user_id=? AND event_name='profile_completed'",
      studentMe.user.id,
    ),
    1,
  );

  // Legacy events table remained untouched.
  assert.equal(database.count("SELECT COUNT(*) FROM events"), legacyEventsBefore);
});

test("Pilot profile isolation: invisible to /discover and assistant; pre-existing public profile unchanged", async (t) => {
  const { database, session } = await setup(t);
  const admin = session();
  const viewer = session();
  const pilotOnly = session();
  const existingPublic = session();

  const adminMe = await register(admin, "Admin Iso 2b", "admin-iso-2b");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  await register(viewer, "Nguoi Xem 2b", "viewer-2b");
  await savePublicProfile(viewer, "Nguoi Xem 2b");

  const pilotOnlyMe = await register(pilotOnly, "Chi Dung Pilot 2b", "pilot-only-2b");
  const pilotOnlyLegacyBefore = database.get<Record<string, unknown>>(
    "SELECT * FROM profiles WHERE user_id=?",
    pilotOnlyMe.user.id,
  );

  const existingMe = await register(existingPublic, "Ho So Cong Khai 2b", "existing-pub-2b");
  await savePublicProfile(existingPublic, "Ho So Cong Khai 2b", {
    area: "Hà Đông",
    budget_min: 1700,
    budget_max: 2400,
    bio: "Bio cong khai goc 2b",
  });
  const existingLegacyBefore = database.get<Record<string, unknown>>(
    "SELECT * FROM profiles WHERE user_id=?",
    existingMe.user.id,
  );
  const discoverBefore = await viewer<{ profiles: Record<string, unknown>[] }>(
    "GET",
    "/discover?area=H%C3%A0%20%C4%90%C3%B4ng",
  );
  const existingCardBefore = discoverBefore.profiles.find((p) => p.id === existingMe.user.id);
  assert(existingCardBefore);

  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: "Co Lap Ho So 2b",
  });

  // Both users accept and save full Pilot profiles with distinct markers.
  await pilotOnly("POST", "/pilot/consent", { invite_code: code, consent: true });
  await pilotOnly(
    "PUT",
    "/pilot/profile",
    samplePilotProfile({
      area: "Hà Đông",
      bio: "Bio-pilot-only-marker-111",
      must_have_note: "Note-pilot-only-222",
    }),
  );

  await existingPublic("POST", "/pilot/consent", { invite_code: code, consent: true });
  await existingPublic(
    "PUT",
    "/pilot/profile",
    samplePilotProfile({
      area: "Thanh Xuân",
      budget_min: 3100,
      budget_max: 4200,
      bio: "Bio-pilot-existing-marker-333",
      must_have_note: "Note-pilot-existing-444",
    }),
  );

  // Legacy profiles rows for BOTH users must be 100% unchanged.
  assert.deepEqual(
    database.get<Record<string, unknown>>("SELECT * FROM profiles WHERE user_id=?", pilotOnlyMe.user.id),
    pilotOnlyLegacyBefore,
  );
  assert.deepEqual(
    database.get<Record<string, unknown>>("SELECT * FROM profiles WHERE user_id=?", existingMe.user.id),
    existingLegacyBefore,
  );

  // /api/discover must not expose pilotOnly user and must keep existingPublic unchanged with zero Pilot data.
  const discoverAfter = await viewer<{ profiles: Record<string, unknown>[] }>(
    "GET",
    "/discover?show_ineligible=true",
  );
  assert(!discoverAfter.profiles.some((p) => p.id === pilotOnlyMe.user.id));
  const existingCardAfter = discoverAfter.profiles.find((p) => p.id === existingMe.user.id);
  assert.deepEqual(existingCardAfter, existingCardBefore);

  const discoverJson = JSON.stringify(discoverAfter);
  for (const forbidden of [
    pilotOnlyMe.user.id,
    "Chi Dung Pilot 2b",
    "Bio-pilot-only-marker-111",
    "Note-pilot-only-222",
    "Bio-pilot-existing-marker-333",
    "Note-pilot-existing-444",
    "housing_status",
    "must_have_note",
    "move_in_days",
  ]) {
    assert(!discoverJson.includes(forbidden), `Pilot profile leaked into /discover: ${forbidden}`);
  }

  // /api/assistant/chat must not expose pilotOnly user or any Pilot profile content.
  const assistant = await viewer<Record<string, unknown>>("POST", "/assistant/chat", {
    message: "Tìm bạn ở ghép Hà Đông dưới 3 triệu",
  });
  const assistantJson = JSON.stringify(assistant);
  assert(assistantJson.includes(existingMe.user.id));
  for (const forbidden of [
    pilotOnlyMe.user.id,
    "Chi Dung Pilot 2b",
    "Bio-pilot-only-marker-111",
    "Note-pilot-only-222",
    "Bio-pilot-existing-marker-333",
    "Note-pilot-existing-444",
    "housing_status",
    "must_have_note",
  ]) {
    assert(!assistantJson.includes(forbidden), `Pilot profile leaked into assistant: ${forbidden}`);
  }

  // Withdrawing Pilot consent for existingPublic deletes ONLY pilot_profiles, leaving legacy profiles intact.
  await existingPublic("POST", "/pilot/consent", { consent: false });
  assert.equal(
    database.count("SELECT COUNT(*) FROM pilot_profiles WHERE user_id=?", existingMe.user.id),
    0,
  );
  assert.deepEqual(
    database.get<Record<string, unknown>>("SELECT * FROM profiles WHERE user_id=?", existingMe.user.id),
    existingLegacyBefore,
  );
});

function sampleManualMatch(
  participantId: string,
  candidateId: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    participant_id: participantId,
    candidate_id: candidateId,
    fit_points: "Cả hai đang tìm bạn ở ghép tại Hà Đông với ngân sách tương đồng.",
    difference_notes: "Một bạn quen ngủ trước 23h, bạn còn lại đôi khi học khuya.",
    suggested_question:
      "Bạn thường sinh hoạt vào khung giờ nào, và bạn linh hoạt ra sao khi lịch sinh hoạt của bạn cùng phòng khác mình?",
    admin_note: "Cặp đối chiếu thủ công đợt 1",
    display_order: 1,
    ...overrides,
  };
}

test("Pilot invite code area allowlist & manual match admin-only access control", async (t) => {
  const { database, session } = await setup(t);
  const guest = session();
  const admin = session();
  const nonAdmin = session();

  const adminMe = await register(admin, "Admin Match Auth", "admin-m-auth");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  const userMe = await register(nonAdmin, "User Thuong", "user-m-auth");

  // Invite code creation defaults to Hà Đông, allows Thanh Xuân & Cầu Giấy, rejects unsupported areas.
  const defCode = await admin<{ area: string }>("POST", "/admin/pilot/codes", { label: "Mặc định" });
  assert.equal(defCode.area, "Hà Đông");
  const txCode = await admin<{ area: string }>("POST", "/admin/pilot/codes", {
    label: "Thanh Xuân",
    area: "Thanh Xuân",
  });
  assert.equal(txCode.area, "Thanh Xuân");
  const cgCode = await admin<{ area: string }>("POST", "/admin/pilot/codes", {
    label: "Cầu Giấy",
    area: "Cầu Giấy",
  });
  assert.equal(cgCode.area, "Cầu Giấy");
  await admin("POST", "/admin/pilot/codes", { area: "Ba Đình" }, 422);
  await admin("POST", "/admin/pilot/codes", { area: "   " }, 422);
  await admin("POST", "/admin/pilot/codes", { area: 123 }, 422);

  // Guest blocked (401) on all admin manual-match routes.
  await guest("GET", "/admin/pilot/matches", undefined, 401);
  await guest("POST", "/admin/pilot/matches", sampleManualMatch("a", "b"), 401);
  await guest("PUT", "/admin/pilot/matches/m1", { fit_points: "a", difference_notes: "b", suggested_question: "c" }, 401);
  await guest("DELETE", "/admin/pilot/matches/m1", undefined, 401);

  // Non-admin blocked (403) on all admin manual-match routes.
  await nonAdmin("GET", "/admin/pilot/matches", undefined, 403);
  await nonAdmin("POST", "/admin/pilot/matches", sampleManualMatch(userMe.user.id, adminMe.user.id), 403);
  await nonAdmin("PUT", "/admin/pilot/matches/m1", { fit_points: "a", difference_notes: "b", suggested_question: "c" }, 403);
  await nonAdmin("DELETE", "/admin/pilot/matches/m1", undefined, 403);
});

test("Pilot manual matches: eligibility checks, CRUD, duplicate guard, and no email leak", async (t) => {
  const { database, session } = await setup(t);
  const admin = session();
  const userA = session();
  const userB = session();
  const userPending = session();
  const userDeclined = session();
  const userNoProfile = session();
  const userWithdrawn = session();
  const userBanned = session();

  const adminMe = await register(admin, "Admin Match CRUD", "admin-m-crud");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  const aMe = await register(userA, "An Eligible", "m-an");
  const bMe = await register(userB, "Binh Eligible", "m-binh");
  const pendingMe = await register(userPending, "Chua Dong Y", "m-pending");
  const declinedMe = await register(userDeclined, "Da Tu Choi", "m-declined");
  const noProfileMe = await register(userNoProfile, "Chua Dien Ho So", "m-noprof");
  const withdrawnMe = await register(userWithdrawn, "Da Rut Dong Y", "m-withdrawn");
  const bannedMe = await register(userBanned, "Tai Khoan Bi Khoa", "m-banned");

  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: "Dot 3a CRUD",
  });

  // Enroll and prepare each user state.
  await userA("POST", "/pilot/consent", { invite_code: code, consent: true });
  await userA("PUT", "/pilot/profile", samplePilotProfile({ area: "Hà Đông" }));
  await userB("POST", "/pilot/consent", { invite_code: code, consent: true });
  await userB("PUT", "/pilot/profile", samplePilotProfile({ area: "Hà Đông", housing_status: "has_room" }));
  await userDeclined("POST", "/pilot/consent", { invite_code: code, consent: false });
  await userNoProfile("POST", "/pilot/consent", { invite_code: code, consent: true });
  await userWithdrawn("POST", "/pilot/consent", { invite_code: code, consent: true });
  await userWithdrawn("PUT", "/pilot/profile", samplePilotProfile({ area: "Hà Đông" }));
  await userWithdrawn("POST", "/pilot/consent", { consent: false });
  await userBanned("POST", "/pilot/consent", { invite_code: code, consent: true });
  await userBanned("PUT", "/pilot/profile", samplePilotProfile({ area: "Hà Đông" }));
  database.run("UPDATE users SET banned=1 WHERE id=?", bannedMe.user.id);

  // Admin eligible profile list contains ONLY A and B, with zero emails.
  const eligibleProfiles = await admin<{ profiles: { user_id: string }[]; total: number }>(
    "GET",
    "/admin/pilot/profiles",
  );
  assert.equal(eligibleProfiles.total, 2);
  assert(!JSON.stringify(eligibleProfiles).includes("@pilot.test"));

  // Ineligible match attempts must fail.
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(aMe.user.id, aMe.user.id), 422);
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(aMe.user.id, "missing-user-id"), 400);
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(aMe.user.id, pendingMe.user.id), 400);
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(aMe.user.id, declinedMe.user.id), 400);
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(aMe.user.id, noProfileMe.user.id), 400);
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(aMe.user.id, withdrawnMe.user.id), 400);
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(aMe.user.id, bannedMe.user.id), 400);

  // Validation errors on explanation fields & display_order.
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(aMe.user.id, bMe.user.id, { fit_points: "  " }), 422);
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(aMe.user.id, bMe.user.id, { difference_notes: "" }), 422);
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(aMe.user.id, bMe.user.id, { suggested_question: "" }), 422);
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(aMe.user.id, bMe.user.id, { display_order: 0 }), 422);
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(aMe.user.id, bMe.user.id, { display_order: 21 }), 422);

  // Create valid directed match A -> B.
  const createdAB = await admin<{
    match: {
      id: string;
      participant_id: string;
      candidate_id: string;
      fit_points: string;
      difference_notes: string;
      suggested_question: string;
      admin_note: string;
      display_order: number;
      created: number;
      updated: number;
    };
  }>("POST", "/admin/pilot/matches", sampleManualMatch(aMe.user.id, bMe.user.id));
  assert(createdAB.match.id);
  assert.equal(createdAB.match.participant_id, aMe.user.id);
  assert.equal(createdAB.match.candidate_id, bMe.user.id);
  assert(!JSON.stringify(createdAB).includes("@pilot.test"));
  assert(!("email" in createdAB.match));
  assert(!("score" in createdAB.match));

  // Duplicate same-direction pair A -> B is rejected (409).
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(aMe.user.id, bMe.user.id), 409);

  // Reverse direction B -> A is allowed as a separate directed record.
  const createdBA = await admin<{ match: { id: string } }>(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(bMe.user.id, aMe.user.id, { display_order: 2 }),
  );
  assert(createdBA.match.id && createdBA.match.id !== createdAB.match.id);

  // List all matches & filter by participant_id; no email exposed.
  const allMatches = await admin<{ matches: Record<string, unknown>[]; total: number }>(
    "GET",
    "/admin/pilot/matches",
  );
  assert.equal(allMatches.total, 2);
  assert(!JSON.stringify(allMatches).includes("@pilot.test"));

  const onlyA = await admin<{ matches: { id: string; candidate_id: string }[]; total: number }>(
    "GET",
    `/admin/pilot/matches?participant_id=${aMe.user.id}`,
  );
  assert.equal(onlyA.total, 1);
  assert.equal(onlyA.matches[0].id, createdAB.match.id);
  assert.equal(onlyA.matches[0].candidate_id, bMe.user.id);

  // Update A -> B explanation fields.
  const updatedAB = await admin<{
    match: {
      id: string;
      fit_points: string;
      display_order: number;
      created: number;
      updated: number;
    };
  }>("PUT", `/admin/pilot/matches/${createdAB.match.id}`, {
    fit_points: "Cả hai đều ưu tiên gần PTIT Hà Đông và ngân sách dưới 2,5 triệu.",
    difference_notes: "Một bạn nấu ăn thường xuyên, bạn còn lại ăn ngoài nhiều hơn.",
    suggested_question: "Hai bạn dự định chia việc dọn bếp thế nào nếu nấu ăn khác tần suất?",
    admin_note: "Đã rà soát lần 2",
    display_order: 2,
  });
  assert.equal(updatedAB.match.display_order, 2);
  assert.equal(updatedAB.match.created, createdAB.match.created);
  assert(updatedAB.match.updated >= createdAB.match.updated);
  assert(!JSON.stringify(updatedAB).includes("@pilot.test"));

  // Delete A -> B succeeds once, then 404 on repeat.
  const deleted = await admin<{ ok: boolean; id: string }>(
    "DELETE",
    `/admin/pilot/matches/${createdAB.match.id}`,
  );
  assert.deepEqual(deleted, { ok: true, id: createdAB.match.id });
  await admin("DELETE", `/admin/pilot/matches/${createdAB.match.id}`, undefined, 404);
  await admin(
    "PUT",
    `/admin/pilot/matches/${createdAB.match.id}`,
    {
      fit_points: "x",
      difference_notes: "y",
      suggested_question: "z",
    },
    404,
  );

  const remaining = await admin<{ matches: { id: string }[]; total: number }>(
    "GET",
    "/admin/pilot/matches",
  );
  assert.equal(remaining.total, 1);
  assert.equal(remaining.matches[0].id, createdBA.match.id);
});

test("Pilot manual matches: withdrawal and ban hide/block matches; isolation from /discover and assistant", async (t) => {
  const { database, session } = await setup(t);
  const admin = session();
  const viewer = session();
  const userA = session();
  const userB = session();
  const userC = session();

  const adminMe = await register(admin, "Admin Match Iso", "admin-m-iso");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  await register(viewer, "Nguoi Xem 3a", "viewer-3a");
  await savePublicProfile(viewer, "Nguoi Xem 3a");

  const aMe = await register(userA, "An Cong Khai 3a", "m-iso-a");
  await savePublicProfile(userA, "An Cong Khai 3a", { bio: "Ho so cong khai 3a" });
  const aLegacyBefore = database.get<Record<string, unknown>>(
    "SELECT * FROM profiles WHERE user_id=?",
    aMe.user.id,
  );
  const bMe = await register(userB, "Binh Pilot 3a", "m-iso-b");
  const cMe = await register(userC, "Chi Pilot 3a", "m-iso-c");

  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: "Dot 3a Iso",
  });
  for (const [sess, area] of [
    [userA, "Hà Đông"],
    [userB, "Hà Đông"],
    [userC, "Thanh Xuân"],
  ] as const) {
    await sess("POST", "/pilot/consent", { invite_code: code, consent: true });
    await sess("PUT", "/pilot/profile", samplePilotProfile({ area }));
  }

  const fitMarker = "Giai-thich-thu-cong-bi-mat-3a-555";
  const diffMarker = "Khac-biet-thu-cong-bi-mat-3a-666";
  const matchAB = await admin<{ match: { id: string } }>(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(aMe.user.id, bMe.user.id, {
      fit_points: fitMarker,
      difference_notes: diffMarker,
    }),
  );
  const matchBC = await admin<{ match: { id: string } }>(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(bMe.user.id, cMe.user.id),
  );

  // Manual match data must not leak into /api/discover or /api/assistant/chat, and A's legacy profile is untouched.
  const discover = await viewer<Record<string, unknown>>("GET", "/discover?show_ineligible=true");
  const discoverJson = JSON.stringify(discover);
  assert(discoverJson.includes(aMe.user.id));
  for (const forbidden of [bMe.user.id, cMe.user.id, fitMarker, diffMarker, "fit_points", "suggested_question"]) {
    assert(!discoverJson.includes(forbidden), `Manual match leaked into /discover: ${forbidden}`);
  }
  const assistant = await viewer<Record<string, unknown>>("POST", "/assistant/chat", {
    message: "Tìm bạn ở ghép Hà Đông dưới 3 triệu",
  });
  const assistantJson = JSON.stringify(assistant);
  for (const forbidden of [bMe.user.id, cMe.user.id, fitMarker, diffMarker, "fit_points"]) {
    assert(!assistantJson.includes(forbidden), `Manual match leaked into assistant: ${forbidden}`);
  }
  assert.deepEqual(
    database.get<Record<string, unknown>>("SELECT * FROM profiles WHERE user_id=?", aMe.user.id),
    aLegacyBefore,
  );

  // 1) When A withdraws consent: match A -> B is removed/hidden and cannot be edited or resurrected.
  await userA("POST", "/pilot/consent", { consent: false });
  let list = await admin<{ matches: { id: string }[]; total: number }>("GET", "/admin/pilot/matches");
  assert.equal(list.total, 1);
  assert.equal(list.matches[0].id, matchBC.match.id);
  await admin(
    "PUT",
    `/admin/pilot/matches/${matchAB.match.id}`,
    { fit_points: "a", difference_notes: "b", suggested_question: "c" },
    404,
  );
  // Even if A re-accepts and creates a brand-new Pilot profile, the old deleted match does not reappear.
  await userA("POST", "/pilot/consent", { invite_code: code, consent: true });
  await userA("PUT", "/pilot/profile", samplePilotProfile({ area: "Cầu Giấy" }));
  list = await admin<{ matches: { id: string }[]; total: number }>("GET", "/admin/pilot/matches");
  assert.equal(list.total, 1);
  assert.equal(list.matches[0].id, matchBC.match.id);

  // 2) When C is banned: match B -> C disappears from admin listing and cannot be updated (409).
  database.run("UPDATE users SET banned=1 WHERE id=?", cMe.user.id);
  list = await admin<{ matches: { id: string }[]; total: number }>("GET", "/admin/pilot/matches");
  assert.equal(list.total, 0);
  await admin(
    "PUT",
    `/admin/pilot/matches/${matchBC.match.id}`,
    { fit_points: "a", difference_notes: "b", suggested_question: "c" },
    409,
  );
});

type SuggestionsPayload = {
  match_bucket: "zero" | "one" | "two_or_more";
  match_count: number;
  ab_eligible: boolean;
  variant: "A" | "B" | null;
  disclosure?: string;
  suggestions: {
    match_id: string;
    candidate: Record<string, unknown>;
    explanation?: {
      fit_points: string;
      difference_notes: string;
      suggested_question: string;
    };
  }[];
};

test("Pilot suggestions: auth/consent/profile gates, 0 and 1 match buckets, and admin-only shortage reasons", async (t) => {
  const { database, session } = await setup(t);
  const guest = session();
  const admin = session();
  const userMain = session();
  const userPending = session();
  const userDeclined = session();
  const userNoProfile = session();
  const userBanned = session();
  const cand1 = session();
  const cand2 = session();

  const adminMe = await register(admin, "Admin Suggest Gate", "admin-sg-gate");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  const mainMe = await register(userMain, "An Xem Goi Y", "sg-main");
  await register(userPending, "Chua Dong Y SG", "sg-pending");
  await register(userDeclined, "Tu Choi SG", "sg-declined");
  await register(userNoProfile, "Chua Hoan Tat SG", "sg-noprof");
  const bannedMe = await register(userBanned, "Bi Khoa SG", "sg-banned");
  const c1Me = await register(cand1, "Ung Vien Mot", "sg-c1");
  const c2Me = await register(cand2, "Ung Vien Hai", "sg-c2");

  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: "Dot 3b Gate",
  });

  // Guest blocked (401) on suggestions and shortage reasons.
  await guest("GET", "/pilot/suggestions", undefined, 401);
  await guest("GET", "/admin/pilot/shortage-reasons", undefined, 401);
  await guest("PUT", `/admin/pilot/shortage-reasons/${mainMe.user.id}`, { reason: "test" }, 401);
  await guest("DELETE", `/admin/pilot/shortage-reasons/${mainMe.user.id}`, undefined, 401);

  // Non-admin blocked (403) on shortage reasons.
  await userMain("GET", "/admin/pilot/shortage-reasons", undefined, 403);
  await userMain("PUT", `/admin/pilot/shortage-reasons/${mainMe.user.id}`, { reason: "test" }, 403);
  await userMain("DELETE", `/admin/pilot/shortage-reasons/${mainMe.user.id}`, undefined, 403);

  // Pending, declined, incomplete profile, and banned users are blocked from viewing suggestions.
  await userPending("GET", "/pilot/suggestions", undefined, 403);
  await userDeclined("POST", "/pilot/consent", { invite_code: code, consent: false });
  await userDeclined("GET", "/pilot/suggestions", undefined, 403);
  await userNoProfile("POST", "/pilot/consent", { invite_code: code, consent: true });
  await userNoProfile("GET", "/pilot/suggestions", undefined, 400);

  await userBanned("POST", "/pilot/consent", { invite_code: code, consent: true });
  await userBanned("PUT", "/pilot/profile", samplePilotProfile({ area: "Hà Đông" }));
  database.run("UPDATE users SET banned=1 WHERE id=?", bannedMe.user.id);
  await userBanned("GET", "/pilot/suggestions", undefined, 403);

  // No suggestions_viewed event was logged for any rejected call.
  assert.equal(
    database.count("SELECT COUNT(*) FROM pilot_events WHERE event_name='suggestions_viewed'"),
    0,
  );

  // Prepare eligible main user + 2 candidates.
  for (const sess of [userMain, cand1, cand2]) {
    await sess("POST", "/pilot/consent", { invite_code: code, consent: true });
    await sess("PUT", "/pilot/profile", samplePilotProfile({ area: "Hà Đông" }));
  }

  // 0 matches: returns zero bucket and creates NO A/B assignment.
  const zeroRes = await userMain<SuggestionsPayload>("GET", "/pilot/suggestions");
  assert.equal(zeroRes.match_bucket, "zero");
  assert.equal(zeroRes.match_count, 0);
  assert.equal(zeroRes.ab_eligible, false);
  assert.equal(zeroRes.variant, null);
  assert.deepEqual(zeroRes.suggestions, []);
  assert(!("disclosure" in zeroRes));
  assert.equal(database.count("SELECT COUNT(*) FROM pilot_ab_assignments"), 0);

  // Admin records internal shortage reason; user never sees it in /pilot/suggestions.
  const secretShortageReason = "Noi-bo-chua-du-ho-so-cung-khung-gia-3b";
  await admin("PUT", `/admin/pilot/shortage-reasons/${mainMe.user.id}`, { reason: "  " }, 422);
  const savedReason = await admin<{ shortage_reason: { user_id: string; reason: string } }>(
    "PUT",
    `/admin/pilot/shortage-reasons/${mainMe.user.id}`,
    { reason: secretShortageReason },
  );
  assert.equal(savedReason.shortage_reason.user_id, mainMe.user.id);
  assert.equal(savedReason.shortage_reason.reason, secretShortageReason);

  const reasonList = await admin<{ reasons: Record<string, unknown>[]; total: number }>(
    "GET",
    `/admin/pilot/shortage-reasons?user_id=${mainMe.user.id}`,
  );
  assert.equal(reasonList.total, 1);
  assert(!JSON.stringify(reasonList).includes("@pilot.test"));
  assert(!("email" in reasonList.reasons[0]));

  // 1 match: user can view 1 basic candidate, still NO A/B assignment, NO explanation, NO shortage reason.
  await admin(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(mainMe.user.id, c1Me.user.id, {
      fit_points: "Fit-one-match-hidden",
      admin_note: "Admin-note-one-match-hidden",
    }),
  );
  const oneRes = await userMain<SuggestionsPayload>("GET", "/pilot/suggestions");
  assert.equal(oneRes.match_bucket, "one");
  assert.equal(oneRes.match_count, 1);
  assert.equal(oneRes.ab_eligible, false);
  assert.equal(oneRes.variant, null);
  assert.equal(oneRes.suggestions.length, 1);
  assert.equal(oneRes.suggestions[0].candidate.user_id, c1Me.user.id);
  assert(!("explanation" in oneRes.suggestions[0]));
  assert(!("disclosure" in oneRes));
  assert.equal(database.count("SELECT COUNT(*) FROM pilot_ab_assignments"), 0);

  const oneJson = JSON.stringify(oneRes);
  for (const forbidden of [
    secretShortageReason,
    "shortage_reason",
    "Fit-one-match-hidden",
    "Admin-note-one-match-hidden",
    "fit_points",
    "difference_notes",
    "suggested_question",
    "admin_note",
    "@pilot.test",
    "email",
  ]) {
    assert(!oneJson.includes(forbidden), `Unexpected internal/PII text in 1-match response: ${forbidden}`);
  }

  // Once user reaches 2 matches, admin cannot write a new shortage reason (409), and can delete the old note.
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(mainMe.user.id, c2Me.user.id));
  await admin(
    "PUT",
    `/admin/pilot/shortage-reasons/${mainMe.user.id}`,
    { reason: "Should be blocked now" },
    409,
  );
  await admin("DELETE", `/admin/pilot/shortage-reasons/${mainMe.user.id}`);
  await admin("DELETE", `/admin/pilot/shortage-reasons/${mainMe.user.id}`, undefined, 404);

  // Verify profile_completed count for main user was NOT altered by viewing suggestions.
  assert.equal(
    database.count(
      "SELECT COUNT(*) FROM pilot_events WHERE user_id=? AND event_name='profile_completed'",
      mainMe.user.id,
    ),
    1,
  );
});

test("Pilot A/B assignment: balanced 1:1 under concurrent batch, strict A vs B JSON contract, zero PII leak", async (t) => {
  const { database, session } = await setup(t);
  const admin = session();
  const cand1 = session();
  const cand2 = session();

  const adminMe = await register(admin, "Admin AB Batch", "admin-ab-batch");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  const c1Me = await register(cand1, "Ung Vien A", "ab-cand-1");
  const c2Me = await register(cand2, "Ung Vien B", "ab-cand-2");

  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: "Dot 3b AB",
  });
  for (const sess of [cand1, cand2]) {
    await sess("POST", "/pilot/consent", { invite_code: code, consent: true });
    await sess("PUT", "/pilot/profile", samplePilotProfile({ area: "Hà Đông" }));
  }

  const fitSecret = "Diem-phu-hop-chi-ban-B-thay-101";
  const diffSecret = "Diem-khac-biet-chi-ban-B-thay-202";
  const questionSecret = "Cau-hoi-goi-y-chi-ban-B-thay-303";
  const adminNoteSecret = "Ghi-chu-noi-bo-khong-bao-gio-tra-404";

  const participants: { sess: Session; id: string }[] = [];
  for (let i = 1; i <= 10; i++) {
    const sess = session();
    const me = await register(sess, `Sinh Vien AB ${i}`, `ab-user-${i}`);
    await sess("POST", "/pilot/consent", { invite_code: code, consent: true });
    await sess("PUT", "/pilot/profile", samplePilotProfile({ area: "Hà Đông" }));
    await admin(
      "POST",
      "/admin/pilot/matches",
      sampleManualMatch(me.user.id, c1Me.user.id, {
        fit_points: fitSecret,
        difference_notes: diffSecret,
        suggested_question: questionSecret,
        admin_note: adminNoteSecret,
        display_order: 1,
      }),
    );
    await admin(
      "POST",
      "/admin/pilot/matches",
      sampleManualMatch(me.user.id, c2Me.user.id, {
        fit_points: fitSecret,
        difference_notes: diffSecret,
        suggested_question: questionSecret,
        admin_note: adminNoteSecret,
        display_order: 2,
      }),
    );
    participants.push({ sess, id: me.user.id });
  }

  // Concurrent requests across all 10 eligible participants.
  const results = await Promise.all(
    participants.map(({ sess }) => sess<SuggestionsPayload>("GET", "/pilot/suggestions")),
  );

  const counts = { A: 0, B: 0 };
  let sampleA: SuggestionsPayload | undefined;
  let sampleB: SuggestionsPayload | undefined;

  for (const res of results) {
    assert.equal(res.match_bucket, "two_or_more");
    assert.equal(res.match_count, 2);
    assert.equal(res.ab_eligible, true);
    assert(res.variant === "A" || res.variant === "B");
    assert.equal(res.suggestions.length, 2);
    counts[res.variant]++;
    if (res.variant === "A") sampleA ??= res;
    if (res.variant === "B") sampleB ??= res;
  }

  // Strictly balanced within <= 1 (exact 5/5 for 10 participants).
  assert.equal(counts.A + counts.B, 10);
  assert(Math.abs(counts.A - counts.B) <= 1, `Imbalanced A/B: ${JSON.stringify(counts)}`);
  assert(sampleA && sampleB);

  // Version A must NOT contain any explanation fields or disclosure in JSON.
  const aJson = JSON.stringify(sampleA);
  assert(!("disclosure" in sampleA));
  for (const s of sampleA.suggestions) {
    assert(!("explanation" in s));
  }
  for (const forbidden of [
    "explanation",
    "fit_points",
    "difference_notes",
    "suggested_question",
    fitSecret,
    diffSecret,
    questionSecret,
    adminNoteSecret,
    "admin_note",
    "@pilot.test",
    "email",
    code,
  ]) {
    assert(!aJson.includes(forbidden), `Version A leaked forbidden content: ${forbidden}`);
  }

  // Version B MUST contain manual explanation fields and PRD transparency disclosure, with zero PII/internal fields.
  assert(typeof sampleB.disclosure === "string" && sampleB.disclosure.includes("thủ công"));
  for (const s of sampleB.suggestions) {
    assert.deepEqual(s.explanation, {
      fit_points: fitSecret,
      difference_notes: diffSecret,
      suggested_question: questionSecret,
    });
  }
  const bJson = JSON.stringify(sampleB);
  for (const forbidden of [adminNoteSecret, "admin_note", "@pilot.test", "email", code, "code_hash"]) {
    assert(!bJson.includes(forbidden), `Version B leaked forbidden content: ${forbidden}`);
  }

  // suggestions_viewed events store ONLY minimal metadata (no explanation or profile content).
  const viewedEvents = database.all<{ metadata: string }>(
    "SELECT metadata FROM pilot_events WHERE event_name='suggestions_viewed'",
  );
  assert.equal(viewedEvents.length, 10);
  const viewedJson = JSON.stringify(viewedEvents);
  for (const leak of [fitSecret, diffSecret, questionSecret, adminNoteSecret, "Ung Vien A"]) {
    assert(!viewedJson.includes(leak), `suggestions_viewed event leaked content: ${leak}`);
  }
});

test("Pilot A/B immutability: same-user concurrency, 3rd match, drop below 2 (excluded), return to 2 (same variant)", async (t) => {
  const { database, session } = await setup(t);
  const admin = session();
  const userU = session();
  const c1 = session();
  const c2 = session();
  const c3 = session();
  const c4 = session();

  const adminMe = await register(admin, "Admin AB Persist", "admin-ab-persist");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  const uMe = await register(userU, "Nguoi Thu Co Dinh", "ab-persist-u");
  const c1Me = await register(c1, "Ung Vien 1", "ab-p-c1");
  const c2Me = await register(c2, "Ung Vien 2", "ab-p-c2");
  const c3Me = await register(c3, "Ung Vien 3", "ab-p-c3");
  const c4Me = await register(c4, "Ung Vien 4", "ab-p-c4");

  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: "Dot 3b Persist",
  });
  for (const sess of [userU, c1, c2, c3, c4]) {
    await sess("POST", "/pilot/consent", { invite_code: code, consent: true });
    await sess("PUT", "/pilot/profile", samplePilotProfile({ area: "Hà Đông" }));
  }

  await admin("POST", "/admin/pilot/matches", sampleManualMatch(uMe.user.id, c1Me.user.id, { display_order: 1 }));
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(uMe.user.id, c2Me.user.id, { display_order: 2 }));

  // 6 concurrent calls from the same user must assign a single immutable variant.
  const concurrent = await Promise.all(
    Array.from({ length: 6 }, () => userU<SuggestionsPayload>("GET", "/pilot/suggestions")),
  );
  const originalVariant = concurrent[0].variant;
  assert(originalVariant === "A" || originalVariant === "B");
  for (const res of concurrent) {
    assert.equal(res.variant, originalVariant);
    assert.equal(res.ab_eligible, true);
  }
  assert.equal(
    database.count("SELECT COUNT(*) FROM pilot_ab_assignments WHERE user_id=?", uMe.user.id),
    1,
  );

  // Adding a 3rd match keeps original variant and shows top 2 suggestions with match_count=3.
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(uMe.user.id, c3Me.user.id, { display_order: 3 }));
  const threeRes = await userU<SuggestionsPayload>("GET", "/pilot/suggestions");
  assert.equal(threeRes.match_bucket, "two_or_more");
  assert.equal(threeRes.match_count, 3);
  assert.equal(threeRes.suggestions.length, 2);
  assert.equal(threeRes.variant, originalVariant);

  // Drop valid matches to 1 via candidate 1 withdrawal + candidate 2 ban.
  await c1("POST", "/pilot/consent", { consent: false });
  database.run("UPDATE users SET banned=1 WHERE id=?", c2Me.user.id);

  const droppedRes = await userU<SuggestionsPayload>("GET", "/pilot/suggestions");
  assert.equal(droppedRes.match_bucket, "one");
  assert.equal(droppedRes.match_count, 1);
  assert.equal(droppedRes.ab_eligible, false);
  assert.equal(droppedRes.variant, null);
  assert.equal(droppedRes.suggestions.length, 1);
  assert.equal(droppedRes.suggestions[0].candidate.user_id, c3Me.user.id);
  assert(!("explanation" in droppedRes.suggestions[0]));

  // Saved A/B assignment row is preserved in DB even while temporarily excluded (<2 matches).
  const preservedRow = database.get<{ variant: string }>(
    "SELECT variant FROM pilot_ab_assignments WHERE user_id=?",
    uMe.user.id,
  );
  assert.equal(preservedRow?.variant, originalVariant);

  // Return to 2 valid matches by adding C4 -> reuses the EXACT old variant without reassigning.
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(uMe.user.id, c4Me.user.id, { display_order: 4 }));
  const restoredRes = await userU<SuggestionsPayload>("GET", "/pilot/suggestions");
  assert.equal(restoredRes.match_bucket, "two_or_more");
  assert.equal(restoredRes.match_count, 2);
  assert.equal(restoredRes.ab_eligible, true);
  assert.equal(restoredRes.variant, originalVariant);
  assert.deepEqual(
    restoredRes.suggestions.map((s) => s.candidate.user_id),
    [c3Me.user.id, c4Me.user.id],
  );
});

type PilotInvitesBox = {
  sent: {
    id: string;
    match_id: string;
    recipient_id: string;
    status: "pending" | "accepted" | "declined";
    sender_reason: string;
    explanation_understanding: string | null;
    contact_email?: string;
  }[];
  received: {
    id: string;
    match_id: string;
    sender_id: string;
    status: "pending" | "accepted" | "declined";
    recipient_reason: string;
    sender_profile: Record<string, unknown>;
    contact_email?: string;
  }[];
  skips: {
    id: string;
    match_id: string;
    candidate_id: string;
    reason: string;
    explanation_understanding: string | null;
  }[];
};

test("Pilot invites & skips: auth/profile gates, displayed-suggestion-only target, and skip privacy", async (t) => {
  const { database, session } = await setup(t);
  const guest = session();
  const admin = session();
  const userA = session();
  const userPending = session();
  const userDeclined = session();
  const userNoProfile = session();
  const userBanned = session();
  const cand1 = session();
  const cand2 = session();
  const cand3 = session();
  const unrelated = session();

  const adminMe = await register(admin, "Admin Inv Gate", "admin-inv-gate");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  const aMe = await register(userA, "An Moi Thu", "inv-a");
  await register(userPending, "Pending Inv", "inv-pending");
  await register(userDeclined, "Declined Inv", "inv-declined");
  await register(userNoProfile, "NoProf Inv", "inv-noprof");
  const bannedMe = await register(userBanned, "Banned Inv", "inv-banned");
  const c1Me = await register(cand1, "Ung Vien 1", "inv-c1");
  const c2Me = await register(cand2, "Ung Vien 2", "inv-c2");
  const c3Me = await register(cand3, "Ung Vien 3", "inv-c3");
  const unMe = await register(unrelated, "Nguoi Ngoai", "inv-unrelated");

  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: "Dot 4a Gate",
  });

  // Guest blocked (401).
  await guest("GET", "/pilot/invites", undefined, 401);
  await guest("POST", "/pilot/invites", { match_id: "x" }, 401);
  await guest("POST", "/pilot/skips", { match_id: "x" }, 401);
  await guest("POST", "/pilot/invites/x/respond", { decision: "accept" }, 401);

  // Pending, declined, incomplete profile, banned blocked.
  await userPending("GET", "/pilot/invites", undefined, 403);
  await userPending("POST", "/pilot/invites", {}, 403);
  await userPending("POST", "/pilot/skips", {}, 403);
  await userPending("POST", "/pilot/invites/x/respond", {}, 403);

  await userDeclined("POST", "/pilot/consent", { invite_code: code, consent: false });
  await userDeclined("GET", "/pilot/invites", undefined, 403);
  await userDeclined("POST", "/pilot/invites", { match_id: "x" }, 403);

  await userNoProfile("POST", "/pilot/consent", { invite_code: code, consent: true });
  await userNoProfile("GET", "/pilot/invites", undefined, 400);
  await userNoProfile("POST", "/pilot/invites", { match_id: "x" }, 400);
  await userNoProfile("POST", "/pilot/skips", { match_id: "x" }, 400);

  await userBanned("POST", "/pilot/consent", { invite_code: code, consent: true });
  await userBanned("PUT", "/pilot/profile", samplePilotProfile({ area: "Hà Đông" }));
  database.run("UPDATE users SET banned=1 WHERE id=?", bannedMe.user.id);
  await userBanned("GET", "/pilot/invites", undefined, 403);
  await userBanned("POST", "/pilot/invites", { match_id: "x" }, 403);

  // Setup eligible A, C1, C2, C3, and Unrelated.
  for (const sess of [userA, cand1, cand2, cand3, unrelated]) {
    await sess("POST", "/pilot/consent", { invite_code: code, consent: true });
    await sess("PUT", "/pilot/profile", samplePilotProfile({ area: "Hà Đông" }));
  }

  // Create 3 matches for A (only top 2 are displayed in suggestions) + 1 match for C1->Unrelated.
  const m1 = await admin<{ match: { id: string } }>(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(aMe.user.id, c1Me.user.id, { display_order: 1 }),
  );
  await admin(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(aMe.user.id, c2Me.user.id, { display_order: 2 }),
  );
  const m3 = await admin<{ match: { id: string } }>(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(aMe.user.id, c3Me.user.id, { display_order: 3 }),
  );
  const mOther = await admin<{ match: { id: string } }>(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(c1Me.user.id, unMe.user.id, { display_order: 1 }),
  );

  // A cannot invite or skip match #3 (not in current top 2 suggestions), non-existent match, or another user's match.
  await userA("POST", "/pilot/invites", { match_id: m3.match.id }, 403);
  await userA("POST", "/pilot/skips", { match_id: m3.match.id }, 403);
  await userA("POST", "/pilot/invites", { match_id: mOther.match.id }, 403);
  await userA("POST", "/pilot/invites", { match_id: "nonexistent-match-id" }, 403);

  // Skip on m1 creates NO invite, hides private reason from C1 and pilot_events, and is idempotent.
  const privateSkipReason = "Ly-do-bo-qua-rieng-tu-4a-111";
  const skipped = await userA<{ skip: { id: string; match_id: string; reason: string; explanation_understanding: string | null } }>(
    "POST",
    "/pilot/skips",
    {
      match_id: m1.match.id,
      reason: privateSkipReason,
      explanation_understanding: "very_clear",
    },
  );
  assert.equal(skipped.skip.match_id, m1.match.id);
  assert.equal(skipped.skip.reason, privateSkipReason);
  assert.equal(skipped.skip.explanation_understanding, "very_clear");
  assert(!JSON.stringify(skipped).includes("@pilot.test"));
  assert.equal(database.count("SELECT COUNT(*) FROM pilot_invites"), 0);
  assert.equal(database.count("SELECT COUNT(*) FROM invites"), 0);

  // Repeat skip is idempotent (no duplicate skip or event).
  const skippedRepeat = await userA<{ skip: { id: string } }>("POST", "/pilot/skips", {
    match_id: m1.match.id,
    reason: "Changed reason ignored on repeat",
  });
  assert.equal(skippedRepeat.skip.id, skipped.skip.id);
  assert.equal(
    database.count("SELECT COUNT(*) FROM pilot_events WHERE event_name='suggestion_skipped'"),
    1,
  );

  // Cannot send invite to an already-skipped match (409).
  await userA("POST", "/pilot/invites", { match_id: m1.match.id }, 409);

  // C1 sees ZERO invites and ZERO knowledge of A's skip or reason.
  const c1Box = await cand1<PilotInvitesBox>("GET", "/pilot/invites");
  assert.deepEqual(c1Box, { sent: [], received: [], skips: [] });
  assert(!JSON.stringify(c1Box).includes(privateSkipReason));

  // pilot_events does not leak private skip reason or emails.
  const skipEvents = database.all<{ metadata: string }>(
    "SELECT metadata FROM pilot_events WHERE event_name='suggestion_skipped'",
  );
  assert(!JSON.stringify(skipEvents).includes(privateSkipReason));
  assert(!JSON.stringify(skipEvents).includes("@pilot.test"));
});

test("Pilot invites: lifecycle, recipient-only response, reciprocal invites separate, mutual-consent-only email reveal", async (t) => {
  const { database, session } = await setup(t);
  const admin = session();
  const userA = session();
  const userB = session();
  const userC = session();

  const adminMe = await register(admin, "Admin Inv Life", "admin-inv-life");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  const aMe = await register(userA, "An Gui Loi Moi", "life-a");
  const bMe = await register(userB, "Binh Nhan Loi Moi", "life-b");
  const cMe = await register(userC, "Chi Tu Choi", "life-c");
  const legacyEventsBefore = database.count("SELECT COUNT(*) FROM events");

  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: "Dot 4a Lifecycle",
  });
  for (const sess of [userA, userB, userC]) {
    await sess("POST", "/pilot/consent", { invite_code: code, consent: true });
    await sess("PUT", "/pilot/profile", samplePilotProfile({ area: "Hà Đông" }));
  }

  const mAB = await admin<{ match: { id: string } }>(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(aMe.user.id, bMe.user.id, { display_order: 1 }),
  );
  const mAC = await admin<{ match: { id: string } }>(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(aMe.user.id, cMe.user.id, { display_order: 2 }),
  );
  const mBA = await admin<{ match: { id: string } }>(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(bMe.user.id, aMe.user.id, { display_order: 1 }),
  );

  // Suggestions never contain email.
  const aSugg = await userA<SuggestionsPayload>("GET", "/pilot/suggestions");
  assert(!JSON.stringify(aSugg).includes("@pilot.test"));
  assert(!JSON.stringify(aSugg).includes("contact_email"));

  // A sends invite to B (with private sender reason & understanding answer).
  const senderReasonAB = "Hop-gio-giac-va-ngan-sach-4a-222";
  const sentAB = await userA<{ invite: PilotInvitesBox["sent"][0] }>("POST", "/pilot/invites", {
    match_id: mAB.match.id,
    reason: senderReasonAB,
    explanation_understanding: "somewhat_clear",
  });
  assert.equal(sentAB.invite.status, "pending");
  assert.equal(sentAB.invite.sender_reason, senderReasonAB);
  assert.equal(sentAB.invite.explanation_understanding, "somewhat_clear");
  assert(!("contact_email" in sentAB.invite));
  assert(!JSON.stringify(sentAB).includes("@pilot.test"));

  // Repeat send by A is idempotent (no duplicate invite or event).
  const sentABRepeat = await userA<{ invite: PilotInvitesBox["sent"][0] }>("POST", "/pilot/invites", {
    match_id: mAB.match.id,
  });
  assert.equal(sentABRepeat.invite.id, sentAB.invite.id);
  assert.equal(
    database.count(
      "SELECT COUNT(*) FROM pilot_events WHERE user_id=? AND event_name='invite_sent'",
      aMe.user.id,
    ),
    1,
  );
  // Cannot skip an already-invited match (409).
  await userA("POST", "/pilot/skips", { match_id: mAB.match.id }, 409);

  // Reciprocal invite: B also sends invite to A -> TWO separate pending invites, NOT auto-accepted, NO email yet!
  const sentBA = await userB<{ invite: PilotInvitesBox["sent"][0] }>("POST", "/pilot/invites", {
    match_id: mBA.match.id,
  });
  assert.notEqual(sentBA.invite.id, sentAB.invite.id);
  assert.equal(sentBA.invite.status, "pending");
  assert.equal(sentBA.invite.explanation_understanding, null);

  const aBoxPending = await userA<PilotInvitesBox>("GET", "/pilot/invites");
  const bBoxPending = await userB<PilotInvitesBox>("GET", "/pilot/invites");
  assert.equal(aBoxPending.sent[0].status, "pending");
  assert.equal(aBoxPending.received[0].status, "pending");
  assert.equal(bBoxPending.sent[0].status, "pending");
  assert.equal(bBoxPending.received[0].status, "pending");
  assert(!JSON.stringify(aBoxPending).includes("@pilot.test"));
  assert(!JSON.stringify(bBoxPending).includes("@pilot.test"));
  assert(!JSON.stringify(bBoxPending).includes(senderReasonAB));

  // Sender A and third-party C are blocked (403) from responding to inviteAB.
  await userA("POST", `/pilot/invites/${sentAB.invite.id}/respond`, { decision: "accept" }, 403);
  await userC("POST", `/pilot/invites/${sentAB.invite.id}/respond`, { decision: "accept" }, 403);

  // Decline path: A invites C, C declines with private reason -> NO email revealed, cannot later accept (409).
  const sentAC = await userA<{ invite: PilotInvitesBox["sent"][0] }>("POST", "/pilot/invites", {
    match_id: mAC.match.id,
  });
  const declineReasonC = "Khac-khung-gio-ngu-4a-333";
  const declinedAC = await userC<{ invite: PilotInvitesBox["received"][0] }>(
    "POST",
    `/pilot/invites/${sentAC.invite.id}/respond`,
    { decision: "decline", reason: declineReasonC },
  );
  assert.equal(declinedAC.invite.status, "declined");
  assert(!("contact_email" in declinedAC.invite));
  assert(!JSON.stringify(declinedAC).includes("@pilot.test"));
  // Repeat decline is idempotent; trying to accept finalized invite fails with 409.
  await userC("POST", `/pilot/invites/${sentAC.invite.id}/respond`, { decision: "decline" });
  assert.equal(
    database.count("SELECT COUNT(*) FROM pilot_events WHERE event_name='invite_declined'"),
    1,
  );
  await userC("POST", `/pilot/invites/${sentAC.invite.id}/respond`, { decision: "accept" }, 409);

  // A sees declined status on AC without C's email or C's private decline reason.
  const aBoxAfterDecline = await userA<PilotInvitesBox>("GET", "/pilot/invites");
  const acEntry = aBoxAfterDecline.sent.find((x) => x.id === sentAC.invite.id);
  assert.equal(acEntry?.status, "declined");
  assert(!("contact_email" in (acEntry ?? {})));
  assert(!JSON.stringify(aBoxAfterDecline).includes(declineReasonC));

  // Accept path: B accepts inviteAB -> email revealed ONLY for inviteAB to A and B!
  const acceptedAB = await userB<{ invite: PilotInvitesBox["received"][0] }>(
    "POST",
    `/pilot/invites/${sentAB.invite.id}/respond`,
    { decision: "accept" },
  );
  assert.equal(acceptedAB.invite.status, "accepted");
  assert.equal(acceptedAB.invite.contact_email, aMe.user.email);

  // Repeat accept is idempotent (1 event); trying to decline finalized invite fails with 409.
  await userB("POST", `/pilot/invites/${sentAB.invite.id}/respond`, { decision: "accept" });
  assert.equal(
    database.count("SELECT COUNT(*) FROM pilot_events WHERE event_name='invite_accepted'"),
    1,
  );
  await userB("POST", `/pilot/invites/${sentAB.invite.id}/respond`, { decision: "decline" }, 409);

  // A sees B's email on accepted inviteAB; B's separate reciprocal inviteBA stays pending with NO email.
  const aBoxAccepted = await userA<PilotInvitesBox>("GET", "/pilot/invites");
  const abSent = aBoxAccepted.sent.find((x) => x.id === sentAB.invite.id);
  const baRecv = aBoxAccepted.received.find((x) => x.id === sentBA.invite.id);
  assert.equal(abSent?.status, "accepted");
  assert.equal(abSent?.contact_email, bMe.user.email);
  assert.equal(baRecv?.status, "pending");
  assert(!("contact_email" in (baRecv ?? {})));

  // Third party C and Admin NEVER see any emails.
  const cBox = await userC<PilotInvitesBox>("GET", "/pilot/invites");
  assert(!JSON.stringify(cBox).includes(aMe.user.email));
  assert(!JSON.stringify(cBox).includes(bMe.user.email));
  for (const adminPath of [
    "/admin/pilot/participants",
    "/admin/pilot/profiles",
    "/admin/pilot/matches",
  ]) {
    const adminRes = await admin<Record<string, unknown>>("GET", adminPath);
    assert(!JSON.stringify(adminRes).includes("@pilot.test"), `Email leaked in ${adminPath}`);
  }

  // pilot_events contain zero emails or private reason texts; legacy invites/events untouched.
  const allPilotEvents = database.all<{ event_name: string; metadata: string }>(
    "SELECT event_name, metadata FROM pilot_events",
  );
  const eventsJson = JSON.stringify(allPilotEvents);
  for (const leak of ["@pilot.test", senderReasonAB, declineReasonC]) {
    assert(!eventsJson.includes(leak), `Sensitive data leaked in pilot_events: ${leak}`);
  }
  assert.equal(database.count("SELECT COUNT(*) FROM invites"), 0);
  assert.equal(database.count("SELECT COUNT(*) FROM events"), legacyEventsBefore);
});

test("Pilot invites: withdrawal deletes invites/skips atomically and ban revokes email access", async (t) => {
  const { database, session } = await setup(t);
  const admin = session();
  const userA = session();
  const userB = session();
  const userC = session();

  const adminMe = await register(admin, "Admin Inv Revoke", "admin-inv-rev");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  const aMe = await register(userA, "An Rut Dong Y", "rev-a");
  const bMe = await register(userB, "Binh Con Lai", "rev-b");
  const cMe = await register(userC, "Chi Bi Khoa", "rev-c");

  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: "Dot 4a Revoke",
  });
  for (const sess of [userA, userB, userC]) {
    await sess("POST", "/pilot/consent", { invite_code: code, consent: true });
    await sess("PUT", "/pilot/profile", samplePilotProfile({ area: "Hà Đông" }));
  }

  const mAB = await admin<{ match: { id: string } }>(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(aMe.user.id, bMe.user.id, { display_order: 1 }),
  );
  const mAC = await admin<{ match: { id: string } }>(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(aMe.user.id, cMe.user.id, { display_order: 2 }),
  );
  const mBC = await admin<{ match: { id: string } }>(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(bMe.user.id, cMe.user.id, { display_order: 1 }),
  );
  const mCB = await admin<{ match: { id: string } }>(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(cMe.user.id, bMe.user.id, { display_order: 1 }),
  );

  // Establish accepted A->B, skip A->C, accepted B->C, and pending C->B.
  const invAB = await userA<{ invite: { id: string } }>("POST", "/pilot/invites", {
    match_id: mAB.match.id,
    reason: "Private-reason-before-withdraw",
  });
  await userB("POST", `/pilot/invites/${invAB.invite.id}/respond`, { decision: "accept" });
  await userA("POST", "/pilot/skips", { match_id: mAC.match.id, reason: "Skip-before-withdraw" });

  const invBC = await userB<{ invite: { id: string } }>("POST", "/pilot/invites", {
    match_id: mBC.match.id,
  });
  await userC("POST", `/pilot/invites/${invBC.invite.id}/respond`, { decision: "accept" });
  const invCB = await userC<{ invite: { id: string } }>("POST", "/pilot/invites", {
    match_id: mCB.match.id,
  });

  // Confirm B currently sees both A's email and C's email.
  let bBox = await userB<PilotInvitesBox>("GET", "/pilot/invites");
  assert(JSON.stringify(bBox).includes(aMe.user.email));
  assert(JSON.stringify(bBox).includes(cMe.user.email));

  // 1) A withdraws consent -> invites & skips involving A are deleted immediately; B no longer sees A's email.
  await userA("POST", "/pilot/consent", { consent: false });
  assert.equal(
    database.count(
      "SELECT COUNT(*) FROM pilot_invites WHERE sender_id=? OR recipient_id=?",
      aMe.user.id,
      aMe.user.id,
    ),
    0,
  );
  assert.equal(
    database.count(
      "SELECT COUNT(*) FROM pilot_skips WHERE user_id=? OR candidate_id=?",
      aMe.user.id,
      aMe.user.id,
    ),
    0,
  );
  await userA("GET", "/pilot/invites", undefined, 403);

  bBox = await userB<PilotInvitesBox>("GET", "/pilot/invites");
  assert(!JSON.stringify(bBox).includes(aMe.user.email));
  assert(JSON.stringify(bBox).includes(cMe.user.email));

  const withdrawEvents = database.all<{ metadata: string }>(
    "SELECT metadata FROM pilot_events WHERE user_id=? AND event_name='consent_withdrawn'",
    aMe.user.id,
  );
  assert(!JSON.stringify(withdrawEvents).includes("Private-reason-before-withdraw"));
  assert(!JSON.stringify(withdrawEvents).includes(aMe.user.email));

  // 2) C gets banned -> B no longer sees C's email, and B cannot accept pending C->B to get C's email (409).
  database.run("UPDATE users SET banned=1 WHERE id=?", cMe.user.id);
  await userC("GET", "/pilot/invites", undefined, 403);
  bBox = await userB<PilotInvitesBox>("GET", "/pilot/invites");
  assert(!JSON.stringify(bBox).includes(cMe.user.email));
  assert.equal(bBox.sent.length, 0);
  assert.equal(bBox.received.length, 0);

  const respondBanned = await userB<{ detail: string }>(
    "POST",
    `/pilot/invites/${invCB.invite.id}/respond`,
    { decision: "accept" },
    409,
  );
  assert(!JSON.stringify(respondBanned).includes(cMe.user.email));
});

type MetricsPayload = {
  snapshot_at: number;
  funnel: {
    event_counts: {
      invite_opened_total: number;
      invite_opened_anonymous: number;
      invite_opened_authenticated: number;
    };
    unique_users_by_event: {
      authenticated_opened_invite: number;
      ever_accepted_consent: number;
      first_profile_completed: number;
      viewed_suggestions: number;
      sent_at_least_one_invite: number;
      ever_withdrawn_consent: number;
    };
    current_consent_snapshot: {
      accepted: number;
      accepted_unbanned: number;
      initial_declined: number;
      withdrawn: number;
    };
    identified_cohort_rates: {
      accepted_to_profile_completed: { numerator: number; denominator: number; rate: number | null };
      profile_completed_to_suggestions_viewed: { numerator: number; denominator: number; rate: number | null };
      suggestions_viewed_to_invite_sent: { numerator: number; denominator: number; rate: number | null };
      accepted_to_invite_sent: { numerator: number; denominator: number; rate: number | null };
    };
    uncomputable_rates: {
      open_to_consent: { rate: null; reason: string };
    };
  };
  match_sufficiency: {
    eligible_completed_profiles: number;
    buckets: {
      zero: { count: number; rate: number | null };
      one: { count: number; rate: number | null };
      two_or_more: { count: number; rate: number | null };
    };
    shortage_notes: {
      insufficient_profiles_total: number;
      recorded_notes_count: number;
      unrecorded_count: number;
      privacy_note: string;
    };
  };
  ab_comparison: {
    excluded_below_two_matches: number;
    variants: Record<
      "A" | "B",
      {
        assigned_eligible_users: number;
        assigned_not_yet_viewed: number;
        viewed_suggestions_users: number;
        sent_invite_users: number;
        invite_rate: number | null;
      }
    >;
    feedback_summary: {
      invites: {
        total_records: number;
        with_sender_reason_count: number;
        without_sender_reason_count: number;
        responded_count: number;
        with_recipient_reason_count: number;
      };
      skips: {
        total_records: number;
        with_reason_count: number;
        without_reason_count: number;
      };
      explanation_understanding: {
        overall: Record<string, number>;
        by_variant: Record<"A" | "B", Record<string, number>>;
      };
      free_text_privacy_note: string;
    };
    limitations_note: string;
  };
};

test("Pilot metrics: admin-only access control and clean zero-data snapshot", async (t) => {
  const { database, session } = await setup(t);
  const guest = session();
  const admin = session();
  const nonAdmin = session();

  const adminMe = await register(admin, "Admin Metrics Gate", "admin-met-gate");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);
  await register(nonAdmin, "NonAdmin Metrics", "user-met-gate");

  await guest("GET", "/admin/pilot/metrics", undefined, 401);
  await nonAdmin("GET", "/admin/pilot/metrics", undefined, 403);

  const empty = await admin<MetricsPayload>("GET", "/admin/pilot/metrics");
  assert(empty.snapshot_at > 0);
  assert.equal(empty.funnel.event_counts.invite_opened_total, 0);
  assert.equal(empty.funnel.identified_cohort_rates.accepted_to_profile_completed.rate, null);
  assert.equal(empty.funnel.uncomputable_rates.open_to_consent.rate, null);
  assert.equal(empty.match_sufficiency.eligible_completed_profiles, 0);
  assert.equal(empty.match_sufficiency.buckets.zero.rate, null);
  assert.equal(empty.ab_comparison.variants.A.invite_rate, null);
  assert.equal(empty.ab_comparison.variants.B.invite_rate, null);
});

test("Pilot metrics: exact funnel/sufficiency/A-B math, exclusions, and zero PII/free-text leak", async (t) => {
  const { database, session } = await setup(t);
  const guest = session();
  const admin = session();
  const adminMe = await register(admin, "Admin Metrics Full", "admin-met-full");
  database.run("UPDATE users SET is_admin=1 WHERE id=?", adminMe.user.id);

  const { code } = await admin<{ code: string }>("POST", "/admin/pilot/codes", {
    label: "Dot 4b Metrics",
  });

  // Canary secrets that must NEVER appear anywhere in GET /api/admin/pilot/metrics JSON.
  const canaries = [
    code,
    "@pilot.test",
    "CanaryBio-901",
    "CanarySchool-902",
    "CanaryNote-903",
    "CanaryAdminNote-904",
    "CanaryShortage-905",
    "CanarySenderReason-906",
    "CanarySkipReason-907",
    "CanaryRecipientReason-908",
  ];

  // Helper to enroll and complete profile with canary strings.
  async function onboard(name: string, slug: string) {
    const sess = session();
    const me = await register(sess, name, slug);
    await sess("POST", "/pilot/consent", { invite_code: code, consent: true });
    await sess(
      "PUT",
      "/pilot/profile",
      samplePilotProfile({
        area: "Hà Đông",
        bio: "CanaryBio-901",
        school: "CanarySchool-902",
        must_have_note: "CanaryNote-903",
      }),
    );
    return { sess, id: me.user.id, name };
  }

  // 3 anonymous invite opens (NOT counted as unique users).
  await guest("POST", "/pilot/invite/check", { invite_code: code });
  await guest("POST", "/pilot/invite/check", { invite_code: code });
  await guest("POST", "/pilot/invite/check", { invite_code: code });

  // Shared candidates (2 active candidates + 1 candidate who will later be banned to drop a user below 2 matches).
  const cand1 = await onboard("Cand One Met", "met-c1");
  const cand2 = await onboard("Cand Two Met", "met-c2");
  const candToBan = await onboard("Cand Ban Met", "met-cban");

  // 1) Initial declined user (never accepted).
  const uDeclinedSess = session();
  await register(uDeclinedSess, "Declined Met", "met-declined");
  await uDeclinedSess("POST", "/pilot/consent", { invite_code: code, consent: false });

  // 2) Withdrawn user (accepted, completed profile, then withdrew).
  const uWithdrawn = await onboard("Withdrawn Met", "met-withdrawn");
  await uWithdrawn.sess("POST", "/pilot/consent", { consent: false });

  // 3) Zero-match eligible user (opens invite twice while logged in, updates profile twice, views suggestions twice, has shortage note).
  const uZero = await onboard("Zero Match Met", "met-zero");
  await uZero.sess("POST", "/pilot/invite/check", { invite_code: code });
  await uZero.sess("POST", "/pilot/invite/check", { invite_code: code });
  await uZero.sess("PUT", "/pilot/profile", samplePilotProfile({ area: "Thanh Xuân", bio: "CanaryBio-901" }));
  await uZero.sess("GET", "/pilot/suggestions");
  await uZero.sess("GET", "/pilot/suggestions");
  await admin("PUT", `/admin/pilot/shortage-reasons/${uZero.id}`, {
    reason: "CanaryShortage-905",
  });

  // 4) One-match eligible user (no shortage note recorded).
  const uOne = await onboard("One Match Met", "met-one");
  await admin(
    "POST",
    "/admin/pilot/matches",
    sampleManualMatch(uOne.id, cand1.id, { admin_note: "CanaryAdminNote-904" }),
  );

  // 5) Active 2-match A/B participants (first 4 assigned from 0/0 -> guaranteed exact 2 A, 2 B).
  const abUsers = [
    await onboard("AB User 1", "met-ab-1"),
    await onboard("AB User 2", "met-ab-2"),
    await onboard("AB User 3", "met-ab-3"),
    await onboard("AB User 4", "met-ab-4"),
  ];
  const abMatches = new Map<string, [string, string]>();
  for (const u of abUsers) {
    const m1 = await admin<{ match: { id: string } }>(
      "POST",
      "/admin/pilot/matches",
      sampleManualMatch(u.id, cand1.id, { display_order: 1, admin_note: "CanaryAdminNote-904" }),
    );
    const m2 = await admin<{ match: { id: string } }>(
      "POST",
      "/admin/pilot/matches",
      sampleManualMatch(u.id, cand2.id, { display_order: 2, admin_note: "CanaryAdminNote-904" }),
    );
    abMatches.set(u.id, [m1.match.id, m2.match.id]);
  }

  // Have all 4 view suggestions (call twice for first user to prove DISTINCT user_id).
  const byVariant: Record<"A" | "B", { sess: Session; id: string }[]> = { A: [], B: [] };
  for (const u of abUsers) {
    const res = await u.sess<SuggestionsPayload>("GET", "/pilot/suggestions");
    assert(res.variant === "A" || res.variant === "B");
    byVariant[res.variant].push(u);
  }
  await abUsers[0].sess("GET", "/pilot/suggestions");
  assert.equal(byVariant.A.length, 2);
  assert.equal(byVariant.B.length, 2);

  // 6) User who starts with 2 matches, gets A/B assigned via viewing suggestions, then drops to 1 match when candToBan is banned.
  const uDropped = await onboard("Dropped AB Met", "met-dropped");
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(uDropped.id, cand1.id, { display_order: 1 }));
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(uDropped.id, candToBan.id, { display_order: 2 }));
  await uDropped.sess("GET", "/pilot/suggestions");
  database.run("UPDATE users SET banned=1 WHERE id=?", candToBan.id);

  // 7) User assigned to A in DB with 2 valid matches who NEVER viewed suggestions (must be excluded from A/B denominator).
  const uNotViewed = await onboard("Not Viewed AB Met", "met-notviewed");
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(uNotViewed.id, cand1.id, { display_order: 1 }));
  await admin("POST", "/admin/pilot/matches", sampleManualMatch(uNotViewed.id, cand2.id, { display_order: 2 }));
  database.run(
    "INSERT INTO pilot_ab_assignments(user_id, variant, assigned_at) VALUES(?,?,?)",
    uNotViewed.id,
    "A",
    now(),
  );

  // Actions in Variant A:
  // - A[0] sends TWO invites (to cand1 & cand2) + repeats first -> counts as 1 unique sender in A!
  const [a0m1, a0m2] = abMatches.get(byVariant.A[0].id)!;
  const a0Inv1 = await byVariant.A[0].sess<{ invite: { id: string } }>("POST", "/pilot/invites", {
    match_id: a0m1,
    reason: "CanarySenderReason-906",
    explanation_understanding: "very_clear",
  });
  await byVariant.A[0].sess("POST", "/pilot/invites", { match_id: a0m1 });
  await byVariant.A[0].sess("POST", "/pilot/invites", {
    match_id: a0m2,
    reason: "",
    explanation_understanding: null,
  });
  // cand1 declines a0Inv1 with recipient reason.
  await cand1.sess("POST", `/pilot/invites/${a0Inv1.invite.id}/respond`, {
    decision: "decline",
    reason: "CanaryRecipientReason-908",
  });
  // - A[1] skips m1 with reason + understanding "not_applicable".
  const [a1m1] = abMatches.get(byVariant.A[1].id)!;
  await byVariant.A[1].sess("POST", "/pilot/skips", {
    match_id: a1m1,
    reason: "CanarySkipReason-907",
    explanation_understanding: "not_applicable",
  });

  // Actions in Variant B:
  // - Both B[0] and B[1] send 1 invite each (so B send rate = 2/2 = 1.0, A send rate = 1/2 = 0.5).
  const [b0m1] = abMatches.get(byVariant.B[0].id)!;
  const [b1m1] = abMatches.get(byVariant.B[1].id)!;
  await byVariant.B[0].sess("POST", "/pilot/invites", {
    match_id: b0m1,
    reason: "CanarySenderReason-906",
    explanation_understanding: "somewhat_clear",
  });
  await byVariant.B[1].sess("POST", "/pilot/invites", {
    match_id: b1m1,
    reason: "",
    explanation_understanding: "not_clear",
  });

  const metrics = await admin<MetricsPayload>("GET", "/admin/pilot/metrics");

  // --- Verify Funnel (Metric 1) ---
  assert.equal(metrics.funnel.event_counts.invite_opened_anonymous, 3);
  assert.equal(metrics.funnel.event_counts.invite_opened_authenticated, 2);
  assert.equal(metrics.funnel.event_counts.invite_opened_total, 5);
  assert.equal(metrics.funnel.unique_users_by_event.authenticated_opened_invite, 1);
  // Onboarded users: cand1, cand2, candToBan, uWithdrawn, uZero, uOne, uDropped, 4 abUsers, uNotViewed = 12 ever accepted & first_profile_completed.
  assert.equal(metrics.funnel.unique_users_by_event.ever_accepted_consent, 12);
  assert.equal(metrics.funnel.unique_users_by_event.first_profile_completed, 12);
  // Viewed suggestions unique users: uZero, uDropped, 4 abUsers = 6.
  assert.equal(metrics.funnel.unique_users_by_event.viewed_suggestions, 6);
  // Sent at least one invite unique users: A[0], B[0], B[1] = 3.
  assert.equal(metrics.funnel.unique_users_by_event.sent_at_least_one_invite, 3);
  assert.equal(metrics.funnel.unique_users_by_event.ever_withdrawn_consent, 1);

  // Current consent snapshot separates declined vs withdrawn cleanly.
  assert.equal(metrics.funnel.current_consent_snapshot.initial_declined, 1);
  assert.equal(metrics.funnel.current_consent_snapshot.withdrawn, 1);
  assert.equal(metrics.funnel.current_consent_snapshot.accepted, 11);
  assert.equal(metrics.funnel.current_consent_snapshot.accepted_unbanned, 10);

  // Identified cohort rates & uncomputable anonymous open -> consent rate.
  assert.deepEqual(metrics.funnel.identified_cohort_rates.accepted_to_profile_completed, {
    numerator: 12,
    denominator: 12,
    rate: 1,
  });
  assert.deepEqual(metrics.funnel.identified_cohort_rates.profile_completed_to_suggestions_viewed, {
    numerator: 6,
    denominator: 12,
    rate: 0.5,
  });
  assert.deepEqual(metrics.funnel.identified_cohort_rates.suggestions_viewed_to_invite_sent, {
    numerator: 3,
    denominator: 6,
    rate: 0.5,
  });
  assert.equal(metrics.funnel.uncomputable_rates.open_to_consent.rate, null);
  assert(metrics.funnel.uncomputable_rates.open_to_consent.reason.length > 0);

  // --- Verify Match Sufficiency (Metric 2) ---
  // Active unbanned accepted completed profiles (10 total):
  // - 0 matches: cand1, cand2, uZero -> 3
  // - 1 match: uOne, uDropped (after candToBan banned!) -> 2
  // - 2+ matches: 4 abUsers + uNotViewed -> 5
  assert.equal(metrics.match_sufficiency.eligible_completed_profiles, 10);
  assert.equal(metrics.match_sufficiency.buckets.zero.count, 3);
  assert.equal(metrics.match_sufficiency.buckets.one.count, 2);
  assert.equal(metrics.match_sufficiency.buckets.two_or_more.count, 5);
  assert.equal(metrics.match_sufficiency.shortage_notes.insufficient_profiles_total, 5);
  assert.equal(metrics.match_sufficiency.shortage_notes.recorded_notes_count, 1);
  assert.equal(metrics.match_sufficiency.shortage_notes.unrecorded_count, 4);

  // --- Verify A/B Comparison (Metric 3) ---
  // uDropped (now 1 match) is excluded below two matches.
  assert.equal(metrics.ab_comparison.excluded_below_two_matches, 1);
  // Variant A: 3 assigned eligible (2 viewed + uNotViewed), 1 not yet viewed, denominator = 2, numerator = 1 (A[0] sent 2 invites -> 1 distinct sender), rate = 0.5.
  assert.deepEqual(metrics.ab_comparison.variants.A, {
    assigned_eligible_users: 3,
    assigned_not_yet_viewed: 1,
    viewed_suggestions_users: 2,
    sent_invite_users: 1,
    invite_rate: 0.5,
  });
  // Variant B: 2 assigned eligible, 0 not yet viewed, denominator = 2, numerator = 2, rate = 1.
  assert.deepEqual(metrics.ab_comparison.variants.B, {
    assigned_eligible_users: 2,
    assigned_not_yet_viewed: 0,
    viewed_suggestions_users: 2,
    sent_invite_users: 2,
    invite_rate: 1,
  });

  // --- Verify Feedback & Understanding Aggregation ---
  assert.deepEqual(metrics.ab_comparison.feedback_summary.invites, {
    total_records: 4,
    with_sender_reason_count: 2,
    without_sender_reason_count: 2,
    responded_count: 1,
    with_recipient_reason_count: 1,
  });
  assert.deepEqual(metrics.ab_comparison.feedback_summary.skips, {
    total_records: 1,
    with_reason_count: 1,
    without_reason_count: 0,
  });
  assert.deepEqual(metrics.ab_comparison.feedback_summary.explanation_understanding.overall, {
    very_clear: 1,
    somewhat_clear: 1,
    not_clear: 1,
    not_applicable: 1,
    not_answered: 1,
  });
  assert.deepEqual(metrics.ab_comparison.feedback_summary.explanation_understanding.by_variant.A, {
    very_clear: 1,
    somewhat_clear: 0,
    not_clear: 0,
    not_applicable: 1,
    not_answered: 1,
  });
  assert.deepEqual(metrics.ab_comparison.feedback_summary.explanation_understanding.by_variant.B, {
    very_clear: 0,
    somewhat_clear: 1,
    not_clear: 1,
    not_applicable: 0,
    not_answered: 0,
  });

  // --- Strict Privacy Check: ZERO PII, emails, IDs, codes, hashes, or free-text reasons in metrics JSON ---
  const metricsJson = JSON.stringify(metrics);
  for (const canary of [
    ...canaries,
    uZero.id,
    uZero.name,
    cand1.id,
    cand1.name,
    abUsers[0].id,
    abUsers[0].name,
  ]) {
    assert(!metricsJson.includes(canary), `Sensitive data leaked in /admin/pilot/metrics: ${canary}`);
  }
});

test("Pilot page routing: /pilot and /pilot/:code return HTML with Referrer-Policy no-referrer, assets, and Vercel config", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "roommate-pilot-page-test-"));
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
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const sampleCode = "SecretPilotCodeNotEchoed12345";
  for (const path of [
    "/pilot",
    "/pilot/",
    `/pilot/${sampleCode}`,
    `/pilot/${sampleCode}/`,
    `/Pilot/${sampleCode}`,
  ]) {
    const res = await fetch(baseUrl + path);
    assert.equal(res.status, 200, `Expected 200 for ${path}`);
    assert.equal(res.headers.get("referrer-policy"), "no-referrer", `Missing no-referrer on ${path}`);
    assert.equal(res.headers.get("cache-control"), "no-store", `Missing no-store on ${path}`);
    const html = await res.text();
    assert(html.includes("/static/pilot.css"));
    assert(html.includes("/static/app.js"));
    assert(!html.includes(sampleCode));
  }

  const cssRes = await fetch(baseUrl + "/static/pilot.css");
  assert.equal(cssRes.status, 200);
  const jsRes = await fetch(baseUrl + "/static/pilot-ui.js");
  assert.equal(jsRes.status, 200);

  // Verify vercel.json rewrites & Referrer-Policy / Cache-Control headers for /pilot and /pilot/:code.
  const vercelCfg = JSON.parse(await readFile("vercel.json", "utf8")) as {
    rewrites: { source: string; destination: string }[];
    headers: { source: string; headers: { key: string; value: string }[] }[];
  };
  assert(
    vercelCfg.rewrites.some((r) => r.source === "/pilot" && r.destination === "/index.html"),
    "Missing /pilot rewrite in vercel.json",
  );
  assert(
    vercelCfg.rewrites.some((r) => r.source === "/pilot/:code" && r.destination === "/index.html"),
    "Missing /pilot/:code rewrite in vercel.json",
  );
  for (const source of ["/pilot", "/pilot/(.*)"]) {
    const rule = vercelCfg.headers.find((h) => h.source === source);
    assert(rule, `Missing ${source} header rule in vercel.json`);
    assert(
      rule.headers.some((h) => h.key === "Referrer-Policy" && h.value === "no-referrer"),
      `Missing Referrer-Policy: no-referrer on ${source} in vercel.json`,
    );
    assert(
      rule.headers.some((h) => h.key === "Cache-Control" && h.value === "no-store"),
      `Missing Cache-Control: no-store on ${source} in vercel.json`,
    );
  }
});
