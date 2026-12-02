import { catalogHometown, schoolCampus } from "./profile-catalog.js";

export const SCORE_WEIGHTS = { acceptance: 32, habits: 20, budget: 14, move: 10, lifestyle: 14 } as const;

const scoreHabits = ["sleep", "clean", "guests", "pets"] as const;
type ScoreRatings = Record<(typeof scoreHabits)[number], number>;
type ScoreProfile = {
  school: string;
  hometown: string;
  budget_min: number;
  budget_max: number;
  move_days: number;
  habits: ScoreRatings;
  weights: ScoreRatings;
};

const neighboringSchoolZones = new Set([
  "duong-noi:nguyen-trai",
  "duong-noi:pho-xom",
  "nguyen-trai:pho-xom",
  "ho-tung-mau:xuan-thuy",
  "ho-tung-mau:minh-khai",
  "lang:xuan-thuy",
]);

export function roundEven(value: number) {
  const floor = Math.floor(value);
  return value - floor === 0.5 ? floor + Math.abs(floor % 2) : Math.round(value);
}

function schoolPoints(a: string, b: string) {
  const left = schoolCampus(a);
  const right = schoolCampus(b);
  if (!left || !right) return null;
  if (left.value === right.value) return 4;
  if (left.zone === right.zone) return 3;
  return neighboringSchoolZones.has([left.zone, right.zone].sort().join(":")) ? 1 : -4;
}

function hometownPoints(a: string, b: string) {
  const left = catalogHometown(a);
  const right = catalogHometown(b);
  return left && right ? (left === right ? 2 : 0) : null;
}

function habitCloseness(a: ScoreProfile, b: ScoreProfile) {
  let points = 0;
  let total = 0;
  for (const key of scoreHabits) {
    const weight = a.weights[key] + b.weights[key];
    points += Math.max(0, 100 - 20 * Math.abs(a.habits[key] - b.habits[key])) * weight;
    total += weight;
  }
  return total ? points / total : 0;
}

function budgetOverlap(a: ScoreProfile, b: ScoreProfile) {
  const low = Math.min(a.budget_min, b.budget_min);
  const high = Math.max(a.budget_max, b.budget_max);
  if (low === high) return 100;
  const overlap = Math.min(a.budget_max, b.budget_max) - Math.max(a.budget_min, b.budget_min);
  return Math.max(0, overlap) / (high - low) * 100;
}

export function scoreParts(
  a: ScoreProfile,
  b: ScoreProfile,
  acceptance: number,
  lifestyle?: { aligned: number; compared: number } | null,
) {
  const items = {
    acceptance,
    habits: roundEven(habitCloseness(a, b)),
    budget: roundEven(budgetOverlap(a, b)),
    move: Math.max(0, 100 - 2 * Math.abs(a.move_days - b.move_days)),
    // Two matching and two non-matching prior answers keep a small sample near
    // neutral. A single matching answer cannot earn the entire criterion.
    lifestyle: lifestyle?.compared ? roundEven(100 * (lifestyle.aligned + 2) / (lifestyle.compared + 4)) : null,
    school: schoolPoints(a.school, b.school),
    hometown: hometownPoints(a.hometown, b.hometown),
  };
  const base = (Object.keys(SCORE_WEIGHTS) as Array<keyof typeof SCORE_WEIGHTS>)
    .reduce((sum, key) => sum + (items[key] ?? 50) * SCORE_WEIGHTS[key] / 100, 0);
  return { items, total: roundEven(base + (items.school ?? 0) + (items.hometown ?? 0)) };
}
