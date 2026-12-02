import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { DEFAULT_H, DEFAULT_T, DEFAULT_W } from "../src/matching.js";
import { createApp } from "../src/server.js";

const password = "Password12345";

async function setup(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "roommate-events-test-"));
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

async function saveProfile(
  call: Session,
  name: string,
  extra: object = {},
) {
  await call("PUT", "/profile", {
    name,
    age: 21,
    school: "Học viện Công nghệ Bưu chính Viễn thông",
    area: "Hà Đông",
    budget_min: 1500,
    budget_max: 2500,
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
    bio: "Tìm bạn ở ghép lịch sự",
    ...extra,
  });
}

test("funnel events tracking: registration, profile complete, invite, chat, meeting, household", async (t) => {
  const { database, session } = await setup(t);
  const a = session();
  const b = session();

  // 1. Đăng ký 2 tài khoản
  const aMe = await register(a, "Alice Event");
  const bMe = await register(b, "Bob Event");

  const signupEvents = await database.all<{ user_id: string; name: string }>(
    "SELECT user_id, name FROM events WHERE name='signup' ORDER BY created ASC",
  );
  assert.equal(signupEvents.length, 2);
  assert.equal(signupEvents[0].user_id, aMe.user.id);
  assert.equal(signupEvents[1].user_id, bMe.user.id);

  // 2. Hoàn tất hồ sơ lần đầu cho cả 2
  await saveProfile(a, "Alice Event");
  await saveProfile(b, "Bob Event");

  let profileEvents = await database.all<{ user_id: string; area: string }>(
    "SELECT user_id, area FROM events WHERE name='profile_complete' ORDER BY created ASC",
  );
  assert.equal(profileEvents.length, 2);
  assert.equal(profileEvents[0].user_id, aMe.user.id);
  assert.equal(profileEvents[0].area, "Hà Đông");
  assert.equal(profileEvents[1].user_id, bMe.user.id);

  // Lưu hồ sơ lần 2: KHÔNG được ghi lại event profile_complete
  await saveProfile(a, "Alice Event", { bio: "Cập nhật bio lần 2" });
  const profileEventsAfter = await database.all<{ user_id: string }>(
    "SELECT user_id FROM events WHERE name='profile_complete'",
  );
  assert.equal(profileEventsAfter.length, 2);

  // 3. Alice gửi lời mời cho Bob
  const invite = await a<WithId>("POST", "/invites", { to_id: bMe.user.id });
  const inviteSentEvents = await database.all<{ user_id: string; ref_id: string; area: string }>(
    "SELECT user_id, ref_id, area FROM events WHERE name='invite_sent'",
  );
  assert.equal(inviteSentEvents.length, 1);
  assert.equal(inviteSentEvents[0].user_id, aMe.user.id);
  assert.equal(inviteSentEvents[0].ref_id, invite.id);
  assert.equal(inviteSentEvents[0].area, "Hà Đông");

  // 4. Bob chấp nhận lời mời
  await b("POST", `/invites/${invite.id}/respond`, { status: "accepted" });
  const inviteAcceptedEvents = await database.all<{ user_id: string; ref_id: string }>(
    "SELECT user_id, ref_id FROM events WHERE name='invite_accepted'",
  );
  assert.equal(inviteAcceptedEvents.length, 1);
  assert.equal(inviteAcceptedEvents[0].user_id, bMe.user.id);
  assert.equal(inviteAcceptedEvents[0].ref_id, invite.id);

  // 5. Mỗi người nhắn 2 tin
  // Alice gửi tin 1
  await a("POST", `/invites/${invite.id}/messages`, { body: "Chào bạn lần 1!" });
  // Alice gửi tin 2 (cần đợi 1s vì giới hạn tốc độ 1 tin/giây)
  await new Promise((r) => setTimeout(r, 1100));
  await a("POST", `/invites/${invite.id}/messages`, { body: "Chào bạn lần 2!" });

  // Bob gửi tin 1
  await b("POST", `/invites/${invite.id}/messages`, { body: "Bob chào lại lần 1!" });
  // Bob gửi tin 2
  await new Promise((r) => setTimeout(r, 1100));
  await b("POST", `/invites/${invite.id}/messages`, { body: "Bob chào lại lần 2!" });

  // Kiểm tra: chat_first_message chỉ ghi 1 lần cho mỗi người trong cuộc kết nối này (tổng cộng 2)
  const chatFirstEvents = await database.all<{ user_id: string; ref_id: string }>(
    "SELECT user_id, ref_id FROM events WHERE name='chat_first_message' ORDER BY created ASC",
  );
  assert.equal(chatFirstEvents.length, 2);
  assert.equal(chatFirstEvents[0].user_id, aMe.user.id);
  assert.equal(chatFirstEvents[0].ref_id, invite.id);
  assert.equal(chatFirstEvents[1].user_id, bMe.user.id);
  assert.equal(chatFirstEvents[1].ref_id, invite.id);

  // 6. Tạo lịch hẹn và xác nhận lịch hẹn (meeting_confirmed)
  const future = Math.floor(Date.now() / 1000) + 3600;
  const meeting = await a<WithId>(`POST`, `/invites/${invite.id}/meetings`, {
    starts_at: future,
    location: "Trà sữa Mỗ Lao",
    note: "Gặp xem mặt nhé",
  });
  await b("POST", `/invites/${invite.id}/meetings/${meeting.id}`, { status: "confirmed" });

  const meetingEvents = await database.all<{ user_id: string; ref_id: string }>(
    "SELECT user_id, ref_id FROM events WHERE name='meeting_confirmed'",
  );
  assert.equal(meetingEvents.length, 1);
  assert.equal(meetingEvents[0].user_id, bMe.user.id);
  assert.equal(meetingEvents[0].ref_id, meeting.id);

  // 7. Tạo Góc sống chung (household_created)
  const house = await a<WithId>("POST", "/households", { invite_id: invite.id });
  const householdEvents = await database.all<{ user_id: string; ref_id: string }>(
    "SELECT user_id, ref_id FROM events WHERE name='household_created'",
  );
  assert.equal(householdEvents.length, 1);
  assert.equal(householdEvents[0].user_id, aMe.user.id);
  assert.equal(householdEvents[0].ref_id, house.id);

  // 8. Xóa tài khoản -> events của người đó bị xóa sạch (ON DELETE CASCADE)
  await a("DELETE", "/account", { password });
  const aliceEvents = await database.all(
    "SELECT * FROM events WHERE user_id=?",
    aMe.user.id,
  );
  assert.equal(aliceEvents.length, 0);

  // Các events của Bob vẫn còn nguyên
  const bobEvents = await database.all(
    "SELECT * FROM events WHERE user_id=?",
    bMe.user.id,
  );
  assert(bobEvents.length > 0);
});

test("funnel events: invite declined event", async (t) => {
  const { database, session } = await setup(t);
  const c = session();
  const d = session();

  const cMe = await register(c, "Charlie Decline");
  const dMe = await register(d, "David Decline");
  await saveProfile(c, "Charlie Decline");
  await saveProfile(d, "David Decline");

  const invite = await c<WithId>("POST", "/invites", { to_id: dMe.user.id });
  await d("POST", `/invites/${invite.id}/respond`, { status: "declined" });

  const declinedEvents = await database.all<{ user_id: string; ref_id: string }>(
    "SELECT user_id, ref_id FROM events WHERE name='invite_declined'",
  );
  assert.equal(declinedEvents.length, 1);
  assert.equal(declinedEvents[0].user_id, dMe.user.id);
  assert.equal(declinedEvents[0].ref_id, invite.id);
});

test("ai_used:<task> event is tracked when suggest returns model source", async (t) => {
  const { database, session } = await setup(t);
  const a = session();
  const me = await register(a, "AI Alice");
  await saveProfile(a, "AI Alice");

  const originalKey = process.env.GEMINI_API_KEY;
  const originalFetch = globalThis.fetch;
  t.after(() => {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
    globalThis.fetch = originalFetch;
  });

  // Mock Gemini fetch
  process.env.GEMINI_API_KEY = "mock-key";
  globalThis.fetch = async (input, init) => {
    if (String(input).includes("generateContent")) {
      return Response.json({
        candidates: [
          { finishReason: "STOP", content: { parts: [{ text: "Gợi ý AI mẫu" }] } },
        ],
      });
    }
    return originalFetch(input, init);
  };

  await a("POST", "/ai/bio", {
    consent: true,
    habits: DEFAULT_H,
    budget_min: 1500,
    budget_max: 2500,
    move_days: 10,
  });

  const aiEvents = await database.all<{ user_id: string; name: string; area: string }>(
    "SELECT user_id, name, area FROM events WHERE name='ai_used:bio'",
  );
  assert.equal(aiEvents.length, 1);
  assert.equal(aiEvents[0].user_id, me.user.id);
  assert.equal(aiEvents[0].area, "Hà Đông");
});
