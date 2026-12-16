import { hash } from "@node-rs/argon2";
import { PRESET_CLAUSES } from "./agreement.js";
import { makeCode, now, uid } from "./db.js";
import { generateRandomPassword } from "./demo-seed.js";
import { DEFAULT_H, DEFAULT_T, DEFAULT_W, insertProfile } from "./matching.js";
import type { Database, Queries } from "./queries.js";
import { EMAIL, emailKey, PASSWORD_OPTIONS, todayInVietnam } from "./server.js";
import { catalogKey } from "../browser/profile-catalog.js";

export interface PairDemoOptions {
  email: string;
  partnerEmail?: string;
}

export interface PairDemoResult {
  target: { id: string; email: string; name: string };
  partner: { id: string; email: string; name: string; created: boolean };
  inviteId: string;
  messagesAdded: number;
  agreementDocId: string;
  agreementEffective: boolean;
  householdId: string;
}

export function parsePairDemoArgs(args: string[]): PairDemoOptions {
  let email = "";
  let partnerEmail: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === "--force") continue;
    if (token === "--email" && i + 1 < args.length) {
      email = args[++i];
      continue;
    }
    if (token.startsWith("--email=")) {
      email = token.slice("--email=".length);
      continue;
    }
    if (token === "--partner" && i + 1 < args.length) {
      partnerEmail = args[++i];
      continue;
    }
    if (token.startsWith("--partner=")) {
      partnerEmail = token.slice("--partner=".length);
      continue;
    }
    if (!token.startsWith("--") && !email) {
      email = token;
      continue;
    }
    throw new Error(`Tham số không hợp lệ cho pair-demo: "${token}".`);
  }
  if (!email) {
    throw new Error("Thiếu email tài khoản cần ghép đôi (ví dụ: pair-demo npbn2006@gmail.com).");
  }
  return { email, partnerEmail };
}

export function formatPairDemoSummary(result: PairDemoResult): string {
  return [
    `Đã ghép đôi thành công cho ${result.target.name} (${result.target.email})`,
    `- Bạn cùng phòng: ${result.partner.name} (${result.partner.email})${result.partner.created ? " [tạo mới]" : " [tái sử dụng]"}`,
    `- Kết nối (accepted): ${result.inviteId}`,
    `- Tin nhắn mới thêm: ${result.messagesAdded}`,
    `- Thỏa thuận sống chung: ${result.agreementDocId} (đã ký 2 bên: ${result.agreementEffective ? "có hiệu lực" : "chưa"})`,
    `- Góc sống chung: ${result.householdId}`,
  ].join("\n");
}

type TargetProfileRow = {
  school: string | null;
  area: string | null;
  budget_min: number | null;
  budget_max: number | null;
  gender: string | null;
  preferred_gender: string | null;
  confirmed: number;
  profile_complete: number;
};

/**
 * Ghép đôi idempotent cho một tài khoản có sẵn với bạn cùng phòng mẫu,
 * kèm 3 tin nhắn chat, Thỏa thuận sống chung đã ký 2 bên và Góc sống chung.
 * An toàn với batchedCloudQueries (mọi SELECT chạy trước hoặc không phụ thuộc INSERT trong cùng batch).
 */
export async function pairDemoAccount(
  db: Database,
  options: PairDemoOptions,
): Promise<PairDemoResult> {
  const targetEmail = emailKey(options.email).slice(0, 130);
  if (!EMAIL.test(targetEmail)) {
    throw new Error(`Email không hợp lệ: "${options.email}".`);
  }

  await db.run(
    "CREATE TABLE IF NOT EXISTS demo_users(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);",
  );

  const requestedPartnerEmail = options.partnerEmail
    ? emailKey(options.partnerEmail).slice(0, 130)
    : undefined;
  if (requestedPartnerEmail && !EMAIL.test(requestedPartnerEmail)) {
    throw new Error(`Email người ghép đôi không hợp lệ: "${options.partnerEmail}".`);
  }

  const defaultPartnerEmail = "demo-partner-demo@roommate.test";
  const partnerLookupEmail = requestedPartnerEmail ?? defaultPartnerEmail;

  const partnerPasswordHash = await hash(
    generateRandomPassword(14),
    PASSWORD_OPTIONS,
  );

  return await db.write(async (tx: Queries) => {
    const target = await tx.get<{
      id: string;
      email: string;
      name: string;
      banned: number;
    }>("SELECT id, email, name, banned FROM users WHERE email=?", targetEmail);
    if (!target) {
      throw new Error(
        `Không tìm thấy tài khoản "${targetEmail}" trong cơ sở dữ liệu. Hãy đăng nhập hoặc đăng ký tài khoản này trước trên website.`,
      );
    }
    if (target.banned) {
      throw new Error(`Tài khoản "${targetEmail}" đang bị khóa.`);
    }

    const targetProfile = await tx.get<TargetProfileRow>(
      `SELECT school, area, budget_min, budget_max, gender, preferred_gender, confirmed, profile_complete
       FROM profiles WHERE user_id=?`,
      target.id,
    );

    const existingPartner = await tx.get<{
      id: string;
      email: string;
      name: string;
      banned: number;
    }>(
      "SELECT id, email, name, banned FROM users WHERE email=?",
      partnerLookupEmail,
    );

    if (existingPartner && existingPartner.id === target.id) {
      throw new Error("Không thể tự ghép đôi tài khoản với chính nó.");
    }
    if (!existingPartner && requestedPartnerEmail) {
      throw new Error(`Không tìm thấy tài khoản ghép đôi "${requestedPartnerEmail}".`);
    }
    if (existingPartner?.banned) {
      throw new Error(`Tài khoản ghép đôi "${existingPartner.email}" đang bị khóa.`);
    }

    const timestamp = now();
    const moveInDate = todayInVietnam(new Date((timestamp - 5 * 86400) * 1000));
    const area = targetProfile?.area?.trim() || "Hà Đông";
    const school = targetProfile?.school?.trim() || "PTIT";
    const budgetMin = Math.max(1000, targetProfile?.budget_min ?? 1800);
    const budgetMax = Math.max(budgetMin + 400, targetProfile?.budget_max ?? 2800);

    if (!targetProfile) {
      await insertProfile(tx, target.id, timestamp);
      await tx.run(
        "UPDATE profiles SET active=1, confirmed=?, profile_complete=1 WHERE user_id=?",
        timestamp,
        target.id,
      );
    } else if (!targetProfile.confirmed || !targetProfile.profile_complete) {
      await tx.run(
        "UPDATE profiles SET active=1, confirmed=?, profile_complete=1, updated=? WHERE user_id=?",
        targetProfile.confirmed || timestamp,
        timestamp,
        target.id,
      );
    }

    let partnerId: string;
    let partnerName: string;
    let partnerCreated = false;

    if (existingPartner) {
      partnerId = existingPartner.id;
      partnerName = existingPartner.name;
    } else {
      partnerCreated = true;
      partnerId = uid();
      const wantsFemale = targetProfile?.preferred_gender === "Nữ";
      partnerName = wantsFemale ? "Trần Bảo Ngọc" : "Nguyễn Minh Khang";
      const partnerGender = wantsFemale ? "Nữ" : "Nam";
      const referralCode = await makeCode(tx);

      await tx.run(
        `INSERT INTO users(id,email,pw_hash,name,is_admin,created,referral_code,plan_start,plan_end)
         VALUES(?,?,?,?,?,?,?,?,?)`,
        partnerId,
        partnerLookupEmail,
        partnerPasswordHash,
        partnerName,
        0,
        timestamp - 14 * 86400,
        referralCode,
        timestamp - 14 * 86400,
        timestamp + 16 * 86400,
      );
      await tx.run(
        "INSERT OR IGNORE INTO demo_users(user_id) VALUES(?)",
        partnerId,
      );
      await tx.run(
        `INSERT INTO profiles(
           user_id, age, school, area, budget_min, budget_max, move_days, bio,
           gender, preferred_gender, habits, tolerances, weights,
           smoking, no_smoking, pets, no_pets,
           active, profile_complete, confirmed, updated
         ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        partnerId,
        21,
        school,
        area,
        budgetMin,
        budgetMax,
        30,
        `Sinh viên năm 3 tại ${school}, tìm bạn ở ghép khu ${area}. Sinh hoạt gọn gàng, ngủ đúng giờ, chia chi phí minh bạch hàng tháng.`,
        partnerGender,
        "Không quan trọng",
        JSON.stringify({ ...DEFAULT_H, sleep: 2, clean: 4, guests: 2, pets: 1 }),
        JSON.stringify(DEFAULT_T),
        JSON.stringify(DEFAULT_W),
        0,
        1,
        0,
        1,
        1,
        1,
        timestamp - 10 * 86400,
        timestamp - 2 * 86400,
      );
      await tx.run(
        "INSERT OR IGNORE INTO profile_hometowns(user_id,hometown,search_text) VALUES(?,?,?)",
        partnerId,
        "Hà Nội",
        catalogKey("Hà Nội"),
      );
      await tx.run(
        "INSERT OR IGNORE INTO lifestyle_answers(user_id, answers) VALUES(?, ?)",
        partnerId,
        JSON.stringify({
          quiet: 1,
          chores: 1,
          overnight: 2,
          belongings: 1,
          food: 1,
          expenses: 2,
          privacy: 1,
          feedback: 2,
          changes: 1,
          shared_time: 2,
        }),
      );
    }

    const existingInvite = existingPartner
      ? await tx.get<{ id: string; status: string }>(
          "SELECT id, status FROM invites WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)",
          target.id,
          partnerId,
          partnerId,
          target.id,
        )
      : undefined;

    const inviteId = existingInvite?.id ?? uid();
    if (!existingInvite) {
      await tx.run(
        "INSERT INTO invites(id,from_id,to_id,status,created,updated) VALUES(?,?,?,?,?,?)",
        inviteId,
        partnerId,
        target.id,
        "accepted",
        timestamp - 2 * 86400,
        timestamp - 86400,
      );
      await tx.run(
        "INSERT INTO events(id,user_id,name,ref_id,area,created) VALUES(?,?,?,?,?,?)",
        uid(),
        partnerId,
        "invite_sent",
        inviteId,
        area,
        timestamp - 2 * 86400,
      );
      await tx.run(
        "INSERT INTO events(id,user_id,name,ref_id,area,created) VALUES(?,?,?,?,?,?)",
        uid(),
        target.id,
        "invite_accepted",
        inviteId,
        area,
        timestamp - 86400,
      );
    } else if (existingInvite.status !== "accepted") {
      await tx.run(
        "UPDATE invites SET status='accepted', updated=? WHERE id=?",
        timestamp,
        inviteId,
      );
    }

    const existingMsgCount = existingInvite
      ? await tx.count("SELECT COUNT(*) FROM messages WHERE invite_id=?", inviteId)
      : 0;
    let messagesAdded = 0;

    if (existingMsgCount === 0) {
      const shortPartner = partnerName.split(/\s+/).at(-1) || partnerName;
      const lines: [string, string, number][] = [
        [
          partnerId,
          `Chào bạn, mình xem hồ sơ thấy giờ sinh hoạt và khu vực ${area} của hai đứa khá khớp nhau!`,
          timestamp - 43200,
        ],
        [
          target.id,
          `Chào ${shortPartner}, mình cũng thấy rất ổn! Ngân sách với giờ nghỉ ngơi sau 23h đều hợp với mình.`,
          timestamp - 42600,
        ],
        [
          partnerId,
          "Tuyệt quá, cả hai đã thống nhất và ký xong bản Thỏa thuận sống chung rồi đó. Có gì mình trao đổi tiếp ở Góc sống chung nhé!",
          timestamp - 42000,
        ],
      ];
      let lastMsgId = "";
      for (const [idx, [sender, body, created]] of lines.entries()) {
        lastMsgId = uid();
        await tx.run(
          "INSERT INTO messages(id,invite_id,sender_id,body,created) VALUES(?,?,?,?,?)",
          lastMsgId,
          inviteId,
          sender,
          body,
          created,
        );
        messagesAdded++;
        if (idx === 0) {
          await tx.run(
            "INSERT INTO events(id,user_id,name,ref_id,area,created) VALUES(?,?,?,?,?,?)",
            uid(),
            sender,
            "chat_first_message",
            inviteId,
            null,
            created,
          );
        }
      }
      for (const readerId of [target.id, partnerId]) {
        await tx.run(
          `INSERT INTO message_reads(invite_id,user_id,message_id) VALUES(?,?,?)
           ON CONFLICT(invite_id,user_id) DO UPDATE SET message_id=excluded.message_id`,
          inviteId,
          readerId,
          lastMsgId,
        );
      }
    }

    const existingDoc = existingInvite
      ? await tx.get<{ id: string; version: number }>(
          "SELECT id, version FROM agreement_docs WHERE invite_id=? ORDER BY updated DESC LIMIT 1",
          inviteId,
        )
      : undefined;

    const agreementDocId = existingDoc?.id ?? uid();
    const docVersion = existingDoc?.version ?? 1;
    if (!existingDoc) {
      const clauses = PRESET_CLAUSES.map((c) => ({ ...c }));
      await tx.run(
        "INSERT INTO agreement_docs(id, invite_id, clauses, version, source, created, updated) VALUES(?,?,?,?,?,?,?)",
        agreementDocId,
        inviteId,
        JSON.stringify(clauses),
        docVersion,
        "preset",
        timestamp - 36000,
        timestamp - 35000,
      );
    }

    for (const [offset, signerId] of [
      [35000, partnerId],
      [34000, target.id],
    ] as const) {
      await tx.run(
        `INSERT INTO agreement_signatures(doc_id, user_id, version, signed_at) VALUES(?,?,?,?)
         ON CONFLICT(doc_id, user_id) DO UPDATE SET version=excluded.version, signed_at=excluded.signed_at`,
        agreementDocId,
        signerId,
        docVersion,
        timestamp - offset,
      );
    }

    const existingHouse = existingInvite
      ? await tx.get<{ id: string }>(
          "SELECT id FROM households WHERE invite_id=?",
          inviteId,
        )
      : undefined;
    const householdId = existingHouse?.id ?? uid();

    if (!existingHouse) {
      await tx.run(
        "INSERT INTO households(id,invite_id,name,created,archived) VALUES(?,?,?,?,0)",
        householdId,
        inviteId,
        `Phòng ghép – ${area}`,
        timestamp - 30000,
      );
      await tx.run(
        "INSERT INTO events(id,user_id,name,ref_id,area,created) VALUES(?,?,?,?,?,?)",
        uid(),
        target.id,
        "household_created",
        householdId,
        area,
        timestamp - 30000,
      );
    }

    for (const memberId of [partnerId, target.id]) {
      await tx.run(
        `INSERT INTO move_ins(household_id,user_id,move_in_date,created) VALUES(?,?,?,?)
         ON CONFLICT(household_id,user_id) DO NOTHING`,
        householdId,
        memberId,
        moveInDate,
        timestamp - 25000,
      );
    }

    const existingHouseAgreements = existingHouse
      ? await tx.count("SELECT COUNT(*) FROM agreements WHERE household_id=?", householdId)
      : 0;
    if (existingHouseAgreements === 0) {
      const notes = [
        "Giữ yên tĩnh chung từ 23:00 đến 06:30 sáng hôm sau.",
        "Chia đều 50/50 tiền phòng, điện nước, internet trước ngày 05 hàng tháng.",
      ];
      for (const [idx, title] of notes.entries()) {
        await tx.run(
          "INSERT INTO agreements(id,household_id,author_id,title,created) VALUES(?,?,?,?,?)",
          uid(),
          householdId,
          partnerId,
          title,
          timestamp - 28000 + idx * 60,
        );
      }
    }

    if (!existingHouse) {
      await tx.run(
        "INSERT INTO expenses(id,household_id,author_id,payer_id,title,amount,created) VALUES(?,?,?,?,?,?,?)",
        uid(),
        householdId,
        partnerId,
        partnerId,
        "Tiền điện và internet tháng này",
        640000,
        timestamp - 20000,
      );
    }

    return {
      target: { id: target.id, email: target.email, name: target.name },
      partner: {
        id: partnerId,
        email: partnerLookupEmail,
        name: partnerName,
        created: partnerCreated,
      },
      inviteId,
      messagesAdded,
      agreementDocId,
      agreementEffective: true,
      householdId,
    };
  });
}
