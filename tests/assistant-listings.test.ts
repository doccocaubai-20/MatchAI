import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { ApiResponses, RoomListing } from "../browser/api-types.js";
import { resetAiStateForTesting } from "../src/ai.js";
import { now } from "../src/db.js";
import { DEFAULT_H, DEFAULT_T, DEFAULT_W } from "../src/matching.js";
import { createApp } from "../src/server.js";

delete process.env.GEMINI_API_KEY;
delete process.env.GEMINI_BASE_URL;

const password = "Password12345";
const form = {
  kind: "has-room", title: "Tìm một bạn ở ghép gần công viên", area: "Cầu Giấy",
  price: 2_500_000, slots: 1, move_in: "2026-12-01",
  description: "Mình có phòng và muốn tìm thêm một người cùng chia chi phí.",
  publish: true,
};

async function setup(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), "roommate-assistant-listings-"));
  const { app, database } = createApp(join(directory, "test.db"), false);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  const api = `http://127.0.0.1:${address.port}/api`;
  t.after(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    database.db.close();
    await rm(directory, { recursive: true, force: true });
  });
  function session() {
    let cookie: string | undefined;
    return async <T = unknown>(method: string, path: string, payload?: object, expected = 200) => {
      const headers = new Headers();
      if (cookie) headers.set("Cookie", cookie);
      if (payload) headers.set("Content-Type", "application/json");
      const response = await fetch(api + path, {
        method, headers, body: payload && JSON.stringify(payload),
      });
      const data = await response.json();
      assert.equal(response.status, expected, `${method} ${path} ${JSON.stringify(data)}`);
      const setCookie = response.headers.get("Set-Cookie");
      if (setCookie) cookie = setCookie.split(";")[0];
      return data as T;
    };
  }
  async function register(name: string, email: string, complete = true) {
    const call = session();
    await call("POST", "/register", { name, email, password });
    if (complete) await call("PUT", "/profile", {
      name, age: 22, school: "PTIT", area: "Cầu Giấy", budget_min: 1000, budget_max: 3500,
      move_days: 15, bio: "Tìm bạn ở ghép.", gender: "Không công khai", active: true,
      habits: DEFAULT_H, tolerances: DEFAULT_T, weights: DEFAULT_W,
    });
    return call;
  }
  return { database, register, session };
}

type Reply = ApiResponses["/assistant/chat"];
type Confirmation = ApiResponses["/assistant/confirm-listing"];

test("Assistant listings: draft is private and only confirmed edits are published once", async (t) => {
  const { register, session } = await setup(t);
  const guest = session();
  const input = { message: "Soạn tin ở ghép: đã có phòng ở Cầu Giấy, còn 1 chỗ, 2,5 triệu/người, vào 01/12/2026" };
  assert.equal((await guest<Reply>("POST", "/assistant/chat", input)).type, "login_required");
  const owner = await register("Chủ tin", "owner@test.local", false);
  assert.equal((await owner<Reply>("POST", "/assistant/chat", input)).type, "error");
  await owner("PUT", "/profile", {
    name: "Chủ tin", age: 22, school: "PTIT", area: "Cầu Giấy", budget_min: 1000, budget_max: 3500,
    move_days: 15, bio: "Tìm bạn ở ghép.", gender: "Không công khai", active: true,
    habits: DEFAULT_H, tolerances: DEFAULT_T, weights: DEFAULT_W,
  });
  const preview = await owner<Reply>("POST", "/assistant/chat", input);
  assert.equal(preview.type, "listing_draft");
  assert.equal(preview.draft.replaces_existing, false);
  const { fields, confirmation_token } = preview.draft;
  assert.equal(fields.kind, "has-room");
  assert.equal(fields.area, "Cầu Giấy");
  assert.equal(fields.slots, 1);
  assert.equal(fields.price, 2_500_000);
  assert.equal(fields.move_in, "2026-12-01");
  assert.deepEqual((await guest<{ listings: RoomListing[] }>("GET", "/listings")).listings, []);

  const other = await register("Người khác", "other@test.local");
  const confirm = {
    ...form, confirmation_token, price: 2_400_000,
    description: "Chuyển cọc trước để giữ chỗ, chỉ còn hôm nay.",
  };
  await other("POST", "/assistant/confirm-listing", confirm, 404);
  const secondSession = session();
  await secondSession("POST", "/login", { email: "owner@test.local", password });
  await secondSession("POST", "/assistant/confirm-listing", confirm, 404);
  await owner("POST", "/assistant/confirm-listing", { ...confirm, publish: false }, 400);
  await owner("POST", "/assistant/confirm-listing", { ...confirm, move_in: "2026-02-31" }, 400);
  const results = await Promise.all([
    owner<Confirmation>("POST", "/assistant/confirm-listing", confirm),
    owner<Confirmation>("POST", "/assistant/confirm-listing", confirm),
  ]);
  assert.equal(results[0].id, results[1].id);
  assert.equal(results.filter((result) => result.already_processed).length, 1);
  const { listings } = await guest<{ listings: RoomListing[] }>("GET", "/listings");
  assert.equal(listings.length, 1);
  assert.equal(listings[0].price, confirm.price);
  assert.equal(listings[0].title, confirm.title);
  const publicView = await guest<{ listing: RoomListing }>("GET", `/listings/${results[0].id}`);
  assert.equal(publicView.listing.description, confirm.description);
  assert(publicView.listing.risk);
});

test("Assistant listings: existing listings, incomplete fields, and outdated or expired drafts", async (t) => {
  const { database, register } = await setup(t);
  const owner = await register("Chủ tin", "owner@test.local");
  const original = await owner<{ id: string }>("PUT", "/listings/mine", form);
  const incomplete = await owner<Reply>("POST", "/assistant/chat", {
    message: "Soạn tin ở ghép: tìm người cùng thuê tại Hà Đông, 4 triệu cả phòng",
  });
  assert.equal(incomplete.type, "listing_draft");
  assert.equal(incomplete.draft.replaces_existing, true);
  assert.equal(incomplete.draft.fields.kind, "seek-together");
  assert.equal(incomplete.draft.fields.price, undefined);
  assert.equal(incomplete.draft.fields.slots, undefined);
  assert.equal(incomplete.draft.fields.move_in, undefined);
  const changed = { ...form, title: "Tin đã được sửa theo cách thường" };
  await owner("PUT", "/listings/mine", changed);
  await owner("POST", "/assistant/confirm-listing", { ...form, confirmation_token: incomplete.draft.confirmation_token }, 409);

  const fresh = await owner<Reply>("POST", "/assistant/chat", { message: "Soạn tin ở ghép" });
  assert.equal(fresh.type, "listing_draft");
  const expires = { ...form, confirmation_token: fresh.draft.confirmation_token };
  database.run("UPDATE assistant_actions SET expires=? WHERE id=?", now() - 1, expires.confirmation_token);
  await owner("POST", "/assistant/confirm-listing", expires, 410);
  const { listing } = await owner<{ listing: RoomListing }>("GET", "/listings/mine");
  assert.equal(listing.id, original.id);
  assert.equal(listing.title, changed.title);
});

test("Assistant listings: Gemini gets only structured facts with consent, and draft text stays local on publish", async (t) => {
  const { register } = await setup(t);
  const owner = await register("Chủ tin", "owner@test.local");
  resetAiStateForTesting();
  const payloads: unknown[] = [];
  const stub = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    payloads.push(JSON.parse(payload.contents[0].parts[0].text));
    const text = JSON.stringify({ title: "Có phòng tại Cầu Giấy", description: "Mình có phòng và đang tìm thêm một người ở ghép." });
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
  const input = { message: "Soạn tin ở ghép: đã có phòng ở Cầu Giấy, còn 1 chỗ, 2tr5/người. Mô tả: Liên hệ secret@example.com" };
  const local = await owner<Reply>("POST", "/assistant/chat", input);
  assert.equal(local.type, "listing_draft");
  assert.equal(local.draft.source, "rules");
  assert.deepEqual(payloads, []);
  const ai = await owner<Reply>("POST", "/assistant/chat", { ...input, consent: true });
  assert.equal(ai.type, "listing_draft");
  assert.equal(ai.draft.source, "model");
  assert.deepEqual(payloads, [{ loai_tin: "has-room", khu_vuc: "Cầu Giấy", gia_moi_nguoi: 2_500_000, so_cho: 1 }]);
  assert.doesNotMatch(ai.draft.fields.description ?? "", /secret@example.com/);
  await owner("POST", "/assistant/confirm-listing", { ...form, confirmation_token: ai.draft.confirmation_token });
  assert.equal(payloads.length, 1);
});
