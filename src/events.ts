import type { Queries } from "./queries.js";
import { now, uid } from "./db.js";

export type EventName =
  | "signup"
  | "profile_complete"
  | "invite_sent"
  | "invite_accepted"
  | "invite_declined"
  | "chat_first_message"
  | "meeting_confirmed"
  | "household_created"
  | "move_in_confirmed"
  | "checkin_d7"
  | "checkin_d30"
  | `ai_used:${string}`;

export async function track(
  c: Queries,
  name: EventName,
  userId: string | null,
  refId?: string,
): Promise<void> {
  try {
    let area: string | null = null;
    if (userId) {
      const profile = await c.get<{ area?: string }>(
        "SELECT area FROM profiles WHERE user_id=?",
        userId,
      );
      if (profile?.area) area = profile.area;
    }
    await c.run(
      "INSERT INTO events(id, user_id, name, ref_id, area, created) VALUES(?,?,?,?,?,?)",
      uid(),
      userId,
      name,
      refId ?? null,
      area,
      now(),
    );
  } catch (error) {
    console.warn("Lỗi khi ghi nhận event", name, error);
  }
}
