import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { test, type TestContext } from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";
import { createApp } from "../src/server.js";
import { resetAiStateForTesting } from "../src/ai.js";
import { DEFAULT_H, DEFAULT_T, DEFAULT_W } from "../src/matching.js";

const password = "Password12345";

async function sampleJpegBuffer(): Promise<Buffer> {
  return sharp({
    create: { width: 120, height: 90, channels: 3, background: { r: 220, g: 210, b: 195 } },
  })
    .jpeg({ quality: 80 })
    .toBuffer();
}

async function setupServer(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "roommate-nextgen-test-"));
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
    async function call<T = any>(
      method: string,
      path: string,
      payload?: object,
      expectedStatus = 200,
    ): Promise<T> {
      const headers = new Headers();
      if (cookie) headers.set("Cookie", cookie);
      if (payload !== undefined) headers.set("Content-Type", "application/json");
      const response = await fetch(url + "/api" + path, {
        method,
        headers,
        body: payload !== undefined ? JSON.stringify(payload) : undefined,
      });
      const setCookie = response.headers.get("set-cookie");
      if (setCookie) cookie = setCookie.split(";")[0];
      const textBody = await response.text();
      let parsed: any;
      try {
        parsed = JSON.parse(textBody);
      } catch {
        parsed = textBody;
      }
      assert.equal(
        response.status,
        expectedStatus,
        `${method} ${path}: expected ${expectedStatus}, got ${response.status} (${textBody})`,
      );
      return parsed as T;
    }

    async function raw(
      method: string,
      path: string,
      buf: Buffer,
      contentType: string,
      expectedStatus = 200,
      extraHeaders: Record<string, string> = {},
    ) {
      const headers = new Headers(extraHeaders);
      if (cookie) headers.set("Cookie", cookie);
      headers.set("Content-Type", contentType);
      const response = await fetch(url + "/api" + path, {
        method,
        headers,
        body: new Uint8Array(buf),
      });
      const setCookie = response.headers.get("set-cookie");
      if (setCookie) cookie = setCookie.split(";")[0];
      const textBody = await response.text();
      assert.equal(
        response.status,
        expectedStatus,
        `${method} ${path}: expected ${expectedStatus}, got ${response.status} (${textBody})`,
      );
      try {
        return JSON.parse(textBody);
      } catch {
        return textBody;
      }
    }

    return { call, raw, url };
  }

  return { session, url };
}

async function registerUser(
  s: ReturnType<Awaited<ReturnType<typeof setupServer>>["session"]>,
  email: string,
  name: string,
  overrides: Record<string, unknown> = {},
) {
  await s.call("POST", "/register", { email, password, name });
  await s.call("PUT", "/profile", {
    name,
    gender: "Nữ",
    preferred_gender: "Không quan trọng",
    age: 21,
    area: "Hà Đông",
    budget_min: 1800,
    budget_max: 2500,
    move_days: 10,
    pets: false,
    smoking: false,
    no_pets: false,
    no_smoking: false,
    bio: "Sinh viên năm 3 ở Hà Đông, sống gọn gàng và tôn trọng giờ nghỉ.",
    habits: { ...DEFAULT_H },
    weights: { ...DEFAULT_W },
    tolerances: { ...DEFAULT_T },
    ...overrides,
  });
}

test("Upload ảnh thật (sharp) cho Tin phòng & Pass đồ, kiểm soát quyền và giới hạn 3 ảnh", async (t) => {
  const { session, url } = await setupServer(t);
  const owner = session();
  const stranger = session();
  await registerUser(owner, "photo-owner@test.vn", "Chủ Tin Ảnh");
  await registerUser(stranger, "photo-stranger@test.vn", "Người Lạ");

  const passRes = await owner.call<{ id: string }>("POST", "/pass-items", {
    title: "Bàn học gỗ kèm đèn",
    category: "study",
    condition: "good",
    price: 350_000,
    area: "Hà Đông",
    description: "Bàn học gỗ thông còn đẹp, chắc chắn, qua lấy tại Mỗ Lao.",
  });

  const jpeg = await sampleJpegBuffer();
  // Stranger cannot upload to owner's pass item
  await stranger.raw("POST", `/media/pass/${passRes.id}`, jpeg, "image/jpeg", 403);

  // Owner uploads 3 photos cleanly; 4th rejected
  const uploaded: Array<{ id: string; url: string }> = [];
  for (let i = 0; i < 3; i++) {
    const r = await owner.raw("POST", `/media/pass/${passRes.id}`, jpeg, "image/jpeg", 201);
    assert.ok(r.id && r.url.startsWith("/api/media/"));
    uploaded.push(r);
  }
  await owner.raw("POST", `/media/pass/${passRes.id}`, jpeg, "image/jpeg", 400);

  // Public GET /api/pass-items/:id includes hydrated photos[] and serves real JPEG
  const detail = await stranger.call("GET", `/pass-items/${passRes.id}`);
  assert.equal(detail.item.photos?.length, 3);

  const imgRes = await fetch(url + uploaded[0].url);
  assert.equal(imgRes.status, 200);
  assert.equal(imgRes.headers.get("content-type"), "image/jpeg");
  const imgBytes = Buffer.from(await imgRes.arrayBuffer());
  assert.ok(imgBytes.length > 100);

  // Stranger cannot delete; owner deletes successfully
  await stranger.call("DELETE", `/media/${uploaded[0].id}`, undefined, 403);
  await owner.call("DELETE", `/media/${uploaded[0].id}`);
  const afterDel = await stranger.call("GET", `/pass-items/${passRes.id}`);
  assert.equal(afterDel.item.photos?.length, 2);
});

test("AI Vision tự điền từ ảnh (fallback & Gemini stub) và Soi hợp đồng thuê trọ phát hiện rủi ro", async (t) => {
  const { session } = await setupServer(t);
  const user = session();
  await registerUser(user, "vision-user@test.vn", "Người Dùng Vision");
  const jpeg = await sampleJpegBuffer();

  // 1. Vision fill rule fallback (no Gemini key)
  const savedKey = process.env.GEMINI_API_KEY;
  const savedBase = process.env.GEMINI_BASE_URL;
  delete process.env.GEMINI_API_KEY;
  resetAiStateForTesting();

  try {
    const passDraft = await user.raw("POST", "/ai/vision-fill/pass", jpeg, "image/jpeg", 200);
    assert.equal(passDraft.source, "rules");
    assert.ok(passDraft.title.length >= 4);

    const listingDraft = await user.raw("POST", "/ai/vision-fill/listing", jpeg, "image/jpeg", 200);
    assert.equal(listingDraft.source, "rules");
    assert.ok(listingDraft.description.length >= 15);

    // 2. Contract scan rule engine catches high electric price, deposit loss, 60-day notice & scrubs PII
    const scan = await user.call("POST", "/ai/contract-scan", {
      text: "Phòng 3tr5/tháng, cọc 2 tháng, điện 4.500đ/số, báo trước 60 ngày, nghỉ sớm mất toàn bộ cọc. Liên hệ 0912345678 hoặc chu@nha.vn.",
    });
    assert.equal(scan.source, "rules");
    assert.equal(scan.overall_level, "warning");
    assert.ok(scan.flags.some((f: any) => f.level === "high" && /điện/i.test(f.title)));
    assert.ok(scan.flags.some((f: any) => f.level === "high" && /cọc/i.test(f.title)));
    assert.ok(scan.removed_pii.includes("số điện thoại"));
    assert.ok(scan.removed_pii.includes("email"));

    // 3. Verify multimodal inlineData image part sent to Gemini stub
    let seenInlineImage = false;
    const stub = http.createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const parsed = JSON.parse(body);
        const parts = parsed.contents?.[0]?.parts ?? [];
        if (parts.some((p: any) => p.inlineData?.mimeType === "image/jpeg" && p.inlineData?.data)) {
          seenInlineImage = true;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            candidates: [
              {
                finishReason: "STOP",
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        title: "Tủ lạnh mini 90L màu bạc",
                        category: "appliance",
                        condition: "good",
                        suggested_min: 1400000,
                        suggested_max: 1800000,
                        description: "Tủ lạnh mini còn khá mới, phù hợp phòng trọ 1–2 người tại Hà Đông.",
                        tip: "Ghi rõ thời gian bảo hành nếu còn.",
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        );
      });
    });
    stub.listen(0, "127.0.0.1");
    await once(stub, "listening");
    t.after(() => stub.close());
    const addr = stub.address();
    assert(addr && typeof addr === "object");

    process.env.GEMINI_API_KEY = "test-stub-key";
    process.env.GEMINI_BASE_URL = `http://127.0.0.1:${addr.port}`;
    resetAiStateForTesting();

    const aiDraft = await user.raw("POST", "/ai/vision-fill/pass", jpeg, "image/jpeg", 200);
    assert.equal(seenInlineImage, true, "Phải gửi inlineData JPEG tới Gemini API");
    assert.equal(aiDraft.source, "model");
    assert.equal(aiDraft.category, "appliance");
    assert.equal(aiDraft.title, "Tủ lạnh mini 90L màu bạc");
  } finally {
    if (savedKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedKey;
    if (savedBase === undefined) delete process.env.GEMINI_BASE_URL;
    else process.env.GEMINI_BASE_URL = savedBase;
    resetAiStateForTesting();
  }
});

test("Smart Search tiếng Việt và Discover What-If nới điều kiện 1 chạm hoạt động chính xác", async (t) => {
  const { session } = await setupServer(t);
  const me = session();
  const peerCauGiay = session();
  const peerHigherBudget = session();

  await registerUser(me, "me-whatif@test.vn", "Người Tìm", {
    area: "Hà Đông",
    budget_min: 1500,
    budget_max: 1900,
  });
  await registerUser(peerCauGiay, "peer-cg@test.vn", "Bạn Cầu Giấy", {
    area: "Cầu Giấy",
    budget_min: 1600,
    budget_max: 2200,
  });
  await registerUser(peerHigherBudget, "peer-hi@test.vn", "Bạn Ngân Sách Nhỉnh Hơn", {
    area: "Hà Đông",
    budget_min: 2100,
    budget_max: 2600,
  });

  // Smart search across all 3 scopes
  const listingQ = await me.call("POST", "/ai/smart-search", {
    scope: "listings",
    query: "sang nhượng Mỗ Lao dưới 2tr5",
  });
  assert.equal(listingQ.filters.listing_type, "sublease");
  assert.equal(listingQ.filters.area, "Hà Đông");
  assert.equal(listingQ.filters.max_price, 2_500_000);

  const passQ = await me.call("POST", "/ai/smart-search", {
    scope: "pass",
    query: "tủ lạnh mini tặng miễn phí Hà Đông",
  });
  assert.equal(passQ.filters.category, "appliance");
  assert.equal(passQ.filters.free_only, true);

  // Discover returns what_if suggestions unlocking budget +300k and Cầu Giấy area
  const disc = await me.call("GET", "/discover");
  assert.equal(disc.total, 0);
  assert.ok(Array.isArray(disc.what_if) && disc.what_if.length >= 2);
  assert.ok(
    disc.what_if.some((w: any) => w.id === "budget_plus_300" && w.added_count >= 1),
    "Phải gợi ý nới ngân sách +300k mở thêm bạn Hà Đông",
  );
  assert.ok(
    disc.what_if.some((w: any) => w.action?.area === "Cầu Giấy" && w.added_count >= 1),
    "Phải gợi ý xem thêm khu vực Cầu Giấy",
  );
});

test("Link mời bạn cùng phòng trực tiếp & Check-in 7/30 ẩn danh + AI hòa giải + lưu thỏa thuận", async (t) => {
  const { session } = await setupServer(t);
  const a = session();
  const b = session();
  const c = session();
  await registerUser(a, "room-a@test.vn", "An Phòng 302");
  await registerUser(b, "room-b@test.vn", "Bình Phòng 302");
  await registerUser(c, "room-c@test.vn", "Người Ngoài");

  // 1. Direct invite link creates instant household without prior matching
  const inv = await a.call<{ code: string; url: string }>("POST", "/households/direct-invite", {
    room_name: "Phòng 302 Mỗ Lao",
  });
  assert.ok(inv.code.length >= 8 && inv.url.includes(inv.code));

  // Self-join rejected
  await a.call("POST", `/households/join/${inv.code}`, {}, 400);

  // Roommate B joins cleanly; third user C rejected (already used)
  const joined = await b.call<{ ok: true; id: string }>("POST", `/households/join/${inv.code}`, {});
  assert.equal(joined.ok, true);
  await c.call("POST", `/households/join/${inv.code}`, {}, 409);

  // 2. Open Check-in day7
  const ck = await a.call<{ ok: true; id: string }>("POST", `/households/${joined.id}/checkins`, {
    kind: "day7",
    trigger_note: "Tuần đầu dọn vào",
  });

  // Roommate A answers privately -> Roommate B does NOT see A's note or summary while open
  const ansA = await a.call("POST", `/households/${joined.id}/checkins/${ck.id}/answer`, {
    mood: 3,
    issues: ["ac_electric", "sleep_noise"],
    note: "Mình hơi nhạy cảm ánh đèn sau 23h và lo tiền điện điều hòa.",
  });
  assert.equal(ansA.resolved, false);

  const bViewOpen = await b.call("GET", `/households/${joined.id}/checkins`);
  assert.equal(bViewOpen.checkins[0].status, "open");
  assert.equal(bViewOpen.checkins[0].other_answered, true);
  assert.equal(bViewOpen.checkins[0].summary, null);
  assert.equal(bViewOpen.checkins[0].my_answer, null);

  // Roommate B answers -> automatically resolves with neutral summary & concrete proposals
  const ansB = await b.call("POST", `/households/${joined.id}/checkins/${ck.id}/answer`, {
    mood: 4,
    issues: ["ac_electric"],
    note: "Mình hay bật 26 độ nhưng sẵn sàng hẹn giờ tắt gần sáng.",
  });
  assert.equal(ansB.resolved, true);
  assert.ok(typeof ansB.summary === "string" && ansB.summary.length > 20);
  assert.ok(Array.isArray(ansB.proposals) && ansB.proposals.length >= 1);

  // 3. Apply first proposal directly into household agreements
  const firstProp = ansB.proposals[0];
  await a.call("POST", `/households/${joined.id}/checkins/${ck.id}/apply-clause`, {
    topic: firstProp.topic,
    clause: firstProp.clause,
  });

  const houseDetail = await b.call("GET", `/households/${joined.id}`);
  assert.ok(
    houseDetail.agreements.some((ag: any) => ag.title.includes(firstProp.topic)),
    "Điều khoản áp dụng từ Check-in phải xuất hiện trong Thỏa thuận của Góc sống chung",
  );
  assert.equal(houseDetail.checkins[0].status, "resolved");
});

test("Giao diện người dùng cuối không còn ghi chú phát triển / nội tạng kỹ thuật", async () => {
  const appSrc = await readFile("browser/app.ts", "utf8");
  const landingSrc = await readFile("browser/landing.ts", "utf8");
  const forbidden = [
    "Soạn bằng Gemini",
    "Gợi ý theo quy tắc",
    "AI · Gemini",
    "Bản nháp · AI Gemini",
    "không chặn lưu",
    "RESEND_API_KEY",
    "THONG_BAO_DU_LIEU",
    "được giữ tạm cho tới khi bạn bấm Lưu",
    "Bản minh họa · Không gửi dữ liệu thật",
  ];
  for (const phrase of forbidden) {
    assert.equal(appSrc.includes(phrase), false, `browser/app.ts vẫn còn chuỗi nội bộ: ${phrase}`);
    assert.equal(landingSrc.includes(phrase), false, `browser/landing.ts vẫn còn chuỗi nội bộ: ${phrase}`);
  }
});
