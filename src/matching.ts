import type { Queries } from "./queries.js";
import { roundEven, scoreParts } from "../browser/match-score.js";

export { roundEven, scoreParts, SCORE_WEIGHTS } from "../browser/match-score.js";

export const HABITS = ["sleep", "clean", "guests", "pets"] as const;
type Habit = (typeof HABITS)[number];
export type Ratings = Record<Habit, number>;
export type Tolerances = Record<Habit, [number, number]>;

export const DEFAULT_H: Ratings = { sleep: 2, clean: 4, guests: 2, pets: 1 };
export const DEFAULT_T: Tolerances = {
  sleep: [1, 4],
  clean: [3, 5],
  guests: [1, 3],
  pets: [1, 3],
};
export const DEFAULT_W: Ratings = { sleep: 3, clean: 4, guests: 2, pets: 2 };

export interface Profile {
  user_id: string;
  name: string;
  age: number;
  school: string;
  hometown: string;
  area: string;
  budget_min: number;
  budget_max: number;
  move_days: number;
  bio: string;
  gender: string;
  preferred_gender: string;
  habits: Ratings;
  tolerances: Tolerances;
  weights: Ratings;
  smoking: boolean;
  no_smoking: boolean;
  pets: boolean;
  no_pets: boolean;
  active: boolean;
  profile_complete: boolean;
  confirmed: number;
  updated: number;
}

const FLAGS = [
  "smoking",
  "no_smoking",
  "pets",
  "no_pets",
  "active",
  "profile_complete",
] as const;
type Flag = (typeof FLAGS)[number];
export type ProfileRow = Omit<
  Profile,
  Flag | "habits" | "tolerances" | "weights"
> &
  Record<Flag, number> & {
    habits: string;
    tolerances: string;
    weights: string;
  };

export function readProfile(row: ProfileRow): Profile {
  return {
    ...row,
    habits: JSON.parse(row.habits),
    tolerances: JSON.parse(row.tolerances),
    weights: JSON.parse(row.weights),
    smoking: Boolean(row.smoking),
    no_smoking: Boolean(row.no_smoking),
    pets: Boolean(row.pets),
    no_pets: Boolean(row.no_pets),
    active: Boolean(row.active),
    profile_complete: Boolean(row.profile_complete),
  };
}

export async function getProfile(c: Queries, userId: string) {
  const row = await c.get<ProfileRow>(
    `SELECT p.*,u.name,u.plan,u.plan_end,COALESCE(h.hometown,'') AS hometown
     FROM profiles p JOIN users u ON u.id=p.user_id
     LEFT JOIN profile_hometowns h ON h.user_id=p.user_id WHERE p.user_id=?`,
    userId,
  );
  return row && readProfile(row);
}

export async function insertProfile(
  c: Queries,
  userId: string,
  timestamp: number,
) {
  await c.run(
    "INSERT INTO profiles(user_id,habits,tolerances,weights,updated,confirmed) VALUES(?,?,?,?,?,?)",
    userId,
    JSON.stringify(DEFAULT_H),
    JSON.stringify(DEFAULT_T),
    JSON.stringify(DEFAULT_W),
    timestamp,
    timestamp,
  );
}

function scoreDirection(source: Profile, target: Profile) {
  let points = 0;
  let total = 0;
  const details = HABITS.map((key) => {
    const habit = source.habits[key];
    const accept = target.tolerances[key];
    const [low, high] = accept;
    const distance = Math.max(low - habit, 0, habit - high);
    const score = Math.max(0, 100 - 35 * distance);
    const weight = target.weights[key];
    points += score * weight;
    total += weight;
    return { key, habit, accept, score, weight, distance };
  });
  return { score: total ? roundEven(points / total) : 0, details };
}

export function evaluate(a: Profile, b: Profile, lifestyle?: LifestyleMatch | null) {
  const reasons: string[] = [];
  if (a.area !== b.area) reasons.push("Khác khu vực tìm phòng");
  if (Math.abs(a.move_days - b.move_days) > 45)
    reasons.push("Thời gian dự kiến chuyển vào quá chênh lệch");
  if (
    a.preferred_gender !== "Không quan trọng" &&
    b.gender !== a.preferred_gender
  ) {
    reasons.push("Không phù hợp lựa chọn bạn cùng phòng của bạn");
  }
  if (
    b.preferred_gender !== "Không quan trọng" &&
    a.gender !== b.preferred_gender
  ) {
    reasons.push("Bạn không thuộc nhóm đối phương muốn ở chung");
  }
  if (
    Math.max(a.budget_min, b.budget_min) > Math.min(a.budget_max, b.budget_max)
  )
    reasons.push("Ngân sách không giao nhau");
  if ((a.no_smoking && b.smoking) || (b.no_smoking && a.smoking))
    reasons.push("Không phù hợp điều kiện hút thuốc");
  if ((a.no_pets && b.pets) || (b.no_pets && a.pets))
    reasons.push("Không phù hợp điều kiện thú cưng");
  const yours = scoreDirection(b, a);
  const theirs = scoreDirection(a, b);
  // Mức chấp nhận hai chiều: thói quen của mỗi người có nằm trong khoảng người kia chấp nhận không.
  // Chỉ số này quyết định ngưỡng ghép (giữ nguyên như trước).
  const acceptance = roundEven(Math.sqrt(yours.score * theirs.score));
  if (Math.min(yours.score, theirs.score) < 65 || acceptance < 70)
    reasons.push("Chưa đạt ngưỡng phù hợp hai chiều");
  const parts = scoreParts(a, b, acceptance, lifestyle);
  return {
    // Điểm hiển thị: tổng hợp nhiều yếu tố để hai hồ sơ "đều chấp nhận được" vẫn phân biệt được mức hợp.
    score: parts.total,
    acceptance,
    you_accept: yours.score,
    other_accept: theirs.score,
    parts: parts.items,
    detail_you: yours.details,
    eligible: !reasons.length,
    reasons,
  };
}

/** Kết quả so sánh 6 câu tình huống sống chung (compareLifestyle trong browser/cohabitation.ts). */
export type LifestyleMatch = { aligned: number; compared: number };
