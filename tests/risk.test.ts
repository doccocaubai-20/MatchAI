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
  evaluateListingRisk,
  riskRules,
  type RiskLevel,
} from "../src/risk.js";

const password = "Password12345";

function restoreEnv(t: TestContext) {
  const saved = { ...process.env };
  t.after(() => {
    process.env = { ...saved };
    resetAiStateForTesting();
  });
  resetAiStateForTesting();
}

async function completeProfile(
  client: <T = unknown>(method: string, path: string, payload?: object) => Promise<T>,
  name: string,
) {
  await client("put", "/profile", {
    name,
    age: 21,
    school: "PTIT",
    area: "Hà Đông",
    budget_min: 1500,
    budget_max: 2500,
    move_days: 15,
    bio: "Mình thích không gian yên tĩnh, sạch sẽ.",
    gender: "Không công khai",
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: false,
    active: true,
    habits: { sleep: 2, clean: 4, guests: 2, pets: 1 },
    tolerances: {
      sleep: [1, 3],
      clean: [3, 5],
      guests: [1, 3],
      pets: [1, 2],
    },
    weights: { sleep: 1, clean: 1, guests: 1, pets: 1 },
  });
}

async function setupServer(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "roommate-risk-test-"));
  const filename = join(root, "roommate.db");
  const { app, database, queries } = createApp(filename, false);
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

  return { call: session(), session, database, queries };
}

test("riskRules: 10 câu rủi ro phải ra mức medium hoặc high và có lý do", () => {
  const riskySentences = [
    {
      text: "Bạn chuyển cọc trước 500k để giữ phòng nhé, nhiều người đang hỏi.",
      expectedMinLevel: "medium",
    },
    {
      text: "CK trước 1 triệu vào STK 1903678888 Techcombank để mình khóa phòng.",
      expectedMinLevel: "high",
    },
    {
      text: "Bạn gửi giúp mình mã OTP vừa nhận về máy để hoàn tất thủ tục đăng ký phòng.",
      expectedMinLevel: "high",
    },
    {
      text: "Xem hình ảnh và hợp đồng chi tiết tại bit.ly/phong-tro-gia-re",
      expectedMinLevel: "medium",
    },
    {
      text: "Phòng này nhiều người đang hỏi, chỉ còn hôm nay thôi bạn chốt ngay kẻo hết.",
      expectedMinLevel: "medium",
    },
    {
      text: "Add Zalo 0912345678 ngay để trao đổi chi tiết nhé.",
      expectedMinLevel: "medium",
    },
    {
      text: "Bạn đặt cọc online giữ chỗ trước rồi mình mới gửi địa chỉ xem phòng.",
      expectedMinLevel: "high",
    },
    {
      text: "Chuyển khoản vào số tài khoản Vietcombank 001100223344 để giữ chỗ.",
      expectedMinLevel: "high",
    },
    {
      text: "Inbox qua Telegram @phongtrohanoi ngay để nhận chìa khóa phòng.",
      expectedMinLevel: "medium",
    },
    {
      text: "Chung cư cao cấp full đồ chỉ 500k, chuyển cọc giữ chỗ luôn hôm nay.",
      expectedMinLevel: "high",
    },
  ];

  assert.equal(riskySentences.length, 10);

  for (let i = 0; i < riskySentences.length; i++) {
    const item = riskySentences[i];
    const result = riskRules(item.text);
    assert(
      result.level === "medium" || result.level === "high",
      `Câu rủi ro ${i + 1} ("${item.text}") phải ra medium hoặc high, nhưng ra "${result.level}"`,
    );
    assert(
      result.reasons.length > 0,
      `Câu rủi ro ${i + 1} phải có ít nhất 1 lý do`,
    );
    for (const r of result.reasons) {
      assert(r.length > 0, "Lý do không được rỗng");
      assert(
        !r.includes("ngu ngốc") && !r.includes("kẻ lừa đảo"),
        "Lý do phải trung tính, không phán xét nhân cách",
      );
    }
  }
});

test("riskRules: 10 câu bình thường thực tế phải ra none và không có lý do", () => {
  const normalSentences = [
    "Phòng 2tr5, cọc 1 tháng khi ký hợp đồng thuê.",
    "Nhà có chỗ để xe máy miễn phí ở tầng 1.",
    "Bạn rảnh lúc nào thì qua xem phòng trực tiếp nhé.",
    "Mình là sinh viên năm 3, tìm bạn sạch sẽ và không hút thuốc.",
    "Hợp đồng thuê 6 tháng, thanh toán tiền nhà vào đầu mỗi tháng.",
    "Tiền điện nước tính theo giá nhà nước, chia đều theo đầu người.",
    "Bạn qua ngõ 250 Nguyễn Trãi xem phòng vào khoảng 19h tối mai được không?",
    "Khi nào đến xem phòng ưng ý thì hai bên mới trao đổi việc đặt cọc.",
    "Phòng khép kín có điều hòa, bình nóng lạnh và ban công phơi đồ.",
    "Mình hẹn gặp nhau ở quán nước gần trường để trao đổi cụ thể trước nhé.",
  ];

  assert.equal(normalSentences.length, 10);

  for (let i = 0; i < normalSentences.length; i++) {
    const text = normalSentences[i];
    const result = riskRules(text);
    assert.equal(
      result.level,
      "none",
      `Câu bình thường ${i + 1} ("${text}") phải ra "none", nhưng ra "${result.level}" (lý do: ${result.reasons.join(", ")})`,
    );
    assert.equal(
      result.reasons.length,
      0,
      `Câu bình thường ${i + 1} không được có lý do, nhưng có: ${JSON.stringify(result.reasons)}`,
    );
  }
});

test("Chat safety: tin rủi ro không bị chặn, lưu risk_flags, người gửi không thấy cảnh báo, người nhận thấy", async (t) => {
  restoreEnv(t);
  const { session, database } = await setupServer(t);

  const clientA = session();
  const clientB = session();

  // Đăng ký user A
  await clientA("post", "/register", {
    name: "User An",
    email: "user_a@example.com",
    password,
    adult: true,
  });
  await completeProfile(clientA, "User An");

  // Đăng ký user B
  await clientB("post", "/register", {
    name: "User Binh",
    email: "user_b@example.com",
    password,
    adult: true,
  });
  await completeProfile(clientB, "User Binh");

  // Lấy me của A và B
  const meA = await clientA<{ user: { id: string } }>("get", "/me");
  const meB = await clientB<{ user: { id: string } }>("get", "/me");

  // User A gửi invite cho User B
  const inviteRes = await clientA<{ id: string }>("post", "/invites", {
    to_id: meB.user.id,
  });
  const inviteId = inviteRes.id;

  // User B chấp nhận invite
  await clientB("post", `/invites/${inviteId}/respond`, { status: "accepted" });

  // User A gửi tin bình thường
  const msg1 = await clientA<{ ok: boolean; id: string }>(
    "post",
    `/invites/${inviteId}/messages`,
    { body: "Chào bạn, khi nào bạn rảnh qua xem phòng nhé." },
  );
  assert.equal(msg1.ok, true);

  // Đợi 1.1s để tránh giới hạn tốc độ 1 tin/giây giữa các tin nhắn
  await new Promise((resolve) => setTimeout(resolve, 1100));

  // User A gửi tin rủi ro (yêu cầu chuyển cọc trước)
  const riskyText =
    "Bạn chuyển cọc trước 500k để giữ phòng nhé, nhiều người đang hỏi.";
  const msg2 = await clientA<{ ok: boolean; id: string }>(
    "post",
    `/invites/${inviteId}/messages`,
    { body: riskyText },
  );
  assert.equal(msg2.ok, true, "Tin nhắn rủi ro không được bị chặn gửi!");

  // Kiểm tra bảng risk_flags đã lưu tin thứ 2
  const flag = await database.get<{
    kind: string;
    ref_id: string;
    level: string;
    reasons: string;
    reviewed: number;
  }>("SELECT * FROM risk_flags WHERE ref_id=?", msg2.id);
  assert(flag, "Tin nhắn rủi ro phải được lưu vào risk_flags");
  assert.equal(flag.kind, "message");
  assert(flag.level === "medium" || flag.level === "high");
  assert.equal(flag.reviewed, 0);

  // User A lấy danh sách tin nhắn
  const chatA = await clientA<{
    messages: { id: string; sender_id: string; body: string; risk?: { level: string; reasons: string[] } }[];
  }>("get", `/invites/${inviteId}/messages`);
  const messageForA = chatA.messages.find((m) => m.id === msg2.id);
  assert(messageForA);
  assert.equal(messageForA.sender_id, meA.user.id);
  const riskForA: unknown = messageForA.risk;
  assert.equal(
    riskForA,
    undefined,
    "API không được trả thông tin risk cho người gửi",
  );
  // Mô phỏng hiển thị trên UI đối với người gửi:
  const isMineA = messageForA.sender_id === meA.user.id;
  const showWarningToA =
    !isMineA &&
    Boolean(
      messageForA.risk &&
        (messageForA.risk.level === "medium" ||
          messageForA.risk.level === "high"),
    );
  assert.equal(
    showWarningToA,
    false,
    "Người gửi (User A) TUYỆT ĐỐI KHÔNG được thấy thẻ cảnh báo!",
  );

  // User B lấy danh sách tin nhắn
  const chatB = await clientB<{
    messages: { id: string; sender_id: string; body: string; risk?: { level: string; reasons: string[] } }[];
  }>("get", `/invites/${inviteId}/messages`);
  const messageForB = chatB.messages.find((m) => m.id === msg2.id);
  assert(messageForB);
  assert.equal(messageForB.sender_id, meA.user.id);
  assert(messageForB.risk, "Tin nhắn gửi tới người nhận phải có thông tin risk");
  assert(
    messageForB.risk.level === "medium" || messageForB.risk.level === "high",
  );
  // Mô phỏng hiển thị trên UI đối với người nhận:
  const isMineB = messageForB.sender_id === meB.user.id;
  const showWarningToB =
    !isMineB &&
    Boolean(
      messageForB.risk &&
        (messageForB.risk.level === "medium" ||
          messageForB.risk.level === "high"),
    );
  assert.equal(
    showWarningToB,
    true,
    "Người nhận (User B) BẮT BUỘC phải thấy thẻ cảnh báo màu vàng!",
  );
});

test("Room listing risk: kết hợp AI và rules, lưu risk_flags, chi tiết tin hiện banner cho người xem, quản trị xem và duyệt", async (t) => {
  restoreEnv(t);

  // Thiết lập Gemini stub trả về rủi ro
  const stub = await startGeminiStub(async (req) => {
    assert(req.headers["x-goog-api-key"] === "test-risk-key");
    return {
      body: {
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    level: "high",
                    reasons: ["Yêu cầu chuyển tiền trước khi xem phòng"],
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

  process.env.GEMINI_API_KEY = "test-risk-key";
  process.env.GEMINI_BASE_URL = stub.baseUrl;

  const { session, database } = await setupServer(t);
  const clientUser = session();
  const clientAdmin = session();

  // Đăng ký user thường
  await clientUser("post", "/register", {
    name: "User Dang Tin",
    email: "dangtin@example.com",
    password,
    adult: true,
  });
  await completeProfile(clientUser, "User Dang Tin");

  // Đăng ký user admin
  await clientAdmin("post", "/register", {
    name: "Admin System",
    email: "admin@example.com",
    password,
    adult: true,
  });
  const adminMe = await clientAdmin<{ user: { id: string } }>("get", "/me");
  await database.run(
    "UPDATE users SET is_admin=1 WHERE id=?",
    adminMe.user.id,
  );

  // User đăng tin ở ghép có dấu hiệu rủi ro
  const listingRes = await clientUser<{ id: string }>(
    "put",
    "/listings/mine",
    {
      publish: true,
      kind: "has-room",
      title: "Chung cư cao cấp full đồ 500k",
      area: "Hà Đông",
      price: 500000,
      slots: 1,
      move_in: "2026-12-01",
      description:
        "Phòng đẹp giá rẻ, bạn chuyển cọc trước để giữ chỗ luôn hôm nay nhé.",
    },
  );
  const listingId = listingRes.id;
  assert(listingId);

  // Xem chi tiết tin từ góc độ người xem
  const clientViewer = session();
  const detail = await clientViewer<{
    listing: {
      id: string;
      title: string;
      risk?: { level: string; reasons: string[] };
    };
  }>("get", `/listings/${listingId}`);
  assert.equal(detail.listing.id, listingId);
  assert(detail.listing.risk, "Tin rủi ro phải trả về trường risk");
  assert.equal(detail.listing.risk.level, "high");
  assert(detail.listing.risk.reasons.length > 0);

  // Kiểm tra quản trị: GET /admin/overview
  const overview = await clientAdmin<{
    stats: Record<string, number>;
    risks: {
      id: string;
      kind: string;
      ref_id: string;
      level: string;
      reasons: string[];
      reviewed: number;
    }[];
  }>("get", "/admin/overview");

  assert(overview.stats.pending_risks >= 1, "Phải có pending_risks trong stats");
  const riskItem = overview.risks.find((r) => r.ref_id === listingId);
  assert(riskItem, "Danh sách rủi ro quản trị phải chứa tin đăng vừa tạo");
  assert.equal(riskItem.kind, "listing");
  assert.equal(riskItem.level, "high");
  assert.equal(riskItem.reviewed, 0);

  // Quản trị viên đánh dấu Đã xem: POST /admin/risks/:id/review
  const reviewRes = await clientAdmin<{ ok: boolean }>(
    "post",
    `/admin/risks/${riskItem.id}/review`,
  );
  assert.equal(reviewRes.ok, true);

  // Kiểm tra lại DB flag đã đổi thành reviewed=1
  const updatedFlag = await database.get<{ reviewed: number }>(
    "SELECT reviewed FROM risk_flags WHERE id=?",
    riskItem.id,
  );
  assert.equal(updatedFlag?.reviewed, 1);

  // Overview không còn chứa flag chưa duyệt này nữa
  const overviewAfter = await clientAdmin<{
    risks: { id: string }[];
  }>("get", "/admin/overview");
  assert(
    !overviewAfter.risks.some((r) => r.id === riskItem.id),
    "Sau khi duyệt, rủi ro không còn xuất hiện trong danh sách chưa xử lý",
  );
});

test("evaluateListingRisk fallback theo rules khi không có Gemini key", async (t) => {
  restoreEnv(t);
  delete process.env.GEMINI_API_KEY;

  const { queries } = await setupServer(t);

  const result = await evaluateListingRisk(
    queries,
    "any-user",
    "Chung cư cao cấp full đồ 500k",
    "Phòng đẹp giá rẻ, chuyển cọc giữ chỗ luôn hôm nay nhé.",
    500000,
  );

  assert.equal(result.level, "high");
  assert.equal(result.source, "rules");
  assert(result.reasons.length > 0);
});
