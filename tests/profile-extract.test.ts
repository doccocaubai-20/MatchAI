import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { createApp } from "../src/server.js";
import { resetAiStateForTesting } from "../src/ai.js";
import { startGeminiStub } from "./ai.test.js";
import {
  extractProfileByRules,
  sanitizeProfileDraft,
} from "../src/profile-extract.js";

const password = "Password12345";

function restoreEnv(t: TestContext) {
  const saved = { ...process.env };
  t.after(() => {
    process.env = { ...saved };
    resetAiStateForTesting();
  });
  resetAiStateForTesting();
}

async function setupServer(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "roommate-extract-test-"));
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
      expectedStatus = 200,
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
        expectedStatus,
        `${method} ${path} returned ${response.status}: ${JSON.stringify(json)}`,
      );
      const setCookie = response.headers.get("Set-Cookie");
      if (setCookie) cookie = setCookie.split(";")[0];
      return json as T;
    };
  }

  return { url, database, session };
}

test("fallback theo quy tắc với 6 câu mẫu tiếng Việt", () => {
  // Câu mẫu 1: Hà Đông, 1.5-2tr, ở ngay, không hút thuốc, sạch sẽ, ngủ sớm
  const s1 =
    "Tìm bạn nữ ở ghép khu vực Mỗ Lao, Hà Đông. Ngân sách 1.5-2tr/tháng, có thể chuyển vào ngay. Mình không hút thuốc, tính sạch sẽ gọn gàng, ngủ sớm trước 23h.";
  const r1 = extractProfileByRules(s1);
  assert.equal(r1.draft.area, "Hà Đông");
  assert.equal(r1.draft.budget_min, 1500);
  assert.equal(r1.draft.budget_max, 2000);
  assert.equal(r1.draft.move_days, 0);
  assert.equal(r1.draft.no_smoking, true);
  assert.equal(r1.draft.habits?.sleep, 2);
  assert.equal(r1.draft.habits?.clean, 4);
  assert.ok(r1.evidence.area);
  assert.ok(r1.evidence.budget_min);

  // Câu mẫu 2: Cầu Giấy, 2tr, ở luôn, cú đêm, không nuôi thú cưng
  const s2 =
    "Pass phòng Cầu Giấy gần ĐHQG, giá 2tr, ở luôn. Mình cú đêm hay thức khuya, không nuôi thú cưng.";
  const r2 = extractProfileByRules(s2);
  assert.equal(r2.draft.area, "Cầu Giấy");
  assert.equal(r2.draft.budget_min, 2000);
  assert.equal(r2.draft.budget_max, 2000);
  assert.equal(r2.draft.move_days, 0);
  assert.equal(r2.draft.habits?.sleep, 4);
  assert.equal(r2.draft.pets, false);
  assert.equal(r2.draft.no_pets, null);
  assert.equal(r2.draft.habits?.pets ?? null, null);

  // Câu mẫu 3: Thanh Xuân, dưới 3 triệu, có nuôi mèo
  const s3 =
    "Tìm bạn cùng phòng Thanh Xuân gần trường KHTN, ngân sách dưới 3 triệu, có nuôi 1 bé mèo ngoan.";
  const r3 = extractProfileByRules(s3);
  assert.equal(r3.draft.area, "Thanh Xuân");
  assert.equal(r3.draft.budget_max, 3000);
  assert.equal(r3.draft.pets, true);
  assert.equal(r3.draft.habits?.pets, 5);

  // Câu mẫu 4: Văn Quán (Hà Đông), 2-2,5tr, sau 7 ngày, hay rủ bạn về
  const s4 =
    "Cần tìm bạn ở ghép Văn Quán, phòng 2-2,5tr, chuyển sau 7 ngày. Mình hay rủ bạn về cuối tuần chơi game.";
  const r4 = extractProfileByRules(s4);
  assert.equal(r4.draft.area, "Hà Đông");
  assert.equal(r4.draft.budget_min, 2000);
  assert.equal(r4.draft.budget_max, 2500);
  assert.equal(r4.draft.move_days, 7);
  assert.equal(r4.draft.habits?.guests, 4);

  // Câu mẫu 5: PTIT Bưu chính (Hà Đông), 1tr5, ở ngay, không hút thuốc, rất sạch sẽ kỹ tính
  const s5 =
    "Sinh viên Học viện Bưu chính tìm phòng tầm 1tr5 ở ngay, không hút thuốc, rất sạch sẽ kỹ tính.";
  const r5 = extractProfileByRules(s5);
  assert.equal(r5.draft.area, "Hà Đông");
  assert.equal(r5.draft.budget_min, 1500);
  assert.equal(r5.draft.budget_max, 1500);
  assert.equal(r5.draft.move_days, 0);
  assert.equal(r5.draft.no_smoking, true);
  assert.equal(r5.draft.habits?.clean, 5);

  // Câu mẫu 6: Dịch Vọng Cầu Giấy, 2 triệu, không nuôi chó mèo, ngủ sớm, ít khi có khách
  const s6 =
    "Tìm bạn ghép phòng khu Dịch Vọng Cầu Giấy khoảng 2 triệu, không nuôi chó mèo, ngủ sớm, ít khi có khách.";
  const r6 = extractProfileByRules(s6);
  assert.equal(r6.draft.area, "Cầu Giấy");
  assert.equal(r6.draft.budget_min, 2000);
  assert.equal(r6.draft.budget_max, 2000);
  assert.equal(r6.draft.pets, false);
  assert.equal(r6.draft.no_pets, null);
  assert.equal(r6.draft.habits?.sleep, 2);
  assert.equal(r6.draft.habits?.guests, 1);
});

test("xử lý chia đôi giá phòng và phân biệt thú cưng", () => {
  // 1. "phòng 3tr5 chia đôi" -> 1750
  const r1 = extractProfileByRules("Tìm bạn ở chung phòng 3tr5 chia đôi khu Hà Đông");
  assert.equal(r1.draft.budget_min, 1750);
  assert.equal(r1.draft.budget_max, 1750);

  // 2. "mình không nuôi thú cưng" -> pets=false, no_pets null
  const r2 = extractProfileByRules("Mình là sinh viên, mình không nuôi thú cưng, tìm bạn ở ghép");
  assert.equal(r2.draft.pets, false);
  assert.equal(r2.draft.no_pets, null);
  assert.equal(r2.draft.habits?.pets ?? null, null);

  // 3. "dị ứng lông mèo" -> no_pets=true
  const r3 = extractProfileByRules("Mình bị dị ứng lông mèo nên cần tìm phòng không có thú cưng");
  assert.equal(r3.draft.no_pets, true);
  assert.deepEqual(r3.draft.tolerances?.pets, [1, 2]);
});

test("sanitizeProfileDraft clamp số ngoài khoảng: sleep = 9 -> clamp về 5", () => {
  const raw = {
    area: "Hà Đông",
    budget_min: 50000,
    budget_max: 200,
    move_days: 999,
    smoking: true,
    habits: {
      sleep: 9,
      clean: -3,
      guests: 0,
      pets: 12,
    },
    tolerances: {
      sleep: [5, 1],
      clean: [-2, 8],
    },
    extra_field_unknown: "should be ignored",
    gender_guess: "male",
    evidence: {
      area: "Hà Đông",
      sleep: "thức rất khuya chơi game thâu đêm suốt sáng đến tận trưa hôm sau mới ngủ dậy",
      extra_field: "bỏ qua",
    },
  };

  const { draft, evidence } = sanitizeProfileDraft(raw);

  // sleep 9 clamped to 5
  assert.equal(draft.habits?.sleep, 5);
  // clean -3 clamped to 1
  assert.equal(draft.habits?.clean, 1);
  // guests 0 clamped to 1
  assert.equal(draft.habits?.guests, 1);
  // pets 12 clamped to 5
  assert.equal(draft.habits?.pets, 5);

  // budget_min 50000 clamped to 30000, budget_max 200 clamped to 300
  // since min > max, they get swapped so min <= max
  assert.equal(draft.budget_min, 300);
  assert.equal(draft.budget_max, 30000);

  // move_days 999 clamped to 365
  assert.equal(draft.move_days, 365);

  // tolerances: lo <= hi
  assert.deepEqual(draft.tolerances?.sleep, [1, 5]);
  assert.deepEqual(draft.tolerances?.clean, [1, 5]);

  // foreign fields dropped
  assert.equal((draft as any).extra_field_unknown, undefined);
  assert.equal((draft as any).gender_guess, undefined);

  // evidence clamped to <= 80 chars
  assert.ok(evidence["habits.sleep"].length <= 80);
  assert.equal(evidence.area, "Hà Đông");
  assert.equal(evidence.extra_field, undefined);
});

test("API POST /api/ai/extract-profile thành công với Gemini stub hợp lệ", async (t) => {
  restoreEnv(t);
  const { session } = await setupServer(t);
  const client = session();

  // Đăng ký người dùng
  await client("POST", "/register", {
    name: "Lan Anh",
    email: "lananh@test.local",
    password,
  });

  const stub = await startGeminiStub((req) => {
    // Kiểm tra PII đã được ẩn trước khi gửi cho Gemini
    assert.ok(!req.body.includes("0987654321"));
    assert.ok(req.body.includes("[đã ẩn]"));

    return {
      body: {
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    area: "Hà Đông",
                    budget_min: 1500,
                    budget_max: 2000,
                    move_days: 0,
                    smoking: false,
                    no_smoking: true,
                    pets: true,
                    no_pets: false,
                    habits: { sleep: 2, clean: 4, guests: 2, pets: 5 },
                    tolerances: { sleep: [1, 3] },
                    evidence: {
                      area: "Mỗ Lao Hà Đông",
                      budget_min: "1.5-2tr",
                      sleep: "ngủ sớm trước 23h",
                    },
                  }),
                },
              ],
            },
          },
        ],
      },
    };
  });
  t.after(() => stub.close());

  process.env.GEMINI_BASE_URL = stub.baseUrl;
  process.env.GEMINI_API_KEY = "test-key";

  const res = await client<any>("POST", "/ai/extract-profile", {
    text: "Tìm bạn ở ghép khu Mỗ Lao Hà Đông, giá 1.5-2tr, chuyển ngay, ngủ sớm trước 23h. Liên hệ SĐT 0987654321 nhé!",
    consent: true,
  });

  assert.equal(res.source, "model");
  assert.equal(res.draft.area, "Hà Đông");
  assert.equal(res.draft.budget_min, 1500);
  assert.equal(res.draft.budget_max, 2000);
  assert.equal(res.draft.habits.sleep, 2);
  assert.ok(res.removed.includes("số điện thoại"));
  assert.equal(res.evidence.area, "Mỗ Lao Hà Đông");
});

test("API POST /api/ai/extract-profile: stub trả sleep = 9 bị clamp về 5", async (t) => {
  restoreEnv(t);
  const { session } = await setupServer(t);
  const client = session();

  await client("POST", "/register", {
    name: "Minh Quân",
    email: "minhquan@test.local",
    password,
  });

  const stub = await startGeminiStub(() => ({
    body: {
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              {
                text: JSON.stringify({
                  area: "Cầu Giấy",
                  budget_min: 2000,
                  budget_max: 2000,
                  habits: { sleep: 9, clean: 10 },
                  evidence: { sleep: "cú đêm" },
                }),
              },
            ],
          },
        },
      ],
    },
  }));
  t.after(() => stub.close());

  process.env.GEMINI_BASE_URL = stub.baseUrl;
  process.env.GEMINI_API_KEY = "test-key";

  const res = await client<any>("POST", "/ai/extract-profile", {
    text: "Mình tìm phòng ở Cầu Giấy tầm 2 triệu, thức rất muộn.",
    consent: true,
  });

  assert.equal(res.source, "model");
  assert.equal(res.draft.area, "Cầu Giấy");
  // sleep = 9 was clamped to 5
  assert.equal(res.draft.habits.sleep, 5);
  // clean = 10 was clamped to 5
  assert.equal(res.draft.habits.clean, 5);
});

test("API POST /api/ai/extract-profile fallback khi không có key", async (t) => {
  restoreEnv(t);
  const { session } = await setupServer(t);
  const client = session();

  await client("POST", "/register", {
    name: "Thu Trang",
    email: "thutrang@test.local",
    password,
  });

  delete process.env.GEMINI_API_KEY;

  const res = await client<any>("POST", "/ai/extract-profile", {
    text: "Tìm bạn ở ghép Mỗ Lao Hà Đông, ngân sách 1.5-2tr, chuyển vào ngay.",
    consent: true,
  });

  assert.equal(res.source, "rules");
  assert.equal(res.draft.area, "Hà Đông");
  assert.equal(res.draft.budget_min, 1500);
  assert.equal(res.draft.budget_max, 2000);
  assert.equal(res.draft.move_days, 0);
});

test("API POST /api/ai/extract-profile kiểm tra quyền truy cập và dữ liệu đầu vào", async (t) => {
  restoreEnv(t);
  const { session } = await setupServer(t);

  // 1. Chưa đăng nhập -> 401 Unauthorized
  const unauthClient = session();
  await unauthClient(
    "POST",
    "/ai/extract-profile",
    { text: "Tìm bạn ở ghép Hà Đông ngân sách 2 triệu", consent: true },
    401,
  );

  // Đăng nhập
  await unauthClient("POST", "/register", {
    name: "Bảo Ngọc",
    email: "baongoc@test.local",
    password,
  });

  // 2. Không đồng ý consent -> 400
  await unauthClient(
    "POST",
    "/ai/extract-profile",
    { text: "Tìm bạn ở ghép Hà Đông ngân sách 2 triệu", consent: false },
    400,
  );

  // 3. Văn bản quá ngắn (< 10 ký tự) -> 400
  await unauthClient(
    "POST",
    "/ai/extract-profile",
    { text: "Tìm phòng", consent: true },
    400,
  );
});
