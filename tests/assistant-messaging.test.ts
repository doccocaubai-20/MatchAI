import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { ApiResponses } from "../browser/api-types.js";
import { resetAiStateForTesting } from "../src/ai.js";
import { now, uid } from "../src/db.js";
import { createApp } from "../src/server.js";

delete process.env.GEMINI_API_KEY;
delete process.env.GEMINI_BASE_URL;

const password = "Password12345";

async function setup(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), "roommate-assistant-messaging-"));
  const { app, database } = createApp(join(directory, "test.db"), false);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  const url = `http://127.0.0.1:${address.port}/api`;
  t.after(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    database.db.close();
    await rm(directory, { recursive: true, force: true });
  });

  function session() {
    let cookie: string | undefined;
    return async <T = unknown>(method: string, path: string, body?: object, expected = 200) => {
      const headers = new Headers();
      if (cookie) headers.set("Cookie", cookie);
      if (body) headers.set("Content-Type", "application/json");
      const response = await fetch(url + path, { method, headers, body: body && JSON.stringify(body) });
      const data = await response.json();
      assert.equal(response.status, expected, `${method} ${path} ${JSON.stringify(data)}`);
      const setCookie = response.headers.get("Set-Cookie");
      if (setCookie) cookie = setCookie.split(";")[0];
      return data as T;
    };
  }

  async function register(name: string, email: string) {
    const call = session();
    await call("POST", "/register", { name, email, password });
    const me = await call<ApiResponses["/me"]>("GET", "/me");
    return { id: me.user.id, call };
  }

  function connect(from: string, to: string, status = "accepted") {
    const id = uid();
    database.run("INSERT INTO invites VALUES(?,?,?,?,?,?)", id, from, to, status, now(), now());
    return id;
  }
  return { database, session, register, connect };
}

type AssistantReply = ApiResponses["/assistant/chat"];
type Confirmation = ApiResponses["/assistant/confirm-message"];
type Chat = ApiResponses["/messages"];

test("Assistant messaging: guest, pending, unrelated and duplicate-name connections", async (t) => {
  const { session, register, connect } = await setup(t);
  const guest = await session()<AssistantReply>("POST", "/assistant/chat", { message: "Soạn tin nhắn" });
  assert.equal(guest.type, "login_required");

  const sender = await register("Người gửi", "sender@test.local");
  const first = await register("Minh Anh", "minh-1@test.local");
  const second = await register("Minh Anh", "minh-2@test.local");
  const pending = await register("Chờ chấp nhận", "pending@test.local");
  const firstId = connect(sender.id, first.id);
  const secondId = connect(second.id, sender.id);
  const pendingId = connect(sender.id, pending.id, "pending");
  const unrelatedId = connect(first.id, pending.id);

  const picker = await sender.call<AssistantReply>("POST", "/assistant/chat", {
    message: "Soạn tin nhắn cho Minh Anh hỏi khi nào rảnh đi xem phòng",
  });
  assert.equal(picker.type, "message_recipients");
  assert.deepEqual(picker.recipients.map(({ invite_id }) => invite_id).sort(), [firstId, secondId].sort());
  for (const inviteId of [pendingId, unrelatedId]) {
    const rejected: AssistantReply = await sender.call<AssistantReply>("POST", "/assistant/chat", {
      message: picker.prompt, message_invite_id: inviteId,
    });
    assert.equal(rejected.type, "message_recipients");
  }

  const chosen = await sender.call<AssistantReply>("POST", "/assistant/chat", {
    message: picker.prompt, message_invite_id: secondId,
  });
  assert.equal(chosen.type, "message_draft");
  assert.equal(chosen.draft.invite_id, secondId);
  assert.equal(chosen.draft.source, "rules");
  assert.match(chosen.draft.body, /xem phòng/);
});

test("Assistant messaging: edited draft sends once, only from the original session", async (t) => {
  const { session, register, connect } = await setup(t);
  const sender = await register("Người gửi", "sender@test.local");
  const recipient = await register("Minh Anh", "minh@test.local");
  const inviteId = connect(sender.id, recipient.id);
  const draft = await sender.call<AssistantReply>("POST", "/assistant/chat", {
    message: "Soạn tin nhắn cho Minh Anh về ngân sách",
  });
  assert.equal(draft.type, "message_draft");
  assert.equal(draft.draft.recipient_name, "Minh Anh");
  const path = `/invites/${inviteId}/messages`;
  const before = await recipient.call<Chat>("GET", path);
  assert.equal(before.messages.length, 0);
  const input = {
    confirmation_token: draft.draft.confirmation_token,
    body: "Bạn có tiện trao đổi về tiền điện nước tối mai không?",
  };
  await recipient.call("POST", "/assistant/confirm-message", input, 404);
  const anotherSession = session();
  await anotherSession("POST", "/login", { email: "sender@test.local", password });
  await anotherSession("POST", "/assistant/confirm-message", input, 404);
  await sender.call("POST", "/assistant/confirm-message", { ...input, body: " " }, 400);

  const results = await Promise.all([
    sender.call<Confirmation>("POST", "/assistant/confirm-message", input),
    sender.call<Confirmation>("POST", "/assistant/confirm-message", input),
  ]);
  assert.equal(results[0].message_id, results[1].message_id);
  assert.equal(results.filter((response) => response.already_processed).length, 1);
  const received = await recipient.call<Chat>("GET", path);
  assert.deepEqual(received.messages.map(({ id, body }) => ({ id, body })), [
    { id: results[0].message_id, body: input.body },
  ]);
});

test("Assistant messaging: confirmation rechecks blocked connections and draft expiry", async (t) => {
  const { database, register, connect } = await setup(t);
  const sender = await register("Người gửi", "sender@test.local");
  const recipient = await register("Minh Anh", "minh@test.local");
  const inviteId = connect(sender.id, recipient.id);
  const draft = await sender.call<AssistantReply>("POST", "/assistant/chat", {
    message: "Soạn tin nhắn cho Minh Anh",
  });
  assert.equal(draft.type, "message_draft");
  await recipient.call("POST", "/blocks", { user_id: sender.id });
  const input = { confirmation_token: draft.draft.confirmation_token, body: draft.draft.body };
  await sender.call("POST", "/assistant/confirm-message", input, 403);
  database.run("UPDATE assistant_actions SET expires=? WHERE id=?", now() - 1, input.confirmation_token);
  await sender.call("POST", "/assistant/confirm-message", input, 410);
  assert.equal(database.get("SELECT id FROM messages WHERE invite_id=?", inviteId), undefined);
});

test("Assistant messaging: Gemini receives only the selected topic with consent", async (t) => {
  const { register, connect } = await setup(t);
  const sender = await register("Người gửi", "sender@test.local");
  const recipient = await register("Minh Anh", "minh@test.local");
  const inviteId = connect(sender.id, recipient.id);
  resetAiStateForTesting();
  const payloads: unknown[] = [];
  let invalid = false;
  const stub = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    payloads.push(JSON.parse(payload.contents[0].parts[0].text));
    const text = JSON.stringify({ body: invalid ? " " : "Chào bạn, khi nào bạn tiện đi xem phòng?" });
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }] }));
  }).listen(0, "127.0.0.1");
  await once(stub, "listening");
  const address = stub.address();
  assert(address && typeof address === "object");
  process.env.GEMINI_API_KEY = "test-only";
  process.env.GEMINI_BASE_URL = `http://127.0.0.1:${address.port}`;
  t.after(async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_BASE_URL;
    resetAiStateForTesting();
    await new Promise<void>((resolve, reject) => stub.close((error) => error ? reject(error) : resolve()));
  });

  const input = {
    message: "Soạn tin nhắn cho Minh Anh về lịch xem phòng, email riêng secret@example.com",
    message_invite_id: inviteId,
  };
  const noConsent = await sender.call<AssistantReply>("POST", "/assistant/chat", input);
  assert.equal(noConsent.type, "message_draft");
  assert.equal(noConsent.draft.source, "rules");
  assert.deepEqual(payloads, []);
  const consented = await sender.call<AssistantReply>("POST", "/assistant/chat", { ...input, consent: true });
  assert.equal(consented.type, "message_draft");
  assert.equal(consented.draft.source, "model");
  assert.deepEqual(payloads, [{ chu_de: "lịch xem phòng" }]);
  invalid = true;
  const fallback = await sender.call<AssistantReply>("POST", "/assistant/chat", { ...input, consent: true });
  assert.equal(fallback.type, "message_draft");
  assert.equal(fallback.draft.source, "rules");
});
