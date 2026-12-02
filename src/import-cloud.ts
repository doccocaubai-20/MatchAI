import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cloudClient, initializeCloudSchema } from "./cloud-db.js";
import { cloudQueries, type Database } from "./queries.js";

const tables = [
  "users",
  "profiles",
  "profile_hometowns",
  "room_listings",
  "lifestyle_answers",
  "google_accounts",
  "invites",
  "room_listing_invites",
  "messages",
  "households",
  "expenses",
  "agreements",
  "reports",
  "blocks",
  "plan_requests",
  "rewards",
  "credit_ledger",
  "support_tickets",
  "support_replies",
  "student_verifications",
  "saved_profiles",
  "message_reads",
  "meetings",
] as const;

export async function importPilot(source: DatabaseSync, destination: Database) {
  source.exec("BEGIN");
  try {
    return await destination.write(async (transaction) => {
      if (await transaction.count("SELECT COUNT(*) FROM users")) {
        throw new Error("The target database already contains accounts");
      }
      const referrers: { user: string; referrer: string }[] = [];
      let accounts = 0;
      for (const table of tables) {
        if (
          !source
            .prepare(
              "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
            )
            .get(table)
        )
          continue;
        for (const row of source.prepare(`SELECT * FROM ${table}`).iterate()) {
          if (table === "users") {
            accounts++;
            if (
              typeof row.id === "string" &&
              typeof row.referrer_id === "string"
            ) {
              referrers.push({ user: row.id, referrer: row.referrer_id });
              row.referrer_id = null;
            }
          }
          if (table === "student_verifications" && row.status === "pending") {
            row.status = "expired";
            row.image = null;
          }
          const columns = Object.keys(row);
          if (!columns.every((column) => /^[a-z_]+$/.test(column)))
            throw new Error("Unexpected source schema");
          await transaction.run(
            `INSERT INTO ${table} (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})`,
            ...Object.values(row),
          );
        }
      }
      for (const { user, referrer } of referrers) {
        await transaction.run(
          "UPDATE users SET referrer_id=? WHERE id=?",
          referrer,
          user,
        );
      }
      return accounts;
    });
  } finally {
    source.exec("ROLLBACK");
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const sourcePath = process.argv[2];
  if (!sourcePath)
    throw new Error("Usage: node dist/src/import-cloud.js <pilot.db>");
  const source = new DatabaseSync(sourcePath, { readOnly: true });
  try {
    const client = cloudClient();
    try {
      await initializeCloudSchema(client);
      const accounts = await importPilot(source, cloudQueries(client));
      console.log(`Imported ${accounts} accounts and their pilot data`);
    } finally {
      client.close();
    }
  } finally {
    source.close();
  }
}
