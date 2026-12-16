import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hash, verify } from "@node-rs/argon2";
import express, {
  type ErrorRequestHandler,
  type Request,
  type Response,
} from "express";
import swaggerUi from "swagger-ui-express";
import { caseFold } from "unicode-case-folding";
import {
  expireStudentVerifications,
  isVerificationDocumentType,
  prepareStudentImage,
  STUDENT_IMAGE_LIMIT,
  STUDENT_IMAGE_TYPES,
  STUDENT_REVIEW_WINDOW,
  type VerificationDocumentType,
} from "./student-verification.js";
import {
  isPaidPlan,
  makeCode,
  now,
  openDatabase,
  PLAN_BY_ID,
  PLAN_CATALOG,
  PLAN_PRICE,
  uid,
  type Plan,
  type User,
} from "./db.js";
import {
  evaluate,
  getProfile,
  HABITS,
  insertProfile,
  readProfile,
  roundEven,
  type ProfileRow,
} from "./matching.js";
import { localQueries, type Database, type Queries } from "./queries.js";
import { scrubPII, suggest, traitLabels, type Assistance } from "./ai.js";
import { extractProfile } from "./profile-extract.js";
import {
  createAdminPilotMatch,
  createPilotAccessCode,
  deleteAdminPilotMatch,
  deleteAdminPilotShortageReason,
  getAdminPilotMetrics,
  getOwnPilotProfile,
  getPilotStatus,
  getPilotSuggestions,
  listAdminPilotMatches,
  listAdminPilotShortageReasons,
  listConsentedPilotParticipants,
  listConsentedPilotProfiles,
  listOwnPilotInvites,
  openPilotInvite,
  PILOT_ALLOWED_AREAS,
  PILOT_DEFAULT_AREA,
  recordPilotConsent,
  respondToPilotInvite,
  saveOwnPilotProfile,
  sendPilotInvite,
  skipPilotSuggestion,
  updateAdminPilotMatch,
  upsertAdminPilotShortageReason,
  validatePilotDecisionInput,
  validatePilotInviteRespondInput,
  validatePilotMatchCreateInput,
  validatePilotMatchExplanationInput,
  validatePilotProfileInput,
  type PilotArea,
} from "./pilot.js";
import { evaluateListingRisk, riskRules, type ListingRiskEvaluation } from "./risk.js";
import { draftRoomListing } from "./assistant-listings.js";
import { assistantHelpPage } from "./assistant-knowledge.js";
import { catalogHometown, catalogSchool, schoolCampus } from "../browser/profile-catalog.js";
import {
  processAssistantMessage,
  type AssistantContext,
} from "./assistant-service.js";
import type { MessageRecipient } from "./assistant-messaging.js";
import { track, type EventName } from "./events.js";
import {
  selectSimulationTopics,
  generateScenarios,
  runMediation,
  personalizeSimulation,
  type SimulationItem,
  type SimulationAnswerItem,
  type SimulationMediationResult,
  type SimulationRow,
} from "./simulation.js";
import {
  generateAgreementDoc,
  personalizeClauses,
  type AgreementClause,
  type AgreementDocRow,
  type AgreementSignatureRow,
} from "./agreement.js";
import type { Ratings } from "./matching.js";
import type {
  AssistantListingDraft,
  ListingDraftFields,
  PassCategory,
  PassCondition,
  PassInquiry,
  PassItem,
  PassStatus,
  RoomListing,
  RoomListingSpecs,
  RoomListingType,
} from "../browser/api-types.js";
import { GOOGLE_CALLBACK, googleConfig, googleConsent, googleIdentity } from "./google-auth.js";
import { emailDeliveryMode, sendPasswordResetEmail } from "./mailer.js";
import {
  checkProfileConsistency,
  compareLifestyle,
  scenarios,
  type LifestyleAnswers,
  type ScenarioId,
} from "../browser/cohabitation.js";
import {
  computeListingMeta,
  evaluatePassRisk,
  hydrateRoomSpecs,
  PASS_CATEGORIES,
  PASS_CONDITIONS,
  PASS_STATUSES,
  ROOM_AMENITIES,
  ROOM_LISTING_TYPES,
  ROOM_RULES,
  suggestPassHelper,
  type RoomListingSpecsRow,
} from "./marketplace.js";
import {
  PHOTO_MAX_BYTES,
  PHOTO_MIME_TYPES,
  prepareMarketplacePhoto,
  scanRentalContract,
  visionFillListing,
  visionFillPass,
} from "./ai-vision.js";
import {
  CHECKIN_ISSUES,
  CHECKIN_KINDS,
  mediateCheckin,
  type CheckinKind,
} from "./checkins.js";
import {
  computeDiscoverWhatIf,
  parseSmartQuery,
  type SmartSearchScope,
} from "./smart-search.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const COOKIE = "roommate_session";
const GOOGLE_COOKIE = "roommate_google";
const GOOGLE_REQUEST_AGE = 600;
const RESET_TOKEN_AGE = 1800;
const RESET_HOUR_LIMIT = 3;
type GoogleIntent = "login" | "register" | "link" | "delete";
type GoogleRequest = {
  verifier: string;
  nonce: string;
  intent: GoogleIntent;
  referral: string;
};
const DAY = 86400;
const SESSION_AGE = 14 * DAY;
const FRESHNESS = 72 * 3600;
const LISTING_AGE = 30 * DAY;
const PUBLIC_LISTING = "l.open=1 AND l.updated>? AND u.banned=0";
const LISTING_FIELDS = "l.id,l.kind,l.title,l.area,l.price,l.slots,l.move_in,l.description,u.name AS author,l.open,l.updated";
type ListingRow = Omit<RoomListing, "open"> & { open: number };
const roomListing = (row: ListingRow): RoomListing => ({ ...row, open: Boolean(row.open) });
const INVITE_AGE = 48 * 3600;
const UNREAD_MESSAGES = `m.sender_id<>? AND m.rowid>COALESCE(
  (SELECT last.rowid FROM message_reads r JOIN messages last ON last.id=r.message_id
   WHERE r.invite_id=m.invite_id AND r.user_id=?),0)`;
export const PASSWORD_OPTIONS = {
  memoryCost: 65536,
  timeCost: 2,
  parallelism: 2,
};
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
export const strongPassword = (password: string) =>
  /\p{L}/u.test(password) && /\p{N}/u.test(password);
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const emailKey = (value: string) => caseFold(value.trim());
const hometownKey = (value: string) =>
  caseFold(value.normalize("NFD")).replace(/\p{M}/gu, "").replaceAll("đ", "d");

export function todayInVietnam(date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date);
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(isoDate + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const INVITE_DECLINE_REASONS: Record<string, string> = {
  sleep: "Giờ giấc sinh hoạt",
  clean: "Mức độ sạch sẽ, dọn dẹp",
  guests: "Dẫn bạn bè/khách về phòng",
  pets: "Nuôi thú cưng",
  noise: "Tiếng ồn / không gian yên tĩnh",
  budget: "Ngân sách không phù hợp",
  area: "Khu vực không thuận tiện",
  move_time: "Thời gian chuyển vào không khớp",
  found_someone: "Đã tìm được người ở ghép",
  not_feeling: "Chưa thấy phù hợp",
  other: "Lý do khác",
};

type JsonObject = Record<string, unknown>;
type Result = object;
type Route = (req: Request, res: Response) => Result | Promise<Result>;
type UserRoute = (user: User, req: Request) => Result | Promise<Result>;
type Invite = { id: string; from_id: string; to_id: string; status: string };
type Household = {
  id: string;
  from_id: string;
  to_id: string;
  archived: number;
};
type Expense = { author_id: string; payer_id: string; amount: number };
type Ticket = { user_id: string; status: string };
type PlanRequest = { user_id: string; plan: Plan; credit_to_apply: number };
type Reward = { referred_id: string; referrer_id: string; amount: number };

class HttpError extends Error {
  constructor(
    readonly status: number,
    detail: string,
  ) {
    super(detail);
  }
}

function need(
  condition: unknown,
  detail = "Dữ liệu không hợp lệ",
  status = 400,
): asserts condition {
  if (!condition) throw new HttpError(status, detail);
}

function object(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function body(req: Request): JsonObject {
  need(object(req.body), "Dữ liệu gửi lên phải là một đối tượng JSON.", 422);
  return req.body;
}

function text(value: unknown, fallback = "") {
  return value == null ? fallback : String(value);
}

function integer(value: unknown, fallback: number) {
  if (typeof value === "number" && Number.isSafeInteger(value)) return value;
  if (typeof value === "string" && /^[+-]?\d+$/.test(value.trim())) {
    const parsed = Number(value);
    if (Number.isSafeInteger(parsed)) return parsed;
  }
  return fallback;
}

function param(req: Request, key: string) {
  const value = req.params[key];
  need(typeof value === "string", "Tham số đường dẫn không hợp lệ.", 422);
  return value;
}

function stringField(data: JsonObject, key: string, min = 0, max = Infinity) {
  const value = data[key];
  need(
    typeof value === "string" &&
      [...value].length >= min &&
      [...value].length <= max,
    `Trường ${key} không hợp lệ.`,
    422,
  );
  return value;
}

function checkTraits(
  value: unknown,
  label: string,
  isRange = false,
): asserts value is JsonObject {
  need(
    object(value) &&
      Object.keys(value).length === HABITS.length &&
      HABITS.every((key) => key in value),
    `${label} không đủ bốn tiêu chí.`,
  );
  const rating = (n: unknown) =>
    typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 5;
  for (const key of HABITS) {
    const input = value[key];
    if (isRange) {
      need(
        Array.isArray(input) &&
          input.length === 2 &&
          input.every(rating) &&
          input[0] <= input[1],
        `Khoảng chấp nhận ${key} không hợp lệ.`,
      );
    } else {
      need(rating(input), `${label} ${key} cần từ 1 đến 5.`);
    }
  }
}

async function readLifestyle(c: Queries, userId: string): Promise<LifestyleAnswers> {
  const row = await c.get<{ answers: string }>(
    "SELECT answers FROM lifestyle_answers WHERE user_id=?",
    userId,
  );
  return row ? JSON.parse(row.answers) : {};
}

async function isDemoUser(c: Queries, userId: string): Promise<boolean> {
  try {
    const row = await c.get<{ user_id: string }>(
      "SELECT user_id FROM demo_users WHERE user_id=?",
      userId,
    );
    return !!row;
  } catch {
    return false;
  }
}

function buildDemoSimulationAnswers(
  items: SimulationItem[],
  userAnswers: SimulationAnswerItem[],
): SimulationAnswerItem[] {
  return items.map((item, idx) => {
    const userChoice = userAnswers[idx]?.option_idx ?? 0;
    const optionCount = Math.max(1, item.options.length);
    // Giữ đồng thuận ở tình huống đầu và tạo khác biệt nhẹ ở hai tình huống sau để AI hòa giải thực tế.
    const optionIdx = idx === 0 ? userChoice : (userChoice + 1) % optionCount;
    const note =
      idx === 1
        ? "Mình linh hoạt theo lịch học/làm của hai đứa, miễn là báo trước."
        : undefined;
    return note ? { option_idx: optionIdx, note } : { option_idx: optionIdx };
  });
}

function validateLifestyle(value: unknown): LifestyleAnswers {
  need(object(value), "Câu trả lời tình huống chưa hợp lệ.");
  const answers: LifestyleAnswers = {};
  for (const [id, answer] of Object.entries(value)) {
    const scenario = scenarios.find((item) => item.id === id);
    need(
      scenario && typeof answer === "number" && Number.isInteger(answer) &&
        answer >= 1 && answer <= scenario.options.length,
      "Câu trả lời tình huống chưa hợp lệ.",
    );
    answers[id as ScenarioId] = answer;
  }
  return answers;
}

function sessionToken(req: Request) {
  return req.headers.cookie?.match(
    /(?:^|;\s*)roommate_session=([A-Za-z0-9_-]+)(?:;|$)/,
  )?.[1];
}

function userInfo(u: User) {
  const {
    id,
    name,
    email,
    is_admin,
    referral_code,
    plan,
    plan_start,
    plan_end,
    credits,
    created,
  } = u;
  return {
    id,
    name,
    email,
    is_admin,
    referral_code,
    plan,
    plan_start,
    plan_end,
    credits,
    created,
  };
}

export async function validPassword(encoded: string, password: string) {
  try {
    return await verify(encoded, password);
  } catch {
    return false;
  }
}

export function createHttpApp(
  c: Database,
  production: boolean,
  serveAssets = true,
) {
  const app = express();
  const cookieOptions = {
    httpOnly: true,
    secure: production,
    sameSite: "lax",
    path: "/",
  } as const;
  const attempts = new Map<string, { count: number; expires: number }>();
  const resetAttempts = new Map<string, { count: number; expires: number }>();
  const pruneAttempts = (map: Map<string, { count: number; expires: number }>, timestamp: number) => {
    for (const [key, entry] of map) {
      if (entry.expires <= timestamp) map.delete(key);
    }
  };
  const google = googleConfig(production);
  const googleCookieOptions = { ...cookieOptions, path: "/api/auth/google" };
  app.disable("x-powered-by");
  app.enable("case sensitive routing");

  app.use((req, res, next) => {
    const isApi = req.path.startsWith("/api/");
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Cache-Control": isApi ? "no-store" : "no-cache",
    });
    const origin = req.get("origin");
    if (isApi && origin && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      try {
        const source = new URL(origin);
        need(
          source.host === req.get("host") &&
            (!production || source.protocol === "https:"),
          "Nguồn yêu cầu không hợp lệ.",
          403,
        );
      } catch {
        return next(new HttpError(403, "Nguồn yêu cầu không hợp lệ."));
      }
    }
    next();
  });
  app.use("/api", express.json({ limit: "32kb" }));
  if (serveAssets) {
    app.use(
      "/static",
      express.static(join(ROOT, "dist", "browser"), { index: false }),
    );
    app.use("/static", express.static(join(ROOT, "static"), { index: false }));
  }

  function route(
    method: "get" | "post" | "put" | "delete",
    path: string,
    handler: Route,
  ) {
    app[method](`/api${path}`, async (req, res) => {
      res.json(await handler(req, res));
    });
  }

  async function authorizedUser(c: Queries, req: Request, admin = false) {
    const token = sessionToken(req);
    need(token, "Vui lòng đăng nhập.", 401);
    const user = await c.get<User>(
      "SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>?",
      digest(token),
      now(),
    );
    need(user, "Phiên đã hết hạn. Vui lòng đăng nhập lại.", 401);
    need(!user.banned, "Tài khoản đã bị tạm khóa.", 403);
    need(
      !admin || user.is_admin,
      "Chỉ quản trị viên được phép sử dụng chức năng này.",
      403,
    );
    return user;
  }

  function userRoute(
    method: "get" | "post" | "put" | "delete",
    path: string,
    handler: UserRoute,
    admin = false,
  ) {
    route(method, path, async (req) =>
      handler(await authorizedUser(c, req, admin), req),
    );
  }

  async function setCookie(c: Queries, res: Response, id: string) {
    const token = randomBytes(48).toString("base64url");
    const timestamp = now();
    await c.run(
      "INSERT INTO sessions VALUES(?,?,?,?)",
      digest(token),
      id,
      timestamp + SESSION_AGE,
      timestamp,
    );
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: SESSION_AGE * 1000 });
  }

  async function createAccount(tx: Queries, name: string, email: string, passwordHash: string, referral: string) {
    const id = uid();
    const timestamp = now();
    const referrer = referral
      ? await tx.get<{ id: string }>("SELECT id FROM users WHERE referral_code=?", referral)
      : undefined;
    need(!referral || referrer, "Mã giới thiệu không tồn tại.");
    await tx.run(
      `INSERT INTO users(id,email,pw_hash,name,is_admin,created,referral_code,referrer_id,plan_start,plan_end)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
      id, email, passwordHash, name, 0, timestamp, await makeCode(tx),
      referrer?.id ?? null, timestamp, timestamp + 30 * DAY,
    );
    await insertProfile(tx, id, timestamp);
    if (referrer) {
      await tx.run(
        "INSERT INTO rewards VALUES(?,?,?,?,?,?,?)",
        uid(), referrer.id, id, "pending", 10000, timestamp, timestamp,
      );
    }
    return id;
  }

  function googleAvailable(req: Request) {
    return google && req.get("host") === google.redirect.host;
  }

  route("get", "/auth/providers", async (req) => ({ google: Boolean(googleAvailable(req)) }));

  route("post", "/auth/google", async (req, res) => {
    need(google && googleAvailable(req), "Đăng nhập Google chưa được cấu hình.", 503);
    need(req.get("origin") === google.redirect.origin, "Nguồn yêu cầu không hợp lệ.", 403);
    const data = body(req);
    const intent = data.intent;
    need(intent === "login" || intent === "register" || intent === "link" || intent === "delete",
      "Yêu cầu Google không hợp lệ.");
    if (intent === "register") need(data.adult === true, "Hãy xác nhận bạn từ 18 tuổi trở lên.");
    const referral = intent === "register" ? text(data.referral).trim().toUpperCase().slice(0, 20) : "";
    if (referral) need(await c.get("SELECT id FROM users WHERE referral_code=?", referral), "Mã giới thiệu không tồn tại.");
    const session = sessionToken(req) ?? "";
    if (intent === "link" || intent === "delete") {
      const user = await authorizedUser(c, req);
      if (intent === "link") {
        need(user.pw_hash && await validPassword(user.pw_hash, text(data.password)), "Mật khẩu xác nhận không đúng.", 403);
        need(!(await c.get("SELECT 1 FROM google_accounts WHERE user_id=?", user.id)), "Tài khoản đã liên kết Google.", 409);
      } else {
        need(!user.pw_hash && await c.get("SELECT 1 FROM google_accounts WHERE user_id=?", user.id),
          "Hãy dùng phương thức xác nhận của tài khoản.", 403);
      }
    }
    const state = randomBytes(32).toString("base64url");
    const browser = randomBytes(32).toString("base64url");
    const nonce = randomBytes(32).toString("base64url");
    const verifier = randomBytes(48).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const timestamp = now();
    await c.write(async (tx) => {
      await tx.run("DELETE FROM google_auth_requests WHERE expires<=?", timestamp);
      await tx.run(
        "INSERT INTO google_auth_requests VALUES(?,?,?,?,?,?,?,?)",
        digest(state), digest(browser), digest(session), verifier, nonce, intent, referral, timestamp + GOOGLE_REQUEST_AGE,
      );
    });
    res.cookie(GOOGLE_COOKIE, browser, { ...googleCookieOptions, maxAge: GOOGLE_REQUEST_AGE * 1000 });
    return { url: googleConsent(google, state, nonce, challenge) };
  });

  app.get(GOOGLE_CALLBACK, async (req, res) => {
    res.set("Referrer-Policy", "no-referrer");
    const finish = (status: string) => res.redirect(303, "/?google=" + status);
    if (!google || !googleAvailable(req)) return finish("unavailable");
    const state = text(req.query.state);
    const browser = req.headers.cookie?.match(/(?:^|;\s*)roommate_google=([A-Za-z0-9_-]+)(?:;|$)/)?.[1];
    if (!state || !browser) return finish("expired");
    const request = await c.get<GoogleRequest>(
      `DELETE FROM google_auth_requests
       WHERE state_hash=? AND browser_hash=? AND session_hash=? AND expires>?
       RETURNING verifier,nonce,intent,referral`,
      digest(state), digest(browser), digest(sessionToken(req) ?? ""), now(),
    );
    if (!request) return finish("expired");
    res.clearCookie(GOOGLE_COOKIE, googleCookieOptions);
    const code = text(req.query.code);
    if (!code) return finish(req.query.error === "access_denied" ? "cancelled" : "error");
    try {
      const identity = await googleIdentity(google, code, request.verifier, request.nonce);
      if (!identity) return finish("error");
      const email = emailKey(identity.email);
      if (!EMAIL.test(email) || email.length > 130) return finish("error");
      const current = request.intent === "link" || request.intent === "delete"
        ? await authorizedUser(c, req)
        : undefined;
      const result = await c.write(async (tx): Promise<{ status: string; userId?: string }> => {
        const linked = await tx.get<User>(
          "SELECT u.* FROM google_accounts g JOIN users u ON u.id=g.user_id WHERE g.subject=?",
          identity.subject,
        );
        if (linked?.banned) return { status: "blocked" };
        if (current) {
          const active = await tx.get<User>("SELECT * FROM users WHERE id=? AND banned=0", current.id);
          if (!active) return { status: "blocked" };
          if (request.intent === "delete") {
            if (linked?.id !== active.id || active.pw_hash) return { status: "different" };
            await eraseAccount(tx, active.id);
            return { status: "deleted" };
          }
          if (email !== active.email || (linked && linked.id !== active.id))
            return { status: "different" };
          const previous = await tx.get<{ subject: string }>("SELECT subject FROM google_accounts WHERE user_id=?", active.id);
          if (previous && previous.subject !== identity.subject) return { status: "different" };
          if (!previous)
            await tx.run("INSERT INTO google_accounts(subject,user_id) VALUES(?,?)", identity.subject, active.id);
          return { status: "linked" };
        }
        if (linked) return { status: "ok", userId: linked.id };
        const existing = await tx.get<User>("SELECT * FROM users WHERE email=?", email);
        if (existing) return { status: existing.banned ? "blocked" : "existing" };
        if (request.intent !== "register") return { status: "register" };
        const name = identity.name.replace(/[<>]/g, "").trim().slice(0, 60);
        const userId = await createAccount(tx, name.length >= 2 ? name : "Thành viên", email, "", request.referral);
        await tx.run("INSERT INTO google_accounts(subject,user_id) VALUES(?,?)", identity.subject, userId);
        await track(tx, "signup", userId);
        return { status: "ok", userId };
      });
      if (result.userId) await setCookie(c, res, result.userId);
      if (result.status === "deleted") res.clearCookie(COOKIE, cookieOptions);
      return finish(result.status);
    } catch {
      return finish("error");
    }
  });

  route("post", "/register", async (req, res) => {
    const data = body(req);
    const name = stringField(data, "name", 2, 60).trim();
    const email = emailKey(stringField(data, "email", 5, 130));
    const password = stringField(data, "password", 10, 150);
    if (data.confirm_password !== undefined) {
      need(
        typeof data.confirm_password === "string" &&
          data.confirm_password === password,
        "Mật khẩu xác nhận không khớp.",
      );
    }
    const referral =
      data.referral === undefined
        ? ""
        : stringField(data, "referral").trim().toUpperCase();
    need(EMAIL.test(email), "Email không hợp lệ.");
    need(
      strongPassword(password),
      "Mật khẩu cần tối thiểu 10 ký tự, gồm chữ và số.",
    );
    need(name.length >= 2 && !/[<>]/.test(name), "Tên hiển thị không hợp lệ.");
    need(
      !(await c.get("SELECT id FROM users WHERE email=?", email)),
      "Email này đã được đăng ký.",
      409,
    );
    const passwordHash = await hash(password, PASSWORD_OPTIONS);
    await c.write(async (tx) => {
      need(
        !(await tx.get("SELECT id FROM users WHERE email=?", email)),
        "Email này đã được đăng ký.",
        409,
      );
      const created = await createAccount(tx, name, email, passwordHash, referral);
      await setCookie(tx, res, created);
      await track(tx, "signup", created);
    });
    return { ok: true };
  });

  function buildResetBaseUrl(req: Request) {
    const configured = process.env.APP_BASE_URL?.trim();
    if (configured) {
      try {
        const parsed = new URL(configured);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          return parsed.origin + parsed.pathname.replace(/\/+$/, "");
        }
      } catch {}
    }
    const rawHost = req.get("host")?.trim() ?? "";
    const safeHost = /^[a-z0-9.-]+(:\d{1,5})?$/i.test(rawHost)
      ? rawHost
      : "127.0.0.1:8000";
    const scheme = production ? "https" : req.protocol === "https" ? "https" : "http";
    return `${scheme}://${safeHost}`;
  }

  route("post", "/auth/forgot-password", async (req) => {
    const data = body(req);
    const email = emailKey(stringField(data, "email", 5, 130));
    need(EMAIL.test(email), "Email không hợp lệ.");

    const timestamp = now();
    pruneAttempts(resetAttempts, timestamp);
    const limitKey = digest("reset|" + email);
    const current = resetAttempts.get(limitKey) ?? {
      count: 0,
      expires: timestamp + 3600,
    };
    need(
      current.count < RESET_HOUR_LIMIT,
      "Bạn đã yêu cầu đặt lại mật khẩu quá nhiều lần. Vui lòng thử lại sau 1 giờ.",
      429,
    );

    const user = await c.get<User>("SELECT * FROM users WHERE email=?", email);
    if (user && !user.banned) {
      const hourlyCount = await c.count(
        "SELECT COUNT(*) FROM email_tokens WHERE user_id=? AND purpose='reset' AND created>?",
        user.id,
        timestamp - 3600,
      );
      if (hourlyCount >= RESET_HOUR_LIMIT) {
        current.count = RESET_HOUR_LIMIT;
        resetAttempts.set(limitKey, current);
        throw new HttpError(
          429,
          "Bạn đã yêu cầu đặt lại mật khẩu quá nhiều lần. Vui lòng thử lại sau 1 giờ.",
        );
      }
      current.count++;
      resetAttempts.set(limitKey, current);

      const rawToken = randomBytes(32).toString("base64url");
      const tokenHash = digest(rawToken);
      await c.write(async (tx) => {
        await tx.run("DELETE FROM email_tokens WHERE expires<=?", timestamp);
        await tx.run(
          "UPDATE email_tokens SET used=1 WHERE user_id=? AND purpose='reset' AND used=0",
          user.id,
        );
        await tx.run(
          "INSERT INTO email_tokens(token_hash,user_id,purpose,expires,used,created) VALUES(?,?,?,?,?,?)",
          tokenHash,
          user.id,
          "reset",
          timestamp + RESET_TOKEN_AGE,
          0,
          timestamp,
        );
      });
      const resetUrl = `${buildResetBaseUrl(req)}/?auth=reset&token=${encodeURIComponent(rawToken)}`;
      await sendPasswordResetEmail({
        email: user.email,
        name: user.name,
        resetUrl,
        production,
      });
    } else {
      current.count++;
      resetAttempts.set(limitKey, current);
    }

    return {
      ok: true,
      delivery: emailDeliveryMode(production),
      message:
        "Nếu email này đã được đăng ký, liên kết đặt lại mật khẩu (hiệu lực 30 phút) đã được tạo.",
    };
  });

  route("get", "/auth/reset-password", async (req) => {
    const token = text(req.query.token).trim();
    if ([...token].length < 16 || [...token].length > 256) {
      return {
        valid: false,
        status: "invalid",
        message: "Liên kết hoặc mã đặt lại mật khẩu không hợp lệ.",
      };
    }
    const row = await c.get<{ used: number; expires: number }>(
      "SELECT used, expires FROM email_tokens WHERE token_hash=? AND purpose='reset'",
      digest(token),
    );
    if (!row) {
      return {
        valid: false,
        status: "invalid",
        message: "Liên kết hoặc mã đặt lại mật khẩu không hợp lệ.",
      };
    }
    if (row.used) {
      return {
        valid: false,
        status: "used",
        message: "Liên kết đặt lại mật khẩu này đã được sử dụng. Hãy yêu cầu liên kết mới.",
      };
    }
    if (row.expires <= now()) {
      return {
        valid: false,
        status: "expired",
        message: "Liên kết đặt lại mật khẩu đã hết hạn (sau 30 phút). Hãy yêu cầu liên kết mới.",
      };
    }
    return { valid: true, status: "valid" };
  });

  route("post", "/auth/reset-password", async (req, res) => {
    const data = body(req);
    const token = typeof data.token === "string" ? data.token.trim() : "";
    need(
      [...token].length >= 16 && [...token].length <= 256,
      "Liên kết hoặc mã đặt lại mật khẩu không hợp lệ.",
    );
    const password = typeof data.password === "string" ? data.password : "";
    const confirmPassword =
      typeof data.confirm_password === "string" ? data.confirm_password : "";
    need(
      [...password].length >= 10 &&
        [...password].length <= 150 &&
        strongPassword(password),
      "Mật khẩu mới cần tối thiểu 10 ký tự, gồm chữ và số.",
    );
    need(
      confirmPassword.length > 0,
      "Vui lòng nhập lại mật khẩu mới để xác nhận.",
    );
    need(
      password === confirmPassword,
      "Mật khẩu mới và mật khẩu xác nhận không khớp.",
    );

    const passwordHash = await hash(password, PASSWORD_OPTIONS);
    const tokenHash = digest(token);
    const timestamp = now();

    const resetEmail = await c.write(async (tx) => {
      const claimed = await tx.get<{ user_id: string }>(
        "UPDATE email_tokens SET used=1 WHERE token_hash=? AND purpose='reset' AND used=0 AND expires>? RETURNING user_id",
        tokenHash,
        timestamp,
      );
      if (!claimed) {
        const existing = await tx.get<{ used: number; expires: number }>(
          "SELECT used, expires FROM email_tokens WHERE token_hash=? AND purpose='reset'",
          tokenHash,
        );
        if (!existing) {
          throw new HttpError(400, "Liên kết hoặc mã đặt lại mật khẩu không hợp lệ.");
        }
        if (existing.used) {
          throw new HttpError(
            400,
            "Liên kết đặt lại mật khẩu này đã được sử dụng. Vui lòng yêu cầu lại.",
          );
        }
        throw new HttpError(
          410,
          "Liên kết đặt lại mật khẩu đã hết hạn (sau 30 phút). Vui lòng yêu cầu lại.",
        );
      }

      const user = await tx.get<{ id: string; email: string; banned: number }>(
        "SELECT id, email, banned FROM users WHERE id=?",
        claimed.user_id,
      );
      need(user && !user.banned, "Tài khoản đã bị tạm khóa.", 403);
      await tx.run("UPDATE users SET pw_hash=? WHERE id=?", passwordHash, user.id);
      await tx.run("DELETE FROM sessions WHERE user_id=?", user.id);
      return user.email;
    });

    attempts.delete(digest(`${req.ip ?? "unknown"}|${resetEmail}`));
    res.clearCookie(COOKIE, cookieOptions);
    return {
      ok: true,
      message: "Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới ngay bây giờ.",
    };
  });

  route("post", "/login", async (req, res) => {
    const data = body(req);
    const email = emailKey(stringField(data, "email"));
    const password = stringField(data, "password");
    const timestamp = now();
    pruneAttempts(attempts, timestamp);
    const key = digest(`${req.ip ?? "unknown"}|${email}`);
    const current = attempts.get(key) ?? { count: 0, expires: timestamp + 900 };
    need(
      current.count < 12,
      "Có quá nhiều lần thử. Hãy quay lại sau 15 phút.",
      429,
    );
    current.count++;
    attempts.set(key, current);
    const user = await c.get<User>("SELECT * FROM users WHERE email=?", email);
    need(
      user && (await validPassword(user.pw_hash, password)),
      "Email hoặc mật khẩu không đúng.",
      401,
    );
    const active = await c.get<User>("SELECT * FROM users WHERE id=?", user.id);
    need(active && !active.banned, "Tài khoản đã bị tạm khóa.", 403);
    attempts.delete(key);
    await setCookie(c, res, user.id);
    return { ok: true };
  });

  route("post", "/logout", async (req, res) => {
    const token = sessionToken(req);
    if (token)
      await c.run("DELETE FROM sessions WHERE token_hash=?", digest(token));
    res.clearCookie(COOKIE, cookieOptions);
    return { ok: true };
  });

  async function limits(c: Queries, u: User) {
    const timestamp = now();
    const plan: Plan = u.plan_end > timestamp ? u.plan : "basic";
    const spec = PLAN_BY_ID[plan];
    const windowStart = Math.max(
      plan === "basic" ? 0 : u.plan_start,
      timestamp - spec.invite_window_days * DAY,
    );
    const rows = await c.all<{ created: number }>(
      `SELECT created FROM invites WHERE from_id=? AND created>=?
       AND status NOT IN ('expired','cancelled') AND NOT(status='pending' AND created<?)
       ORDER BY created ASC`,
      u.id,
      windowStart,
      timestamp - INVITE_AGE,
    );
    const used = rows.length;
    const limit = spec.invites;
    const rollingReset =
      (used > 0 ? rows[0].created : timestamp) + spec.invite_window_days * DAY;
    const resetAt =
      spec.period_days === null
        ? rollingReset
        : spec.invite_window_days < spec.period_days
          ? Math.min(u.plan_end, rollingReset)
          : u.plan_end;
    return {
      plan,
      limit,
      used,
      remaining: Math.max(0, limit - used),
      reset_at: resetAt,
      invite_window_days: spec.invite_window_days,
      period_days: spec.period_days,
    };
  }

  userRoute("get", "/me", async (u) => ({
    user: userInfo(u),
    auth: {
      password: Boolean(u.pw_hash),
      google: Boolean(await c.get("SELECT 1 FROM google_accounts WHERE user_id=?", u.id)),
    },
    profile: await getProfile(c, u.id),
    lifestyle_answers: await readLifestyle(c, u.id),
    pending_invites: await c.count(
      "SELECT COUNT(*) FROM invites WHERE (from_id=? OR to_id=?) AND status='pending' AND created>=?",
      u.id,
      u.id,
      now() - INVITE_AGE,
    ),
    messages: await c.count(
      `SELECT COUNT(*) FROM messages m JOIN invites i ON m.invite_id=i.id
       WHERE (i.from_id=? OR i.to_id=?) AND m.sender_id !=?`,
      u.id,
      u.id,
      u.id,
    ),
    limits: await limits(c, u),
  }));

  async function verificationStatus(c: Queries, u: User) {
    return await c.get<{
      id: string;
      name: string;
      school: string;
      document_type: VerificationDocumentType;
      status: "pending" | "approved" | "rejected" | "expired";
      created: number;
      reviewed: number | null;
    }>(
      "SELECT id,name,school,document_type,status,created,reviewed FROM student_verifications WHERE user_id=?",
      u.id,
    );
  }

  userRoute("get", "/student-verification", async (u) => {
    await expireStudentVerifications(c);
    const request = await verificationStatus(c, u);
    const school = (await getProfile(c, u.id))?.school ?? "";
    const profile_matches = request?.name === u.name &&
      (request.document_type === "citizen_id" || request.school === school);
    return { request: request ?? null, profile_matches };
  });

  function verificationDocumentType(req: Request) {
    const value = req.get("X-Verification-Document-Type") ?? "student_card";
    need(isVerificationDocumentType(value), "Loại giấy tờ xác minh không hợp lệ.");
    return value;
  }

  async function verifyUploadAllowed(c: Queries, u: User, documentType: VerificationDocumentType) {
    const profile = await getProfile(c, u.id);
    need(
      profile?.profile_complete,
      "Hãy lưu hồ sơ trước khi gửi ảnh xác minh.",
    );
    const school = documentType === "citizen_id" ? "" : profile.school;
    if (documentType !== "citizen_id") {
      need(schoolCampus(school), "Hãy chọn và lưu tên trường trước khi xác minh sinh viên.");
    }
    const previous = await verificationStatus(c, u);
    need(
      previous?.status !== "pending",
      "Bạn đã có hồ sơ đang chờ duyệt.",
      409,
    );
    need(
      !(
        previous?.status === "approved" &&
        previous.name === u.name &&
        (previous.document_type === "citizen_id" || previous.school === profile.school)
      ),
      "Hồ sơ này đã được xác minh.",
      409,
    );
    return { name: u.name, school };
  }

  app.put(
    "/api/student-verification",
    async (req, _res, next) => {
      const u = await authorizedUser(c, req);
      need(
        req.get("X-Student-Card-Consent") === "true",
        "Hãy xác nhận đã che thông tin không cần thiết trên giấy tờ.",
      );
      need(req.is(STUDENT_IMAGE_TYPES), "Chỉ nhận ảnh JPEG hoặc PNG.", 415);
      const documentType = verificationDocumentType(req);
      await expireStudentVerifications(c);
      await verifyUploadAllowed(c, u, documentType);
      next();
    },
    express.raw({
      type: STUDENT_IMAGE_TYPES,
      limit: STUDENT_IMAGE_LIMIT,
      inflate: false,
    }),
    async (req, res) => {
      need(
        Buffer.isBuffer(req.body) && req.body.length,
        "Hãy chọn ảnh giấy tờ xác minh.",
      );
      const documentType = verificationDocumentType(req);
      const snapshot = await verifyUploadAllowed(
        c,
        await authorizedUser(c, req),
        documentType,
      );
      const image = await prepareStudentImage(
        req.body,
        String(req.is(STUDENT_IMAGE_TYPES)),
      );
      need(image, "Không đọc được ảnh. Hãy chọn ảnh JPEG hoặc PNG hợp lệ.");
      await c.write(async (tx) => {
        const u = await authorizedUser(tx, req);
        const profile = await verifyUploadAllowed(tx, u, documentType);
        need(
          profile.name === snapshot.name && profile.school === snapshot.school,
          "Thông tin cần xác minh đã thay đổi. Vui lòng kiểm tra rồi gửi lại.",
          409,
        );
        await tx.run(
          `INSERT INTO student_verifications(id,user_id,name,school,document_type,status,image,created)
           VALUES(?,?,?,?,?,'pending',?,?) ON CONFLICT(user_id) DO UPDATE SET
           id=excluded.id,name=excluded.name,school=excluded.school,document_type=excluded.document_type,status='pending',
           image=excluded.image,created=excluded.created,reviewed=NULL,reviewer_id=NULL`,
          uid(),
          u.id,
          u.name,
          profile.school,
          documentType,
          image,
          now(),
        );
      });
      res.status(201).json({ ok: true });
    },
  );

  userRoute("delete", "/student-verification/:id", async (u, req) => {
    const result = await c.run(
      "DELETE FROM student_verifications WHERE user_id=? AND id=?",
      u.id,
      param(req, "id"),
    );
    need(result.changes, "Không tìm thấy yêu cầu xác minh.", 404);
    return { ok: true };
  });

  userRoute(
    "get",
    "/admin/student-verifications",
    async () => {
      await expireStudentVerifications(c);
      return {
        requests: await c.all(
          `SELECT v.id,v.name,v.school,v.document_type,v.created,
                  (u.name=v.name AND (v.document_type='citizen_id' OR p.school=v.school)) AS profile_matches
       FROM student_verifications v JOIN users u ON u.id=v.user_id JOIN profiles p ON p.user_id=v.user_id
       WHERE v.status='pending' AND u.banned=0 ORDER BY v.created,v.id LIMIT 50`,
        ),
      };
    },
    true,
  );

  app.get("/api/admin/student-verifications/:id/image", async (req, res) => {
    await authorizedUser(c, req, true);
    const row = await c.get<{ image: Uint8Array }>(
      `SELECT v.image FROM student_verifications v JOIN users u ON u.id=v.user_id
       WHERE v.id=? AND v.status='pending' AND v.created>? AND u.banned=0`,
      param(req, "id"),
      now() - STUDENT_REVIEW_WINDOW,
    );
    need(row, "Ảnh không còn khả dụng.", 404);
    res
      .type("jpeg")
      .set("Cross-Origin-Resource-Policy", "same-origin")
      .end(row.image);
  });

  userRoute(
    "post",
    "/admin/student-verifications/:id/review",
    async (admin, req) => {
      const action = body(req).action;
      need(
        action === "approve" || action === "reject",
        "Lựa chọn không hợp lệ.",
      );
      const id = param(req, "id");
      return await c.write(async (tx) => {
        const request = await tx.get<{
          user_id: string;
          profile_matches: number;
        }>(
          `SELECT v.user_id,(u.name=v.name AND (v.document_type='citizen_id' OR p.school=v.school)) AS profile_matches
         FROM student_verifications v JOIN users u ON u.id=v.user_id JOIN profiles p ON p.user_id=v.user_id
         WHERE v.id=? AND v.status='pending' AND v.created>? AND u.banned=0`,
          id,
          now() - STUDENT_REVIEW_WINDOW,
        );
        need(request, "Yêu cầu đã được xử lý hoặc đã hết hạn.", 404);
        need(
          request.user_id !== admin.id,
          "Không thể tự duyệt giấy tờ của mình.",
          403,
        );
        need(
          action === "reject" || request.profile_matches,
          "Thông tin cần xác minh đã đổi. Hãy yêu cầu người dùng gửi lại.",
          409,
        );
        await tx.run(
          "UPDATE student_verifications SET status=?,image=NULL,reviewed=?,reviewer_id=? WHERE id=?",
          action === "approve" ? "approved" : "rejected",
          now(),
          admin.id,
          id,
        );
        return { ok: true };
      });
    },
    true,
  );

  userRoute("put", "/profile", async (u, req) => {
    const data = body(req);
    const name = text(data.name).trim().slice(0, 60);
    const age = integer(data.age, -1);
    const requestedSchool = data.school;
    const requestedHometown = data.hometown;
    need(requestedSchool === undefined || (typeof requestedSchool === "string" && requestedSchool.length <= 120),
      "Vui lòng chọn trường trong danh sách.");
    need(requestedHometown === undefined || (typeof requestedHometown === "string" && requestedHometown.length <= 80),
      "Vui lòng chọn tỉnh hoặc thành phố trong danh sách.");
    const area = text(data.area).slice(0, 50).trim();
    const min = integer(data.budget_min, -1);
    const max = integer(data.budget_max, -1);
    const days = integer(data.move_days, -1);
    const bio = text(data.bio).slice(0, 600).trim();
    const gender = text(data.gender, "Không công khai").slice(0, 30);
    const preferred = text(data.preferred_gender, "Không quan trọng").slice(
      0,
      30,
    );
    const { habits, tolerances, weights } = data;
    const lifestyle = data.lifestyle_answers === undefined
      ? undefined
      : validateLifestyle(data.lifestyle_answers);
    need(name.length >= 2 && area.length >= 2, "Tên hoặc khu vực chưa hợp lệ.");
    need(age >= 18 && age <= 80, "Dịch vụ dành cho người từ 18 tuổi trở lên.");
    need(
      min >= 300 && min <= max && max <= 30000,
      "Ngân sách cần từ 300.000đ đến 30 triệu đồng/tháng (nhập nghìn đồng).",
    );
    need(days >= 0 && days <= 365, "Thời gian chuyển đến chưa hợp lệ.");
    need(
      ["Nam", "Nữ", "Khác", "Không công khai"].includes(gender),
      "Giới tính không hợp lệ.",
    );
    need(
      ["Nam", "Nữ", "Khác", "Không quan trọng"].includes(preferred),
      "Tùy chọn bạn cùng phòng không hợp lệ.",
    );
    checkTraits(habits, "Thói quen");
    checkTraits(tolerances, "Ranh giới", true);
    checkTraits(weights, "Trọng số");
    need(
      !(data.smoking && data.no_smoking),
      "Bạn không thể vừa hút thuốc vừa loại trừ toàn bộ người hút thuốc.",
    );
    need(
      !(data.pets && data.no_pets),
      "Bạn không thể vừa nuôi thú cưng vừa loại trừ toàn bộ người nuôi thú cưng.",
    );
    const timestamp = now();
    await c.write(async (tx) => {
      const current = await tx.get<{ profile_complete: number; school: string; hometown: string | null }>(
        `SELECT p.profile_complete,p.school,h.hometown FROM profiles p
         LEFT JOIN profile_hometowns h ON h.user_id=p.user_id WHERE p.user_id=?`,
        u.id,
      );
      const oldSchool = current?.school ?? "";
      const pickedSchool = requestedSchool === undefined ? undefined : catalogSchool(requestedSchool);
      need(pickedSchool !== undefined || requestedSchool === undefined || requestedSchool === oldSchool,
        "Vui lòng chọn trường trong danh sách.");
      // Keep an equivalent legacy label so existing student verifications remain valid.
      const school = pickedSchool === undefined || catalogSchool(oldSchool) === pickedSchool ? oldSchool : pickedSchool;
      const oldHometown = current?.hometown ?? "";
      const hometown = requestedHometown === undefined ? undefined : catalogHometown(requestedHometown);
      need(hometown !== undefined || requestedHometown === undefined || requestedHometown === oldHometown,
        "Vui lòng chọn tỉnh hoặc thành phố trong danh sách.");
      await tx.run("UPDATE users SET name=? WHERE id=?", name, u.id);
      await tx.run(
        `UPDATE profiles SET age=?,school=?,area=?,budget_min=?,budget_max=?,move_days=?,bio=?,gender=?,
         habits=?,tolerances=?,weights=?,preferred_gender=?,smoking=?,no_smoking=?,pets=?,no_pets=?,
         active=?,updated=?,confirmed=?,profile_complete=1 WHERE user_id=?`,
        age,
        school,
        area,
        min,
        max,
        days,
        bio,
        gender,
        JSON.stringify(habits),
        JSON.stringify(tolerances),
        JSON.stringify(weights),
        preferred,
        Number(Boolean(data.smoking)),
        Number(Boolean(data.no_smoking)),
        Number(Boolean(data.pets)),
        Number(Boolean(data.no_pets)),
        Number(Boolean(data.active ?? true)),
        timestamp,
        timestamp,
        u.id,
      );
      if (lifestyle !== undefined) {
        if (Object.keys(lifestyle).length)
          await tx.run(
            `INSERT INTO lifestyle_answers(user_id,answers) VALUES(?,?)
             ON CONFLICT(user_id) DO UPDATE SET answers=excluded.answers`,
            u.id, JSON.stringify(lifestyle),
          );
        else await tx.run("DELETE FROM lifestyle_answers WHERE user_id=?", u.id);
      }
      if (hometown !== undefined) {
        if (hometown)
          await tx.run(
            `INSERT INTO profile_hometowns(user_id,hometown,search_text) VALUES(?,?,?)
             ON CONFLICT(user_id) DO UPDATE SET hometown=excluded.hometown,search_text=excluded.search_text`,
            u.id, hometown, hometownKey(hometown),
          );
        else await tx.run("DELETE FROM profile_hometowns WHERE user_id=?", u.id);
      }
      if (!current || !current.profile_complete) {
        await track(tx, "profile_complete", u.id);
      }
    });
    const warnings = checkProfileConsistency(
      {
        bio,
        budget_max: max,
        pets: Boolean(data.pets),
        habits: habits as Record<string, number>,
        tolerances: tolerances as Record<string, [number, number]>,
      },
      lifestyle,
    );
    return { ok: true, warnings };
  });

  userRoute("post", "/renew", async (u) => {
    const timestamp = now();
    await c.run(
      "UPDATE profiles SET confirmed=?,active=1 WHERE user_id=?",
      timestamp,
      u.id,
    );
    return { ok: true, fresh_until: timestamp + FRESHNESS };
  });

  async function discoverProfiles(u: User, filters: {
    area?: string;
    max_budget?: number;
    q?: string;
    hometown?: string;
    show_ineligible?: boolean;
    saved?: boolean;
    verified?: boolean;
    sort?: string;
  }) {
    const areaFilter = filters.area;
    const query = caseFold(filters.q ?? "");
    const hometown = hometownKey((filters.hometown ?? "").slice(0, 80).trim().replace(/\s+/g, " "));
    const maxBudget = filters.max_budget ?? 30000;
    const showIneligible = filters.show_ineligible;
    const savedOnly = filters.saved === true;
    const verifiedOnly = filters.verified;
    const newest = filters.sort === "newest";
    const mine = await getProfile(c, u.id);
    need(mine?.profile_complete, "Vui lòng hoàn thành hồ sơ trước.");
    const myLifestyle = await readLifestyle(c, u.id);
    const rows = await c.all<
      ProfileRow & { student_verified: number; saved: number; lifestyle: string | null }
    >(
      `SELECT p.*,u.name,COALESCE(h.hometown,'') AS hometown,l.answers AS lifestyle,(s.user_id IS NOT NULL) AS saved,EXISTS(SELECT 1 FROM student_verifications v
         WHERE v.user_id=u.id AND v.status='approved' AND v.document_type IN ('student_card','enrollment_certificate')
           AND v.name=u.name AND v.school=p.school) AS student_verified
       FROM profiles p JOIN users u ON u.id=p.user_id
       LEFT JOIN lifestyle_answers l ON l.user_id=p.user_id
       LEFT JOIN profile_hometowns h ON h.user_id=p.user_id
       LEFT JOIN saved_profiles s ON s.profile_id=p.user_id AND s.user_id=?
       WHERE p.user_id!=? AND p.active=1 AND p.profile_complete=1 AND p.confirmed>? AND u.banned=0
       AND (?=0 OR s.user_id IS NOT NULL)
       AND (?='' OR instr(h.search_text,?)>0)
       AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=p.user_id)
                      OR (b.blocker_id=p.user_id AND b.blocked_id=?))
       ORDER BY p.confirmed DESC LIMIT 300`,
      u.id,
      u.id,
      now() - FRESHNESS,
      Number(savedOnly),
      hometown,
      hometown,
      u.id,
      u.id,
    );
    const profiles = rows.flatMap((row) => {
      if (
        (areaFilter && row.area !== areaFilter) ||
        row.budget_min > maxBudget ||
        (verifiedOnly && !row.student_verified)
      )
        return [];
      if (
        query &&
        !caseFold(`${row.name} ${row.school} ${schoolCampus(row.school)?.label ?? ""} ${row.bio}`).includes(query)
      )
        return [];
      const p = readProfile(row);
      const lifestyle = compareLifestyle(myLifestyle, row.lifestyle ? JSON.parse(row.lifestyle) : {});
      const match = evaluate(mine, p, lifestyle);
      if (!savedOnly && !showIneligible && !match.eligible) return [];
      const {
        name,
        age,
        school,
        hometown,
        area,
        budget_min,
        budget_max,
        move_days,
        bio,
        habits,
        gender,
      } = p;
      return [
        {
          id: p.user_id,
          name,
          age,
          school,
          hometown,
          area,
          budget_min,
          budget_max,
          move_days,
          bio,
          habits,
          gender,
          updated: p.confirmed,
          student_verified: Boolean(row.student_verified),
          saved: Boolean(row.saved),
          match,
          lifestyle,
        },
      ];
    });
    if (!newest)
      profiles.sort(
        (a, b) =>
          Number(b.match.eligible) - Number(a.match.eligible) ||
          b.match.score - a.match.score,
      );
    const what_if =
      !savedOnly && !showIneligible && profiles.length < 5
        ? computeDiscoverWhatIf(
            mine,
            rows.map((row) => ({
              profile: readProfile(row),
              lifestyle: compareLifestyle(
                myLifestyle,
                row.lifestyle ? JSON.parse(row.lifestyle) : {},
              ),
            })),
            profiles.length,
          )
        : [];
    return { profiles, total: profiles.length, your_profile: mine, what_if };
  }

  userRoute("get", "/discover", async (u, req) => {
    const max_budget = integer(req.query.max_budget ?? 30000, -1);
    need(max_budget >= 0, "Ngân sách tìm kiếm không hợp lệ.", 422);
    return discoverProfiles(u, {
      area: text(req.query.area),
      max_budget,
      q: text(req.query.q),
      hometown: text(req.query.hometown),
      show_ineligible: ["true", "1", "yes", "on", "t", "y"].includes(text(req.query.show_ineligible).toLowerCase()),
      saved: req.query.saved === "true",
      verified: req.query.verified === "true",
      sort: text(req.query.sort),
    });
  });

  async function saveProfile(u: User, profile: string) {
    need(profile !== u.id, "Không thể lưu hồ sơ của chính bạn.");
    return c.write(async (tx) => {
      const target = await tx.get<{ name: string }>(
        `SELECT u.name FROM profiles p JOIN users u ON u.id=p.user_id
         WHERE p.user_id=? AND p.profile_complete=1 AND p.active=1 AND p.confirmed>? AND u.banned=0`,
        profile,
        now() - FRESHNESS,
      );
      need(
        target && !(await blocked(tx, u.id, profile)),
        "Hồ sơ không còn hiển thị.",
        404,
      );
      await tx.run(
        "INSERT OR IGNORE INTO saved_profiles VALUES(?,?,?)",
        u.id,
        profile,
        now(),
      );
      return target;
    });
  }

  userRoute("put", "/saved-profiles/:profile_id", async (u, req) => {
    await saveProfile(u, param(req, "profile_id"));
    return { ok: true };
  });

  userRoute("delete", "/saved-profiles/:profile_id", async (u, req) => {
    await c.run(
      "DELETE FROM saved_profiles WHERE user_id=? AND profile_id=?",
      u.id,
      param(req, "profile_id"),
    );
    return { ok: true };
  });

  userRoute("get", "/activity", async (u) => {
    const timestamp = now();
    return await c.get(
      `SELECT
        (SELECT COUNT(*) FROM invites WHERE to_id=? AND status='pending' AND created>=?) AS incoming,
        (SELECT COUNT(*) FROM messages m JOIN invites i ON i.id=m.invite_id
         WHERE (i.from_id=? OR i.to_id=?) AND i.status='accepted' AND ${UNREAD_MESSAGES}) AS unread,
        (SELECT COUNT(*) FROM meetings m JOIN invites i ON i.id=m.invite_id
         WHERE (i.from_id=? OR i.to_id=?) AND m.proposer_id<>? AND m.status='pending' AND m.starts_at>?) AS meetings`,
      u.id,
      timestamp - INVITE_AGE,
      u.id,
      u.id,
      u.id,
      u.id,
      u.id,
      u.id,
      u.id,
      timestamp,
    );
  });

  async function blocked(c: Queries, a: string, b: string) {
    return Boolean(
      await c.get(
        "SELECT 1 FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)",
        a,
        b,
        b,
        a,
      ),
    );
  }

  async function updateExpiry(c: Queries) {
    const timestamp = now();
    await c.run(
      "UPDATE invites SET status='expired',updated=? WHERE status='pending' AND created<?",
      timestamp,
      timestamp - INVITE_AGE,
    );
  }

  async function invitesFor(c: Queries, id: string) {
    return await c.all(
      `SELECT i.id,i.from_id,i.to_id,i.created,i.updated,
       CASE WHEN i.status='pending' AND i.created<? THEN 'expired' ELSE i.status END AS status,
       u1.name AS from_name,u2.name AS to_name,li.listing_title,
       (SELECT COUNT(*) FROM messages m WHERE m.invite_id=i.id AND ${UNREAD_MESSAGES}) AS unread,
       EXISTS(SELECT 1 FROM meetings m WHERE m.invite_id=i.id AND m.proposer_id<>?
         AND m.status='pending' AND m.starts_at>?) AS meeting_waiting
       FROM invites i
       JOIN users u1 ON u1.id=i.from_id JOIN users u2 ON u2.id=i.to_id
       LEFT JOIN room_listing_invites li ON li.invite_id=i.id
       WHERE i.from_id=? OR i.to_id=? ORDER BY i.updated DESC,i.created DESC`,
      now() - INVITE_AGE,
      id,
      id,
      id,
      now(),
      id,
      id,
    );
  }

  async function acceptedInvite(c: Queries, userId: string, inviteId: string) {
    const invite = await c.get<Invite>(
      "SELECT * FROM invites WHERE id=? AND (from_id=? OR to_id=?)",
      inviteId,
      userId,
      userId,
    );
    need(invite, "Không tìm thấy cuộc kết nối.", 404);
    need(
      invite.status === "accepted",
      "Hai bên phải đồng ý kết nối trước.",
      403,
    );
    return invite;
  }

  userRoute("get", "/invites", async (u) => ({
    invites: await invitesFor(c, u.id),
  }));

  async function canContact(c: Queries, invite: Invite) {
    return (
      !(await blocked(c, invite.from_id, invite.to_id)) &&
      !(await c.get(
        "SELECT 1 FROM users WHERE id IN (?,?) AND banned=1",
        invite.from_id,
        invite.to_id,
      ))
    );
  }

  function messageRecipients(userId: string) {
    return c.all<MessageRecipient>(
      `SELECT i.id AS invite_id, peer.name, i.created, li.listing_title
       FROM invites i JOIN users peer ON peer.id=CASE WHEN i.from_id=? THEN i.to_id ELSE i.from_id END
       LEFT JOIN room_listing_invites li ON li.invite_id=i.id
       WHERE i.status='accepted' AND (i.from_id=? OR i.to_id=?) AND peer.banned=0
       AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=peer.id)
          OR (b.blocker_id=peer.id AND b.blocked_id=?))
       ORDER BY i.updated DESC,i.id`,
      userId, userId, userId, userId, userId,
    );
  }

  userRoute("post", "/ai/extract-profile", async (u, req) => {
    const data = body(req);
    need(data.consent === true, "Vui lòng xác nhận đồng ý để AI phân tích.");
    const input = text(data.text).trim();
    need(
      input.length >= 10 && input.length <= 1500,
      "Đoạn văn cần từ 10 đến 1500 ký tự.",
    );
    const result = await extractProfile(c, u.id, input);
    if (result.source === "model") {
      await track(c, "ai_used:extract-profile" as EventName, u.id);
    }
    return result;
  });

  userRoute("post", "/ai/pass-helper", async (u, req) => {
    const data = body(req);
    const title = text(data.title).trim();
    const category = text(data.category || "other") as PassCategory;
    const condition = text(data.condition || "good") as PassCondition;
    need(title.length >= 3 && title.length <= 100, "Nhập tên món đồ (tối thiểu 3 ký tự) để hệ thống gợi ý.");
    need(PASS_CATEGORIES.includes(category), "Danh mục không hợp lệ.");
    need(PASS_CONDITIONS.includes(condition), "Tình trạng không hợp lệ.");
    const originalPrice =
      data.original_price === undefined || data.original_price === null || data.original_price === ""
        ? null
        : integer(data.original_price, -1);
    const monthsUsed =
      data.months_used === undefined || data.months_used === null || data.months_used === ""
        ? null
        : integer(data.months_used, -1);
    return suggestPassHelper(c, u.id, {
      title,
      category,
      condition,
      original_price: originalPrice && originalPrice > 0 ? originalPrice : null,
      months_used: monthsUsed !== null && monthsUsed >= 0 ? monthsUsed : null,
      area: text(data.area).trim().slice(0, 60),
      consent: data.consent === true,
    });
  });

  route("post", "/ai/smart-search", async (req) => {
    const viewer = await optionalUser(req);
    const data = body(req);
    const scope = text(data.scope || "listings") as SmartSearchScope;
    const query = text(data.query).trim().slice(0, 200);
    need(["discover", "listings", "pass"].includes(scope), "Phạm vi tìm kiếm không hợp lệ.");
    need(query.length >= 2, "Hãy nhập nhu cầu tìm kiếm (tối thiểu 2 ký tự).");
    return parseSmartQuery(c, viewer?.id ?? null, scope, query);
  });

  userRoute("post", "/ai/contract-scan", async (u, req) => {
    const content = text(body(req).text).trim();
    need(content.length >= 20 && content.length <= 4000, "Dán ít nhất 20 ký tự điều khoản hoặc tải ảnh hợp đồng.");
    return scanRentalContract(c, u.id, { text: content });
  });

  app.post(
    "/api/ai/contract-scan/photo",
    async (req, _res, next) => {
      await authorizedUser(c, req);
      need(req.is([...PHOTO_MIME_TYPES]), "Chỉ nhận ảnh JPEG, PNG hoặc WebP.", 415);
      next();
    },
    express.raw({ type: [...PHOTO_MIME_TYPES], limit: PHOTO_MAX_BYTES, inflate: false }),
    async (req, res) => {
      const u = await authorizedUser(c, req);
      need(Buffer.isBuffer(req.body) && req.body.length > 0, "Vui lòng chọn ảnh hợp đồng.");
      const mime = String(req.is([...PHOTO_MIME_TYPES]));
      let note = "";
      try {
        note = decodeURIComponent(text(req.header("x-contract-note"))).slice(0, 1000);
      } catch {}
      const result = await scanRentalContract(c, u.id, {
        text: note,
        imageBuffer: req.body,
        mime,
      });
      res.json(result);
    },
  );

  app.post(
    "/api/ai/vision-fill/:target",
    async (req, _res, next) => {
      await authorizedUser(c, req);
      const target = param(req, "target");
      need(target === "listing" || target === "pass", "Loại mục cần điền không hợp lệ.");
      need(req.is([...PHOTO_MIME_TYPES]), "Chỉ nhận ảnh JPEG, PNG hoặc WebP.", 415);
      next();
    },
    express.raw({ type: [...PHOTO_MIME_TYPES], limit: PHOTO_MAX_BYTES, inflate: false }),
    async (req, res) => {
      const u = await authorizedUser(c, req);
      const target = param(req, "target");
      need(Buffer.isBuffer(req.body) && req.body.length > 0, "Vui lòng chọn một tấm ảnh.");
      const mime = String(req.is([...PHOTO_MIME_TYPES]));
      let note = "";
      try {
        note = decodeURIComponent(text(req.header("x-photo-note"))).slice(0, 200);
      } catch {}
      const draft =
        target === "listing"
          ? await visionFillListing(c, u.id, req.body, mime, note)
          : await visionFillPass(c, u.id, req.body, mime, note);
      need(draft, "Không đọc được ảnh. Hãy thử ảnh JPEG, PNG hoặc WebP rõ nét hơn.");
      res.json(draft);
    },
  );

  app.post(
    "/api/media/:owner_type/:owner_id",
    async (req, _res, next) => {
      await authorizedUser(c, req);
      const ownerType = param(req, "owner_type");
      need(ownerType === "listing" || ownerType === "pass", "Loại ảnh không hợp lệ.");
      need(req.is([...PHOTO_MIME_TYPES]), "Chỉ nhận ảnh JPEG, PNG hoặc WebP.", 415);
      next();
    },
    express.raw({ type: [...PHOTO_MIME_TYPES], limit: PHOTO_MAX_BYTES, inflate: false }),
    async (req, res) => {
      const u = await authorizedUser(c, req);
      const ownerType = param(req, "owner_type") as "listing" | "pass";
      const ownerId = param(req, "owner_id");
      need(Buffer.isBuffer(req.body) && req.body.length > 0, "Vui lòng chọn ảnh để tải lên.");
      const mime = String(req.is([...PHOTO_MIME_TYPES]));
      const prepared = await prepareMarketplacePhoto(req.body, mime);
      need(prepared, "Ảnh không hợp lệ hoặc quá dung lượng cho phép.");
      const photoId = await c.write(async (tx) => {
        const ownerRow =
          ownerType === "listing"
            ? await tx.get<{ user_id: string }>("SELECT user_id FROM room_listings WHERE id=?", ownerId)
            : await tx.get<{ user_id: string }>("SELECT user_id FROM pass_items WHERE id=?", ownerId);
        need(ownerRow, "Không tìm thấy tin tương ứng.", 404);
        need(ownerRow.user_id === u.id, "Bạn không có quyền thêm ảnh cho tin này.", 403);
        const existingCount = await tx.count(
          "SELECT COUNT(*) FROM media_photos WHERE owner_type=? AND owner_id=?",
          ownerType,
          ownerId,
        );
        need(existingCount < 3, "Mỗi tin chỉ lưu tối đa 3 ảnh.");
        const id = uid();
        await tx.run(
          "INSERT INTO media_photos(id,owner_type,owner_id,user_id,mime,data,created) VALUES(?,?,?,?,?,?,?)",
          id,
          ownerType,
          ownerId,
          u.id,
          prepared.mime,
          prepared.data,
          now(),
        );
        return id;
      });
      res.status(201).json({ ok: true, id: photoId, url: `/api/media/${photoId}` });
    },
  );

  app.get("/api/media/:photo_id", async (req, res) => {
    const row = await c.get<{ mime: string; data: Uint8Array }>(
      "SELECT mime,data FROM media_photos WHERE id=?",
      param(req, "photo_id"),
    );
    if (!row) {
      res.status(404).json({ detail: "Không tìm thấy ảnh." });
      return;
    }
    res.setHeader("Content-Type", row.mime || "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=604800, immutable");
    res.send(Buffer.from(row.data));
  });

  userRoute("delete", "/media/:photo_id", async (u, req) => {
    const photoId = param(req, "photo_id");
    await c.write(async (tx) => {
      const row = await tx.get<{ user_id: string }>(
        "SELECT user_id FROM media_photos WHERE id=?",
        photoId,
      );
      need(row, "Không tìm thấy ảnh.", 404);
      need(row.user_id === u.id || Boolean(u.is_admin), "Bạn không có quyền xóa ảnh này.", 403);
      await tx.run("DELETE FROM media_photos WHERE id=?", photoId);
    });
    return { ok: true };
  });

  userRoute("post", "/ai/:task", async (u, req) => {
    const task = param(req, "task");
    const data = body(req);
    need(data.consent === true, "Hãy xác nhận để tạo gợi ý.");
    let input: Assistance;
    if (task === "bio") {
      const draft = data.habits;
      checkTraits(draft, "Thói quen");
      const habits = Object.fromEntries(
        HABITS.map((key) => [key, draft[key]]),
      ) as Ratings;
      const budget_min = integer(data.budget_min, 0);
      const budget_max = integer(data.budget_max, 0);
      const move_days = integer(data.move_days, -1);
      need(
        budget_min >= 300 &&
          budget_max >= budget_min &&
          budget_max <= 30000 &&
          move_days >= 0 &&
          move_days <= 365,
        "Nhập ngân sách và thời điểm chuyển vào hợp lệ trước.",
      );
      input = { task, facts: { habits, budget_min, budget_max, move_days } };
    } else if (task === "match" || task === "starter" || task === "questions") {
      const mine = await getProfile(c, u.id);
      need(mine?.profile_complete, "Hoàn thiện hồ sơ trước khi dùng trợ lý.");
      if (task === "match") {
        const id = text(data.profile_id);
        const other = await getProfile(c, id);
        need(
          id !== u.id &&
            other?.profile_complete &&
            other.active &&
            other.confirmed > now() - FRESHNESS &&
            !(await c.get("SELECT 1 FROM users WHERE id=? AND banned=1", id)) &&
            !(await blocked(c, u.id, id)),
          "Hồ sơ không còn hiển thị.",
          404,
        );
        const match = evaluate(
          mine,
          other,
          compareLifestyle(await readLifestyle(c, u.id), await readLifestyle(c, id)),
        );
        input = {
          task,
          facts: {
            score: match.score,
            eligible: match.eligible,
            reasons: match.reasons,
            traits: match.detail_you.map((trait) => ({
              label: traitLabels[trait.key],
              withinRange: trait.distance === 0,
            })),
          },
        };
      } else {
        const invite = await acceptedInvite(c, u.id, text(data.invite_id));
        need(
          await canContact(c, invite),
          "Không thể liên hệ tài khoản này.",
          403,
        );
        const peer = await getProfile(
          c,
          invite.from_id === u.id ? invite.to_id : invite.from_id,
        );
        need(peer?.profile_complete, "Hồ sơ đối phương chưa hoàn thành.", 404);
        input = { task, facts: { yours: mine.habits, theirs: peer.habits } };
      }
    } else {
      throw new HttpError(404, "Không tìm thấy chức năng trợ lý.");
    }
    const result = await suggest(c, u.id, input);
    if (result.source === "model") {
      await track(c, `ai_used:${task}` as EventName, u.id);
    }
    return result;
  });

  app.get("/api/assistant/help/:topic", (req, res) => {
    const page = assistantHelpPage(param(req, "topic"));
    need(page, "Không tìm thấy nội dung trợ giúp.", 404);
    res.type("html").send(page);
  });

  route("post", "/assistant/chat", async (req) => {
    const data = body(req);
    need(typeof data.message === "string", "Câu hỏi phải là văn bản.");
    const message = data.message.trim();
    need(message.length > 0 && message.length <= 1000, "Câu hỏi phải có từ 1 đến 1.000 ký tự.");
    need(data.consent === undefined || typeof data.consent === "boolean", "Xác nhận sử dụng AI không hợp lệ.");
    need(data.search_token === undefined || (
      typeof data.search_token === "string" && /^[a-f0-9-]{36}$/.test(data.search_token)
    ), "Mã kết quả tìm kiếm không hợp lệ.");
    const messageInviteId = data.message_invite_id;
    need(messageInviteId === undefined || (
      typeof messageInviteId === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(messageInviteId)
    ), "Mã cuộc kết nối không hợp lệ.");

    const token = sessionToken(req);
    const sessionId = token ? digest(token) : undefined;
    const user = sessionId
      ? await c.get<User>(
          "SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>? AND u.banned=0",
          sessionId,
          now(),
        )
      : undefined;
    try {
      return await processAssistantMessage({
        db: c,
        user,
        sessionId,
        callerId: user?.id ?? `guest_${digest(req.ip ?? "guest")}`,
        limits,
        discoverProfiles,
        saveProfile,
        checkInvite,
        messageRecipients,
        prepareListing,
      }, message, {
        consent: data.consent === true,
        searchToken: typeof data.search_token === "string" ? data.search_token : undefined,
        messageInviteId,
      });
    } catch (error) {
      if (error instanceof HttpError && error.status < 500)
        return { type: "error", text: error.message };
      throw error;
    }
  });

  userRoute("post", "/assistant/confirm-invite", async (u, req) => {
    const data = body(req);
    const token = text(data.confirmation_token);
    need(/^[a-f0-9-]{36}$/.test(token), "Mã xác nhận không hợp lệ.");
    const session = sessionToken(req);
    need(session, "Vui lòng đăng nhập.", 401);
    const sessionId = digest(session);

    return c.write(async (tx) => {
      const action = await tx.get<{
        id: string;
        user_id: string;
        action_type: string;
        target_id: string;
        payload: string;
        expires: number;
        used: number;
      }>(
        "SELECT * FROM assistant_actions WHERE id=? AND user_id=? AND action_type='send_invite' AND payload=?",
        token,
        u.id,
        sessionId,
      );
      need(action, "Yêu cầu xác nhận không tồn tại.", 404);
      need(action.expires > now(), "Yêu cầu xác nhận đã hết hạn. Vui lòng thử lại.", 410);

      if (action.used === 1) {
        return {
          ok: true,
          already_processed: true,
          recipient_id: action.target_id,
          message: "Lời mời này đã được xác nhận gửi trước đó.",
        };
      }

      await tx.run("UPDATE assistant_actions SET used=1 WHERE id=?", token);
      const res = await createInvite(tx, u, action.target_id);
      return {
        ok: true,
        invite_id: res.id,
        recipient_id: action.target_id,
        message: "Đã gửi lời mời kết nối thành công!",
      };
    });
  });

  userRoute("post", "/assistant/confirm-message", async (u, req) => {
    const data = body(req);
    const token = data.confirmation_token;
    need(typeof token === "string" && /^[a-f0-9-]{36}$/.test(token), "Mã xác nhận không hợp lệ.");
    need(typeof data.body === "string", "Nội dung tin nhắn phải là văn bản.");
    const message = validateMessageBody(data.body);
    const session = sessionToken(req);
    need(session, "Vui lòng đăng nhập.", 401);
    const sessionId = digest(session);

    return c.write(async (tx) => {
      const action = await tx.get<{ target_id: string; expires: number; used: number }>(
        "SELECT target_id,expires,used FROM assistant_actions WHERE id=? AND user_id=? AND action_type='send_message' AND payload=?",
        token, u.id, sessionId,
      );
      need(action, "Không tìm thấy bản nháp trong phiên này.", 404);
      need(action.expires > now(), "Bản nháp đã hết hạn. Vui lòng soạn bản nháp mới.", 410);
      const messageId = token.replaceAll("-", "");
      if (action.used) {
        return { ok: true, message_id: messageId, invite_id: action.target_id, already_processed: true, message: "Tin nhắn này đã được gửi trước đó." };
      }

      await sendChatMessage(tx, u, action.target_id, message, messageId);
      await tx.run("UPDATE assistant_actions SET used=1 WHERE id=?", token);
      return { ok: true, message_id: messageId, invite_id: action.target_id, message: "Đã gửi tin nhắn." };
    });
  });

  async function listingSnapshot(tx: Queries, userId: string) {
    return tx.get<ListingDraftFields & { id: string; open: number; updated: number }>(
      "SELECT id,kind,title,area,price,slots,move_in,description,open,updated FROM room_listings WHERE user_id=?",
      userId,
    );
  }

  async function prepareListing(u: User, sessionId: string, request: string, consent: boolean): Promise<AssistantListingDraft> {
    need((await getProfile(c, u.id))?.profile_complete, "Hoàn tất hồ sơ trước khi soạn tin ở ghép.", 409);
    const current = await listingSnapshot(c, u.id);
    const { fields, source } = await draftRoomListing(c, u.id, request, consent);
    const token = randomBytes(16).toString("hex");
    const timestamp = now();
    await c.write(async (tx) => {
      await tx.run("DELETE FROM assistant_actions WHERE user_id=? AND expires<=?", u.id, timestamp);
      await tx.run(
        "INSERT INTO assistant_actions(id,user_id,action_type,target_id,payload,created,expires) VALUES(?,?,?,?,?,?,?)",
        token, u.id, "publish_listing", digest(JSON.stringify(current ?? null)), sessionId, timestamp, timestamp + 15 * 60,
      );
    });
    return { confirmation_token: token, fields, source, replaces_existing: Boolean(current) };
  }

  userRoute("post", "/assistant/confirm-listing", async (u, req) => {
    const data = body(req);
    const token = data.confirmation_token;
    need(typeof token === "string" && /^[a-f0-9]{32}$/.test(token), "Mã xác nhận không hợp lệ.");
    const session = sessionToken(req);
    need(session, "Vui lòng đăng nhập.", 401);
    const listing = validateListing(data);
    const sessionId = digest(session);

    return c.write(async (tx) => {
      const action = await tx.get<{ target_id: string; expires: number; used: number }>(
        "SELECT target_id,expires,used FROM assistant_actions WHERE id=? AND user_id=? AND action_type='publish_listing' AND payload=?",
        token, u.id, sessionId,
      );
      need(action, "Không tìm thấy bản nháp trong phiên này.", 404);
      need(action.expires > now(), "Bản nháp đã hết hạn. Vui lòng soạn bản nháp mới.", 410);
      if (action.used) return { id: action.target_id, already_processed: true };
      const current = await listingSnapshot(tx, u.id);
      need(action.target_id === digest(JSON.stringify(current ?? null)),
        "Tin ở ghép của bạn đã thay đổi. Vui lòng tạo bản nháp mới trước khi đăng.", 409);
      const risk = riskRules(scrubPII(`${listing.title}\n${listing.description}`).text, listing.price);
      const result = await publishListing(tx, u.id, listing, { ...risk, source: "rules" });
      await tx.run("UPDATE assistant_actions SET used=1,target_id=? WHERE id=?", result.id, token);
      return result;
    });
  });

  async function optionalUser(req: Request): Promise<User | null> {
    const token = sessionToken(req);
    if (!token) return null;
    const user = await c.get<User>(
      "SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>?",
      digest(token),
      now(),
    );
    return user && !user.banned ? user : null;
  }

  async function loadOwnerPhotos(ownerType: "listing" | "pass", ownerId: string): Promise<string[]> {
    const rows = await c.all<{ id: string }>(
      "SELECT id FROM media_photos WHERE owner_type=? AND owner_id=? ORDER BY created ASC LIMIT 3",
      ownerType,
      ownerId,
    );
    return rows.map((r) => `/api/media/${r.id}`);
  }

  async function enrichListing(row: ListingRow, risk?: RoomListing["risk"]): Promise<RoomListing> {
    const specRow = await c.get<RoomListingSpecsRow>(
      "SELECT * FROM room_listing_specs WHERE listing_id=?",
      row.id,
    );
    const specs = hydrateRoomSpecs(specRow);
    const meta = computeListingMeta(row.price, specs);
    const photos = await loadOwnerPhotos("listing", row.id);
    return {
      ...roomListing(row),
      ...(risk ? { risk } : {}),
      ...(specs ? { specs } : {}),
      estimated_monthly_total: meta.estimated_monthly_total,
      missing_to_ask: meta.missing_to_ask,
      ...(photos.length ? { photos } : {}),
    };
  }

  function validateListingSpecs(raw: unknown): RoomListingSpecs | undefined {
    if (raw === undefined || raw === null) return undefined;
    need(typeof raw === "object" && !Array.isArray(raw), "Chi tiết phòng chưa hợp lệ.");
    const d = raw as JsonObject;
    const listingType = text(d.listing_type || "roommate") as RoomListingType;
    need(ROOM_LISTING_TYPES.includes(listingType), "Loại hình phòng chưa hợp lệ.");
    const deposit =
      d.deposit === undefined || d.deposit === null || d.deposit === ""
        ? null
        : integer(d.deposit, -1);
    need(deposit === null || (deposit >= 0 && deposit <= 100_000_000), "Tiền cọc không hợp lệ.");
    const serviceFee =
      d.service_fee === undefined || d.service_fee === null || d.service_fee === ""
        ? null
        : integer(d.service_fee, -1);
    need(
      serviceFee === null || (serviceFee >= 0 && serviceFee <= 10_000_000),
      "Phí dịch vụ ước tính không hợp lệ.",
    );
    const areaM2 =
      d.area_m2 === undefined || d.area_m2 === null || d.area_m2 === ""
        ? null
        : integer(d.area_m2, -1);
    need(areaM2 === null || (areaM2 >= 6 && areaM2 <= 500), "Diện tích phòng cần từ 6 đến 500 m².");
    const electricPrice = text(d.electric_price).trim().slice(0, 60);
    const waterPrice = text(d.water_price).trim().slice(0, 60);
    const roomStyle = text(d.room_style).trim().slice(0, 60);
    const privateBathroom =
      d.private_bathroom === undefined || d.private_bathroom === null || d.private_bathroom === ""
        ? null
        : Boolean(d.private_bathroom);
    const amenities = Array.isArray(d.amenities)
      ? Array.from(
          new Set(
            d.amenities
              .filter((x): x is string => typeof x === "string")
              .map((x) => x.trim().slice(0, 40))
              .filter((x) => x && (ROOM_AMENITIES as readonly string[]).includes(x)),
          ),
        )
      : [];
    const houseRules = Array.isArray(d.house_rules)
      ? Array.from(
          new Set(
            d.house_rules
              .filter((x): x is string => typeof x === "string")
              .map((x) => x.trim().slice(0, 50))
              .filter((x) => x && (ROOM_RULES as readonly string[]).includes(x)),
          ),
        )
      : [];
    return {
      listing_type: listingType,
      deposit,
      electric_price: electricPrice,
      water_price: waterPrice,
      service_fee: serviceFee,
      area_m2: areaM2,
      room_style: roomStyle,
      private_bathroom: privateBathroom,
      amenities,
      house_rules: houseRules,
    };
  }

  route("get", "/listings", async (req) => {
    const kind = text(req.query.kind);
    const listingType = text(req.query.listing_type);
    const query = caseFold(text(req.query.q).trim().slice(0, 100));
    const maxPrice = integer(req.query.max_price ?? 30_000_000, -1);
    const offset = integer(req.query.offset ?? 0, -1);
    need(maxPrice >= 0 && offset >= 0 && offset <= 10_000, "Bộ lọc chưa hợp lệ.");
    need(!kind || kind === "has-room" || kind === "seek-together", "Loại tin chưa hợp lệ.");
    need(
      !listingType || ROOM_LISTING_TYPES.includes(listingType as RoomListingType),
      "Phân loại phòng chưa hợp lệ.",
    );
    const rows = await c.all<ListingRow>(
      `SELECT ${LISTING_FIELDS} FROM room_listings l
       JOIN users u ON u.id=l.user_id
       LEFT JOIN room_listing_specs s ON s.listing_id=l.id
       WHERE ${PUBLIC_LISTING} AND (?='' OR l.kind=?)
         AND (?='' OR COALESCE(s.listing_type,'roommate')=?)
         AND l.price<=?
         AND (?='' OR instr(l.search_text,?)>0)
       ORDER BY l.updated DESC,l.id DESC LIMIT 25 OFFSET ?`,
      now() - LISTING_AGE,
      kind,
      kind,
      listingType,
      listingType,
      maxPrice,
      query,
      query,
      offset,
    );
    const sliced = rows.slice(0, 24);
    const listings = await Promise.all(sliced.map((row) => enrichListing(row)));
    return { listings, has_more: rows.length > 24 };
  });

  userRoute("get", "/listings/mine", async (u) => {
    const listing = await c.get<ListingRow>(
      `SELECT ${LISTING_FIELDS} FROM room_listings l JOIN users u ON u.id=l.user_id WHERE l.user_id=?`, u.id,
    );
    if (!listing) return { listing: null };
    const flag = await c.get<{ level: string; reasons: string }>(
      "SELECT level, reasons FROM risk_flags WHERE kind='listing' AND ref_id=? AND level IN ('medium','high')",
      listing.id,
    );
    let risk: { level: "low" | "medium" | "high"; reasons: string[] } | undefined;
    if (flag) {
      try {
        risk = { level: flag.level as any, reasons: JSON.parse(flag.reasons) };
      } catch {
        risk = { level: flag.level as any, reasons: [flag.reasons] };
      }
    }
    return {
      listing: await enrichListing(
        { ...listing, open: Number(listing.open && listing.updated > now() - LISTING_AGE) },
        risk,
      ),
    };
  });

  route("get", "/listings/:id", async (req) => {
    const listing = await c.get<ListingRow>(
      `SELECT ${LISTING_FIELDS} FROM room_listings l JOIN users u ON u.id=l.user_id
       WHERE l.id=? AND ${PUBLIC_LISTING}`, param(req, "id"), now() - LISTING_AGE,
    );
    need(listing, "Tin này đã đóng hoặc không còn hiển thị.", 404);
    const flag = await c.get<{ level: string; reasons: string }>(
      "SELECT level, reasons FROM risk_flags WHERE kind='listing' AND ref_id=? AND level IN ('medium','high')",
      listing.id,
    );
    let risk: { level: "low" | "medium" | "high"; reasons: string[] } | undefined;
    if (flag) {
      try {
        risk = { level: flag.level as any, reasons: JSON.parse(flag.reasons) };
      } catch {
        risk = { level: flag.level as any, reasons: [flag.reasons] };
      }
    }
    return { listing: await enrichListing(listing, risk) };
  });

  function validateListing(data: JsonObject): ListingDraftFields & { specs?: RoomListingSpecs } {
    const kind = data.kind;
    need(typeof data.title === "string" && typeof data.area === "string" &&
      typeof data.move_in === "string" && typeof data.description === "string",
      "Kiểm tra tiêu đề, khu vực, ngày vào ở và mô tả.");
    const title = text(data.title).trim();
    const area = text(data.area).trim();
    const price = integer(data.price, -1);
    const slots = integer(data.slots, -1);
    const moveIn = text(data.move_in).trim();
    const description = text(data.description).trim();
    need(data.publish === true, "Xác nhận để đăng tin công khai.");
    need(kind === "has-room" || kind === "seek-together", "Chọn loại tin ở ghép.");
    need(title.length >= 8 && title.length <= 100 && area.length >= 2 && area.length <= 80 &&
      description.length >= 15 && description.length <= 1200, "Kiểm tra tiêu đề, khu vực và mô tả.");
    need(price >= 300_000 && price <= 30_000_000 && slots >= 1 && slots <= 6, "Kiểm tra giá mỗi người và số chỗ.");
    const date = new Date(moveIn + "T00:00:00Z");
    need(/^\d{4}-\d{2}-\d{2}$/.test(moveIn) && Number.isFinite(date.valueOf()) &&
      date.toISOString().slice(0, 10) === moveIn, "Ngày vào ở chưa hợp lệ.");
    const specs = validateListingSpecs(data.specs);

    return { kind, title, area, price, slots, move_in: moveIn, description, specs };
  }

  async function publishListing(
    tx: Queries,
    userId: string,
    draft: ListingDraftFields & { specs?: RoomListingSpecs },
    risk: ListingRiskEvaluation,
  ) {
    const { kind, title, area, price, slots, move_in, description, specs } = draft;
    const profile = await getProfile(tx, userId);
    need(profile?.profile_complete, "Hoàn tất hồ sơ trước khi đăng tin.", 409);
    const timestamp = now();
    const listing = await tx.get<{ id: string }>(
      `INSERT INTO room_listings(id,user_id,kind,title,area,price,slots,move_in,description,search_text,open,updated)
         VALUES(?,?,?,?,?,?,?,?,?,?,1,?) ON CONFLICT(user_id) DO UPDATE SET
         kind=excluded.kind,title=excluded.title,area=excluded.area,price=excluded.price,slots=excluded.slots,
         move_in=excluded.move_in,description=excluded.description,search_text=excluded.search_text,open=1,updated=excluded.updated
         RETURNING id`,
      uid(), userId, kind, title, area, price, slots, move_in, description, caseFold(`${title} ${area}`), timestamp,
    );
    const listingId = listing!.id;
    if (specs) {
      await tx.run(
        `INSERT INTO room_listing_specs(
           listing_id,listing_type,deposit,electric_price,water_price,service_fee,
           area_m2,room_style,private_bathroom,amenities,house_rules,updated
         ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(listing_id) DO UPDATE SET
           listing_type=excluded.listing_type,deposit=excluded.deposit,electric_price=excluded.electric_price,
           water_price=excluded.water_price,service_fee=excluded.service_fee,area_m2=excluded.area_m2,
           room_style=excluded.room_style,private_bathroom=excluded.private_bathroom,
           amenities=excluded.amenities,house_rules=excluded.house_rules,updated=excluded.updated`,
        listingId,
        specs.listing_type,
        specs.deposit,
        specs.electric_price,
        specs.water_price,
        specs.service_fee,
        specs.area_m2,
        specs.room_style,
        specs.private_bathroom === null ? null : Number(specs.private_bathroom),
        JSON.stringify(specs.amenities),
        JSON.stringify(specs.house_rules),
        timestamp,
      );
    }
    await tx.run("DELETE FROM risk_flags WHERE kind='listing' AND ref_id=?", listingId);
    if (risk.level !== "none") {
      await tx.run(
        "INSERT INTO risk_flags(id,kind,ref_id,level,reasons,source,reviewed,created) VALUES(?,?,?,?,?,?,0,?)",
        uid(),
        "listing",
        listingId,
        risk.level,
        JSON.stringify(risk.reasons),
        risk.source,
        timestamp,
      );
    }
    return { id: listingId };
  }

  // ---------- CHỢ PASS ĐỒ (Sinh viên & Người ở ghép) ----------
  type PassItemRow = {
    id: string;
    user_id: string;
    title: string;
    category: PassCategory;
    condition: PassCondition;
    price: number;
    original_price: number | null;
    area: string;
    pickup_note: string;
    description: string;
    status: PassStatus;
    created: number;
    updated: number;
    author: string;
    author_verified: number;
    inquiry_count?: number;
  };

  function toPublicPassItem(row: PassItemRow): PassItem {
    const riskEval = evaluatePassRisk(row.title, row.description, row.pickup_note);
    const risk: PassItem["risk"] =
      riskEval.level === "medium" || riskEval.level === "high"
        ? { level: riskEval.level, reasons: riskEval.reasons }
        : undefined;
    return {
      id: row.id,
      title: row.title,
      category: row.category,
      condition: row.condition,
      price: row.price,
      original_price: row.original_price ?? null,
      area: row.area,
      pickup_note: row.pickup_note,
      description: row.description,
      author: row.author,
      author_verified: Boolean(row.author_verified),
      status: row.status,
      created: row.created,
      updated: row.updated,
      ...(typeof row.inquiry_count === "number" ? { inquiry_count: row.inquiry_count } : {}),
      ...(risk ? { risk } : {}),
    };
  }

  function validatePassItemInput(data: JsonObject) {
    const title = text(data.title).trim();
    const category = text(data.category) as PassCategory;
    const condition = text(data.condition) as PassCondition;
    const area = text(data.area).trim();
    const pickupNote = text(data.pickup_note).trim().slice(0, 160);
    const description = text(data.description).trim();
    const price = condition === "free" ? 0 : integer(data.price, -1);
    const originalPrice =
      data.original_price === undefined || data.original_price === null || data.original_price === ""
        ? null
        : integer(data.original_price, -1);
    need(title.length >= 4 && title.length <= 100, "Tên món đồ cần từ 4 đến 100 ký tự.");
    need(PASS_CATEGORIES.includes(category), "Danh mục món đồ chưa hợp lệ.");
    need(PASS_CONDITIONS.includes(condition), "Tình trạng món đồ chưa hợp lệ.");
    need(area.length >= 2 && area.length <= 80, "Khu vực nhận đồ chưa hợp lệ.");
    need(description.length >= 10 && description.length <= 1000, "Mô tả món đồ cần từ 10 đến 1.000 ký tự.");
    need(
      condition === "free" ? price === 0 : price >= 10_000 && price <= 30_000_000,
      "Giá pass cần từ 10.000đ đến 30 triệu đồng (hoặc chọn Tặng miễn phí).",
    );
    need(
      originalPrice === null || (originalPrice >= 10_000 && originalPrice <= 100_000_000),
      "Giá mua mới không hợp lệ.",
    );
    return { title, category, condition, price, original_price: originalPrice, area, pickup_note: pickupNote, description };
  }

  route("get", "/pass-items", async (req) => {
    const category = text(req.query.category);
    const condition = text(req.query.condition);
    const area = caseFold(text(req.query.area).trim().slice(0, 60));
    const query = caseFold(text(req.query.q).trim().slice(0, 100));
    const maxPrice = integer(req.query.max_price ?? 30_000_000, -1);
    const freeOnly = ["true", "1", "yes"].includes(text(req.query.free_only).toLowerCase());
    const offset = integer(req.query.offset ?? 0, -1);
    need(maxPrice >= 0 && offset >= 0 && offset <= 10_000, "Bộ lọc chưa hợp lệ.");
    need(!category || PASS_CATEGORIES.includes(category as PassCategory), "Danh mục không hợp lệ.");
    need(!condition || PASS_CONDITIONS.includes(condition as PassCondition), "Tình trạng không hợp lệ.");

    const rows = await c.all<PassItemRow>(
      `SELECT p.id,p.user_id,p.title,p.category,p.condition,p.price,p.original_price,p.area,
              p.pickup_note,p.description,p.status,p.created,p.updated,u.name AS author,
              EXISTS(SELECT 1 FROM student_verifications v
                WHERE v.user_id=u.id AND v.status='approved'
                  AND v.document_type IN ('student_card','enrollment_certificate')
                  AND v.name=u.name) AS author_verified,
              (SELECT COUNT(*) FROM pass_inquiries pi WHERE pi.item_id=p.id) AS inquiry_count
       FROM pass_items p
       JOIN users u ON u.id=p.user_id
       WHERE u.banned=0 AND p.status IN ('available','reserved')
         AND (?='' OR p.category=?)
         AND (?='' OR p.condition=?)
         AND (?=0 OR p.price=0)
         AND p.price<=?
         AND (?='' OR instr(p.search_text,?)>0)
         AND (?='' OR instr(p.search_text,?)>0)
       ORDER BY (p.status='available') DESC, p.updated DESC, p.id DESC
       LIMIT 25 OFFSET ?`,
      category, category,
      condition, condition,
      Number(freeOnly),
      maxPrice,
      area, area,
      query, query,
      offset,
    );
    const items = await Promise.all(
      rows.slice(0, 24).map(async (row) => {
        const photos = await loadOwnerPhotos("pass", row.id);
        return { ...toPublicPassItem(row), ...(photos.length ? { photos } : {}) };
      }),
    );
    return {
      items,
      has_more: rows.length > 24,
    };
  });

  userRoute("get", "/pass-items/mine", async (u) => {
    const rows = await c.all<PassItemRow>(
      `SELECT p.id,p.user_id,p.title,p.category,p.condition,p.price,p.original_price,p.area,
              p.pickup_note,p.description,p.status,p.created,p.updated,u.name AS author,
              0 AS author_verified,
              (SELECT COUNT(*) FROM pass_inquiries pi WHERE pi.item_id=p.id) AS inquiry_count
       FROM pass_items p JOIN users u ON u.id=p.user_id
       WHERE p.user_id=? ORDER BY p.updated DESC LIMIT 30`,
      u.id,
    );
    const items = await Promise.all(
      rows.map(async (row) => {
        const inquiries = await c.all<{
          id: string;
          item_id: string;
          sender_id: string;
          sender_name: string;
          message: string;
          created: number;
        }>(
          `SELECT pi.id,pi.item_id,pi.sender_id,u.name AS sender_name,pi.message,pi.created
           FROM pass_inquiries pi JOIN users u ON u.id=pi.sender_id
           WHERE pi.item_id=? ORDER BY pi.created DESC LIMIT 20`,
          row.id,
        );
        const photos = await loadOwnerPhotos("pass", row.id);
        return {
          ...toPublicPassItem(row),
          ...(photos.length ? { photos } : {}),
          inquiries: inquiries.map((inq): PassInquiry => {
            const r = riskRules(inq.message);
            return {
              ...inq,
              ...(r.level === "medium" || r.level === "high"
                ? { risk: { level: r.level, reasons: r.reasons } }
                : {}),
            };
          }),
        };
      }),
    );
    return { items };
  });

  route("get", "/pass-items/:id", async (req) => {
    const id = param(req, "id");
    const viewer = await optionalUser(req);
    const row = await c.get<PassItemRow>(
      `SELECT p.id,p.user_id,p.title,p.category,p.condition,p.price,p.original_price,p.area,
              p.pickup_note,p.description,p.status,p.created,p.updated,u.name AS author,
              EXISTS(SELECT 1 FROM student_verifications v
                WHERE v.user_id=u.id AND v.status='approved'
                  AND v.document_type IN ('student_card','enrollment_certificate')
                  AND v.name=u.name) AS author_verified,
              (SELECT COUNT(*) FROM pass_inquiries pi WHERE pi.item_id=p.id) AS inquiry_count
       FROM pass_items p JOIN users u ON u.id=p.user_id
       WHERE p.id=? AND u.banned=0`,
      id,
    );
    need(row, "Tin pass đồ không tồn tại hoặc đã gỡ.", 404);
    const isOwner = Boolean(viewer && viewer.id === row.user_id);
    const item = toPublicPassItem(row);
    const photos = await loadOwnerPhotos("pass", row.id);
    if (photos.length) item.photos = photos;
    if (isOwner) {
      const inquiries = await c.all<{
        id: string;
        item_id: string;
        sender_id: string;
        sender_name: string;
        message: string;
        created: number;
      }>(
        `SELECT pi.id,pi.item_id,pi.sender_id,u.name AS sender_name,pi.message,pi.created
         FROM pass_inquiries pi JOIN users u ON u.id=pi.sender_id
         WHERE pi.item_id=? ORDER BY pi.created DESC LIMIT 30`,
        row.id,
      );
      item.inquiries = inquiries.map((inq): PassInquiry => {
        const r = riskRules(inq.message);
        return {
          ...inq,
          ...(r.level === "medium" || r.level === "high"
            ? { risk: { level: r.level, reasons: r.reasons } }
            : {}),
        };
      });
    } else if (viewer) {
      const mine = await c.all<PassInquiry>(
        `SELECT pi.id,pi.item_id,pi.sender_id,u.name AS sender_name,pi.message,pi.created
         FROM pass_inquiries pi JOIN users u ON u.id=pi.sender_id
         WHERE pi.item_id=? AND pi.sender_id=? ORDER BY pi.created DESC LIMIT 10`,
        row.id,
        viewer.id,
      );
      item.my_inquiries = mine;
    }
    return { item, is_owner: isOwner };
  });

  userRoute("post", "/pass-items", async (u, req) => {
    const input = validatePassItemInput(body(req));
    return c.write(async (tx) => {
      const activeCount = await tx.count(
        "SELECT COUNT(*) FROM pass_items WHERE user_id=? AND status IN ('available','reserved')",
        u.id,
      );
      need(activeCount < 10, "Bạn đang có tối đa 10 món đang mở. Hãy đánh dấu đã pass hoặc xóa bớt tin cũ.", 409);
      const id = uid();
      const ts = now();
      const searchText = caseFold(`${input.title} ${input.area} ${input.description}`);
      await tx.run(
        `INSERT INTO pass_items(id,user_id,title,category,condition,price,original_price,area,pickup_note,description,search_text,status,created,updated)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,'available',?,?)`,
        id, u.id, input.title, input.category, input.condition, input.price, input.original_price,
        input.area, input.pickup_note, input.description, searchText, ts, ts,
      );
      return { ok: true, id };
    });
  });

  userRoute("put", "/pass-items/:id", async (u, req) => {
    const id = param(req, "id");
    const data = body(req);
    return c.write(async (tx) => {
      const existing = await tx.get<{ id: string; user_id: string }>(
        "SELECT id,user_id FROM pass_items WHERE id=?",
        id,
      );
      need(existing, "Không tìm thấy tin pass đồ.", 404);
      need(existing.user_id === u.id, "Bạn không có quyền sửa tin này.", 403);

      // Allow quick status-only updates OR full edits
      if (data.status !== undefined && data.title === undefined) {
        const status = text(data.status) as PassStatus;
        need(PASS_STATUSES.includes(status), "Trạng thái tin chưa hợp lệ.");
        await tx.run("UPDATE pass_items SET status=?,updated=? WHERE id=?", status, now(), id);
        return { ok: true, id, status };
      }

      const input = validatePassItemInput(data);
      const status = data.status ? (text(data.status) as PassStatus) : "available";
      need(PASS_STATUSES.includes(status), "Trạng thái tin chưa hợp lệ.");
      const searchText = caseFold(`${input.title} ${input.area} ${input.description}`);
      await tx.run(
        `UPDATE pass_items SET title=?,category=?,condition=?,price=?,original_price=?,area=?,
           pickup_note=?,description=?,search_text=?,status=?,updated=? WHERE id=?`,
        input.title, input.category, input.condition, input.price, input.original_price,
        input.area, input.pickup_note, input.description, searchText, status, now(), id,
      );
      return { ok: true, id, status };
    });
  });

  userRoute("delete", "/pass-items/:id", async (u, req) => {
    const id = param(req, "id");
    return c.write(async (tx) => {
      const existing = await tx.get<{ user_id: string }>(
        "SELECT user_id FROM pass_items WHERE id=?",
        id,
      );
      need(existing, "Không tìm thấy tin pass đồ.", 404);
      need(existing.user_id === u.id || Boolean(u.is_admin), "Bạn không có quyền xóa tin này.", 403);
      await tx.run("DELETE FROM pass_items WHERE id=?", id);
      return { ok: true };
    });
  });

  userRoute("post", "/pass-items/:id/inquire", async (u, req) => {
    const id = param(req, "id");
    const message = text(body(req).message).trim();
    need(message.length >= 4 && message.length <= 600, "Lời nhắn hỏi mua cần từ 4 đến 600 ký tự.");
    return c.write(async (tx) => {
      const item = await tx.get<{ id: string; user_id: string; status: string }>(
        `SELECT p.id,p.user_id,p.status FROM pass_items p JOIN users u ON u.id=p.user_id
         WHERE p.id=? AND u.banned=0`,
        id,
      );
      need(item, "Tin pass đồ không tồn tại.", 404);
      need(item.user_id !== u.id, "Không thể tự gửi lời nhắn cho tin của chính bạn.");
      need(item.status !== "sold", "Món đồ này đã được pass xong.", 409);
      need(!(await blocked(tx, u.id, item.user_id)), "Không thể liên hệ người đăng này.", 403);
      const countRecent = await tx.count(
        "SELECT COUNT(*) FROM pass_inquiries WHERE item_id=? AND sender_id=?",
        id,
        u.id,
      );
      need(countRecent < 5, "Bạn đã gửi tối đa 5 lời nhắn cho món đồ này.", 429);
      const inquiryId = uid();
      await tx.run(
        "INSERT INTO pass_inquiries(id,item_id,sender_id,message,created) VALUES(?,?,?,?,?)",
        inquiryId,
        id,
        u.id,
        message,
        now(),
      );
      return { ok: true, id: inquiryId };
    });
  });

  userRoute("post", "/pass-items/:id/report", async (u, req) => {
    const id = param(req, "id");
    const reason = text(body(req).reason).trim().slice(0, 400);
    need(reason.length >= 10, "Vui lòng nhập lý do báo cáo ít nhất 10 ký tự.");
    await c.write(async (tx) => {
      const item = await tx.get<{ user_id: string; title: string }>(
        "SELECT user_id,title FROM pass_items WHERE id=?",
        id,
      );
      need(item, "Tin pass đồ không tồn tại.", 404);
      need(item.user_id !== u.id, "Không thể tự báo cáo tin của mình.");
      await tx.run(
        "INSERT INTO reports VALUES(?,?,?,?,?,?)",
        uid(),
        u.id,
        item.user_id,
        `Tin pass đồ “${item.title}” (/?pass-do=${id}): ${reason}`.slice(0, 400),
        now(),
        "open",
      );
    });
    return { ok: true };
  });

  userRoute("put", "/listings/mine", async (u, req) => {
    const draft = validateListing(body(req));
    const risk = await evaluateListingRisk(c, u.id, scrubPII(draft.title).text, scrubPII(draft.description).text, draft.price);
    return c.write((tx) => publishListing(tx, u.id, draft, risk));
  });

  userRoute("delete", "/listings/mine", async (u) => {
    await c.run("UPDATE room_listings SET open=0 WHERE user_id=?", u.id);
    return { ok: true };
  });

  userRoute("post", "/listings/:id/invite", async (u, req) => {
    const id = param(req, "id");
    return c.write(async (tx) => {
      const listing = await tx.get<{ user_id: string; title: string }>(
        `SELECT l.user_id,l.title FROM room_listings l JOIN users u ON u.id=l.user_id
         WHERE l.id=? AND ${PUBLIC_LISTING}`, id, now() - LISTING_AGE,
      );
      need(listing, "Tin này đã đóng hoặc không còn hiển thị.", 404);
      return createInvite(tx, u, listing.user_id, listing.title);
    });
  });

  userRoute("post", "/listings/:id/report", async (u, req) => {
    const id = param(req, "id");
    const reason = text(body(req).reason).trim().slice(0, 400);
    need(reason.length >= 10, "Vui lòng nhập lý do báo cáo ít nhất 10 ký tự.");
    await c.write(async (tx) => {
      const listing = await tx.get<{ user_id: string; title: string }>(
        `SELECT l.user_id,l.title FROM room_listings l JOIN users u ON u.id=l.user_id
         WHERE l.id=? AND ${PUBLIC_LISTING}`, id, now() - LISTING_AGE,
      );
      need(listing, "Tin này đã đóng hoặc không còn hiển thị.", 404);
      need(listing.user_id !== u.id, "Không thể tự báo cáo tin của mình.");
      await tx.run(
        "INSERT INTO reports VALUES(?,?,?,?,?,?)",
        uid(), u.id, listing.user_id, `Tin ở ghép “${listing.title}” (/?tin=${id}): ${reason}`.slice(0, 400), now(), "open",
      );
    });
    return { ok: true };
  });

  userRoute("post", "/invites", async (u, req) =>
    c.write((tx) => createInvite(tx, u, text(body(req).to_id))),
  );

  async function checkInvite(tx: Queries, u: User, to: string, listingTitle?: string) {
    need(to && to !== u.id, "Không thể gửi lời mời cho chính mình.");
    const me = await getProfile(tx, u.id);
    const other = await getProfile(tx, to);
    need(me?.profile_complete && other?.profile_complete,
      listingTitle === undefined ? "Không tìm thấy hồ sơ phù hợp." : "Cần hoàn tất hồ sơ trước khi gửi lời mời.", 404);
    if (listingTitle === undefined) {
      need(
        other.active && other.confirmed > now() - FRESHNESS,
        "Hồ sơ đối phương đang tạm ẩn hoặc đã quá hạn.",
        409,
      );
      need(
        evaluate(me, other).eligible,
        "Hai hồ sơ chưa đạt điều kiện ghép.",
        409,
      );
    }
    need(
      !(await blocked(tx, u.id, to)),
      "Không thể liên hệ tài khoản này.", 403,
    );
    need(
      !(await tx.get("SELECT status FROM invites WHERE from_id=? AND to_id=?", u.id, to)),
      "Đã có lời mời đến người này.", 409,
    );
    const quota = await limits(tx, u);
    need(quota.remaining > 0, "Bạn đã dùng hết lượt mời của gói hiện tại.", 402);
    return { recipient: other.name, remaining: quota.remaining };
  }

  async function createInvite(tx: Queries, u: User, to: string, listingTitle?: string) {
    await checkInvite(tx, u, to, listingTitle);
    const id = uid();
    const timestamp = now();
    await tx.run("INSERT INTO invites VALUES(?,?,?,?,?,?)", id, u.id, to, "pending", timestamp, timestamp);
    if (listingTitle !== undefined)
      await tx.run("INSERT INTO room_listing_invites VALUES(?,?)", id, listingTitle);
    await track(tx, "invite_sent", u.id, id);
    return { ok: true, id };
  }

  userRoute("post", "/invites/:invite_id/respond", async (u, req) => {
    const data = body(req);
    const choice = text(data.status);
    const id = param(req, "invite_id");
    need(
      ["accepted", "declined", "cancelled"].includes(choice),
      "Trạng thái không hợp lệ.",
    );

    const rawReasons = data.reasons;
    let validatedReasons: string[] | null = null;
    if (rawReasons !== undefined && rawReasons !== null) {
      need(Array.isArray(rawReasons), "Lý do từ chối không hợp lệ.", 400);
      if (rawReasons.length > 0) {
        need(
          choice === "declined",
          "Chỉ có thể gửi lý do khi từ chối lời mời.",
          400,
        );
        need(
          rawReasons.length <= 4,
          "Chỉ được chọn tối đa 4 lý do.",
          400,
        );
        need(
          new Set(rawReasons).size === rawReasons.length,
          "Lý do không được trùng lặp.",
          400,
        );
        for (const r of rawReasons) {
          need(
            typeof r === "string" && Object.hasOwn(INVITE_DECLINE_REASONS, r),
            "Mã lý do không hợp lệ.",
            400,
          );
        }
        validatedReasons = rawReasons as string[];
      }
    }

    return await c.write(async (tx) => {
      await updateExpiry(tx);
      const invite = await tx.get<Invite>(
        "SELECT * FROM invites WHERE id=?",
        id,
      );
      need(invite, "Lời mời không tồn tại.", 404);
      if (choice === "cancelled")
        need(invite.from_id === u.id, "Không có quyền hủy lời mời.", 403);
      else
        need(
          invite.to_id === u.id,
          "Chỉ người nhận mới có quyền phản hồi.",
          403,
        );
      need(invite.status === "pending", "Lời mời này đã được xử lý.", 409);
      if (choice === "accepted") {
        need(
          await canContact(tx, invite),
          "Không thể liên hệ tài khoản này.",
          403,
        );
      }
      await tx.run(
        "UPDATE invites SET status=?,updated=? WHERE id=?",
        choice,
        now(),
        id,
      );
      if (choice === "accepted") {
        await track(tx, "invite_accepted", u.id, id);
      } else if (choice === "declined") {
        if (validatedReasons && validatedReasons.length > 0) {
          await tx.run(
            "INSERT INTO invite_feedback VALUES(?,?,?,?)",
            id,
            u.id,
            JSON.stringify(validatedReasons),
            now(),
          );
        }
        await track(tx, "invite_declined", u.id, id);
      }
      return { ok: true };
    });
  });

  userRoute("get", "/invites/:invite_id/messages", async (u, req) => {
    const invite = await acceptedInvite(c, u.id, param(req, "invite_id"));
    const otherId = invite.from_id === u.id ? invite.to_id : invite.from_id;
    const [rawMessages, contact, meetings, myLifestyle, otherLifestyle] = await Promise.all([
      c.all<{
        id: string;
        sender_id: string;
        body: string;
        created: number;
        risk_level?: string;
        risk_reasons?: string;
      }>(
        `SELECT m.id, m.sender_id, m.body, m.created, rf.level AS risk_level, rf.reasons AS risk_reasons
         FROM (
           SELECT id,sender_id,body,created,rowid FROM messages WHERE invite_id=? ORDER BY rowid DESC LIMIT 500
         ) m
         LEFT JOIN risk_flags rf ON rf.kind='message' AND rf.ref_id=m.id
         ORDER BY m.rowid`,
        invite.id,
      ),
      canContact(c, invite),
      c.all(
        `SELECT id,proposer_id,starts_at,location,note,
        CASE WHEN status='pending' AND starts_at<=? THEN 'expired' ELSE status END AS status
        FROM meetings WHERE invite_id=?
        ORDER BY (starts_at>? AND status IN ('pending','confirmed')) DESC,created DESC,rowid DESC LIMIT 10`,
        now(),
        invite.id,
        now(),
      ),
      readLifestyle(c, u.id),
      readLifestyle(c, otherId),
    ]);
    const messages = rawMessages.map((m) => {
      let risk: { level: "low" | "medium" | "high"; reasons: string[] } | undefined;
      // Chỉ người nhận thấy cảnh báo; người gửi không được biết tin của mình bị gắn cờ.
      if (
        m.sender_id !== u.id &&
        m.risk_level &&
        (m.risk_level === "medium" || m.risk_level === "high")
      ) {
        try {
          risk = {
            level: m.risk_level as "medium" | "high",
            reasons: JSON.parse(m.risk_reasons || "[]"),
          };
        } catch {
          risk = {
            level: m.risk_level as "medium" | "high",
            reasons: [m.risk_reasons || ""],
          };
        }
      }
      return {
        id: m.id,
        sender_id: m.sender_id,
        body: m.body,
        created: m.created,
        ...(risk ? { risk } : {}),
      };
    });
    return {
      messages,
      can_message: contact,
      meetings,
      lifestyle: compareLifestyle(myLifestyle, otherLifestyle),
    };
  });

  userRoute("put", "/invites/:invite_id/read", async (u, req) => {
    const invite = await acceptedInvite(c, u.id, param(req, "invite_id"));
    const messageId = text(body(req).message_id);
    const result = await c.run(
      `INSERT INTO message_reads(invite_id,user_id,message_id)
       SELECT invite_id,?,id FROM messages WHERE invite_id=? AND id=?
       ON CONFLICT(invite_id,user_id) DO UPDATE SET message_id=excluded.message_id
       WHERE (SELECT rowid FROM messages WHERE id=excluded.message_id)>
             (SELECT rowid FROM messages WHERE id=message_reads.message_id)`,
      u.id,
      invite.id,
      messageId,
    );
    if (!result.changes) {
      need(
        await c.get(
          "SELECT 1 FROM messages WHERE invite_id=? AND id=?",
          invite.id,
          messageId,
        ),
        "Không tìm thấy tin nhắn.",
        404,
      );
    }
    return { ok: true };
  });

  userRoute("post", "/invites/:invite_id/meetings", async (u, req) => {
    const data = body(req);
    const starts = integer(data.starts_at, 0);
    const location = text(data.location).trim();
    const note = text(data.note).trim();
    const timestamp = now();
    need(
      starts > timestamp && starts <= timestamp + 90 * DAY,
      "Chọn giờ hẹn trong 90 ngày tới.",
    );
    need(
      location.length >= 3 && location.length <= 160 && note.length <= 500,
      "Địa điểm hoặc ghi chú không hợp lệ.",
    );
    return c.write(async (tx) => {
      const invite = await acceptedInvite(tx, u.id, param(req, "invite_id"));
      need(
        await canContact(tx, invite),
        "Không thể liên hệ tài khoản này.",
        403,
      );
      need(starts > now(), "Lịch hẹn đã qua.", 409);
      need(
        !(await tx.get(
          `SELECT 1 FROM meetings WHERE invite_id=? AND starts_at>?
        AND status IN ('pending','confirmed')`,
          invite.id,
          now(),
        )),
        "Cuộc kết nối đã có lịch hẹn. Hãy xử lý lịch đó trước.",
        409,
      );
      const id = uid();
      await tx.run(
        "INSERT INTO meetings VALUES(?,?,?,?,?,?,'pending',?)",
        id,
        invite.id,
        u.id,
        starts,
        location,
        note,
        timestamp,
      );
      await tx.run(
        "UPDATE invites SET updated=? WHERE id=?",
        timestamp,
        invite.id,
      );
      return { ok: true, id };
    });
  });

  userRoute(
    "post",
    "/invites/:invite_id/meetings/:meeting_id",
    async (u, req) => {
      const choice = body(req).status;
      need(
        choice === "confirmed" ||
          choice === "declined" ||
          choice === "cancelled",
        "Lựa chọn không hợp lệ.",
      );
      return c.write(async (tx) => {
        const invite = await acceptedInvite(tx, u.id, param(req, "invite_id"));
        const id = param(req, "meeting_id");
        const meeting = await tx.get<{
          proposer_id: string;
          starts_at: number;
          status: string;
        }>(
          "SELECT proposer_id,starts_at,status FROM meetings WHERE id=? AND invite_id=?",
          id,
          invite.id,
        );
        need(meeting, "Không tìm thấy lịch hẹn.", 404);
        need(meeting.starts_at > now(), "Lịch hẹn đã qua.", 409);
        if (choice !== "cancelled") {
          need(
            await canContact(tx, invite),
            "Không thể liên hệ tài khoản này.",
            403,
          );
          need(
            meeting.proposer_id !== u.id,
            "Chỉ người nhận mới có thể phản hồi.",
            403,
          );
        }
        need(
          meeting.status === "pending" ||
            (meeting.status === "confirmed" && choice === "cancelled"),
          "Lịch hẹn đã được xử lý.",
          409,
        );
        await tx.run("UPDATE meetings SET status=? WHERE id=?", choice, id);
        await tx.run(
          "UPDATE invites SET updated=? WHERE id=?",
          now(),
          invite.id,
        );
        if (choice === "confirmed") {
          await track(tx, "meeting_confirmed", u.id, id);
        }
        return { ok: true };
      });
    },
  );

  function validateMessageBody(body: string) {
    const message = body.trim();
    need(
      message.length >= 1 && message.length <= 1500,
      "Nội dung cần từ 1 đến 1.500 ký tự.",
    );
    return message;
  }

  async function sendChatMessage(tx: Queries, u: User, inviteId: string, message: string, id = uid()) {
    const invite = await acceptedInvite(tx, u.id, inviteId);
    need(await canContact(tx, invite), "Không thể liên hệ tài khoản này.", 403);
    const last = await tx.get<{ created: number }>(
      "SELECT created FROM messages WHERE sender_id=? ORDER BY created DESC LIMIT 1",
      u.id,
    );
    const timestamp = now();
    need(
      !last || timestamp - last.created >= 1,
      "Vui lòng gửi tin nhắn chậm hơn.",
      429,
    );
    const isFirst = !(await tx.get(
      "SELECT 1 FROM messages WHERE invite_id=? AND sender_id=? LIMIT 1",
      invite.id,
      u.id,
    ));
    await tx.run(
      "INSERT INTO messages VALUES(?,?,?,?,?)",
      id,
      invite.id,
      u.id,
      message,
      timestamp,
    );
    const risk = riskRules(message);
    if (risk.level === "medium" || risk.level === "high") {
      await tx.run(
        "INSERT INTO risk_flags(id,kind,ref_id,level,reasons,source,reviewed,created) VALUES(?,?,?,?,?,?,0,?)",
        uid(),
        "message",
        id,
        risk.level,
        JSON.stringify(risk.reasons),
        "rules",
        timestamp,
      );
    }
    await tx.run("UPDATE invites SET updated=? WHERE id=?", timestamp, invite.id);
    if (isFirst) await track(tx, "chat_first_message", u.id, invite.id);
    return { ok: true, id };
  }

  userRoute("post", "/invites/:invite_id/messages", async (u, req) => {
    const message = validateMessageBody(text(body(req).body));
    return c.write((tx) => sendChatMessage(tx, u, param(req, "invite_id"), message));
  });

  userRoute("get", "/invites/:invite_id/simulation", async (u, req) => {
    const invite = await acceptedInvite(c, u.id, param(req, "invite_id"));
    const count = await c.count(
      "SELECT COUNT(*) FROM simulations WHERE invite_id=?",
      invite.id,
    );
    const otherId = invite.from_id === u.id ? invite.to_id : invite.from_id;
    const otherUser = await c.get<{ name: string }>(
      "SELECT name FROM users WHERE id=?",
      otherId,
    );
    const otherName = otherUser?.name ?? "Bạn cùng phòng";

    const sim = await c.get<SimulationRow>(
      "SELECT * FROM simulations WHERE invite_id=? ORDER BY created DESC LIMIT 1",
      invite.id,
    );
    if (!sim) {
      return {
        simulation: null,
        count: 0,
        can_start: true,
        can_redo: false,
        my_answer: null,
        other_answered: false,
        other_name: otherName,
        other_answer: null,
      };
    }

    const items: SimulationItem[] = JSON.parse(sim.items);
    const result: SimulationMediationResult | null = sim.result
      ? JSON.parse(sim.result)
      : null;

    const answers = await c.all<{ user_id: string; answers: string }>(
      "SELECT user_id, answers FROM simulation_answers WHERE simulation_id=?",
      sim.id,
    );
    const myRow = answers.find((r) => r.user_id === u.id);
    const otherRow = answers.find((r) => r.user_id === otherId);

    const myAnswer: SimulationAnswerItem[] | null = myRow
      ? JSON.parse(myRow.answers)
      : null;
    const otherAnswered = Boolean(otherRow);
    const otherAnswer: SimulationAnswerItem[] | null =
      sim.status === "completed" && otherRow
        ? JSON.parse(otherRow.answers)
        : null;

    const viewerIsFrom = invite.from_id === u.id;
    const personalizedSim = personalizeSimulation(
      {
        id: sim.id,
        invite_id: sim.invite_id,
        status: sim.status as "open" | "mediating" | "completed",
        items,
        result,
        source: sim.source as any,
        created: sim.created,
      },
      viewerIsFrom,
      otherName,
    );

    return {
      simulation: personalizedSim,
      count,
      can_start: false,
      can_redo: sim.status === "completed" && count < 3,
      my_answer: myAnswer,
      other_answered: otherAnswered,
      other_name: otherName,
      other_answer: otherAnswer,
    };
  });

  userRoute("post", "/invites/:invite_id/simulation", async (u, req) => {
    const invite = await acceptedInvite(c, u.id, param(req, "invite_id"));
    const otherId = invite.from_id === u.id ? invite.to_id : invite.from_id;
    const otherUser = await c.get<{ name: string }>(
      "SELECT name FROM users WHERE id=?",
      otherId,
    );
    const otherName = otherUser?.name ?? "Bạn cùng phòng";

    const count = await c.count(
      "SELECT COUNT(*) FROM simulations WHERE invite_id=?",
      invite.id,
    );
    need(
      count < 3,
      "Đã đạt giới hạn tối đa 3 lần mô phỏng cho kết nối này.",
      400,
    );

    const openSim = await c.get<{ id: string }>(
      "SELECT id FROM simulations WHERE invite_id=? AND (status='open' OR status='mediating')",
      invite.id,
    );
    need(!openSim, "Đã có mô phỏng đang mở cho kết nối này.", 409);

    const [profileA, profileB, lA, lB] = await Promise.all([
      getProfile(c, invite.from_id),
      getProfile(c, invite.to_id),
      readLifestyle(c, invite.from_id),
      readLifestyle(c, invite.to_id),
    ]);

    const topics = selectSimulationTopics(profileA, profileB, lA, lB);
    const { items, source } = await generateScenarios(c, u.id, topics);
    const simId = uid();
    const timestamp = now();

    await c.write(async (tx) => {
      const countCheck = await tx.count(
        "SELECT COUNT(*) FROM simulations WHERE invite_id=?",
        invite.id,
      );
      need(
        countCheck < 3,
        "Đã đạt giới hạn tối đa 3 lần mô phỏng cho kết nối này.",
        400,
      );
      const openCheck = await tx.get<{ id: string }>(
        "SELECT id FROM simulations WHERE invite_id=? AND (status='open' OR status='mediating')",
        invite.id,
      );
      need(!openCheck, "Đã có mô phỏng đang mở cho kết nối này.", 409);

      await tx.run(
        "INSERT INTO simulations(id, invite_id, status, items, result, source, created) VALUES(?,?,?,?,?,?,?)",
        simId,
        invite.id,
        "open",
        JSON.stringify(items),
        null,
        null,
        timestamp,
      );

      if (source === "model") {
        await track(tx, "ai_used:sim-scenarios", u.id, simId);
      }
    });

    const viewerIsFrom = invite.from_id === u.id;
    const personalizedSim = personalizeSimulation(
      {
        id: simId,
        invite_id: invite.id,
        status: "open",
        items,
        result: null,
        source: null,
        created: timestamp,
      },
      viewerIsFrom,
      otherName,
    );

    return {
      simulation: personalizedSim,
      count: count + 1,
      can_start: false,
      can_redo: false,
      my_answer: null,
      other_answered: false,
      other_name: otherName,
      other_answer: null,
    };
  });

  userRoute("post", "/invites/:invite_id/simulation/answer", async (u, req) => {
    const invite = await acceptedInvite(c, u.id, param(req, "invite_id"));
    const otherId = invite.from_id === u.id ? invite.to_id : invite.from_id;
    const otherUser = await c.get<{ name: string }>(
      "SELECT name FROM users WHERE id=?",
      otherId,
    );
    const otherName = otherUser?.name ?? "Bạn cùng phòng";

    const data = body(req);
    const answersRaw = data.answers;
    need(Array.isArray(answersRaw), "Dữ liệu câu trả lời không hợp lệ.");

    const sim = await c.get<SimulationRow>(
      "SELECT * FROM simulations WHERE invite_id=? AND (status='open' OR status='mediating')",
      invite.id,
    );
    need(sim, "Không có mô phỏng nào đang mở.", 404);

    const items: SimulationItem[] = JSON.parse(sim.items);
    need(
      answersRaw.length === items.length,
      `Cần trả lời đủ ${items.length} tình huống.`,
      400,
    );

    const cleanedAnswers: SimulationAnswerItem[] = answersRaw.map(
      (a: any, idx: number) => {
        need(
          a && typeof a === "object",
          "Dữ liệu từng câu trả lời không hợp lệ.",
          400,
        );
        const optIdx = integer(a.option_idx, -1);
        need(
          optIdx >= 0 && optIdx < items[idx].options.length,
          `Phương án cho tình huống ${idx + 1} không hợp lệ.`,
          400,
        );
        const note = text(a.note ?? "").trim().slice(0, 200);
        return { option_idx: optIdx, note: note || undefined };
      },
    );

    const peerIsDemo = await isDemoUser(c, otherId);
    const timestamp = now();
    const saveResult = await c.write(async (tx) => {
      await tx.run(
        `INSERT INTO simulation_answers(simulation_id, user_id, answers, created)
         VALUES(?,?,?,?)
         ON CONFLICT(simulation_id, user_id) DO UPDATE SET answers=excluded.answers, created=excluded.created`,
        sim.id,
        u.id,
        JSON.stringify(cleanedAnswers),
        timestamp,
      );

      let otherRow = await tx.get<{ answers: string }>(
        "SELECT answers FROM simulation_answers WHERE simulation_id=? AND user_id=?",
        sim.id,
        otherId,
      );

      if (!otherRow && peerIsDemo) {
        const autoAnswers = buildDemoSimulationAnswers(items, cleanedAnswers);
        const serializedAuto = JSON.stringify(autoAnswers);
        await tx.run(
          `INSERT INTO simulation_answers(simulation_id, user_id, answers, created)
           VALUES(?,?,?,?)
           ON CONFLICT(simulation_id, user_id) DO NOTHING`,
          sim.id,
          otherId,
          serializedAuto,
          timestamp,
        );
        otherRow = { answers: serializedAuto };
      }

      const count = await tx.count(
        "SELECT COUNT(*) FROM simulations WHERE invite_id=?",
        invite.id,
      );

      let shouldMediate = false;
      if (otherRow) {
        const cur = await tx.get<{ status: string }>(
          "SELECT status FROM simulations WHERE id=?",
          sim.id,
        );
        if (cur?.status === "open") {
          await tx.run(
            "UPDATE simulations SET status='mediating' WHERE id=?",
            sim.id,
          );
          shouldMediate = true;
        }
      }

      return { otherRow, count, shouldMediate };
    });

    const viewerIsFrom = invite.from_id === u.id;

    if (saveResult.otherRow) {
      if (saveResult.shouldMediate) {
        const otherAnswers: SimulationAnswerItem[] = JSON.parse(
          saveResult.otherRow.answers,
        );
        const ansFrom =
          invite.from_id === u.id ? cleanedAnswers : otherAnswers;
        const ansTo =
          invite.to_id === u.id ? cleanedAnswers : otherAnswers;

        const mediation = await runMediation(
          c,
          u.id,
          items,
          ansFrom,
          ansTo,
        );

        await c.write(async (tx) => {
          await tx.run(
            "UPDATE simulations SET status='completed', result=?, source=? WHERE id=?",
            JSON.stringify(mediation.data),
            mediation.source,
            sim.id,
          );

          if (mediation.source === "model") {
            await track(tx, "ai_used:sim-mediate", u.id, sim.id);
          }
        });

        const personalizedSim = personalizeSimulation(
          {
            id: sim.id,
            invite_id: sim.invite_id,
            status: "completed",
            items,
            result: mediation.data,
            source: mediation.source,
            created: sim.created,
          },
          viewerIsFrom,
          otherName,
        );

        return {
          simulation: personalizedSim,
          count: saveResult.count,
          can_start: false,
          can_redo: saveResult.count < 3,
          my_answer: cleanedAnswers,
          other_answered: true,
          other_name: otherName,
          other_answer: otherAnswers,
        };
      }

      // If already mediating or completed by the other user
      const latestSim = await c.get<SimulationRow>(
        "SELECT * FROM simulations WHERE id=?",
        sim.id,
      );
      if (latestSim && latestSim.status === "completed" && latestSim.result) {
        const otherAnswers: SimulationAnswerItem[] = JSON.parse(
          saveResult.otherRow.answers,
        );
        const personalizedSim = personalizeSimulation(
          {
            id: latestSim.id,
            invite_id: latestSim.invite_id,
            status: "completed",
            items,
            result: JSON.parse(latestSim.result),
            source: latestSim.source as any,
            created: latestSim.created,
          },
          viewerIsFrom,
          otherName,
        );
        return {
          simulation: personalizedSim,
          count: saveResult.count,
          can_start: false,
          can_redo: saveResult.count < 3,
          my_answer: cleanedAnswers,
          other_answered: true,
          other_name: otherName,
          other_answer: otherAnswers,
        };
      }

      // Currently mediating
      return {
        simulation: {
          id: sim.id,
          invite_id: sim.invite_id,
          status: "mediating",
          items,
          result: null,
          source: null,
          created: sim.created,
        },
        count: saveResult.count,
        can_start: false,
        can_redo: false,
        my_answer: cleanedAnswers,
        other_answered: true,
        other_name: otherName,
        other_answer: null,
      };
    }

    const personalizedSim = personalizeSimulation(
      {
        id: sim.id,
        invite_id: sim.invite_id,
        status: "open",
        items,
        result: null,
        source: null,
        created: sim.created,
      },
      viewerIsFrom,
      otherName,
    );

    return {
      simulation: personalizedSim,
      count: saveResult.count,
      can_start: false,
      can_redo: false,
      my_answer: cleanedAnswers,
      other_answered: false,
      other_name: otherName,
      other_answer: null,
    };
  });

  userRoute("get", "/invites/:invite_id/agreement", async (u, req) => {
    const invite = await acceptedInvite(c, u.id, param(req, "invite_id"));
    const otherId = invite.from_id === u.id ? invite.to_id : invite.from_id;
    const otherUser = await c.get<{ name: string }>(
      "SELECT name FROM users WHERE id=?",
      otherId,
    );
    const otherName = otherUser?.name ?? "Bạn cùng phòng";

    const doc = await c.get<AgreementDocRow>(
      "SELECT * FROM agreement_docs WHERE invite_id=? ORDER BY updated DESC LIMIT 1",
      invite.id,
    );
    if (!doc) {
      return {
        doc: null,
        clauses: [],
        version: 0,
        my_signature: false,
        my_signed_at: null,
        other_signature: false,
        other_signed_at: null,
        other_name: otherName,
        is_effective: false,
        can_generate: true,
      };
    }

    const signatures = await c.all<AgreementSignatureRow>(
      "SELECT * FROM agreement_signatures WHERE doc_id=? AND version=?",
      doc.id,
      doc.version,
    );
    const mySig = signatures.find((s) => s.user_id === u.id);
    const otherSig = signatures.find((s) => s.user_id === otherId);

    const rawClauses: AgreementClause[] = JSON.parse(doc.clauses);
    const viewerIsFrom = invite.from_id === u.id;
    const clauses = personalizeClauses(rawClauses, viewerIsFrom, otherName);

    return {
      doc: {
        id: doc.id,
        invite_id: doc.invite_id,
        clauses,
        version: doc.version,
        source: doc.source,
        created: doc.created,
        updated: doc.updated,
      },
      clauses,
      version: doc.version,
      my_signature: Boolean(mySig),
      my_signed_at: mySig?.signed_at ?? null,
      other_signature: Boolean(otherSig),
      other_signed_at: otherSig?.signed_at ?? null,
      other_name: otherName,
      is_effective: Boolean(mySig && otherSig),
      can_generate: false,
    };
  });

  userRoute("post", "/invites/:invite_id/agreement/generate", async (u, req) => {
    const invite = await acceptedInvite(c, u.id, param(req, "invite_id"));
    const otherId = invite.from_id === u.id ? invite.to_id : invite.from_id;
    const otherUser = await c.get<{ name: string }>(
      "SELECT name FROM users WHERE id=?",
      otherId,
    );
    const otherName = otherUser?.name ?? "Bạn cùng phòng";

    const latestSim = await c.get<SimulationRow>(
      "SELECT * FROM simulations WHERE invite_id=? AND status='completed' ORDER BY created DESC LIMIT 1",
      invite.id,
    );
    const simResult: SimulationMediationResult | null = latestSim?.result
      ? JSON.parse(latestSim.result)
      : null;

    const [profileA, profileB] = await Promise.all([
      getProfile(c, invite.from_id),
      getProfile(c, invite.to_id),
    ]);
    let diffsText = "";
    if (profileA && profileB) {
      const ha = profileA.habits;
      const hb = profileB.habits;
      const traits: Array<keyof Ratings> = ["sleep", "clean", "guests", "pets"];
      const diffList = traits
        .filter((t) => Math.abs((ha[t] ?? 3) - (hb[t] ?? 3)) >= 2)
        .map((t) => `${traitLabels[t] || t}: lệch mức ${ha[t]} vs ${hb[t]}`);
      diffsText = diffList.join(", ");
    }

    const { clauses, source } = await generateAgreementDoc(
      c,
      u.id,
      simResult,
      diffsText,
    );

    const existingDoc = await c.get<AgreementDocRow>(
      "SELECT * FROM agreement_docs WHERE invite_id=? ORDER BY updated DESC LIMIT 1",
      invite.id,
    );

    const timestamp = now();
    const docId = existingDoc?.id ?? uid();
    const newVersion = existingDoc ? existingDoc.version + 1 : 1;

    await c.write(async (tx) => {
      if (existingDoc) {
        await tx.run(
          "UPDATE agreement_docs SET clauses=?, version=?, source=?, updated=? WHERE id=?",
          JSON.stringify(clauses),
          newVersion,
          source,
          timestamp,
          existingDoc.id,
        );
        await tx.run(
          "DELETE FROM agreement_signatures WHERE doc_id=?",
          existingDoc.id,
        );
      } else {
        await tx.run(
          "INSERT INTO agreement_docs(id, invite_id, clauses, version, source, created, updated) VALUES(?,?,?,?,?,?,?)",
          docId,
          invite.id,
          JSON.stringify(clauses),
          newVersion,
          source,
          timestamp,
          timestamp,
        );
      }

      if (source === "model") {
        await track(tx, "ai_used:agreement-draft", u.id, docId);
      }
    });

    const viewerIsFrom = invite.from_id === u.id;
    const personalized = personalizeClauses(clauses, viewerIsFrom, otherName);

    return {
      doc: {
        id: docId,
        invite_id: invite.id,
        clauses: personalized,
        version: newVersion,
        source,
        created: existingDoc?.created ?? timestamp,
        updated: timestamp,
      },
      clauses: personalized,
      version: newVersion,
      my_signature: false,
      my_signed_at: null,
      other_signature: false,
      other_signed_at: null,
      other_name: otherName,
      is_effective: false,
      can_generate: false,
    };
  });

  userRoute("put", "/invites/:invite_id/agreement", async (u, req) => {
    const invite = await acceptedInvite(c, u.id, param(req, "invite_id"));
    const otherId = invite.from_id === u.id ? invite.to_id : invite.from_id;
    const otherUser = await c.get<{ name: string }>(
      "SELECT name FROM users WHERE id=?",
      otherId,
    );
    const otherName = otherUser?.name ?? "Bạn cùng phòng";

    const data = body(req);
    need(Array.isArray(data.clauses), "Dữ liệu điều khoản không hợp lệ.");
    need(
      data.clauses.length >= 1 && data.clauses.length <= 20,
      "Số lượng điều khoản từ 1 đến 20.",
    );

    const cleanedClauses: AgreementClause[] = data.clauses.map(
      (item: any, idx: number) => {
        need(item && typeof item === "object", `Điều khoản số ${idx + 1} không hợp lệ.`);
        const topic = text(item.topic).trim().slice(0, 50);
        const clause = text(item.clause).trim().slice(0, 160);
        const detail = text(item.detail).trim().slice(0, 200);
        need(topic, `Vui lòng nhập chủ đề cho điều khoản số ${idx + 1}.`);
        need(clause, `Vui lòng nhập tiêu đề cho điều khoản số ${idx + 1}.`);
        need(detail, `Vui lòng nhập chi tiết cho điều khoản số ${idx + 1}.`);
        return {
          topic,
          clause,
          detail,
          source:
            item.source === "model" || item.source === "preset"
              ? item.source
              : "user",
        };
      },
    );

    const doc = await c.get<AgreementDocRow>(
      "SELECT * FROM agreement_docs WHERE invite_id=? ORDER BY updated DESC LIMIT 1",
      invite.id,
    );
    need(doc, "Chưa có bản thỏa thuận nào để chỉnh sửa.", 404);

    const newVersion = doc.version + 1;
    const timestamp = now();

    await c.write(async (tx) => {
      await tx.run(
        "UPDATE agreement_docs SET clauses=?, version=?, source='user', updated=? WHERE id=?",
        JSON.stringify(cleanedClauses),
        newVersion,
        timestamp,
        doc.id,
      );
      // Clear signatures when agreement is edited
      await tx.run(
        "DELETE FROM agreement_signatures WHERE doc_id=?",
        doc.id,
      );
    });

    const viewerIsFrom = invite.from_id === u.id;
    const personalized = personalizeClauses(cleanedClauses, viewerIsFrom, otherName);

    return {
      doc: {
        id: doc.id,
        invite_id: doc.invite_id,
        clauses: personalized,
        version: newVersion,
        source: "user",
        created: doc.created,
        updated: timestamp,
      },
      clauses: personalized,
      version: newVersion,
      my_signature: false,
      my_signed_at: null,
      other_signature: false,
      other_signed_at: null,
      other_name: otherName,
      is_effective: false,
      can_generate: false,
    };
  });

  userRoute("post", "/invites/:invite_id/agreement/sign", async (u, req) => {
    const invite = await acceptedInvite(c, u.id, param(req, "invite_id"));
    const otherId = invite.from_id === u.id ? invite.to_id : invite.from_id;
    const otherUser = await c.get<{ name: string }>(
      "SELECT name FROM users WHERE id=?",
      otherId,
    );
    const otherName = otherUser?.name ?? "Bạn cùng phòng";

    const data = body(req);
    const version = integer(data.version, -1);
    need(version > 0, "Phiên bản ký không hợp lệ.", 400);

    const doc = await c.get<AgreementDocRow>(
      "SELECT * FROM agreement_docs WHERE invite_id=? ORDER BY updated DESC LIMIT 1",
      invite.id,
    );
    need(doc, "Chưa có bản thỏa thuận nào để ký.", 404);
    need(
      doc.version === version,
      "Phiên bản thỏa thuận đã thay đổi. Vui lòng tải lại trước khi ký.",
      409,
    );

    const timestamp = now();
    await c.write(async (tx) => {
      const currentDoc = await tx.get<{ version: number }>(
        "SELECT version FROM agreement_docs WHERE id=?",
        doc.id,
      );
      need(
        currentDoc?.version === version,
        "Phiên bản thỏa thuận đã thay đổi. Vui lòng tải lại trước khi ký.",
        409,
      );

      await tx.run(
        `INSERT INTO agreement_signatures(doc_id, user_id, version, signed_at)
         VALUES(?,?,?,?)
         ON CONFLICT(doc_id, user_id) DO UPDATE SET version=excluded.version, signed_at=excluded.signed_at`,
        doc.id,
        u.id,
        version,
        timestamp,
      );
    });

    const signatures = await c.all<AgreementSignatureRow>(
      "SELECT * FROM agreement_signatures WHERE doc_id=? AND version=?",
      doc.id,
      doc.version,
    );
    const mySig = signatures.find((s) => s.user_id === u.id);
    const otherSig = signatures.find((s) => s.user_id === otherId);

    const rawClauses: AgreementClause[] = JSON.parse(doc.clauses);
    const viewerIsFrom = invite.from_id === u.id;
    const clauses = personalizeClauses(rawClauses, viewerIsFrom, otherName);

    return {
      doc: {
        id: doc.id,
        invite_id: doc.invite_id,
        clauses,
        version: doc.version,
        source: doc.source,
        created: doc.created,
        updated: doc.updated,
      },
      clauses,
      version: doc.version,
      my_signature: Boolean(mySig),
      my_signed_at: mySig?.signed_at ?? null,
      other_signature: Boolean(otherSig),
      other_signed_at: otherSig?.signed_at ?? null,
      other_name: otherName,
      is_effective: Boolean(mySig && otherSig),
      can_generate: false,
    };
  });

  async function houseFor(c: Queries, id: string, userId: string) {
    const house = await c.get<Household>(
      `SELECT h.*,i.from_id,i.to_id,u1.name AS from_name,u2.name AS to_name FROM households h
       JOIN invites i ON i.id=h.invite_id JOIN users u1 ON u1.id=i.from_id JOIN users u2 ON u2.id=i.to_id
       WHERE h.id=? AND (i.from_id=? OR i.to_id=?)`,
      id,
      userId,
      userId,
    );
    need(house, "Không tìm thấy Góc sống chung.", 404);
    return house;
  }

  userRoute(
    "post",
    "/households",
    async (u, req) =>
      await c.write(async (tx) => {
        const invite = await acceptedInvite(
          tx,
          u.id,
          text(body(req).invite_id),
        );
        const existing = await tx.get<{ id: string }>(
          "SELECT id FROM households WHERE invite_id=?",
          invite.id,
        );
        if (existing) return { ok: true, id: existing.id };
        need(
          !(await blocked(tx, invite.from_id, invite.to_id)),
          "Không thể liên hệ tài khoản này.",
          403,
        );
        const other = invite.from_id === u.id ? invite.to_id : invite.from_id;
        const peer = await tx.get<{ name: string }>(
          "SELECT name FROM users WHERE id=?",
          other,
        );
        need(peer, "Không tìm thấy hồ sơ.", 404);
        const id = uid();
        await tx.run(
          "INSERT INTO households(id,invite_id,name,created) VALUES(?,?,?,?)",
          id,
          invite.id,
          "Nhà của bạn và " + peer.name,
          now(),
        );
        await tx.run(
          "UPDATE profiles SET active=0 WHERE user_id IN (?,?)",
          invite.from_id,
          invite.to_id,
        );
        await track(tx, "household_created", u.id, id);
        return { ok: true, id };
      }),
  );

  userRoute("get", "/households", async (u) => ({
    houses: await c.all(
      `SELECT h.*,i.from_id,i.to_id,u1.name AS from_name,u2.name AS to_name FROM households h
       JOIN invites i ON i.id=h.invite_id JOIN users u1 ON u1.id=i.from_id JOIN users u2 ON u2.id=i.to_id
       WHERE (i.from_id=? OR i.to_id=?) AND h.archived=0 ORDER BY h.created DESC`,
      u.id,
      u.id,
    ),
  }));

  async function listHouseholdCheckins(houseId: string, userId: string, otherId: string) {
    const rows = await c.all<{
      id: string;
      kind: CheckinKind;
      status: "open" | "resolved";
      trigger_note: string;
      summary: string | null;
      proposals: string | null;
      created: number;
      updated: number;
    }>(
      "SELECT id,kind,status,trigger_note,summary,proposals,created,updated FROM household_checkins WHERE household_id=? ORDER BY created DESC LIMIT 12",
      houseId,
    );
    return Promise.all(
      rows.map(async (row) => {
        const ansRows = await c.all<{ user_id: string; mood: number; issues: string; note: string }>(
          "SELECT user_id,mood,issues,note FROM household_checkin_answers WHERE checkin_id=?",
          row.id,
        );
        const mine = ansRows.find((a) => a.user_id === userId);
        const other = ansRows.find((a) => a.user_id === otherId);
        let proposals: Array<{ topic: string; clause: string; detail: string }> = [];
        if (row.proposals) {
          try {
            const parsed = JSON.parse(row.proposals);
            if (Array.isArray(parsed)) proposals = parsed;
          } catch {}
        }
        return {
          id: row.id,
          kind: row.kind,
          status: row.status,
          trigger_note: row.trigger_note,
          my_answer: mine
            ? {
                mood: mine.mood,
                issues: (() => {
                  try {
                    const p = JSON.parse(mine.issues);
                    return Array.isArray(p) ? p : [];
                  } catch {
                    return [];
                  }
                })(),
                note: mine.note,
              }
            : null,
          other_answered: Boolean(other),
          summary: row.status === "resolved" ? row.summary : null,
          proposals: row.status === "resolved" ? proposals : [],
          created: row.created,
          updated: row.updated,
        };
      }),
    );
  }

  userRoute("post", "/households/direct-invite", async (u, req) => {
    const roomName = text(body(req).room_name).trim().slice(0, 80);
    const code = randomBytes(6).toString("hex").toUpperCase();
    const ts = now();
    const expires = ts + 7 * DAY;
    await c.write(async (tx) => {
      await tx.run("DELETE FROM household_join_codes WHERE expires<=?", ts);
      await tx.run(
        "INSERT INTO household_join_codes(code,creator_id,room_name,created,expires) VALUES(?,?,?,?,?)",
        code,
        u.id,
        roomName,
        ts,
        expires,
      );
    });
    return { code, url: `/?join-house=${code}`, expires };
  });

  userRoute("post", "/households/join/:code", async (u, req) => {
    const code = param(req, "code").trim().toUpperCase();
    return c.write(async (tx) => {
      const row = await tx.get<{
        code: string;
        creator_id: string;
        room_name: string;
        expires: number;
        used_by: string | null;
        household_id: string | null;
      }>("SELECT * FROM household_join_codes WHERE code=?", code);
      need(row, "Liên kết mời phòng không tồn tại.", 404);
      need(row.expires > now(), "Liên kết mời phòng đã hết hạn.", 410);
      need(row.creator_id !== u.id, "Bạn không thể tự tham gia liên kết của chính mình.");
      if (row.used_by === u.id && row.household_id) {
        return { ok: true, id: row.household_id };
      }
      need(!row.used_by, "Liên kết mời phòng này đã được sử dụng.", 409);
      need(!(await blocked(tx, u.id, row.creator_id)), "Không thể kết nối tài khoản này.", 403);
      const creator = await tx.get<{ name: string }>("SELECT name FROM users WHERE id=?", row.creator_id);
      need(creator, "Không tìm thấy người mời.", 404);

      const ts = now();
      // Reuse any invite between the two users or insert a fresh accepted invite
      const existingInvite = await tx.get<{ id: string }>(
        "SELECT id FROM invites WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?) ORDER BY created DESC LIMIT 1",
        row.creator_id,
        u.id,
        u.id,
        row.creator_id,
      );
      let inviteId = existingInvite?.id;
      if (inviteId) {
        await tx.run("UPDATE invites SET status='accepted',updated=? WHERE id=?", ts, inviteId);
      } else {
        inviteId = uid();
        await tx.run(
          "INSERT INTO invites(id,from_id,to_id,status,created,updated) VALUES(?,?,?,'accepted',?,?)",
          inviteId,
          row.creator_id,
          u.id,
          ts,
          ts,
        );
      }
      const existingHouse = await tx.get<{ id: string }>(
        "SELECT id FROM households WHERE invite_id=?",
        inviteId,
      );
      let houseId = existingHouse?.id;
      if (!houseId) {
        houseId = uid();
        const title = row.room_name || `Phòng của ${creator.name} và ${u.name}`;
        await tx.run(
          "INSERT INTO households(id,invite_id,name,created) VALUES(?,?,?,?)",
          houseId,
          inviteId,
          title.slice(0, 80),
          ts,
        );
      }
      await tx.run(
        "UPDATE household_join_codes SET used_by=?,household_id=? WHERE code=?",
        u.id,
        houseId,
        code,
      );
      return { ok: true, id: houseId };
    });
  });

  userRoute("get", "/households/:house_id/checkins", async (u, req) => {
    const house = await houseFor(c, param(req, "house_id"), u.id);
    const otherId = house.from_id === u.id ? house.to_id : house.from_id;
    return { checkins: await listHouseholdCheckins(house.id, u.id, otherId) };
  });

  userRoute("post", "/households/:house_id/checkins", async (u, req) => {
    const house = await houseFor(c, param(req, "house_id"), u.id);
    need(!house.archived, "Nhà này đã đóng.", 409);
    const data = body(req);
    const kind = text(data.kind || "day7") as CheckinKind;
    need((CHECKIN_KINDS as readonly string[]).includes(kind), "Loại check-in không hợp lệ.");
    const triggerNote = text(data.trigger_note).trim().slice(0, 200);
    const id = uid();
    const ts = now();
    await c.write(async (tx) => {
      const openCount = await tx.count(
        "SELECT COUNT(*) FROM household_checkins WHERE household_id=? AND status='open'",
        house.id,
      );
      need(openCount < 2, "Hiện đang có phiên check-in chưa hoàn tất. Hãy trả lời phiên đang mở trước.", 409);
      await tx.run(
        "INSERT INTO household_checkins(id,household_id,kind,status,trigger_note,created,updated) VALUES(?,?,?,'open',?,?,?)",
        id,
        house.id,
        kind,
        triggerNote,
        ts,
        ts,
      );
    });
    return { ok: true, id };
  });

  userRoute("post", "/households/:house_id/checkins/:checkin_id/answer", async (u, req) => {
    const house = await houseFor(c, param(req, "house_id"), u.id);
    need(!house.archived, "Nhà này đã đóng.", 409);
    const checkinId = param(req, "checkin_id");
    const data = body(req);
    const mood = integer(data.mood, -1);
    need(mood >= 1 && mood <= 5, "Chọn mức độ thoải mái từ 1 đến 5.");
    const allowedIssueIds = new Set<string>(CHECKIN_ISSUES.map((x) => x.id));
    const issues = Array.isArray(data.issues)
      ? Array.from(
          new Set(
            data.issues
              .filter((x): x is string => typeof x === "string")
              .filter((x) => allowedIssueIds.has(x)),
          ),
        )
      : [];
    const note = text(data.note).trim().slice(0, 400);

    const checkin = await c.get<{
      id: string;
      kind: CheckinKind;
      status: string;
      trigger_note: string;
    }>(
      "SELECT id,kind,status,trigger_note FROM household_checkins WHERE id=? AND household_id=?",
      checkinId,
      house.id,
    );
    need(checkin, "Không tìm thấy phiên check-in.", 404);
    need(checkin.status === "open", "Phiên check-in này đã tổng hợp xong.", 409);

    const ts = now();
    await c.run(
      `INSERT INTO household_checkin_answers(checkin_id,user_id,mood,issues,note,created)
       VALUES(?,?,?,?,?,?)
       ON CONFLICT(checkin_id,user_id) DO UPDATE SET mood=excluded.mood,issues=excluded.issues,note=excluded.note,created=excluded.created`,
      checkinId,
      u.id,
      mood,
      JSON.stringify(issues),
      note,
      ts,
    );

    const answers = await c.all<{ user_id: string; mood: number; issues: string; note: string }>(
      "SELECT user_id,mood,issues,note FROM household_checkin_answers WHERE checkin_id=?",
      checkinId,
    );

    if (answers.length >= 2) {
      const parseIssues = (raw: string) => {
        try {
          const p = JSON.parse(raw);
          return Array.isArray(p) ? p.filter((x): x is string => typeof x === "string") : [];
        } catch {
          return [];
        }
      };
      const existingAgreements = (
        await c.all<{ title: string }>("SELECT title FROM agreements WHERE household_id=?", house.id)
      ).map((r) => r.title);
      const mediated = await mediateCheckin(c, u.id, {
        kind: checkin.kind,
        triggerNote: checkin.trigger_note,
        existingAgreements,
        answerA: { mood: answers[0].mood, issues: parseIssues(answers[0].issues), note: answers[0].note },
        answerB: { mood: answers[1].mood, issues: parseIssues(answers[1].issues), note: answers[1].note },
      });
      await c.run(
        "UPDATE household_checkins SET status='resolved',summary=?,proposals=?,source=?,updated=? WHERE id=?",
        mediated.summary,
        JSON.stringify(mediated.proposals),
        mediated.source,
        now(),
        checkinId,
      );
      return { ok: true, resolved: true, summary: mediated.summary, proposals: mediated.proposals };
    }

    return { ok: true, resolved: false };
  });

  userRoute("post", "/households/:house_id/checkins/:checkin_id/apply-clause", async (u, req) => {
    const house = await houseFor(c, param(req, "house_id"), u.id);
    need(!house.archived, "Nhà này đã đóng.", 409);
    const data = body(req);
    const topic = text(data.topic).trim().slice(0, 50);
    const clause = text(data.clause).trim().slice(0, 180);
    need(clause.length >= 6, "Nội dung điều khoản chưa hợp lệ.");
    const title = topic ? `${topic}: ${clause}` : clause;
    const id = uid();
    await c.run(
      "INSERT INTO agreements(id,household_id,author_id,title,created) VALUES(?,?,?,?,?)",
      id,
      house.id,
      u.id,
      title.slice(0, 220),
      now(),
    );
    return { ok: true, id };
  });

  userRoute("get", "/households/:house_id", async (u, req) => {
    const house = await houseFor(c, param(req, "house_id"), u.id);
    const expenses = await c.all<Expense>(
      "SELECT * FROM expenses WHERE household_id=? ORDER BY created DESC",
      house.id,
    );
    const agreements = await c.all(
      "SELECT * FROM agreements WHERE household_id=? ORDER BY created DESC",
      house.id,
    );
    const total = expenses.reduce((sum, e) => sum + e.amount, 0);
    const paid = expenses.reduce(
      (sum, e) => sum + (e.payer_id === u.id ? e.amount : 0),
      0,
    );
    const otherId = house.from_id === u.id ? house.to_id : house.from_id;
    const moveInRows = await c.all<{ user_id: string; move_in_date: string }>(
      "SELECT user_id, move_in_date FROM move_ins WHERE household_id=?",
      house.id,
    );
    const mineDate =
      moveInRows.find((r) => r.user_id === u.id)?.move_in_date ?? null;
    const otherDate =
      moveInRows.find((r) => r.user_id === otherId)?.move_in_date ?? null;
    const confirmed = Boolean(mineDate && otherDate);
    const moveInDate = confirmed
      ? (mineDate! > otherDate! ? mineDate : otherDate)
      : null;
    const checkin7 = moveInDate ? addDays(moveInDate, 7) : null;
    const checkin30 = moveInDate ? addDays(moveInDate, 30) : null;
    const checkins = await listHouseholdCheckins(house.id, u.id, otherId);

    return {
      house,
      expenses,
      agreements,
      balance: roundEven(paid - total / 2),
      total,
      other_id: otherId,
      move_in: {
        mine: mineDate,
        other: otherDate,
        confirmed,
        date: moveInDate,
        checkin7,
        checkin30,
      },
      checkins,
    };
  });

  userRoute("post", "/households/:house_id/move-in", async (u, req) => {
    const move_in_date = text(body(req).move_in_date).trim();
    need(
      /^\d{4}-\d{2}-\d{2}$/.test(move_in_date),
      "Ngày chuyển vào chưa đúng định dạng YYYY-MM-DD.",
    );
    const parsedTime = Date.parse(move_in_date + "T00:00:00Z");
    need(
      !isNaN(parsedTime) &&
        new Date(parsedTime).toISOString().slice(0, 10) === move_in_date,
      "Ngày chuyển vào không hợp lệ.",
    );
    const today = todayInVietnam();
    const todayTime = Date.parse(today + "T00:00:00Z");
    const diffDays = Math.round((parsedTime - todayTime) / 86400000);
    need(
      diffDays >= -60 && diffDays <= 90,
      "Ngày chuyển vào phải trong khoảng từ 60 ngày trước đến 90 ngày tới.",
      400,
    );

    return await c.write(async (tx) => {
      const house = await houseFor(tx, param(req, "house_id"), u.id);
      need(!house.archived, "Nhà này đã đóng.", 409);
      await tx.run(
        `INSERT INTO move_ins(household_id, user_id, move_in_date, created)
         VALUES(?,?,?,?)
         ON CONFLICT(household_id, user_id) DO UPDATE SET move_in_date=excluded.move_in_date, created=excluded.created`,
        house.id,
        u.id,
        move_in_date,
        now(),
      );

      const otherId = house.from_id === u.id ? house.to_id : house.from_id;
      const otherRow = await tx.get<{ move_in_date: string }>(
        "SELECT move_in_date FROM move_ins WHERE household_id=? AND user_id=?",
        house.id,
        otherId,
      );
      if (otherRow) {
        const tracked = await tx.get(
          "SELECT 1 FROM events WHERE name='move_in_confirmed' AND ref_id=?",
          house.id,
        );
        if (!tracked) {
          await track(tx, "move_in_confirmed", u.id, house.id);
        }
      }
      return { ok: true };
    });
  });

  userRoute("delete", "/households/:house_id/move-in", async (u, req) => {
    return await c.write(async (tx) => {
      const house = await houseFor(tx, param(req, "house_id"), u.id);
      need(!house.archived, "Nhà này đã đóng.", 409);
      await tx.run(
        "DELETE FROM move_ins WHERE household_id=? AND user_id=?",
        house.id,
        u.id,
      );
      return { ok: true };
    });
  });

  userRoute("post", "/households/:house_id/expenses", async (u, req) => {
    const data = body(req);
    const title = text(data.title).trim().slice(0, 90);
    const amount = integer(data.amount, 0);
    const payer = text(data.payer_id, u.id);
    need(
      title && amount >= 1000 && amount <= 100000000,
      "Tên hoặc số tiền hóa đơn chưa hợp lệ.",
    );
    return await c.write(async (tx) => {
      const house = await houseFor(tx, param(req, "house_id"), u.id);
      need(!house.archived, "Nhà này đã đóng.", 409);
      need(
        [house.from_id, house.to_id].includes(payer),
        "Người trả không thuộc nhà.",
        403,
      );
      await tx.run(
        "INSERT INTO expenses VALUES(?,?,?,?,?,?,?)",
        uid(),
        house.id,
        u.id,
        payer,
        title,
        amount,
        now(),
      );
      return { ok: true };
    });
  });

  userRoute(
    "delete",
    "/households/:house_id/expenses/:expense_id",
    async (u, req) =>
      await c.write(async (tx) => {
        const house = await houseFor(tx, param(req, "house_id"), u.id);
        const id = param(req, "expense_id");
        const expense = await tx.get<Expense>(
          "SELECT author_id FROM expenses WHERE id=? AND household_id=?",
          id,
          house.id,
        );
        need(expense, "Hóa đơn không tồn tại.", 404);
        need(
          expense.author_id === u.id,
          "Chỉ người tạo mới được xóa hóa đơn.",
          403,
        );
        await tx.run("DELETE FROM expenses WHERE id=?", id);
        return { ok: true };
      }),
  );

  userRoute("post", "/households/:house_id/agreements", async (u, req) => {
    const title = text(body(req).title).trim().slice(0, 240);
    need(title.length >= 5, "Nội dung thỏa thuận quá ngắn.");
    return await c.write(async (tx) => {
      const house = await houseFor(tx, param(req, "house_id"), u.id);
      need(!house.archived, "Nhà này đã đóng.", 409);
      await tx.run(
        "INSERT INTO agreements VALUES(?,?,?,?,?)",
        uid(),
        house.id,
        u.id,
        title,
        now(),
      );
      return { ok: true };
    });
  });

  userRoute(
    "post",
    "/households/:house_id/archive",
    async (u, req) =>
      await c.write(async (tx) => {
        const house = await houseFor(tx, param(req, "house_id"), u.id);
        await tx.run("UPDATE households SET archived=1 WHERE id=?", house.id);
        await tx.run(
          "UPDATE profiles SET active=1,confirmed=? WHERE user_id=?",
          now(),
          u.id,
        );
        return { ok: true };
      }),
  );

  async function creditsFor(c: Queries, id: string) {
    return await c.count("SELECT credits FROM users WHERE id=?", id);
  }

  async function ledger(
    c: Queries,
    id: string,
    amount: number,
    reason: string,
  ) {
    await c.run(
      "INSERT INTO credit_ledger VALUES(?,?,?,?,?)",
      uid(),
      id,
      amount,
      reason,
      now(),
    );
  }

  userRoute("get", "/referrals", async (u) => ({
    code: u.referral_code,
    credits: u.credits,
    rewards: await c.all(
      `SELECT r.*,u.name AS referred_name FROM rewards r JOIN users u ON u.id=r.referred_id
       WHERE r.referrer_id=? ORDER BY r.created DESC`,
      u.id,
    ),
    ledger: await c.all(
      "SELECT * FROM credit_ledger WHERE user_id=? ORDER BY created DESC LIMIT 100",
      u.id,
    ),
  }));

  userRoute("post", "/referrals/gift", async (u, req) => {
    const data = body(req);
    const code = text(data.recipient_code).trim().toUpperCase();
    const amount = integer(data.amount, 0);
    need(
      amount >= 10000 && amount % 1000 === 0,
      "Tặng ít nhất 10.000 credit, theo bước 1.000.",
    );
    return await c.write(async (tx) => {
      const receiver = await tx.get<User>(
        "SELECT * FROM users WHERE referral_code=?",
        code,
      );
      need(receiver && receiver.id !== u.id, "Mã người nhận không hợp lệ.");
      need(
        (await creditsFor(tx, u.id)) >= amount,
        "Số dư credit không đủ.",
        409,
      );
      await tx.run(
        "UPDATE users SET credits=credits-? WHERE id=?",
        amount,
        u.id,
      );
      await tx.run(
        "UPDATE users SET credits=credits+? WHERE id=?",
        amount,
        receiver.id,
      );
      await ledger(
        tx,
        u.id,
        -amount,
        "Tặng credit cho " + receiver.referral_code,
      );
      await ledger(
        tx,
        receiver.id,
        amount,
        "Nhận credit từ " + u.referral_code,
      );
      return { ok: true };
    });
  });

  userRoute("get", "/plans", async (u) => ({
    plans: PLAN_CATALOG,
    requests: await c.all(
      "SELECT * FROM plan_requests WHERE user_id=? ORDER BY created DESC LIMIT 20",
      u.id,
    ),
    limits: await limits(c, u),
    credits: u.credits,
  }));

  userRoute("post", "/plans/request", async (u, req) => {
    const data = body(req);
    const plan = text(data.plan);
    const note = text(data.note).trim().slice(0, 600);
    const credit = integer(data.credit_to_apply ?? 0, -1);
    need(isPaidPlan(plan), "Gói dịch vụ không hợp lệ.");
    need(
      credit >= 0 && credit % 1000 === 0 && credit <= PLAN_PRICE[plan],
      "Số credit đề nghị sử dụng không hợp lệ.",
    );
    return await c.write(async (tx) => {
      need(
        !(await tx.get(
          "SELECT 1 FROM plan_requests WHERE user_id=? AND status='pending'",
          u.id,
        )),
        "Bạn đã có yêu cầu nâng cấp đang chờ xử lý.",
        409,
      );
      need(
        credit <= (await creditsFor(tx, u.id)),
        "Không đủ credit để đăng ký sử dụng.",
        409,
      );
      const timestamp = now();
      await tx.run(
        "INSERT INTO plan_requests(id,user_id,plan,status,note,created,updated,credit_to_apply) VALUES(?,?,?,?,?,?,?,?)",
        uid(),
        u.id,
        plan,
        "pending",
        note,
        timestamp,
        timestamp,
        credit,
      );
      return {
        ok: true,
        message: "Yêu cầu đã gửi tới quản trị viên. Chưa phát sinh thanh toán.",
      };
    });
  });

  userRoute("post", "/reports", async (u, req) => {
    const data = body(req);
    const target = text(data.user_id);
    const reason = text(data.reason).trim().slice(0, 400);
    need(
      target !== u.id && reason.length >= 10,
      "Vui lòng nhập lý do báo cáo ít nhất 10 ký tự.",
    );
    await c.write(async (tx) => {
      need(
        await tx.get("SELECT 1 FROM users WHERE id=?", target),
        "Tài khoản không tồn tại.",
        404,
      );
      await tx.run(
        "INSERT INTO reports VALUES(?,?,?,?,?,?)",
        uid(),
        u.id,
        target,
        reason,
        now(),
        "open",
      );
    });
    return { ok: true };
  });

  userRoute("post", "/blocks", async (u, req) => {
    const target = text(body(req).user_id);
    need(target !== u.id, "Không thể tự chặn chính mình.");
    await c.write(async (tx) => {
      need(
        await tx.get("SELECT 1 FROM users WHERE id=?", target),
        "Tài khoản không tồn tại.",
        404,
      );
      await tx.run(
        "INSERT OR IGNORE INTO blocks VALUES(?,?,?)",
        u.id,
        target,
        now(),
      );
      await tx.run(
        `UPDATE invites SET status='cancelled' WHERE status='pending'
         AND ((from_id=? AND to_id=?) OR (from_id=? AND to_id=?))`,
        u.id,
        target,
        target,
        u.id,
      );
      await tx.run(
        `UPDATE meetings SET status='cancelled' WHERE starts_at>? AND status IN ('pending','confirmed')
        AND invite_id IN (SELECT id FROM invites WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?))`,
        now(),
        u.id,
        target,
        target,
        u.id,
      );
      await tx.run(
        `DELETE FROM saved_profiles WHERE (user_id=? AND profile_id=?) OR (user_id=? AND profile_id=?)`,
        u.id,
        target,
        target,
        u.id,
      );
    });
    return { ok: true };
  });

  userRoute("get", "/account/export", async (u) => ({
    account: userInfo(u),
    profile: await getProfile(c, u.id),
    lifestyle_answers: await readLifestyle(c, u.id),
    room_listings: await c.all("SELECT * FROM room_listings WHERE user_id=?", u.id),
    student_verification: (await verificationStatus(c, u)) ?? null,
    invites: await invitesFor(c, u.id),
    saved_profiles: await c.all(
      "SELECT profile_id,created FROM saved_profiles WHERE user_id=?",
      u.id,
    ),
    meetings: await c.all(
      `SELECT m.* FROM meetings m JOIN invites i ON i.id=m.invite_id
      WHERE i.from_id=? OR i.to_id=?`,
      u.id,
      u.id,
    ),
    referrals: await c.all(
      "SELECT * FROM rewards WHERE referred_id=? OR referrer_id=?",
      u.id,
      u.id,
    ),
    exported_at: now(),
  }));

  async function eraseAccount(tx: Queries, id: string) {
    await tx.run("DELETE FROM events WHERE user_id=?", id);
    await tx.run("DELETE FROM support_replies WHERE sender_id=?", id);
    await tx.run("DELETE FROM reports WHERE reporter_id=? OR reported_id=?", id, id);
    await tx.run("DELETE FROM expenses WHERE author_id=? OR payer_id=?", id, id);
    await tx.run("DELETE FROM agreements WHERE author_id=?", id);
    await tx.run("DELETE FROM rewards WHERE referrer_id=? OR referred_id=?", id, id);
    await tx.run("UPDATE users SET referrer_id=NULL WHERE referrer_id=?", id);
    await tx.run("DELETE FROM users WHERE id=?", id);
  }

  userRoute("delete", "/account", async (u, req) => {
    const password = text(body(req).password);
    need(u.pw_hash && await validPassword(u.pw_hash, password), "Mật khẩu xác nhận không đúng.", 403);
    await c.write((tx) => eraseAccount(tx, u.id));
    return { ok: true };
  });

  userRoute("post", "/support", async (u, req) => {
    const data = body(req);
    const category = text(data.category, "other").slice(0, 30);
    const title = text(data.title).trim().slice(0, 100);
    const message = text(data.body).trim().slice(0, 1500);
    need(
      ["technical", "matching", "billing", "safety", "other"].includes(
        category,
      ),
      "Chủ đề hỗ trợ chưa hợp lệ.",
    );
    need(
      title.length >= 5 && message.length >= 15,
      "Tiêu đề hoặc mô tả chưa đủ chi tiết.",
    );
    const id = uid();
    const timestamp = now();
    await c.run(
      "INSERT INTO support_tickets VALUES(?,?,?,?,?,?,?,?)",
      id,
      u.id,
      category,
      title,
      message,
      "open",
      timestamp,
      timestamp,
    );
    return { ok: true, id };
  });

  userRoute("get", "/support", async (u) => ({
    tickets: await c.all(
      "SELECT * FROM support_tickets WHERE user_id=? ORDER BY created DESC",
      u.id,
    ),
  }));

  async function ticketFor(c: Queries, id: string, u: User) {
    const ticket = await c.get<Ticket>(
      "SELECT t.*,u.name AS user_name FROM support_tickets t JOIN users u ON u.id=t.user_id WHERE t.id=?",
      id,
    );
    need(ticket, "Không tìm thấy yêu cầu hỗ trợ.", 404);
    need(
      ticket.user_id === u.id || u.is_admin,
      "Không được phép truy cập yêu cầu này.",
      403,
    );
    return ticket;
  }

  userRoute("get", "/support/:ticket_id", async (u, req) => {
    const id = param(req, "ticket_id");
    return {
      ticket: await ticketFor(c, id, u),
      replies: await c.all(
        `SELECT r.*,u.name AS sender_name FROM support_replies r JOIN users u ON u.id=r.sender_id
         WHERE r.ticket_id=? ORDER BY r.created,r.rowid`,
        id,
      ),
    };
  });

  userRoute("post", "/support/:ticket_id/reply", async (u, req) => {
    const message = text(body(req).body).trim().slice(0, 1500);
    const id = param(req, "ticket_id");
    need(message.length >= 2, "Nội dung phản hồi quá ngắn.");
    return await c.write(async (tx) => {
      const ticket = await ticketFor(tx, id, u);
      need(ticket.status === "open", "Yêu cầu đã được đóng.", 409);
      const timestamp = now();
      await tx.run(
        "INSERT INTO support_replies VALUES(?,?,?,?,?)",
        uid(),
        id,
        u.id,
        message,
        timestamp,
      );
      await tx.run(
        "UPDATE support_tickets SET updated=? WHERE id=?",
        timestamp,
        id,
      );
      return { ok: true };
    });
  });

  userRoute(
    "post",
    "/admin/support/:ticket_id/close",
    async (_u, req) => {
      const result = await c.run(
        "UPDATE support_tickets SET status='closed',updated=? WHERE id=? AND status='open'",
        now(),
        param(req, "ticket_id"),
      );
      need(result.changes > 0, "Yêu cầu đã được xử lý.", 404);
      return { ok: true };
    },
    true,
  );

  userRoute(
    "get",
    "/admin/overview",
    async () => {
      const risksRows = await c.all<{
        id: string;
        kind: "listing" | "message" | "profile";
        ref_id: string;
        level: "low" | "medium" | "high";
        reasons: string;
        source: string;
        reviewed: number;
        created: number;
        content_preview?: string;
        author_name?: string;
      }>(
        `SELECT rf.id, rf.kind, rf.ref_id, rf.level, rf.reasons, rf.source, rf.reviewed, rf.created,
           CASE
             WHEN rf.kind='message' THEN (SELECT m.body FROM messages m WHERE m.id=rf.ref_id)
             WHEN rf.kind='listing' THEN (SELECT l.title || ' — ' || substr(l.description, 1, 100) FROM room_listings l WHERE l.id=rf.ref_id)
             ELSE ''
           END AS content_preview,
           CASE
             WHEN rf.kind='message' THEN (SELECT u.name FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.id=rf.ref_id)
             WHEN rf.kind='listing' THEN (SELECT u.name FROM room_listings l JOIN users u ON u.id=l.user_id WHERE l.id=rf.ref_id)
             ELSE ''
           END AS author_name
         FROM risk_flags rf
         WHERE rf.reviewed=0
         ORDER BY CASE rf.level WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END ASC, rf.created DESC
         LIMIT 50`,
      );
      const risks = risksRows.map((r) => {
        let reasons: string[] = [];
        try {
          reasons = JSON.parse(r.reasons);
        } catch {
          reasons = [r.reasons];
        }
        return {
          ...r,
          reasons,
        };
      });

      return {
        stats: await c.get<Record<string, number>>(
          `SELECT (SELECT COUNT(*) FROM users) AS users,
            (SELECT COUNT(*) FROM profiles WHERE profile_complete=1) AS profiles,
            (SELECT COUNT(*) FROM invites) AS invites,
            (SELECT COUNT(*) FROM households) AS houses,
            (SELECT COUNT(*) FROM messages) AS messages,
            (SELECT COUNT(*) FROM reports WHERE status='open') AS open_reports,
            (SELECT COUNT(*) FROM plan_requests WHERE status='pending') AS pending_plans,
            (SELECT COUNT(*) FROM rewards WHERE status='pending') AS pending_rewards,
            (SELECT COUNT(*) FROM support_tickets WHERE status='open') AS open_tickets,
            (SELECT COUNT(*) FROM risk_flags WHERE reviewed=0) AS pending_risks,
            (SELECT COUNT(*) FROM invite_feedback) AS invite_feedback,
            (SELECT COUNT(*) FROM student_verifications v JOIN users u ON u.id=v.user_id
             WHERE v.status='pending' AND v.created>? AND u.banned=0) AS pending_student_verifications`,
          now() - STUDENT_REVIEW_WINDOW,
        ),
        plans: await c.all(
          `SELECT p.*,u.name,u.email FROM plan_requests p JOIN users u ON p.user_id=u.id
         WHERE p.status='pending' ORDER BY p.created DESC LIMIT 50`,
        ),
        rewards: await c.all(
          `SELECT r.*,u.name AS referrer_name,v.name AS referred_name FROM rewards r
         JOIN users u ON u.id=r.referrer_id JOIN users v ON v.id=r.referred_id
         WHERE r.status='pending' ORDER BY r.created DESC LIMIT 50`,
        ),
        reports: await c.all(
          `SELECT r.*,u.name AS reporter_name,v.name AS reported_name,
            v.is_admin AS reported_is_admin,v.banned AS reported_banned FROM reports r
         JOIN users u ON u.id=r.reporter_id JOIN users v ON v.id=r.reported_id
         WHERE r.status='open' ORDER BY r.created DESC LIMIT 50`,
        ),
        tickets: await c.all(
          `SELECT t.*,u.name,u.email FROM support_tickets t JOIN users u ON u.id=t.user_id
         WHERE t.status='open' ORDER BY t.created ASC LIMIT 50`,
        ),
        risks,
      };
    },
    true,
  );

  userRoute(
    "post",
    "/admin/risks/:id/review",
    async (_u, req) => {
      const result = await c.run(
        "UPDATE risk_flags SET reviewed=1 WHERE id=?",
        param(req, "id"),
      );
      need(result.changes > 0, "Cảnh báo không tồn tại.", 404);
      return { ok: true };
    },
    true,
  );

  userRoute(
    "post",
    "/admin/risk/:id/review",
    async (_u, req) => {
      const result = await c.run(
        "UPDATE risk_flags SET reviewed=1 WHERE id=?",
        param(req, "id"),
      );
      need(result.changes > 0, "Cảnh báo không tồn tại.", 404);
      return { ok: true };
    },
    true,
  );

  userRoute(
    "get",
    "/admin/users",
    async (_u, req) => {
      const query = text(req.query.q).trim().slice(0, 100);
      const status = text(req.query.status, "all");
      const requestedPage = integer(req.query.page, 1);
      need(
        ["all", "active", "locked"].includes(status),
        "Bộ lọc tài khoản không hợp lệ.",
      );
      need(requestedPage >= 1, "Số trang không hợp lệ.");
      const filter = `WHERE (?='all' OR u.banned=?)
        AND (?='' OR instr(lower(u.name),lower(?))>0 OR instr(lower(u.email),lower(?))>0)`;
      const params = [
        status,
        Number(status === "locked"),
        query,
        query,
        query,
      ] as const;
      const total = await c.count(
        `SELECT COUNT(*) FROM users u ${filter}`,
        ...params,
      );
      const page_size = 20;
      const page = Math.min(
        requestedPage,
        Math.max(1, Math.ceil(total / page_size)),
      );
      const timestamp = now();
      const users = await c.all(
        `SELECT u.id,u.name,u.email,u.is_admin,u.banned,u.created,
          CASE WHEN u.plan_end>? THEN u.plan ELSE 'basic' END AS plan,
          COALESCE(p.profile_complete,0) AS profile_complete,
          COALESCE(u.banned=0 AND p.profile_complete=1 AND p.active=1 AND p.confirmed>?,0) AS profile_visible,
          EXISTS(SELECT 1 FROM student_verifications v
            WHERE v.user_id=u.id AND v.status='approved' AND v.document_type IN ('student_card','enrollment_certificate')
              AND v.name=u.name AND v.school=p.school) AS student_verified
         FROM users u LEFT JOIN profiles p ON p.user_id=u.id
         ${filter} ORDER BY u.created DESC,u.id LIMIT ? OFFSET ?`,
        timestamp,
        timestamp - FRESHNESS,
        ...params,
        page_size,
        (page - 1) * page_size,
      );
      return { users, total, page, page_size };
    },
    true,
  );

  function approval(req: Request) {
    const action = text(body(req).action);
    need(action === "approve" || action === "reject", "Lựa chọn không hợp lệ.");
    return action === "approve";
  }

  userRoute(
    "post",
    "/admin/plan/:request_id",
    async (_u, req) => {
      const approve = approval(req);
      const id = param(req, "request_id");
      return await c.write(async (tx) => {
        const request = await tx.get<PlanRequest>(
          "SELECT * FROM plan_requests WHERE id=? AND status='pending'",
          id,
        );
        need(request, "Yêu cầu đã được xử lý.", 404);
        const timestamp = now();
        if (approve) {
          const planSpec = isPaidPlan(request.plan)
            ? PLAN_BY_ID[request.plan]
            : PLAN_BY_ID.advance;
          const periodDays = planSpec.period_days ?? 30;
          need(
            (await creditsFor(tx, request.user_id)) >= request.credit_to_apply,
            "Số dư Room Credit đã thay đổi; không đủ để duyệt.",
            409,
          );
          if (request.credit_to_apply) {
            await tx.run(
              "UPDATE users SET credits=credits-? WHERE id=?",
              request.credit_to_apply,
              request.user_id,
            );
            await ledger(
              tx,
              request.user_id,
              -request.credit_to_apply,
              "Sử dụng credit cho gói " + planSpec.name,
            );
          }
          await tx.run(
            "UPDATE users SET plan=?,plan_start=?,plan_end=? WHERE id=?",
            request.plan,
            timestamp,
            timestamp + periodDays * DAY,
            request.user_id,
          );
        }
        await tx.run(
          "UPDATE plan_requests SET status=?,updated=? WHERE id=?",
          approve ? "approved" : "rejected",
          timestamp,
          id,
        );
        return { ok: true };
      });
    },
    true,
  );

  userRoute(
    "post",
    "/admin/reward/:reward_id",
    async (_u, req) => {
      const approve = approval(req);
      const id = param(req, "reward_id");
      return await c.write(async (tx) => {
        const reward = await tx.get<Reward>(
          "SELECT * FROM rewards WHERE id=? AND status='pending'",
          id,
        );
        need(reward, "Giao dịch không tồn tại.", 404);
        if (approve) {
          need(
            (await getProfile(tx, reward.referred_id))?.profile_complete,
            "Người được giới thiệu chưa hoàn tất hồ sơ.",
            409,
          );
          await tx.run(
            "UPDATE users SET credits=credits+? WHERE id=?",
            reward.amount,
            reward.referrer_id,
          );
          await ledger(
            tx,
            reward.referrer_id,
            reward.amount,
            "Thưởng giới thiệu được duyệt",
          );
        }
        await tx.run(
          "UPDATE rewards SET status=?,updated=? WHERE id=?",
          approve ? "approved" : "rejected",
          now(),
          id,
        );
        return { ok: true };
      });
    },
    true,
  );

  userRoute(
    "post",
    "/admin/report/:report_id",
    async (_u, req) => {
      const result = await c.run(
        "UPDATE reports SET status='resolved' WHERE id=? AND status='open'",
        param(req, "report_id"),
      );
      need(result.changes > 0, "Báo cáo không tồn tại.", 404);
      return { ok: true };
    },
    true,
  );

  userRoute(
    "post",
    "/admin/users/:user_id/ban",
    async (u, req) => {
      const banned = body(req).banned ?? true;
      need(typeof banned === "boolean", "Trạng thái tài khoản không hợp lệ.");
      const id = param(req, "user_id");
      need(id !== u.id, "Không được tự khóa chính mình.", 403);
      return await c.write(async (tx) => {
        const target = await tx.get<Pick<User, "is_admin">>(
          "SELECT is_admin FROM users WHERE id=?",
          id,
        );
        need(target, "Tài khoản không tồn tại.", 404);
        need(
          !target.is_admin,
          "Không thể thay đổi trạng thái tài khoản quản trị tại đây.",
          403,
        );
        await tx.run(
          "UPDATE users SET banned=? WHERE id=?",
          Number(banned),
          id,
        );
        if (banned) {
          await tx.run("UPDATE profiles SET active=0 WHERE user_id=?", id);
          await tx.run("DELETE FROM sessions WHERE user_id=?", id);
          await tx.run(
            `UPDATE invites SET status='cancelled',updated=?
            WHERE (from_id=? OR to_id=?) AND status='pending'`,
            now(),
            id,
            id,
          );
          await tx.run(
            `UPDATE meetings SET status='cancelled' WHERE starts_at>? AND status IN ('pending','confirmed')
            AND invite_id IN (SELECT id FROM invites WHERE from_id=? OR to_id=?)`,
            now(),
            id,
            id,
          );
        }
        return { ok: true };
      });
    },
    true,
  );

  userRoute(
    "get",
    "/admin/invite-feedback-stats",
    async () => {
      const rows = await c.all<{ reasons: string }>(
        "SELECT reasons FROM invite_feedback",
      );
      const total = rows.length;
      const enough = total >= 5;
      if (!enough) {
        return { total, reasons: [], enough: false };
      }
      const counts: Record<string, number> = {};
      for (const row of rows) {
        try {
          const list = JSON.parse(row.reasons);
          if (Array.isArray(list)) {
            for (const code of list) {
              if (typeof code === "string" && INVITE_DECLINE_REASONS[code]) {
                counts[code] = (counts[code] || 0) + 1;
              }
            }
          }
        } catch {}
      }
      const reasons = Object.entries(INVITE_DECLINE_REASONS)
        .map(([code, label]) => ({
          code,
          label,
          count: counts[code] || 0,
        }))
        .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
      return { total, reasons, enough: true };
    },
    true,
  );

  route("post", "/pilot/invite/check", async (req, res) => {
    res.set("Referrer-Policy", "no-referrer");
    const data = body(req);
    need(
      typeof data.invite_code === "string",
      "Mã mời thử nghiệm không hợp lệ.",
      422,
    );
    const token = sessionToken(req);
    const user = token
      ? await c.get<{ id: string }>(
          "SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>? AND u.banned=0",
          digest(token),
          now(),
        )
      : undefined;
    const invite = await openPilotInvite(c, data.invite_code, user?.id ?? null);
    need(invite, "Liên kết mời thử nghiệm không hợp lệ hoặc đã hết hạn.", 404);
    return invite;
  });

  userRoute("get", "/pilot/status", async (u) => {
    return getPilotStatus(c, u.id);
  });

  userRoute("post", "/pilot/consent", async (u, req) => {
    const data = body(req);
    need(
      typeof data.consent === "boolean",
      "Trạng thái đồng ý phải là giá trị đúng hoặc sai.",
      422,
    );
    need(
      data.invite_code === undefined || typeof data.invite_code === "string",
      "Mã mời thử nghiệm không hợp lệ.",
      422,
    );
    const outcome = await recordPilotConsent(c, {
      userId: u.id,
      consent: data.consent,
      inviteCode: data.invite_code,
    });
    if (!outcome.ok) {
      if (outcome.code === "invalid_code") {
        throw new HttpError(
          404,
          "Liên kết mời thử nghiệm không hợp lệ hoặc đã hết hạn.",
        );
      }
      throw new HttpError(400, "Vui lòng cung cấp mã mời thử nghiệm hợp lệ.");
    }
    return outcome.status;
  });

  userRoute("get", "/pilot/profile", async (u) => {
    const result = await getOwnPilotProfile(c, u.id);
    if (!result.ok) {
      throw new HttpError(
        403,
        "Bạn cần đồng ý hiển thị hồ sơ thử nghiệm trước khi xem hoặc tạo hồ sơ.",
      );
    }
    return {
      profile: result.profile,
      profile_complete: result.profile_complete,
    };
  });

  userRoute("put", "/pilot/profile", async (u, req) => {
    const current = await getPilotStatus(c, u.id);
    need(
      current.consent_status === "accepted",
      "Bạn cần đồng ý hiển thị hồ sơ thử nghiệm trước khi xem hoặc tạo hồ sơ.",
      403,
    );
    const parsed = validatePilotProfileInput(body(req));
    need(parsed.ok, parsed.ok ? "" : parsed.detail, 422);
    const saved = await saveOwnPilotProfile(c, u.id, parsed.data);
    if (!saved.ok) {
      throw new HttpError(
        403,
        "Bạn cần đồng ý hiển thị hồ sơ thử nghiệm trước khi xem hoặc tạo hồ sơ.",
      );
    }
    return {
      profile: saved.profile,
      profile_complete: saved.profile_complete,
    };
  });

  userRoute("get", "/pilot/suggestions", async (u) => {
    const outcome = await getPilotSuggestions(c, u.id);
    if (!outcome.ok) {
      if (outcome.code === "not_consented") {
        throw new HttpError(
          403,
          "Bạn cần đồng ý hiển thị hồ sơ thử nghiệm trước khi xem gợi ý.",
        );
      }
      throw new HttpError(
        400,
        "Vui lòng hoàn tất hồ sơ thử nghiệm trước khi xem gợi ý.",
      );
    }
    return outcome.data;
  });

  userRoute("get", "/pilot/invites", async (u) => {
    const outcome = await listOwnPilotInvites(c, u.id);
    if (!outcome.ok) {
      if (outcome.code === "not_consented") {
        throw new HttpError(
          403,
          "Bạn cần đồng ý hiển thị hồ sơ thử nghiệm trước khi xem lời mời.",
        );
      }
      throw new HttpError(
        400,
        "Vui lòng hoàn tất hồ sơ thử nghiệm trước khi xem lời mời.",
      );
    }
    return {
      sent: outcome.sent,
      received: outcome.received,
      skips: outcome.skips,
    };
  });

  userRoute("post", "/pilot/invites", async (u, req) => {
    const status = await getPilotStatus(c, u.id);
    need(
      status.consent_status === "accepted",
      "Bạn cần đồng ý hiển thị hồ sơ thử nghiệm trước khi gửi lời mời.",
      403,
    );
    const parsed = validatePilotDecisionInput(body(req));
    need(parsed.ok, parsed.ok ? "" : parsed.detail, 422);
    const outcome = await sendPilotInvite(c, u.id, parsed.data);
    if (!outcome.ok) {
      if (outcome.code === "not_consented") {
        throw new HttpError(
          403,
          "Bạn cần đồng ý hiển thị hồ sơ thử nghiệm trước khi gửi lời mời.",
        );
      }
      if (outcome.code === "profile_incomplete") {
        throw new HttpError(
          400,
          "Vui lòng hoàn tất hồ sơ thử nghiệm trước khi gửi lời mời.",
        );
      }
      if (outcome.code === "already_skipped") {
        throw new HttpError(409, "Bạn đã bỏ qua gợi ý này trước đó.");
      }
      throw new HttpError(
        403,
        "Bạn chỉ có thể gửi lời mời tới hồ sơ đang hiển thị trong gợi ý thử nghiệm của mình.",
      );
    }
    return { invite: outcome.invite };
  });

  userRoute("post", "/pilot/skips", async (u, req) => {
    const status = await getPilotStatus(c, u.id);
    need(
      status.consent_status === "accepted",
      "Bạn cần đồng ý hiển thị hồ sơ thử nghiệm trước khi thao tác gợi ý.",
      403,
    );
    const parsed = validatePilotDecisionInput(body(req));
    need(parsed.ok, parsed.ok ? "" : parsed.detail, 422);
    const outcome = await skipPilotSuggestion(c, u.id, parsed.data);
    if (!outcome.ok) {
      if (outcome.code === "not_consented") {
        throw new HttpError(
          403,
          "Bạn cần đồng ý hiển thị hồ sơ thử nghiệm trước khi thao tác gợi ý.",
        );
      }
      if (outcome.code === "profile_incomplete") {
        throw new HttpError(
          400,
          "Vui lòng hoàn tất hồ sơ thử nghiệm trước khi thao tác gợi ý.",
        );
      }
      if (outcome.code === "already_invited") {
        throw new HttpError(409, "Bạn đã gửi lời mời cho gợi ý này rồi.");
      }
      throw new HttpError(
        403,
        "Bạn chỉ có thể bỏ qua hồ sơ đang hiển thị trong gợi ý thử nghiệm của mình.",
      );
    }
    return { skip: outcome.skip };
  });

  userRoute("post", "/pilot/invites/:id/respond", async (u, req) => {
    const status = await getPilotStatus(c, u.id);
    need(
      status.consent_status === "accepted",
      "Bạn cần đồng ý hiển thị hồ sơ thử nghiệm trước khi phản hồi lời mời.",
      403,
    );
    const inviteId = param(req, "id").trim();
    need(inviteId.length > 0 && inviteId.length <= 80, "Mã lời mời không hợp lệ.", 422);
    const parsed = validatePilotInviteRespondInput(body(req));
    need(parsed.ok, parsed.ok ? "" : parsed.detail, 422);
    const outcome = await respondToPilotInvite(c, u.id, inviteId, parsed.data);
    if (!outcome.ok) {
      if (outcome.code === "not_consented") {
        throw new HttpError(
          403,
          "Bạn cần đồng ý hiển thị hồ sơ thử nghiệm trước khi phản hồi lời mời.",
        );
      }
      if (outcome.code === "profile_incomplete") {
        throw new HttpError(
          400,
          "Vui lòng hoàn tất hồ sơ thử nghiệm trước khi phản hồi lời mời.",
        );
      }
      if (outcome.code === "not_found") {
        throw new HttpError(404, "Không tìm thấy lời mời thử nghiệm.");
      }
      if (outcome.code === "forbidden") {
        throw new HttpError(
          403,
          "Chỉ người nhận lời mời này mới có quyền chấp nhận hoặc từ chối.",
        );
      }
      if (outcome.code === "already_finalized") {
        throw new HttpError(
          409,
          "Lời mời này đã được phản hồi trước đó và không thể thay đổi trạng thái.",
        );
      }
      throw new HttpError(
        409,
        "Lời mời không còn hiệu lực vì một trong hai người không còn đủ điều kiện thử nghiệm.",
      );
    }
    return { invite: outcome.invite };
  });

  userRoute(
    "post",
    "/admin/pilot/codes",
    async (admin, req) => {
      const data = req.body === undefined ? {} : body(req);
      need(
        data.label === undefined ||
          (typeof data.label === "string" && [...data.label.trim()].length <= 120),
        "Nhãn mã mời tối đa 120 ký tự.",
        422,
      );
      const rawArea = data.area === undefined ? PILOT_DEFAULT_AREA : data.area;
      need(
        typeof rawArea === "string" &&
          (PILOT_ALLOWED_AREAS as readonly string[]).includes(rawArea.trim()),
        "Khu vực mặc định chỉ được chọn Hà Đông, Thanh Xuân hoặc Cầu Giấy.",
        422,
      );
      const area = (rawArea as string).trim() as PilotArea;
      let expiresInDays: number | null | undefined = undefined;
      if (data.expires_in_days !== undefined) {
        if (data.expires_in_days === null) {
          expiresInDays = null;
        } else {
          need(
            typeof data.expires_in_days === "number" &&
              Number.isSafeInteger(data.expires_in_days) &&
              data.expires_in_days >= 1 &&
              data.expires_in_days <= 365,
            "Thời hạn mã mời phải từ 1 đến 365 ngày.",
            422,
          );
          expiresInDays = data.expires_in_days;
        }
      }
      return createPilotAccessCode(c, admin.id, {
        label: data.label,
        area,
        expiresInDays,
      });
    },
    true,
  );

  userRoute(
    "get",
    "/admin/pilot/participants",
    async () => {
      const participants = await listConsentedPilotParticipants(c);
      return { participants, total: participants.length };
    },
    true,
  );

  userRoute(
    "get",
    "/admin/pilot/profiles",
    async () => {
      const profiles = await listConsentedPilotProfiles(c);
      return { profiles, total: profiles.length };
    },
    true,
  );

  userRoute(
    "get",
    "/admin/pilot/matches",
    async (_admin, req) => {
      const participantId =
        req.query.participant_id === undefined
          ? undefined
          : text(req.query.participant_id).trim();
      const matches = await listAdminPilotMatches(c, participantId);
      return { matches, total: matches.length };
    },
    true,
  );

  userRoute(
    "post",
    "/admin/pilot/matches",
    async (admin, req) => {
      const parsed = validatePilotMatchCreateInput(body(req));
      need(parsed.ok, parsed.ok ? "" : parsed.detail, 422);
      const outcome = await createAdminPilotMatch(c, admin.id, parsed.data);
      if (!outcome.ok) {
        if (outcome.code === "duplicate_match") {
          throw new HttpError(409, "Cặp ghép này đã tồn tại.");
        }
        throw new HttpError(
          400,
          "Chỉ được ghép hai hồ sơ thử nghiệm khác nhau đã đồng ý hiển thị, đã hoàn tất hồ sơ và chưa bị khóa.",
        );
      }
      return { match: outcome.match };
    },
    true,
  );

  userRoute(
    "put",
    "/admin/pilot/matches/:id",
    async (_admin, req) => {
      const id = param(req, "id").trim();
      need(id.length > 0 && id.length <= 80, "Mã cặp ghép không hợp lệ.", 422);
      const parsed = validatePilotMatchExplanationInput(body(req));
      need(parsed.ok, parsed.ok ? "" : parsed.detail, 422);
      const outcome = await updateAdminPilotMatch(c, id, parsed.data);
      if (!outcome.ok) {
        if (outcome.code === "not_found") {
          throw new HttpError(404, "Không tìm thấy cặp ghép thử nghiệm.");
        }
        throw new HttpError(
          409,
          "Không thể cập nhật cặp ghép vì một trong hai người đã rút đồng ý, bị khóa hoặc chưa hoàn tất hồ sơ.",
        );
      }
      return { match: outcome.match };
    },
    true,
  );

  userRoute(
    "delete",
    "/admin/pilot/matches/:id",
    async (_admin, req) => {
      const id = param(req, "id").trim();
      need(id.length > 0 && id.length <= 80, "Mã cặp ghép không hợp lệ.", 422);
      const deleted = await deleteAdminPilotMatch(c, id);
      need(deleted, "Không tìm thấy cặp ghép thử nghiệm.", 404);
      return { ok: true, id };
    },
    true,
  );

  userRoute(
    "get",
    "/admin/pilot/shortage-reasons",
    async (_admin, req) => {
      const userId =
        req.query.user_id === undefined ? undefined : text(req.query.user_id).trim();
      const reasons = await listAdminPilotShortageReasons(c, userId);
      return { reasons, total: reasons.length };
    },
    true,
  );

  userRoute(
    "put",
    "/admin/pilot/shortage-reasons/:user_id",
    async (admin, req) => {
      const targetUserId = param(req, "user_id").trim();
      need(
        targetUserId.length > 0 && targetUserId.length <= 80,
        "Mã người tham gia không hợp lệ.",
        422,
      );
      const data = body(req);
      need(
        typeof data.reason === "string" &&
          [...data.reason.trim()].length >= 1 &&
          [...data.reason.trim()].length <= 400,
        "Lý do thiếu lựa chọn cần từ 1 đến 400 ký tự.",
        422,
      );
      const outcome = await upsertAdminPilotShortageReason(
        c,
        admin.id,
        targetUserId,
        data.reason,
      );
      if (!outcome.ok) {
        if (outcome.code === "enough_matches") {
          throw new HttpError(
            409,
            "Người tham gia hiện đã có từ 2 hồ sơ phù hợp, không cần ghi lý do thiếu lựa chọn.",
          );
        }
        throw new HttpError(
          404,
          "Không tìm thấy hồ sơ thử nghiệm đủ điều kiện để ghi lý do.",
        );
      }
      return { shortage_reason: outcome.shortage_reason };
    },
    true,
  );

  userRoute(
    "delete",
    "/admin/pilot/shortage-reasons/:user_id",
    async (_admin, req) => {
      const targetUserId = param(req, "user_id").trim();
      need(
        targetUserId.length > 0 && targetUserId.length <= 80,
        "Mã người tham gia không hợp lệ.",
        422,
      );
      const deleted = await deleteAdminPilotShortageReason(c, targetUserId);
      need(deleted, "Không tìm thấy ghi chú lý do thiếu lựa chọn.", 404);
      return { ok: true, user_id: targetUserId };
    },
    true,
  );

  userRoute(
    "get",
    "/admin/pilot/metrics",
    async () => getAdminPilotMetrics(c),
    true,
  );

  route("get", "/health", async () => ({
    ok: (await c.count("SELECT 1")) === 1,
    version: "1.0",
  }));

  if (!production) {
    const spec = JSON.parse(
      readFileSync(join(ROOT, "src", "openapi.json"), "utf8"),
    );
    app.get("/openapi.json", (_req, res) => res.json(spec));
    app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(spec));
  }
  app.use(["/api", "/static"], (_req, _res, next) =>
    next(new HttpError(404, "Not found")),
  );
  if (serveAssets) {
    app.get(/^\/pilot(?:\/[^/]+)?\/?$/i, (_req, res) => {
      res.set("Referrer-Policy", "no-referrer");
      res.set("Cache-Control", "no-store");
      res.sendFile(join(ROOT, "static", "index.html"), { cacheControl: false });
    });
    app.get("/{*path}", (_req, res) =>
      res.sendFile(join(ROOT, "static", "index.html"), { cacheControl: false }),
    );
  }

  const errors: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) {
      res.status(error.status).json({ detail: error.message });
    } else if ([400, 413, 415].includes(error.status)) {
      res.status(error.status).json({
        detail:
          error.status === 413
            ? "Dữ liệu gửi lên vượt quá kích thước cho phép."
            : "Dữ liệu gửi lên không hợp lệ.",
      });
    } else {
      console.error(error);
      res.status(500).json({ detail: "Máy chủ gặp lỗi. Vui lòng thử lại." });
    }
  };
  app.use(errors);
  return app;
}

export function createApp(
  filename?: string,
  production = process.env.ROOMMATE_ENV === "production",
) {
  const database = openDatabase(filename);
  const queries = localQueries(database);
  return { app: createHttpApp(queries, production), database, queries };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const { app, database, queries } = createApp();
  const host = process.env.ROOMMATE_HOST ?? "127.0.0.1";
  const port = Number(process.env.ROOMMATE_PORT ?? process.env.PORT ?? 8000);
  const server = app.listen(port, host, () =>
    console.log(`RoommateMatch đang chạy tại http://${host}:${port}`),
  );
  async function cleanExpiredImages() {
    try {
      await expireStudentVerifications(queries);
    } catch (error) {
      console.error("Không thể dọn ảnh xác minh đã hết hạn", error);
    }
  }
  void cleanExpiredImages();
  const cleanup = setInterval(cleanExpiredImages, 3600_000);
  cleanup.unref();
  server.once("close", () => clearInterval(cleanup));
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => server.close(() => database.db.close()));
  }
}
