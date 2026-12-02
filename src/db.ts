import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { ADD_VERIFICATION_DOCUMENT_TYPE, SCHEMA } from "./schema.js";
import type { Queries } from "./queries.js";

export type Plan = "basic" | "advance" | "premium" | "landlord";
export type PaidPlan = Exclude<Plan, "basic">;

export interface PlanDefinition {
  id: Plan;
  name: string;
  price: number;
  invites: number;
  invite_window_days: number;
  period_days: number | null;
  validity_label: string;
}

export const PLAN_CATALOG: readonly PlanDefinition[] = [
  {
    id: "basic",
    name: "Basic",
    price: 0,
    invites: 5,
    invite_window_days: 7,
    period_days: null,
    validity_label: "Trong khi nhu cầu còn hiệu lực",
  },
  {
    id: "advance",
    name: "Advance",
    price: 79000,
    invites: 20,
    invite_window_days: 30,
    period_days: 30,
    validity_label: "30 ngày/lần mua",
  },
  {
    id: "premium",
    name: "Premium",
    price: 149000,
    invites: 40,
    invite_window_days: 45,
    period_days: 45,
    validity_label: "45 ngày/lần mua",
  },
  {
    id: "landlord",
    name: "Chủ nhà",
    price: 249000,
    invites: 5,
    invite_window_days: 7,
    period_days: 30,
    validity_label: "30 ngày/lần mua",
  },
];

export const PLAN_BY_ID: Readonly<Record<Plan, PlanDefinition>> = {
  basic: PLAN_CATALOG[0],
  advance: PLAN_CATALOG[1],
  premium: PLAN_CATALOG[2],
  landlord: PLAN_CATALOG[3],
};

export const PLAN_LIMIT: Readonly<Record<Plan, number>> = {
  basic: PLAN_BY_ID.basic.invites,
  advance: PLAN_BY_ID.advance.invites,
  premium: PLAN_BY_ID.premium.invites,
  landlord: PLAN_BY_ID.landlord.invites,
};

export const PLAN_PRICE: Readonly<Record<PaidPlan, number>> = {
  advance: PLAN_BY_ID.advance.price,
  premium: PLAN_BY_ID.premium.price,
  landlord: PLAN_BY_ID.landlord.price,
};

export function isPaidPlan(value: string): value is PaidPlan {
  return value === "advance" || value === "premium" || value === "landlord";
}

export interface User {
  id: string;
  email: string;
  pw_hash: string;
  name: string;
  is_admin: number;
  banned: number;
  created: number;
  referral_code: string;
  plan: Plan;
  plan_start: number;
  plan_end: number;
  credits: number;
}

export const now = () => Math.floor(Date.now() / 1000);
export const uid = () => randomUUID().replaceAll("-", "");
export const defaultDatabase = () =>
  process.env.ROOMMATE_DB ??
  fileURLToPath(new URL("../../data/roommate.db", import.meta.url));

export function openDatabase(filename = defaultDatabase()) {
  if (filename !== ":memory:")
    mkdirSync(dirname(resolve(filename)), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec(
    "PRAGMA foreign_keys=ON; PRAGMA busy_timeout=10000; PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON;",
  );
  const connection = {
    db,
    get<T>(sql: string, ...params: SQLInputValue[]) {
      return db.prepare(sql).get(...params) as T | undefined;
    },
    all<T>(sql: string, ...params: SQLInputValue[]) {
      return db.prepare(sql).all(...params) as T[];
    },
    run(sql: string, ...params: SQLInputValue[]) {
      return db.prepare(sql).run(...params);
    },
    count(sql: string, ...params: SQLInputValue[]) {
      const row = db.prepare(sql).get(...params);
      return Number(Object.values(row ?? {})[0] ?? 0);
    },
    write<T>(operation: () => T): T {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = operation();
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };

  connection.write(() => {
    db.exec(SCHEMA);
    const planColumns = connection.all<{ name: string }>(
      "PRAGMA table_info(plan_requests)",
    );
    if (!planColumns.some(({ name }) => name === "credit_to_apply")) {
      db.exec(
        "ALTER TABLE plan_requests ADD COLUMN credit_to_apply INTEGER NOT NULL DEFAULT 0",
      );
    }
    const profileColumns = connection.all<{ name: string }>(
      "PRAGMA table_info(profiles)",
    );
    if (!profileColumns.some(({ name }) => name === "preferred_gender")) {
      db.exec(
        "ALTER TABLE profiles ADD COLUMN preferred_gender TEXT DEFAULT 'Không quan trọng'",
      );
    }
    const verificationColumns = connection.all<{ name: string }>(
      "PRAGMA table_info(student_verifications)",
    );
    if (!verificationColumns.some(({ name }) => name === "document_type")) {
      db.exec(ADD_VERIFICATION_DOCUMENT_TYPE);
    }
  });
  return connection;
}

export type Connection = ReturnType<typeof openDatabase>;

export async function makeCode(c: Queries) {
  let code: string;
  do {
    code = "RM" + randomBytes(4).toString("hex").toUpperCase();
  } while (await c.get("SELECT 1 FROM users WHERE referral_code=?", code));
  return code;
}
