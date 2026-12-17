// Lệnh quản trị chạy trên CSDL Turso của bản Vercel (prod).
// Cách dùng: npm run manage:cloud -- create-admin | stats | seed-demo --force | clear-demo --force
// Cần TURSO_DATABASE_URL và TURSO_AUTH_TOKEN (đặt trong file .env.cloud, không commit).
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cloudClient, initializeCloudSchema } from "./cloud-db.js";
import { clearAllNonAdminData, clearDemo, seedDemo } from "./demo-seed.js";
import { promptAdmin } from "./manage.js";
import { batchedCloudQueries } from "./queries.js";
import { formatPairDemoSummary, pairDemoAccount, parsePairDemoArgs } from "./pair-demo.js";

const USAGE =
  "Cách dùng: npm run manage:cloud -- create-admin | stats | seed-demo --force | clear-demo --force | clear-all-data --force | pair-demo <email> [--partner <email>] --force";

async function main() {
  const [, , command, ...restArgs] = process.argv;
  if (!["create-admin", "stats", "seed-demo", "clear-demo", "clear-all-data", "pair-demo"].includes(command))
    throw new Error(USAGE);

  const client = cloudClient();
  const host = new URL(
    process.env.TURSO_DATABASE_URL!.replace(/^libsql:/, "https:"),
  ).host;
  console.log(`CSDL đích: Turso ${host}`);
  try {
    await initializeCloudSchema(client);
    await client.execute(
      "CREATE TABLE IF NOT EXISTS demo_users(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE)",
    );
    const db = batchedCloudQueries(client);
    const force = process.argv.includes("--force");

    if (command === "create-admin") return await promptAdmin(db);

    if (command === "pair-demo") {
      if (!force) {
        console.log(
          "Lệnh này ghi dữ liệu ghép đôi demo vào CSDL prod. Thêm --force để xác nhận.",
        );
        process.exitCode = 1;
        return;
      }
      const options = parsePairDemoArgs(restArgs);
      const result = await pairDemoAccount(db, options);
      console.log(formatPairDemoSummary(result));
      return;
    }

    if (command === "clear-all-data") {
      if (!force) {
        console.log(
          "Lệnh này xóa toàn bộ người dùng không phải quản trị, tin tìm trọ và tin pass đồ trên CSDL đích (chỉ giữ tài khoản quản trị). Thêm --force để xác nhận.",
        );
        process.exitCode = 1;
        return;
      }
      const result = await clearAllNonAdminData(db, { force });
      if (!result.ok) process.exitCode = 1;
      return;
    }

    if (command === "seed-demo" || command === "clear-demo") {
      if (!force) {
        console.log(
          "Lệnh này ghi vào CSDL prod. Hồ sơ demo sẽ hiện với người dùng thật cho tới khi chạy clear-demo. Thêm --force để xác nhận.",
        );
        process.exitCode = 1;
        return;
      }
      try {
        const result =
          command === "seed-demo"
            ? await seedDemo(db, { force })
            : await clearDemo(db, { force });
        if (!result.ok) process.exitCode = 1;
      } catch (error) {
        console.error(
          "Ghi vào Turso thất bại, không có thay đổi nào được lưu (mật khẩu in ở trên, nếu có, KHÔNG dùng được). Hãy chạy lại lệnh.",
        );
        throw error;
      }
      return;
    }

    for (const table of [
      "users",
      "demo_users",
      "profiles",
      "invites",
      "messages",
      "households",
      "room_listings",
      "room_listing_specs",
      "pass_items",
    ]) {
      console.log(`${table}: ${await db.count("SELECT count(*) FROM " + table)}`);
    }
  } finally {
    client.close();
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
