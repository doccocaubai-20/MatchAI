import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { DEFAULT_H, DEFAULT_T, DEFAULT_W } from "../src/matching.js";
import { createApp, todayInVietnam, addDays } from "../src/server.js";
import { demoShift } from "../src/manage.js";

const password = "Password12345";

async function setup(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "roommate-movein-test-"));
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

test("household move-in confirmation: authorization, date validation, mutual confirmation, and single event", async (t) => {
  const { database, session } = await setup(t);
  const a = session();
  const b = session();
  const stranger = session();

  const aMe = await register(a, "MoveIn Alice");
  const bMe = await register(b, "MoveIn Bob");
  await register(stranger, "MoveIn Stranger");

  await saveProfile(a, "MoveIn Alice");
  await saveProfile(b, "MoveIn Bob");
  await saveProfile(stranger, "MoveIn Stranger");

  const invite = await a<WithId>("POST", "/invites", { to_id: bMe.user.id });
  await b("POST", `/invites/${invite.id}/respond`, { status: "accepted" });
  const house = await a<WithId>("POST", "/households", { invite_id: invite.id });

  // 1. Người ngoài gọi API → 404 (houseFor kiểm tra membership)
  await stranger("POST", `/households/${house.id}/move-in`, { move_in_date: todayInVietnam() }, 404);
  await stranger("DELETE", `/households/${house.id}/move-in`, undefined, 404);

  // 2. Ngày ngoài khoảng: quá 60 ngày về trước hoặc quá 90 ngày tới → 400
  const tooPast = addDays(todayInVietnam(), -61);
  const tooFuture = addDays(todayInVietnam(), 91);
  await a("POST", `/households/${house.id}/move-in`, { move_in_date: tooPast }, 400);
  await a("POST", `/households/${house.id}/move-in`, { move_in_date: tooFuture }, 400);
  await a("POST", `/households/${house.id}/move-in`, { move_in_date: "invalid-date" }, 400);

  // 3. Người thứ nhất (Alice) xác nhận ngày hôm nay → confirmed = false
  const today = todayInVietnam();
  await a("POST", `/households/${house.id}/move-in`, { move_in_date: today });

  type HouseDetail = {
    move_in: {
      mine: string | null;
      other: string | null;
      confirmed: boolean;
      date: string | null;
      checkin7: string | null;
      checkin30: string | null;
    };
  };

  const aDetail1 = await a<HouseDetail>(`GET`, `/households/${house.id}`);
  assert.equal(aDetail1.move_in.mine, today);
  assert.equal(aDetail1.move_in.other, null);
  assert.equal(aDetail1.move_in.confirmed, false);
  assert.equal(aDetail1.move_in.date, null);
  assert.equal(aDetail1.move_in.checkin7, null);
  assert.equal(aDetail1.move_in.checkin30, null);

  const bDetail1 = await b<HouseDetail>(`GET`, `/households/${house.id}`);
  assert.equal(bDetail1.move_in.mine, null);
  assert.equal(bDetail1.move_in.other, today);
  assert.equal(bDetail1.move_in.confirmed, false);

  // Sự kiện move_in_confirmed chưa được ghi
  let moveInEvents = await database.all<{ name: string; ref_id: string }>(
    "SELECT name, ref_id FROM events WHERE name='move_in_confirmed' AND ref_id=?",
    house.id,
  );
  assert.equal(moveInEvents.length, 0);

  // 4. Người thứ hai (Bob) xác nhận ngày muộn hơn (hôm nay + 3 ngày)
  const bobDate = addDays(today, 3);
  await b("POST", `/households/${house.id}/move-in`, { move_in_date: bobDate });

  const aDetail2 = await a<HouseDetail>(`GET`, `/households/${house.id}`);
  assert.equal(aDetail2.move_in.confirmed, true);
  assert.equal(aDetail2.move_in.date, bobDate); // Ngày muộn hơn
  assert.equal(aDetail2.move_in.checkin7, addDays(bobDate, 7));
  assert.equal(aDetail2.move_in.checkin30, addDays(bobDate, 30));

  // Sự kiện move_in_confirmed được ghi nhận đúng 1 lần
  moveInEvents = await database.all<{ name: string; ref_id: string }>(
    "SELECT name, ref_id FROM events WHERE name='move_in_confirmed' AND ref_id=?",
    house.id,
  );
  assert.equal(moveInEvents.length, 1);

  // 5. Bob hủy rồi xác nhận lại → event move_in_confirmed vẫn chỉ có 1 dòng duy nhất
  await b("DELETE", `/households/${house.id}/move-in`);
  const bAfterCancel = await b<HouseDetail>(`GET`, `/households/${house.id}`);
  assert.equal(bAfterCancel.move_in.mine, null);
  assert.equal(bAfterCancel.move_in.confirmed, false);

  // Bob xác nhận lại
  await b("POST", `/households/${house.id}/move-in`, { move_in_date: bobDate });
  const bAfterReconfirm = await b<HouseDetail>(`GET`, `/households/${house.id}`);
  assert.equal(bAfterReconfirm.move_in.confirmed, true);

  moveInEvents = await database.all<{ name: string; ref_id: string }>(
    "SELECT name, ref_id FROM events WHERE name='move_in_confirmed' AND ref_id=?",
    house.id,
  );
  assert.equal(moveInEvents.length, 1); // Không nhân đôi event

  // 6. Góc sống chung đã archived → từ chối 409
  await a("POST", `/households/${house.id}/archive`);
  await a("POST", `/households/${house.id}/move-in`, { move_in_date: today }, 409);
  await a("DELETE", `/households/${house.id}/move-in`, undefined, 409);
});

test("demoShift shifts move-in dates back in development or DEMO_MODE", async (t) => {
  const { database, session } = await setup(t);
  const a = session();
  const b = session();

  const aMe = await register(a, "DemoShift Alice");
  const bMe = await register(b, "DemoShift Bob");
  await saveProfile(a, "DemoShift Alice");
  await saveProfile(b, "DemoShift Bob");

  const invite = await a<WithId>("POST", "/invites", { to_id: bMe.user.id });
  await b("POST", `/invites/${invite.id}/respond`, { status: "accepted" });
  const house = await a<WithId>("POST", "/households", { invite_id: invite.id });

  const originalDate = "2026-11-15";
  await a("POST", `/households/${house.id}/move-in`, { move_in_date: originalDate });
  await b("POST", `/households/${house.id}/move-in`, { move_in_date: originalDate });

  // Kiểm tra từ chối khi không có DEMO_MODE hoặc development
  const oldEnv = process.env.ROOMMATE_ENV;
  const oldDemo = process.env.DEMO_MODE;
  t.after(() => {
    process.env.ROOMMATE_ENV = oldEnv;
    process.env.DEMO_MODE = oldDemo;
  });

  process.env.ROOMMATE_ENV = "production";
  delete process.env.DEMO_MODE;

  // Connection object adapter for demoShift
  const conn = {
    all: <T>(sql: string, ...params: any[]) => database.all<T>(sql, ...params),
    run: (sql: string, ...params: any[]) => database.run(sql, ...params),
  } as any;

  await assert.rejects(
    async () => demoShift(conn, house.id, 7),
    /DEMO_MODE=1 hoặc ROOMMATE_ENV=development/,
  );

  // Bật DEMO_MODE = 1 -> lùi 7 ngày
  process.env.DEMO_MODE = "1";
  await demoShift(conn, house.id, 7);

  const rows = await database.all<{ move_in_date: string }>(
    "SELECT move_in_date FROM move_ins WHERE household_id=?",
    house.id,
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].move_in_date, "2026-11-08"); // 15 - 7 = 08
  assert.equal(rows[1].move_in_date, "2026-11-08");
});
