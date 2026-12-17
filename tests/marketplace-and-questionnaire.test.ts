import assert from "node:assert/strict";
import { once } from "node:events";
import { test, type TestContext } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createApp } from "../src/server.js";
import { openDatabase } from "../src/db.js";
import { clearDemo, seedDemo } from "../src/demo-seed.js";
import { DEFAULT_H, DEFAULT_T, DEFAULT_W } from "../src/matching.js";
import {
  buildAdaptiveFlow,
  checkProfileConsistency,
  compareLifestyle,
  scenarioGroups,
  scenarios,
} from "../browser/cohabitation.js";
import type { PassItem, RoomListing } from "../browser/api-types.js";

const password = "Password12345";

async function setupServer(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "roommate-mkt-test-"));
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
    return async function call<T = any>(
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
    };
  }

  return { session, database };
}

async function registerCompleteUser(
  call: ReturnType<Awaited<ReturnType<typeof setupServer>>["session"]>,
  email: string,
  name: string,
  profileOverrides: Record<string, unknown> = {},
) {
  await call("POST", "/register", { email, password, name }, 200);
  return call("PUT", "/profile", {
    name,
    gender: "Nữ",
    preferred_gender: "Không quan trọng",
    age: 21,
    area: "Hà Đông",
    budget_min: 1800,
    budget_max: 2600,
    move_days: 14,
    pets: false,
    smoking: false,
    no_pets: false,
    no_smoking: false,
    bio: "Mình học năm 3 ở Hà Đông, sống ngăn nắp và tôn trọng không gian riêng.",
    habits: { ...DEFAULT_H },
    weights: { ...DEFAULT_W },
    tolerances: { ...DEFAULT_T },
    lifestyle_answers: {
      quiet: 1,
      ac_temp: 2,
      noise_light: 1,
      partner_visit: 1,
      clean_trigger: 1,
      money_style: 1,
      vibe_expect: 2,
    },
    ...profileOverrides,
  });
}

test("bộ câu hỏi 12 nhóm A–L, rẽ nhánh thích nghi và kiểm tra mâu thuẫn hoạt động chính xác", async (t) => {
  assert.equal(scenarioGroups.length, 4);
  assert.equal(scenarios.length, 37);
  const newIds = [
    "noise_light",
    "ac_temp",
    "clean_trigger",
    "partner_visit",
    "vibe_expect",
    "money_style",
  ];
  for (const id of newIds) {
    const found = scenarios.find((s) => s.id === id);
    assert.ok(found, `Thiếu tình huống ${id}`);
    assert.equal(found.options.length, 3);
  }
  const deepALIds = [
    "late_freq",
    "kitchen_waste",
    "guest_notice",
    "allergy_health",
    "pet_attitude",
    "noise_level",
    "noise_cutoff",
    "ac_usage",
    "ac_sleep_temp",
    "share_personal",
    "accept_sharing",
    "cook_freq",
    "food_smell",
    "common_space_freq",
    "space_split",
    "wc_clean_habit",
    "wc_clean_freq",
    "conflict_react",
    "feedback_pref",
    "privacy_need",
    "interaction_want",
  ];
  for (const id of deepALIds) {
    const found = scenarios.find((s) => s.id === id);
    assert.ok(found, `Thiếu câu hỏi chuyên sâu A–L: ${id}`);
    assert.ok(found.options.length >= 4 && found.options.length <= 6);
  }

  // Adaptive branching check: người ngủ sớm + không nấu + không dùng điều hòa + ít khách + dị ứng lông thú
  const prunedFlow = buildAdaptiveFlow(
    { habits: { sleep: 1, clean: 4, guests: 1, pets: 1 } },
    { cook_freq: 1, ac_usage: 1, allergy_health: 2 },
  );
  const prunedIds = new Set(prunedFlow.map((c) => c.scenarioId).filter(Boolean));
  assert.equal(prunedIds.has("late_freq"), false, "Ngủ sớm trước 23h bỏ qua câu tần suất thức khuya");
  assert.equal(prunedIds.has("kitchen_waste"), false, "Không nấu ăn bỏ qua câu xử lý rác thực phẩm");
  assert.equal(prunedIds.has("ac_sleep_temp"), false, "Không bật điều hòa bỏ qua câu nhiệt độ ngủ");
  assert.equal(prunedIds.has("guest_notice"), false, "Hầu như không mời khách bỏ qua câu cách báo trước");
  assert.equal(prunedIds.has("pet_attitude"), false, "Dị ứng lông động vật bỏ qua câu cảm nhận với thú cưng");
  assert.equal(prunedIds.has("food_smell"), true, "Không nấu ăn vẫn giữ câu nhạy cảm mùi thức ăn");

  // Adaptive branching check: người thức khuya + hay nấu + bật điều hòa đêm + hay có khách + không dị ứng
  const fullFlow = buildAdaptiveFlow(
    { habits: { sleep: 4, clean: 3, guests: 4, pets: 1 } },
    { cook_freq: 4, ac_usage: 4, allergy_health: 1 },
  );
  const fullIds = new Set(fullFlow.map((c) => c.scenarioId).filter(Boolean));
  assert.equal(fullIds.has("late_freq"), true);
  assert.equal(fullIds.has("kitchen_waste"), true);
  assert.equal(fullIds.has("ac_sleep_temp"), true);
  assert.equal(fullIds.has("guest_notice"), true);
  assert.equal(fullIds.has("pet_attitude"), true);
  assert.ok(fullFlow.find((c) => c.scenarioId === "late_freq")?.contextNote?.includes("sau 0 giờ"));

  // Unit check: consistency warnings (bao gồm cả cảnh báo chéo A–L mới)
  const warnings = checkProfileConsistency(
    {
      bio: "Mình hay thức khuya làm bài đến 2h sáng, không dẫn bạn về phòng và đang nuôi 1 bé mèo.",
      budget_max: 1500,
      pets: false,
      smoking: true,
      habits: { sleep: 1, clean: 3, guests: 5, pets: 1 },
      tolerances: { sleep: [1, 1], clean: [3, 3], guests: [5, 5], pets: [1, 1] },
    },
    {
      ac_temp: 2,
      overnight: 1,
      partner_visit: 3,
      late_freq: 5,
      allergy_health: 4,
      noise_level: 5,
      noise_cutoff: 2,
    },
  );
  assert.ok(
    warnings.some((w) => w.field === "habits.sleep"),
    "Phải phát hiện mâu thuẫn bio thức khuya vs chọn ngủ sớm",
  );
  assert.ok(
    warnings.some((w) => w.field === "lifestyle.partner_visit"),
    "Phải phát hiện mâu thuẫn giữa Không có khách qua đêm và Bạn thân/người yêu thoải mái qua đêm",
  );
  assert.ok(
    warnings.some((w) => w.field === "pets"),
    "Phải phát hiện mâu thuẫn bio đang nuôi mèo vs chưa bật ô thú cưng",
  );
  assert.ok(
    warnings.some((w) => w.field === "habits.guests"),
    "Phải phát hiện mâu thuẫn bio không dẫn bạn vs tần suất khách cao",
  );
  assert.ok(
    warnings.some((w) => w.field === "lifestyle.ac_temp"),
    "Phải nhắc chi phí điện điều hòa khi ngân sách <= 1,5 triệu",
  );
  assert.ok(
    warnings.some((w) => w.field === "tolerances"),
    "Phải nhắc khi cả 4 ngưỡng chấp nhận đều khóa đúng 1 mức",
  );
  assert.ok(
    warnings.some((w) => w.field === "lifestyle.late_freq"),
    "Phải bắt mâu thuẫn ngủ trước 23h nhưng thức khuya gần như mỗi ngày",
  );
  assert.ok(
    warnings.some((w) => w.field === "lifestyle.allergy_health"),
    "Phải bắt mâu thuẫn nhạy cảm khói thuốc nhưng bật đang hút thuốc",
  );
  assert.ok(
    warnings.some((w) => w.field === "lifestyle.noise_level"),
    "Phải bắt mâu thuẫn hay gây ồn đêm nhưng chỉ chịu ồn trước 21h",
  );

  // Compare lifestyle: câu tình huống 3 mức yêu cầu trùng; thang 4-6 mức cho phép lệch 1 nấc nhẹ
  const diff = compareLifestyle(
    { ac_temp: 1, partner_visit: 1, money_style: 1, ac_sleep_temp: 2, wc_clean_freq: 1 },
    { ac_temp: 3, partner_visit: 3, money_style: 1, ac_sleep_temp: 3, wc_clean_freq: 4 },
  );
  assert.equal(diff.compared, 5);
  assert.equal(diff.aligned, 2);
  assert.equal(diff.discuss.length, 3);

  // API check: PUT /api/profile saves both old and deep A-L answers, rejects out-of-range
  const { session } = await setupServer(t);
  const alice = session();
  const res = await registerCompleteUser(alice, "alice-q@test.vn", "Alice Tâm Lý", {
    bio: "Mình hay thức khuya cày đồ án khuya nhưng lại chọn nhầm giờ ngủ sớm.",
    habits: { ...DEFAULT_H, sleep: 1 },
    lifestyle_answers: {
      ac_temp: 1,
      noise_light: 2,
      partner_visit: 1,
      money_style: 1,
      allergy_health: 2,
      ac_sleep_temp: 2,
      wc_clean_freq: 2,
      noise_cutoff: 5,
    },
  });
  assert.equal(res.ok, true);
  assert.ok(Array.isArray(res.warnings) && res.warnings.length >= 1);

  const me = await alice("GET", "/me");
  assert.equal(me.lifestyle_answers.ac_temp, 1);
  assert.equal(me.lifestyle_answers.allergy_health, 2);
  assert.equal(me.lifestyle_answers.ac_sleep_temp, 2);
  assert.equal(me.lifestyle_answers.noise_cutoff, 5);

  await alice(
    "PUT",
    "/profile",
    {
      name: "Alice Tâm Lý",
      gender: "Nữ",
      preferred_gender: "Không quan trọng",
      age: 21,
      area: "Hà Đông",
      budget_min: 1800,
      budget_max: 2600,
      move_days: 14,
      bio: "Kiểm tra giới hạn giá trị tình huống mới.",
      habits: { ...DEFAULT_H },
      weights: { ...DEFAULT_W },
      tolerances: { ...DEFAULT_T },
      lifestyle_answers: { ac_temp: 4 },
    },
    400,
  );
});

test("Tìm trọ nâng cấp: lưu room_listing_specs, lọc theo listing_type, tính tổng chi phí và danh sách cần hỏi", async (t) => {
  const { session } = await setupServer(t);
  const hostA = session();
  const hostB = session();
  const guest = session();

  await registerCompleteUser(hostA, "host-sublease@test.vn", "Host Nhượng Phòng");
  await registerCompleteUser(hostB, "host-basic@test.vn", "Host Thiếu Thông Tin");

  // Host A posts a sublease with complete specs
  await hostA("PUT", "/listings/mine", {
    publish: true,
    kind: "has-room",
    title: "Nhượng phòng studio 24m2 ngõ 119 Hồ Đắc Di",
    area: "Đống Đa",
    price: 3_600_000,
    slots: 1,
    move_in: "2026-08-15",
    description:
      "Mình chuyển công tác nên nhượng lại phòng còn 6 tháng hợp đồng, chủ nhà dễ tính, điện nước thanh toán trực tiếp.",
    specs: {
      listing_type: "sublease",
      deposit: 3_600_000,
      electric_price: "3.800đ/kWh",
      water_price: "100k/người",
      service_fee: 180_000,
      area_m2: 24,
      room_style: "Chung cư mini",
      private_bathroom: true,
      amenities: ["Điều hòa", "Nóng lạnh", "Ban công / Cửa sổ"],
      house_rules: ["Giờ giấc tự do", "Không chung chủ"],
    },
  });

  // Host B posts a roommate listing WITHOUT specs
  await hostB("PUT", "/listings/mine", {
    publish: true,
    kind: "has-room",
    title: "Tìm 1 bạn nữ ở ghép phòng gần ĐH Quốc Gia",
    area: "Cầu Giấy",
    price: 2_100_000,
    slots: 1,
    move_in: "2026-08-15",
    description: "Phòng sạch sẽ, cách bến xe buýt 3 phút đi bộ, ưu tiên bạn sinh viên gọn gàng.",
  });

  // Filter by listing_type=sublease
  const subleases = await guest<{ listings: RoomListing[] }>(
    "GET",
    "/listings?listing_type=sublease",
  );
  assert.equal(subleases.listings.length, 1);
  const sub = subleases.listings[0];
  assert.equal(sub.specs?.listing_type, "sublease");
  assert.equal(sub.specs?.area_m2, 24);
  assert.equal(sub.estimated_monthly_total, 3_780_000);
  assert.deepEqual(sub.missing_to_ask, []);

  // Detail privacy check: never leaks user_id, email, habits, search_text
  const detail = await guest<{ listing: Record<string, unknown> }>("GET", `/listings/${sub.id}`);
  assert.equal(detail.listing.user_id, undefined);
  assert.equal(detail.listing.email, undefined);
  assert.equal(detail.listing.habits, undefined);
  assert.equal(detail.listing.search_text, undefined);
  assert.equal(detail.listing.estimated_monthly_total, 3_780_000);

  // Filter by listing_type=roommate includes Host B and computes missing_to_ask
  const roommates = await guest<{ listings: RoomListing[] }>(
    "GET",
    "/listings?listing_type=roommate",
  );
  assert.equal(roommates.listings.length, 1);
  assert.equal(roommates.listings[0].estimated_monthly_total, 2_100_000);
  assert.ok(
    (roommates.listings[0].missing_to_ask?.length ?? 0) >= 4,
    "Tin thiếu specs phải liệt kê đủ mục cần hỏi trước khi qua xem",
  );
});

test("Chợ Pass đồ: đăng bán/tặng, lọc công khai, hỏi mua + cảnh báo rủi ro chỉ hiện cho chủ tin, gợi ý giá và giới hạn 10 tin", async (t) => {
  const { session } = await setupServer(t);
  const seller = session();
  const buyer = session();
  const anon = session();

  await registerCompleteUser(seller, "seller-pass@test.vn", "Người Pass Đồ");
  await registerCompleteUser(buyer, "buyer-pass@test.vn", "Người Mua Đồ");

  // 1. Price & copy helper (rule fallback, no Gemini key needed)
  const helper = await seller("POST", "/ai/pass-helper", {
    title: "Bàn học gỗ thông 1m2",
    category: "study",
    condition: "good",
    original_price: 900_000,
    months_used: 8,
    area: "Hà Đông",
    consent: false,
  });
  assert.equal(helper.source, "rules");
  assert.ok(helper.suggested_min >= 300_000 && helper.suggested_max <= 600_000);
  assert.ok(helper.description.includes("Bàn học gỗ thông 1m2"));

  const freeHelper = await seller("POST", "/ai/pass-helper", {
    title: "Kệ giày nhựa 4 tầng",
    category: "furniture",
    condition: "free",
    area: "Cầu Giấy",
  });
  assert.equal(freeHelper.suggested_min, 0);
  assert.equal(freeHelper.suggested_max, 0);

  // 2. Create paid item and free item
  const paidRes = await seller<{ ok: true; id: string }>("POST", "/pass-items", {
    title: "Bàn học gỗ thông 1m2 kèm ghế gấp",
    category: "study",
    condition: "good",
    price: 380_000,
    original_price: 900_000,
    area: "Hà Đông",
    pickup_note: "Tầng 3 có thang máy, xem sau 18h",
    description: "Mặt bàn còn đẹp, chân sắt chắc chắn, chuyển trọ nên pass lại cho bạn sinh viên.",
  });
  assert.equal(paidRes.ok, true);

  const freeRes = await seller<{ ok: true; id: string }>("POST", "/pass-items", {
    title: "Giá úp bát inox còn mới",
    category: "kitchen",
    condition: "free",
    price: 999_999, // server forces 0 when condition === "free"
    area: "Hà Đông",
    pickup_note: "Qua lấy chiều thứ 7",
    description: "Tặng lại cho bạn nào mới dọn ra ở riêng, qua lấy trực tiếp giúp mình.",
  });
  assert.equal(freeRes.ok, true);

  // 3. Public browse & filters without login
  const allPublic = await anon<{ items: PassItem[] }>("GET", "/pass-items");
  assert.equal(allPublic.items.length, 2);

  const freeOnly = await anon<{ items: PassItem[] }>("GET", "/pass-items?free_only=1");
  assert.equal(freeOnly.items.length, 1);
  assert.equal(freeOnly.items[0].id, freeRes.id);
  assert.equal(freeOnly.items[0].price, 0);

  const studyFiltered = await anon<{ items: PassItem[] }>(
    "GET",
    "/pass-items?category=study&max_price=400000&q=gỗ thông",
  );
  assert.equal(studyFiltered.items.length, 1);
  assert.equal(studyFiltered.items[0].id, paidRes.id);

  // 4. Buyer cannot edit or delete seller's item
  await buyer("PUT", `/pass-items/${paidRes.id}`, { status: "sold" }, 403);
  await buyer("DELETE", `/pass-items/${paidRes.id}`, undefined, 403);

  // 5. Buyer sends inquiry containing scam patterns; risk flag is visible to seller ONLY
  await seller("POST", `/pass-items/${paidRes.id}/inquire`, { message: "Tự hỏi tin mình" }, 400);
  const inq = await buyer("POST", `/pass-items/${paidRes.id}/inquire`, {
    message:
      "Bạn chuyển cọc giữ chỗ trước qua zalo 0912345678 cho mình nhé, chỉ còn hôm nay thôi.",
  });
  assert.equal(inq.ok, true);

  const sellerView = await seller<{ item: PassItem; is_owner: boolean }>(
    "GET",
    `/pass-items/${paidRes.id}`,
  );
  assert.equal(sellerView.is_owner, true);
  assert.equal(sellerView.item.inquiries?.length, 1);
  assert.ok(
    sellerView.item.inquiries?.[0].risk &&
      ["medium", "high"].includes(sellerView.item.inquiries[0].risk.level),
    "Chủ tin phải thấy cảnh báo rủi ro trên lời hỏi mua đáng ngờ",
  );

  const anonView = await anon<{ item: PassItem; is_owner: boolean }>(
    "GET",
    `/pass-items/${paidRes.id}`,
  );
  assert.equal(anonView.is_owner, false);
  assert.equal(anonView.item.inquiries, undefined);

  const buyerView = await buyer<{ item: PassItem; is_owner: boolean }>(
    "GET",
    `/pass-items/${paidRes.id}`,
  );
  assert.equal(buyerView.is_owner, false);
  assert.equal(buyerView.item.inquiries, undefined);
  assert.equal(buyerView.item.my_inquiries?.length, 1);

  // 6. Report pass item
  const rep = await buyer("POST", `/pass-items/${paidRes.id}/report`, {
    reason: "Thông tin người bán có dấu hiệu sai sự thật về tình trạng đồ.",
  });
  assert.equal(rep.ok, true);

  // 7. Status change to sold hides item from public list & blocks new inquiries
  await seller("PUT", `/pass-items/${paidRes.id}`, { status: "sold" });
  const afterSold = await anon<{ items: PassItem[] }>("GET", "/pass-items");
  assert.equal(afterSold.items.length, 1);
  assert.equal(afterSold.items[0].id, freeRes.id);

  await buyer(
    "POST",
    `/pass-items/${paidRes.id}/inquire`,
    { message: "Món này còn không bạn ơi?" },
    409,
  );

  // 8. Enforce 10 active item limit (seller currently has 1 active: freeRes)
  const createdIds: string[] = [];
  for (let i = 0; i < 9; i++) {
    const r = await seller<{ ok: true; id: string }>("POST", "/pass-items", {
      title: `Đồ chuyển phòng số ${i + 1}`,
      category: "other",
      condition: "good",
      price: 100_000,
      area: "Hà Đông",
      description: "Đồ dùng sinh viên còn tốt, qua lấy trực tiếp tại Hà Đông.",
    });
    createdIds.push(r.id);
  }
  await seller(
    "POST",
    "/pass-items",
    {
      title: "Món thứ 11 vượt giới hạn",
      category: "other",
      condition: "good",
      price: 100_000,
      area: "Hà Đông",
      description: "Món này phải bị chặn vì đã đủ 10 tin đang mở.",
    },
    409,
  );

  // Delete one active item -> can post again
  await seller("DELETE", `/pass-items/${createdIds[0]}`);
  const allowedAgain = await seller<{ ok: true; id: string }>("POST", "/pass-items", {
    title: "Món thay thế sau khi xóa",
    category: "decor",
    condition: "like-new",
    price: 120_000,
    area: "Hà Đông",
    description: "Đèn bàn LED ánh sáng vàng ấm, còn rất mới, có cổng USB.",
  });
  assert.equal(allowedAgain.ok, true);
});

test("seedDemo và clearDemo đồng bộ room_listing_specs và pass_items", async () => {
  const c = openDatabase(":memory:");
  const saved = process.env.DEMO_MODE;
  process.env.DEMO_MODE = "1";
  try {
    const res = await seedDemo(c);
    assert.equal(res.ok, true);
    assert.equal(c.count("SELECT count(*) FROM room_listing_specs"), 8);
    assert.equal(c.count("SELECT count(*) FROM pass_items"), 8);
    assert.ok(
      c.count("SELECT count(*) FROM pass_items WHERE price=0") >= 1,
      "Dữ liệu demo cần có ít nhất 1 món tặng miễn phí",
    );

    await clearDemo(c);
    assert.equal(c.count("SELECT count(*) FROM room_listing_specs"), 0);
    assert.equal(c.count("SELECT count(*) FROM pass_items"), 0);
    assert.equal(c.count("SELECT count(*) FROM pass_inquiries"), 0);
  } finally {
    process.env.DEMO_MODE = saved;
    c.db.close();
  }
});

test("Tìm trọ và Chợ Pass hỗ trợ địa chỉ phường cũ/mới và cụm trường đại học Hà Nội", async (t) => {
  const { session } = await setupServer(t);
  const host = session();
  const guest = session();

  await registerCompleteUser(host, "mo-lao-host@test.vn", "Host Mỗ Lao");
  await host("PUT", "/listings/mine", {
    publish: true,
    kind: "has-room",
    title: "Phòng khép kín 25m2 ngõ 68 Mộ Lao gần trường",
    area: "Mộ Lao, Hà Đông",
    price: 2_300_000,
    slots: 1,
    move_in: "2026-09-01",
    description: "Phòng sạch thoáng khu Mộ Lao, gần các trường đại học tại Hà Đông.",
  });
  await host("POST", "/pass-items", {
    title: "Bàn học gỗ kèm ghế xoay",
    category: "study",
    condition: "good",
    price: 350_000,
    area: "Triều Khúc",
    description: "Pass lại bàn học ở ngõ 66 Triều Khúc còn chắc chắn.",
  });

  // Tìm tên phường sau sáp nhập ("Đại Mỗ") hoặc trường ("PTIT") vẫn tìm thấy tin ở "Mộ Lao"
  const byMergedWard = await guest<{ listings: RoomListing[] }>("GET", "/listings?q=" + encodeURIComponent("Đại Mỗ"));
  assert.equal(byMergedWard.listings.length, 1);

  const byUniversity = await guest<{ listings: RoomListing[] }>("GET", "/listings?q=" + encodeURIComponent("PTIT"));
  assert.equal(byUniversity.listings.length, 1);

  // Tìm tên phường mới ("Thanh Liệt") vẫn tìm thấy đồ pass ở "Triều Khúc"
  const passMergedWard = await guest<{ items: unknown[] }>("GET", "/pass-items?q=" + encodeURIComponent("Thanh Liệt"));
  assert.equal(passMergedWard.items.length, 1);
});
