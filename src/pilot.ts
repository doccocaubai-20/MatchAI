import { createHash, randomBytes } from "node:crypto";
import { now, uid } from "./db.js";
import type { Database, Queries } from "./queries.js";

export const PILOT_DEFAULT_AREA = "Hà Đông";
export const PILOT_DEFAULT_CODE_TTL_DAYS = 30;
const DAY_SECONDS = 86400;
const PILOT_CODE_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

export const PILOT_PUBLIC_NOTICE = {
  purpose:
    "Chương trình thử nghiệm tìm bạn ở ghép tại Hà Nội (ưu tiên Hà Đông). Hồ sơ thử nghiệm của bạn chỉ được nhóm dùng để đối chiếu thủ công sau khi bạn đồng ý hiển thị.",
  data_notice:
    "Hồ sơ thử nghiệm được tách riêng khỏi danh sách khám phá công khai. Bạn có thể xem lại hoặc rút lại sự đồng ý bất cứ lúc nào; thông tin liên hệ (email tài khoản) chỉ được chia sẻ khi cả hai bên đồng ý.",
  disclosure:
    "Nội dung ghép và giải thích tương thích do nhóm chuẩn bị thủ công từ thông tin người dùng tự khai, không phải kết quả đã được xác minh độc lập.",
} as const;

export type PilotConsentStatus = "accepted" | "declined" | "withdrawn";
export type PilotEventName =
  | "invite_opened"
  | "consent_accepted"
  | "consent_declined"
  | "consent_withdrawn";

export interface PilotAccessCodeRow {
  id: string;
  label: string;
  area: string;
  active: number;
  expires: number | null;
  created: number;
}

export interface PilotStatusResponse {
  enrolled: boolean;
  consent_status: "pending" | PilotConsentStatus;
  consent_at: number | null;
  first_accepted_at: number | null;
  withdrawn_at: number | null;
  access_code_id: string | null;
  updated: number | null;
}

export interface PilotInviteCheckResponse {
  valid: true;
  area_default: string;
  purpose: string;
  data_notice: string;
  disclosure: string;
}

export interface PilotConsentedParticipant {
  user_id: string;
  name: string;
  access_code_id: string;
  access_code_label: string;
  area_default: string;
  consent_status: "accepted";
  consent_at: number;
  first_accepted_at: number | null;
  created: number;
  updated: number;
}

export function hashPilotCode(rawCode: string): string {
  return createHash("sha256").update(rawCode).digest("hex");
}

export function generatePilotCode(): string {
  return randomBytes(24).toString("base64url");
}

export function isValidPilotCodeFormat(rawCode: string): boolean {
  return PILOT_CODE_PATTERN.test(rawCode);
}

export async function findActivePilotCode(
  q: Queries,
  rawCode: string,
  timestamp = now(),
): Promise<PilotAccessCodeRow | undefined> {
  const trimmed = rawCode.trim();
  if (!isValidPilotCodeFormat(trimmed)) return undefined;
  return q.get<PilotAccessCodeRow>(
    `SELECT id, label, area, active, expires, created
     FROM pilot_access_codes
     WHERE code_hash=? AND active=1 AND (expires IS NULL OR expires>?)`,
    hashPilotCode(trimmed),
    timestamp,
  );
}

export async function recordPilotEvent(
  q: Queries,
  params: {
    eventName: PilotEventName;
    userId?: string | null;
    accessCodeId?: string | null;
    metadata?: Record<string, string | number | boolean | null>;
    timestamp?: number;
  },
): Promise<void> {
  await q.run(
    `INSERT INTO pilot_events(id, event_name, user_id, access_code_id, metadata, created)
     VALUES(?,?,?,?,?,?)`,
    uid(),
    params.eventName,
    params.userId ?? null,
    params.accessCodeId ?? null,
    JSON.stringify(params.metadata ?? {}),
    params.timestamp ?? now(),
  );
}

export async function createPilotAccessCode(
  db: Database,
  adminUserId: string,
  options: {
    label?: string;
    area?: string;
    expiresInDays?: number | null;
  } = {},
) {
  const timestamp = now();
  const id = uid();
  const rawCode = generatePilotCode();
  const codeHash = hashPilotCode(rawCode);
  const label = (options.label ?? "").trim();
  const area = (options.area ?? PILOT_DEFAULT_AREA).trim() || PILOT_DEFAULT_AREA;
  const expires =
    options.expiresInDays === null
      ? null
      : timestamp + (options.expiresInDays ?? PILOT_DEFAULT_CODE_TTL_DAYS) * DAY_SECONDS;

  await db.write(async (tx) => {
    await tx.run(
      `INSERT INTO pilot_access_codes(id, code_hash, label, area, created_by, active, expires, created)
       VALUES(?,?,?,?,?,?,?,?)`,
      id,
      codeHash,
      label,
      area,
      adminUserId,
      1,
      expires,
      timestamp,
    );
  });

  return {
    id,
    code: rawCode,
    label,
    area,
    active: true,
    expires,
    created: timestamp,
  };
}

export async function openPilotInvite(
  db: Database,
  rawCode: string,
  userId?: string | null,
): Promise<PilotInviteCheckResponse | null> {
  const timestamp = now();
  const row = await findActivePilotCode(db, rawCode, timestamp);
  if (!row) return null;

  await recordPilotEvent(db, {
    eventName: "invite_opened",
    userId: userId ?? null,
    accessCodeId: row.id,
    timestamp,
  });

  return {
    valid: true,
    area_default: row.area,
    purpose: PILOT_PUBLIC_NOTICE.purpose,
    data_notice: PILOT_PUBLIC_NOTICE.data_notice,
    disclosure: PILOT_PUBLIC_NOTICE.disclosure,
  };
}

export async function getPilotStatus(
  q: Queries,
  userId: string,
): Promise<PilotStatusResponse> {
  const row = await q.get<{
    access_code_id: string;
    consent_status: PilotConsentStatus;
    consent_at: number;
    first_accepted_at: number | null;
    withdrawn_at: number | null;
    updated: number;
  }>(
    `SELECT access_code_id, consent_status, consent_at, first_accepted_at, withdrawn_at, updated
     FROM pilot_participants
     WHERE user_id=?`,
    userId,
  );
  if (!row) {
    return {
      enrolled: false,
      consent_status: "pending",
      consent_at: null,
      first_accepted_at: null,
      withdrawn_at: null,
      access_code_id: null,
      updated: null,
    };
  }
  return {
    enrolled: true,
    consent_status: row.consent_status,
    consent_at: row.consent_at,
    first_accepted_at: row.first_accepted_at,
    withdrawn_at: row.withdrawn_at,
    access_code_id: row.access_code_id,
    updated: row.updated,
  };
}

export type PilotConsentOutcome =
  | { ok: true; status: PilotStatusResponse }
  | { ok: false; code: "missing_code" | "invalid_code" };

export async function recordPilotConsent(
  db: Database,
  params: {
    userId: string;
    consent: boolean;
    inviteCode?: string;
  },
): Promise<PilotConsentOutcome> {
  const timestamp = now();
  const providedCode = params.inviteCode?.trim();

  return db.write(async (tx) => {
    const existing = await tx.get<{
      access_code_id: string;
      consent_status: PilotConsentStatus;
      consent_at: number;
      first_accepted_at: number | null;
      withdrawn_at: number | null;
      created: number;
      updated: number;
    }>(
      `SELECT access_code_id, consent_status, consent_at, first_accepted_at, withdrawn_at, created, updated
       FROM pilot_participants WHERE user_id=?`,
      params.userId,
    );

    if (!params.consent) {
      if (existing) {
        if (existing.consent_status !== "accepted") {
          return {
            ok: true,
            status: {
              enrolled: true,
              consent_status: existing.consent_status,
              consent_at: existing.consent_at,
              first_accepted_at: existing.first_accepted_at,
              withdrawn_at: existing.withdrawn_at,
              access_code_id: existing.access_code_id,
              updated: existing.updated,
            },
          };
        }

        const preservedFirstAccepted =
          existing.first_accepted_at ?? existing.consent_at;
        await tx.run(
          `UPDATE pilot_participants
           SET consent_status='withdrawn', consent_at=?, first_accepted_at=?, withdrawn_at=?, updated=?
           WHERE user_id=?`,
          timestamp,
          preservedFirstAccepted,
          timestamp,
          timestamp,
          params.userId,
        );
        await recordPilotEvent(tx, {
          eventName: "consent_withdrawn",
          userId: params.userId,
          accessCodeId: existing.access_code_id,
          metadata: {
            previous_status: "accepted",
            next_status: "withdrawn",
          },
          timestamp,
        });
        return {
          ok: true,
          status: {
            enrolled: true,
            consent_status: "withdrawn",
            consent_at: timestamp,
            first_accepted_at: preservedFirstAccepted,
            withdrawn_at: timestamp,
            access_code_id: existing.access_code_id,
            updated: timestamp,
          },
        };
      }

      if (params.inviteCode === undefined || !providedCode) {
        return { ok: false, code: "missing_code" };
      }
      const codeRow = await findActivePilotCode(tx, providedCode, timestamp);
      if (!codeRow) return { ok: false, code: "invalid_code" };

      await tx.run(
        `INSERT INTO pilot_participants(
           user_id, access_code_id, consent_status, consent_at, first_accepted_at, withdrawn_at, created, updated
         ) VALUES(?,?,?,?,?,?,?,?)`,
        params.userId,
        codeRow.id,
        "declined",
        timestamp,
        null,
        null,
        timestamp,
        timestamp,
      );
      await recordPilotEvent(tx, {
        eventName: "consent_declined",
        userId: params.userId,
        accessCodeId: codeRow.id,
        metadata: {
          previous_status: "pending",
          next_status: "declined",
        },
        timestamp,
      });
      return {
        ok: true,
        status: {
          enrolled: true,
          consent_status: "declined",
          consent_at: timestamp,
          first_accepted_at: null,
          withdrawn_at: null,
          access_code_id: codeRow.id,
          updated: timestamp,
        },
      };
    }

    if (existing && existing.consent_status === "accepted") {
      if (params.inviteCode !== undefined) {
        if (!providedCode) return { ok: false, code: "invalid_code" };
        const codeRow = await findActivePilotCode(tx, providedCode, timestamp);
        if (!codeRow) return { ok: false, code: "invalid_code" };
      }
      return {
        ok: true,
        status: {
          enrolled: true,
          consent_status: "accepted",
          consent_at: existing.consent_at,
          first_accepted_at: existing.first_accepted_at ?? existing.consent_at,
          withdrawn_at: null,
          access_code_id: existing.access_code_id,
          updated: existing.updated,
        },
      };
    }

    let accessCodeId: string;
    if (params.inviteCode !== undefined) {
      if (!providedCode) {
        return { ok: false, code: existing ? "invalid_code" : "missing_code" };
      }
      const codeRow = await findActivePilotCode(tx, providedCode, timestamp);
      if (!codeRow) return { ok: false, code: "invalid_code" };
      accessCodeId = codeRow.id;
    } else if (existing) {
      const linked = await tx.get<{ id: string }>(
        `SELECT id FROM pilot_access_codes
         WHERE id=? AND active=1 AND (expires IS NULL OR expires>?)`,
        existing.access_code_id,
        timestamp,
      );
      if (!linked) return { ok: false, code: "invalid_code" };
      accessCodeId = existing.access_code_id;
    } else {
      return { ok: false, code: "missing_code" };
    }

    const previousStatus = existing ? existing.consent_status : "pending";
    const firstAcceptedAt = existing?.first_accepted_at ?? timestamp;

    if (existing) {
      await tx.run(
        `UPDATE pilot_participants
         SET access_code_id=?, consent_status='accepted', consent_at=?, first_accepted_at=?, withdrawn_at=NULL, updated=?
         WHERE user_id=?`,
        accessCodeId,
        timestamp,
        firstAcceptedAt,
        timestamp,
        params.userId,
      );
    } else {
      await tx.run(
        `INSERT INTO pilot_participants(
           user_id, access_code_id, consent_status, consent_at, first_accepted_at, withdrawn_at, created, updated
         ) VALUES(?,?,?,?,?,?,?,?)`,
        params.userId,
        accessCodeId,
        "accepted",
        timestamp,
        firstAcceptedAt,
        null,
        timestamp,
        timestamp,
      );
    }

    await recordPilotEvent(tx, {
      eventName: "consent_accepted",
      userId: params.userId,
      accessCodeId,
      metadata: {
        previous_status: previousStatus,
        next_status: "accepted",
      },
      timestamp,
    });

    return {
      ok: true,
      status: {
        enrolled: true,
        consent_status: "accepted",
        consent_at: timestamp,
        first_accepted_at: firstAcceptedAt,
        withdrawn_at: null,
        access_code_id: accessCodeId,
        updated: timestamp,
      },
    };
  });
}

export async function listConsentedPilotParticipants(
  q: Queries,
): Promise<PilotConsentedParticipant[]> {
  return q.all<PilotConsentedParticipant>(
    `SELECT pp.user_id, u.name, pp.access_code_id, pc.label AS access_code_label,
            pc.area AS area_default, pp.consent_status, pp.consent_at, pp.first_accepted_at,
            pp.created, pp.updated
     FROM pilot_participants pp
     JOIN users u ON u.id=pp.user_id
     JOIN pilot_access_codes pc ON pc.id=pp.access_code_id
     WHERE pp.consent_status='accepted' AND u.banned=0
     ORDER BY pp.consent_at DESC, pp.user_id ASC`,
  );
}
