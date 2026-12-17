import { hash } from "@node-rs/argon2";
import { mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { backup, DatabaseSync } from "node:sqlite";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import {
  defaultDatabase,
  makeCode,
  now,
  openDatabase,
  uid,
  type Connection,
} from "./db.js";
import { insertProfile } from "./matching.js";
import { localQueries, type Database } from "./queries.js";
import { EMAIL, emailKey, PASSWORD_OPTIONS, strongPassword } from "./server.js";
import { clearAllNonAdminData, clearDemo, seedDemo } from "./demo-seed.js";
import { formatPairDemoSummary, pairDemoAccount, parsePairDemoArgs } from "./pair-demo.js";

export { clearDemo, seedDemo, pairDemoAccount };

export async function createAdmin(
  c: Connection | Database,
  name: string,
  email: string,
  password: string,
) {
  const passwordHash = await hash(password, PASSWORD_OPTIONS);
  const id = uid();
  const timestamp = now();
  const db = "db" in c ? localQueries(c as Connection) : (c as Database);
  return db.write(async (tx) => {
    if (await tx.get("SELECT 1 FROM users WHERE email=?", email)) return false;
    await tx.run(
      `INSERT INTO users(id,email,pw_hash,name,is_admin,created,referral_code,plan_start,plan_end)
       VALUES(?,?,?,?,?,?,?,?,?)`,
      id,
      email,
      passwordHash,
      name,
      1,
      timestamp,
      await makeCode(tx),
      timestamp,
      timestamp + 30 * 86400,
    );
    await insertProfile(tx, id, timestamp);
    return true;
  });
}

export async function backupWithoutStudentImages(
  c: Connection,
  destination: string,
) {
  const folder = dirname(destination);
  mkdirSync(folder, { recursive: true });
  const temporary = mkdtempSync(join(folder, ".roommate-backup-"));
  const snapshot = join(temporary, "snapshot.db");
  try {
    await backup(c.db, snapshot);
    const copy = new DatabaseSync(snapshot);
    try {
      copy.exec(`PRAGMA journal_mode=DELETE;
        PRAGMA secure_delete=ON;
        UPDATE student_verifications SET status='expired',image=NULL WHERE status='pending';
        VACUUM;`);
    } finally {
      copy.close();
    }
    renameSync(snapshot, destination);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

export async function promptAdmin(c: Connection | Database) {
  if (!stdin.isTTY)
    throw new Error("Hãy chạy lệnh tạo quản trị viên trong cửa sổ terminal.");
  let hideInput = false;
  const output = new Writable({
    write(chunk, _encoding, callback) {
      if (!hideInput) stdout.write(chunk);
      callback();
    },
  });
  const terminal = createInterface({ input: stdin, output, terminal: true });
  async function secret(prompt: string) {
    stdout.write(prompt);
    hideInput = true;
    try {
      return await terminal.question("");
    } finally {
      hideInput = false;
      stdout.write("\n");
    }
  }

  try {
    const name = (await terminal.question("Tên người quản trị: "))
      .trim()
      .slice(0, 60);
    const email = emailKey(await terminal.question("Email đăng nhập: ")).slice(
      0,
      130,
    );
    if (name.length < 2 || !EMAIL.test(email))
      throw new Error("Tên hoặc email không hợp lệ.");
    const password = await secret("Mật khẩu (12–150 ký tự gồm chữ và số): ");
    if (
      password.length < 12 ||
      password.length > 150 ||
      !strongPassword(password)
    ) {
      throw new Error("Mật khẩu không đủ mạnh.");
    }
    if (password !== (await secret("Nhập lại mật khẩu: ")))
      throw new Error("Hai mật khẩu không khớp.");
    if (!(await createAdmin(c, name, email, password)))
      throw new Error("Email đã được sử dụng.");
    console.log("Đã tạo quản trị viên. Hãy đăng nhập trên website.");
  } finally {
    terminal.close();
  }
}

export async function demoShift(
  c: Connection,
  houseId: string,
  daysInput: string | number,
) {
  const isDemo =
    process.env.DEMO_MODE === "1" ||
    process.env.ROOMMATE_ENV === "development";
  if (!isDemo) {
    throw new Error(
      "Lệnh demo-shift chỉ có thể chạy khi DEMO_MODE=1 hoặc ROOMMATE_ENV=development.",
    );
  }
  const days = Number(daysInput);
  if (!Number.isInteger(days) || days <= 0) {
    throw new Error("Số ngày cần lùi phải là số nguyên dương.");
  }
  const rows = c.all<{ user_id: string; move_in_date: string }>(
    "SELECT user_id, move_in_date FROM move_ins WHERE household_id=?",
    houseId,
  );
  if (!rows.length) {
    throw new Error("Không tìm thấy thông tin chuyển vào cho nhà này.");
  }
  for (const r of rows) {
    const d = new Date(r.move_in_date + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() - days);
    const newDate = d.toISOString().slice(0, 10);
    c.run(
      "UPDATE move_ins SET move_in_date=? WHERE household_id=? AND user_id=?",
      newDate,
      houseId,
      r.user_id,
    );
  }
  console.log(
    `Đã lùi ngày chuyển vào của ${rows.length} thành viên đi ${days} ngày cho nhà ${houseId}.`,
  );
}

async function main() {
  const [, , command, ...restArgs] = process.argv;
  const [arg1, arg2] = restArgs;
  if (
    ![
      "create-admin",
      "backup",
      "stats",
      "demo-shift",
      "seed-demo",
      "clear-demo",
      "clear-all-data",
      "pair-demo",
    ].includes(command) ||
    (command === "backup" && !arg1) ||
    (command === "demo-shift" && (!arg1 || !arg2))
  ) {
    throw new Error(
      "Cách dùng: npm run manage -- create-admin | backup <file.db> | stats | demo-shift <house_id> <so_ngay> | seed-demo [--force] | clear-demo [--force] | clear-all-data --force | pair-demo <email> [--partner <email>]",
    );
  }
  const filename = defaultDatabase();
  const c = openDatabase(filename);
  try {
    if (command === "create-admin") return await promptAdmin(c);
    if (command === "demo-shift") return await demoShift(c, arg1, arg2);
    if (command === "pair-demo") {
      const options = parsePairDemoArgs(restArgs);
      const result = await pairDemoAccount(localQueries(c), options);
      console.log(formatPairDemoSummary(result));
      return;
    }
    if (command === "backup") {
      const path = resolve(arg1.replace(/^~[/\\]/, `${homedir()}/`));
      if (path === resolve(filename))
        throw new Error("Hãy chọn đường dẫn khác với cơ sở dữ liệu đang chạy.");
      await backupWithoutStudentImages(c, path);
      console.log(`Đã sao lưu cơ sở dữ liệu: ${path}`);
      return;
    }
    if (command === "seed-demo") {
      const force = process.argv.includes("--force");
      const result = await seedDemo(c, { force });
      if (!result.ok) process.exitCode = 1;
      return;
    }
    if (command === "clear-demo") {
      const force = process.argv.includes("--force");
      const result = await clearDemo(c, { force });
      if (!result.ok) process.exitCode = 1;
      return;
    }
    if (command === "clear-all-data") {
      const force = process.argv.includes("--force");
      const result = await clearAllNonAdminData(c, { force });
      if (!result.ok) process.exitCode = 1;
      return;
    }
    for (const table of [
      "users",
      "profiles",
      "invites",
      "messages",
      "households",
      "expenses",
      "support_tickets",
    ]) {
      console.log(`${table}: ${c.count("SELECT count(*) FROM " + table)}`);
    }
  } finally {
    c.db.close();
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
