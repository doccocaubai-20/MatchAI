import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../src/db.js";
import { evaluate, getProfile } from "../src/matching.js";
import { createClient } from "@libsql/client";
import { initializeCloudSchema } from "../src/cloud-db.js";
import { batchedCloudQueries, localQueries } from "../src/queries.js";
import { clearAllNonAdminData, clearDemo, seedDemo } from "../src/demo-seed.js";
import { createAdmin } from "../src/manage.js";

test("seed-demo tạo đúng số lượng hồ sơ, listings và tài khoản demo", async () => {
  const c = openDatabase(":memory:");
  const savedDemoMode = process.env.DEMO_MODE;
  process.env.DEMO_MODE = "1";

  try {
    const res = await seedDemo(c);
    assert.equal(res.ok, true);
    if (!res.ok) throw new Error("Seed failed");
    assert.equal(res.seededCount, 32);
    assert.equal(res.listingCount, 12);

    const userCount = c.count("SELECT count(*) FROM users");
    const demoUserCount = c.count("SELECT count(*) FROM demo_users");
    const profileCount = c.count("SELECT count(*) FROM profiles");
    const listingCount = c.count("SELECT count(*) FROM room_listings");
    const lifestyleCount = c.count("SELECT count(*) FROM lifestyle_answers");

    assert.equal(userCount, 32);
    assert.equal(demoUserCount, 32);
    assert.equal(profileCount, 32);
    assert.equal(listingCount, 12);
    assert.ok(lifestyleCount >= 10, "Phải có một phần hồ sơ có lifestyle_answers");

    // Kiểm tra tên các hồ sơ
    const names = c.all<{ name: string }>("SELECT name FROM users");
    const demoPrefixCount = names.filter((u) => u.name.startsWith("[Demo] ")).length;
    assert.equal(demoPrefixCount, 30, "Phải có 30 hồ sơ với tiền tố [Demo] ");

    // Kiểm tra 2 tài khoản demo
    const userA = c.get<{ id: string; name: string }>(
      "SELECT id, name FROM users WHERE email='demo-a@roommate.test'",
    );
    const userB = c.get<{ id: string; name: string }>(
      "SELECT id, name FROM users WHERE email='demo-b@roommate.test'",
    );
    assert.ok(userA);
    assert.equal(userA.name, "Minh Anh (demo)");
    assert.ok(userB);
    assert.equal(userB.name, "Thu Hà (demo)");

    // Kiểm tra chưa tạo lời mời giữa 2 tài khoản demo
    const inviteCount = c.count(
      "SELECT count(*) FROM invites WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)",
      userA.id,
      userB.id,
      userB.id,
      userA.id,
    );
    assert.equal(inviteCount, 0, "Chưa được tạo lời mời giữa hai tài khoản demo");

    // Kiểm tra 1 tin có dấu hiệu lừa đảo
    const scamListing = c.get<{ title: string; description: string }>(
      "SELECT title, description FROM room_listings WHERE description LIKE '%chuyển cọc giữ chỗ trước%'",
    );
    assert.ok(scamListing, "Phải có tin đăng chứa từ khóa chuyển cọc giữ chỗ trước");
    assert.ok(
      scamListing.description.includes("chỉ còn hôm nay"),
      "Tin lừa đảo cần chứa dấu hiệu giục giã chỉ còn hôm nay",
    );

    // Kiểm tra profile_complete = 1, active = 1
    const incomplete = c.count(
      "SELECT count(*) FROM profiles WHERE profile_complete != 1 OR active != 1",
    );
    assert.equal(incomplete, 0, "Mọi profile demo phải có profile_complete=1 và active=1");
  } finally {
    process.env.DEMO_MODE = savedDemoMode;
    c.db.close();
  }
});

test("chạy seed-demo lần 2 không nhân đôi dữ liệu", async () => {
  const c = openDatabase(":memory:");
  const savedDemoMode = process.env.DEMO_MODE;
  process.env.DEMO_MODE = "1";

  try {
    await seedDemo(c);
    const count1 = c.count("SELECT count(*) FROM users");
    const listings1 = c.count("SELECT count(*) FROM room_listings");
    assert.equal(count1, 32);
    assert.equal(listings1, 12);

    // Chạy lần 2
    await seedDemo(c);
    const count2 = c.count("SELECT count(*) FROM users");
    const listings2 = c.count("SELECT count(*) FROM room_listings");
    assert.equal(count2, 32, "Số lượng user không được nhân đôi sau lần seed thứ 2");
    assert.equal(listings2, 12, "Số lượng tin đăng không được nhân đôi sau lần seed thứ 2");
  } finally {
    process.env.DEMO_MODE = savedDemoMode;
    c.db.close();
  }
});

test("clear-demo xóa sạch toàn bộ dữ liệu demo", async () => {
  const c = openDatabase(":memory:");
  const savedDemoMode = process.env.DEMO_MODE;
  process.env.DEMO_MODE = "1";

  try {
    await seedDemo(c);
    assert.equal(c.count("SELECT count(*) FROM users"), 32);

    const clearRes = await clearDemo(c);
    assert.equal(clearRes.ok, true);
    if (!clearRes.ok) throw new Error("Clear failed");
    assert.equal(clearRes.deleted, 32);

    assert.equal(c.count("SELECT count(*) FROM demo_users"), 0);
    assert.equal(c.count("SELECT count(*) FROM users"), 0);
    assert.equal(c.count("SELECT count(*) FROM profiles"), 0);
    assert.equal(c.count("SELECT count(*) FROM room_listings"), 0);
    assert.equal(c.count("SELECT count(*) FROM lifestyle_answers"), 0);
    for (const table of ["invites", "messages", "households", "expenses", "meetings", "saved_profiles", "support_tickets", "reports", "risk_flags", "events"]) {
      assert.equal(c.count(`SELECT count(*) FROM ${table}`), 0, `${table} phải trống sau clear-demo`);
    }
  } finally {
    process.env.DEMO_MODE = savedDemoMode;
    c.db.close();
  }
});

test("hai tài khoản demo đủ điều kiện ghép với nhau (evaluate trong matching.ts)", async () => {
  const c = openDatabase(":memory:");
  const savedDemoMode = process.env.DEMO_MODE;
  process.env.DEMO_MODE = "1";

  try {
    await seedDemo(c);
    const q = localQueries(c);
    const userA = c.get<{ id: string }>(
      "SELECT id FROM users WHERE email='demo-a@roommate.test'",
    );
    const userB = c.get<{ id: string }>(
      "SELECT id FROM users WHERE email='demo-b@roommate.test'",
    );
    assert.ok(userA);
    assert.ok(userB);

    const profileA = await getProfile(q, userA.id);
    const profileB = await getProfile(q, userB.id);
    assert.ok(profileA);
    assert.ok(profileB);

    const matchAB = evaluate(profileA, profileB);
    const matchBA = evaluate(profileB, profileA);

    assert.equal(matchAB.eligible, true, "Minh Anh và Thu Hà phải đủ điều kiện ghép với nhau");
    assert.equal(matchBA.eligible, true);
    // Mức chấp nhận hai chiều (quyết định ngưỡng ghép) giữ nguyên 81.
    assert.equal(matchAB.acceptance, 81);
    assert.ok(
      matchAB.score >= 70 && matchAB.score <= 85,
      `Điểm tổng hợp phải nằm trong khoảng 70–85, thực tế là ${matchAB.score}`,
    );

    // Lệch rõ ở giờ ngủ và khách
    const sleepDetail = matchAB.detail_you.find((d) => d.key === "sleep");
    const guestsDetail = matchAB.detail_you.find((d) => d.key === "guests");
    const cleanDetail = matchAB.detail_you.find((d) => d.key === "clean");

    assert.ok(sleepDetail && sleepDetail.distance > 0, "Phải lệch ở giờ ngủ");
    assert.ok(guestsDetail && guestsDetail.distance > 0, "Phải lệch ở khách");
    assert.ok(cleanDetail && cleanDetail.distance === 0, "Sạch sẽ phải phù hợp");
  } finally {
    process.env.DEMO_MODE = savedDemoMode;
    c.db.close();
  }
});

test("seed-demo tuân thủ các ràng buộc an toàn (môi trường và số tài khoản thật)", async () => {
  const c = openDatabase(":memory:");
  const savedDemoMode = process.env.DEMO_MODE;
  const savedEnv = process.env.ROOMMATE_ENV;
  delete process.env.DEMO_MODE;
  delete process.env.ROOMMATE_ENV;

  try {
    // 1. Không có DEMO_MODE=1 hay ROOMMATE_ENV=development -> từ chối
    const resNoEnv = await seedDemo(c);
    assert.equal(resNoEnv.ok, false);
    assert.equal(resNoEnv.reason, "env_not_allowed");

    // 2. Bật DEMO_MODE=1
    process.env.DEMO_MODE = "1";

    // Thêm 6 tài khoản người dùng thật (> 5)
    for (let i = 1; i <= 6; i++) {
      c.run(
        `INSERT INTO users(id, email, pw_hash, name, created, referral_code, plan_start, plan_end)
         VALUES(?, ?, 'hash', ?, 1000, ?, 1000, 2000)`,
        `real-u-${i}`,
        `real-${i}@test.com`,
        `User Thật ${i}`,
        `REALCODE${i}`,
      );
    }

    // Từ chối khi CSDL có hơn 5 tài khoản thật
    const resTooMany = await seedDemo(c);
    assert.equal(resTooMany.ok, false);
    assert.equal(resTooMany.reason, "too_many_real_users");

    // Cho phép khi có cờ --force
    const resForce = await seedDemo(c, { force: true });
    assert.equal(resForce.ok, true);

    // Tài khoản thật ban đầu vẫn được giữ nguyên
    const realCount = c.count(
      "SELECT count(*) FROM users WHERE id NOT IN (SELECT user_id FROM demo_users)",
    );
    assert.equal(realCount, 6, "Tài khoản thật không được bị xóa");
  } finally {
    process.env.DEMO_MODE = savedDemoMode;
    process.env.ROOMMATE_ENV = savedEnv;
    c.db.close();
  }
});

test("seed-demo và clear-demo chạy được trên libSQL (Turso) bằng batch", async () => {
  const client = createClient({ url: ":memory:" });
  const savedDemoMode = process.env.DEMO_MODE;
  process.env.DEMO_MODE = "1";
  try {
    await initializeCloudSchema(client);
    await client.execute("PRAGMA foreign_keys=ON");
    await client.execute(
      "CREATE TABLE IF NOT EXISTS demo_users(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE)",
    );
    const db = batchedCloudQueries(client);
    const first = await seedDemo(db);
    assert.equal(first.ok, true);
    assert.equal(await db.count("SELECT count(*) FROM users"), 32);
    assert.equal(await db.count("SELECT count(*) FROM demo_users"), 32);
    assert.equal(await db.count("SELECT count(*) FROM room_listings"), 12);
    assert.ok((await db.count("SELECT count(*) FROM messages")) > 20);
    assert.ok((await db.count("SELECT count(*) FROM invite_feedback")) >= 5);

    const second = await seedDemo(db);
    assert.equal(second.ok, true);
    assert.equal(await db.count("SELECT count(*) FROM users"), 32);
    if (!second.ok) throw new Error("Seed failed");
    const userA = await db.get<{ id: string }>(
      "SELECT id FROM users WHERE email='demo-a@roommate.test'",
    );
    assert.equal(userA?.id, second.demoA.id);

    const cleared = await clearDemo(db);
    assert.equal(cleared.ok, true);
    assert.equal(await db.count("SELECT count(*) FROM users"), 0);
    assert.equal(await db.count("SELECT count(*) FROM profiles"), 0);
  } finally {
    process.env.DEMO_MODE = savedDemoMode;
    client.close();
  }
});

test("điểm tổng hợp phân biệt được các hồ sơ đều chấp nhận được nhau", async () => {
  const c = openDatabase(":memory:");
  const savedDemoMode = process.env.DEMO_MODE;
  process.env.DEMO_MODE = "1";
  try {
    await seedDemo(c);
    const q = localQueries(c);
    const ids = c.all<{ user_id: string }>("SELECT user_id FROM profiles").map((r) => r.user_id);
    const profiles = [];
    for (const id of ids) profiles.push((await getProfile(q, id))!);
    const eligibleScores = new Set<number>();
    for (const a of profiles)
      for (const b of profiles) {
        if (a === b) continue;
        const m = evaluate(a, b);
        assert.ok(m.score < 100, "Dữ liệu tự khai không thể cho điểm tương thích tuyệt đối");
        if (m.eligible) eligibleScores.add(m.score);
        // Không đủ điều kiện thì luôn có lý do để hiện cho người dùng.
        if (!m.eligible) assert.ok(m.reasons.length > 0);
      }
    assert.ok(eligibleScores.size >= 5, "Dữ liệu demo cần thể hiện nhiều mức phù hợp");
  } finally {
    process.env.DEMO_MODE = savedDemoMode;
    c.db.close();
  }
});

test("clearAllNonAdminData xóa toàn bộ người dùng thường, tin phòng và pass đồ nhưng giữ quản trị viên trên SQLite và Turso", async () => {
  const client = createClient({ url: ":memory:" });
  const savedDemoMode = process.env.DEMO_MODE;
  process.env.DEMO_MODE = "1";
  try {
    await initializeCloudSchema(client);
    await client.execute(
      "CREATE TABLE IF NOT EXISTS demo_users(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE)",
    );
    const db = batchedCloudQueries(client);
    assert.equal(await createAdmin(db, "Admin Prod", "admin@roommate.test", "AdminPass12345"), true);
    const seeded = await seedDemo(db);
    assert.equal(seeded.ok, true);

    const refused = await clearAllNonAdminData(db);
    assert.equal(refused.ok, false);

    // Thêm 1 user thường thủ công và 1 tin pass đồ gắn với admin để đảm bảo đều được dọn sạch
    const adminRow = await db.get<{ id: string }>("SELECT id FROM users WHERE is_admin=1");
    assert.ok(adminRow);
    await db.write(async (tx) => {
      await tx.run(
        `INSERT INTO users(id,email,pw_hash,name,is_admin,created,referral_code,plan_start,plan_end)
         VALUES('u-manual','manual@example.test','h','Manual Junk',0,1000,'MANUAL01',1000,2000)`,
      );
      await tx.run(
        `INSERT INTO pass_items(id,user_id,title,category,condition,price,area,description,search_text,status,created,updated)
         VALUES('p-admin-junk',?,'Bàn học rác','study','good',200000,'Hà Đông','Bàn học thử nghiệm','ban hoc rac ha dong','available',1000,1000)`,
        adminRow.id,
      );
    });

    const wiped = await clearAllNonAdminData(db, { force: true });
    assert.equal(wiped.ok, true);
    if (!wiped.ok) throw new Error("Wipe failed");
    assert.equal(wiped.preservedAdmins, 1);
    assert.equal(wiped.deletedUsers, 33);
    assert.ok(wiped.deletedListings >= 12);
    assert.ok(wiped.deletedPassItems >= 1);

    assert.equal(await db.count("SELECT count(*) FROM users"), 1);
    assert.equal(await db.count("SELECT count(*) FROM users WHERE is_admin=1"), 1);
    assert.equal(await db.count("SELECT count(*) FROM profiles"), 1);
    assert.equal(await db.count("SELECT count(*) FROM room_listings"), 0);
    assert.equal(await db.count("SELECT count(*) FROM room_listing_specs"), 0);
    assert.equal(await db.count("SELECT count(*) FROM pass_items"), 0);
    assert.equal(await db.count("SELECT count(*) FROM pass_inquiries"), 0);
    assert.equal(await db.count("SELECT count(*) FROM invites"), 0);
    assert.equal(await db.count("SELECT count(*) FROM messages"), 0);
    assert.equal(await db.count("SELECT count(*) FROM demo_users"), 0);
  } finally {
    process.env.DEMO_MODE = savedDemoMode;
    client.close();
  }
});
