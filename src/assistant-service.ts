import { randomUUID } from "node:crypto";
import { now, PLAN_BY_ID, type Plan, type User } from "./db.js";
import type { Database, Queries } from "./queries.js";
import { callModel, scrubPII } from "./ai.js";
import { assistantHelpUrl, searchKnowledge, stripVietnameseDiacritics } from "./assistant-knowledge.js";
import { prepareAssistantMessage, type AssistantMessagingResult, type MessageRecipient } from "./assistant-messaging.js";
import type { AssistantListingDraft } from "../browser/api-types.js";

export interface SearchResultItem {
  index: number;
  id: string;
  name: string;
  age: number;
  school: string;
  area: string;
  budget_min: number;
  budget_max: number;
  score: number;
  student_verified: boolean;
  saved: boolean;
  bio: string;
}

export interface AssistantContext {
  consent: boolean;
  searchToken?: string;
  messageInviteId?: string;
}

interface SearchFilters {
  area?: string;
  max_budget?: number;
  q?: string;
  hometown?: string;
  verified?: boolean;
  sort?: "newest";
}

interface Quota {
  plan: string;
  limit: number;
  used: number;
  remaining: number;
  reset_at: number;
  invite_window_days?: number;
  period_days?: number | null;
}

export type AssistantResult =
  | AssistantMessagingResult
  | { type: "listing_draft"; text: string; draft: AssistantListingDraft }
  | {
      type: "answer";
      text: string;
      sources: Array<{ title: string; source: string; url: string }>;
      source: "model" | "rules";
      privacy_filtered?: boolean;
    }
  | {
      type: "quota";
      text: string;
      quota: Quota;
    }
  | {
      type: "search_results";
      text: string;
      filters: SearchFilters;
      search_token?: string;
      saved_profile?: { id: string; name: string };
      unsupported_criteria?: string[];
      profiles: SearchResultItem[];
    }
  | {
      type: "save_result";
      text: string;
      saved_profile: {
        id: string;
        name: string;
      };
    }
  | {
      type: "invite_preview";
      text: string;
      preview: {
        confirmation_token: string;
        recipient_id: string;
        recipient_name: string;
        cost: number;
        remaining_after: number;
        expires_at: number;
      };
    }
  | {
      type: "ask_clarification";
      text: string;
    }
  | {
      type: "login_required";
      text: string;
      needs_login: true;
    }
  | {
      type: "error";
      text: string;
    };

export interface AssistantServerContext {
  db: Database;
  user?: User;
  sessionId?: string;
  callerId: string;
  limits: (c: Queries, u: User) => Promise<Quota>;
  discoverProfiles: (u: User, filters: SearchFilters) => Promise<{
    profiles: Array<Omit<SearchResultItem, "index" | "score"> & { match: { score: number } }>;
  }>;
  saveProfile: (u: User, id: string) => Promise<{ name: string }>;
  checkInvite: (c: Queries, u: User, id: string) => Promise<{ recipient: string; remaining: number }>;
  messageRecipients: (userId: string) => Promise<MessageRecipient[]>;
  prepareListing: (u: User, sessionId: string, request: string, consent: boolean) => Promise<AssistantListingDraft>;
}

const AREAS = ["Cầu Giấy", "Hà Đông", "Thanh Xuân"];
const OTHER_AREAS = [
  "Đống Đa", "Hai Bà Trưng", "Nam Từ Liêm", "Bắc Từ Liêm", "Ba Đình",
  "Hoàn Kiếm", "Tây Hồ", "Hoàng Mai", "Long Biên", "Gia Lâm", "Đông Anh",
  "Sóc Sơn", "Thạch Thất", "Hoài Đức",
];
const REFERENCE_AGE = 15 * 60;
const AI_BOUNDARIES =
  "Dữ liệu cung cấp chỉ dùng để trả lời hoặc diễn giải tiêu chí. " +
  "Không suy đoán giới tính, tuổi, tôn giáo, sức khỏe, xu hướng tính dục, dân tộc, nhân cách hoặc độ an toàn của bất kỳ ai.";

const UNSUPPORTED_CRITERIA: Array<[string, RegExp]> = [
  ["hút thuốc", /\bhut thuoc\b/],
  ["thú cưng", /\bthu cung\b/],
  ["nuôi mèo", /\bmeo\b/],
  ["nuôi chó", /\bcho cung\b|\bnuoi cho\b/],
  ["giới tính", /\bgioi tinh\b|\bban (nam|nu)\b/],
  ["thời điểm chuyển vào", /\b(chuyen vao|chuyen ngay|vao o|o ngay|dau thang|cuoi thang|thang sau)\b/],
  ["giờ giấc hoặc tiếng ồn", /\b(gio giac|ngu som|ngu muon|thuc khuya|yen tinh|tieng on)\b/],
  ["vệ sinh", /\b(sach se|ve sinh)\b/],
  ["điều hòa", /\b(dieu hoa|may lanh)\b/],
  ["nấu ăn", /\bnau an\b/],
  ["ban công", /\bban cong\b/],
  ["phòng khép kín", /\bkhep kin\b/],
  ["máy giặt", /\bmay giat\b/],
  ["chung chủ", /\bchung chu\b/],
];

const SEARCH_WORDS = "tim kiem ban nguoi o ghep tai gan khu vuc cau giay ha dong thanh xuan " +
  "toi da duoi tam khoang ngan sach gia tien khong qua nho hon toi thieu tren tu den " +
  "sinh vien da xac thuc moi cap nhat nhat uu tien sap xep diem phu hop";
const QUESTION_WORDS = "cach nao khi bao lau bao nhieu may co khong da chua dang se sap " +
  "dung lam sao the nao het han tu dong duoc sau truoc gio ngay thang tien phi goi " +
  "basic advance premium chu nha landlord luot con lai ai gemini xac nhan xac thuc thanh toan che do";

function projectWords(message: string, vocabulary: string) {
  const words = new Set(stripVietnameseDiacritics(vocabulary).match(/[a-z]+/g));
  return (stripVietnameseDiacritics(message).match(/[a-z]+/g) ?? [])
    .filter((word) => words.has(word)).join(" ");
}

function extractBudget(message: string) {
  const millions = message.match(/\b(\d+(?:[.,]\d+)?)\s*(trieu|tr)(\d)?\b/);
  const thousands = message.match(/\b(\d+)\s*k\b/);
  const vnd = message.match(/\b(\d{1,2}(?:[. ]\d{3}){2}|\d{6,8})\s*(?:dong|vnd|d)\b/);
  let budget: number | undefined;
  if (millions) {
    budget = Math.round(Number(millions[1].replace(",", ".")) * 1000 + Number(millions[3] ?? 0) * 100);
  } else if (thousands) {
    budget = Number(thousands[1]);
  } else if (vnd) {
    budget = Math.round(Number(vnd[1].replace(/[. ]/g, "")) / 1000);
  }
  return budget !== undefined && budget > 0 && budget <= 30000 ? budget : undefined;
}

async function searchCriteria(ctx: AssistantServerContext, message: string, consent: boolean) {
  const normalized = stripVietnameseDiacritics(message);
  const hasPhrase = (phrase: string) => normalized.includes(stripVietnameseDiacritics(phrase));
  const area = AREAS.find(hasPhrase);
  const maxBudget = extractBudget(normalized);
  const q = ["PTIT", "Bách Khoa", "Kinh tế quốc dân", "NEU", "Đại học Quốc gia", "HUST", "FTU", "Ngoại thương", "Học viện Bưu chính"].find(hasPhrase);
  const hometown = message.match(/(?:quê(?: ở| tại)?|đồng hương)\s+([^,;.!?]+)/iu)?.[1].trim().slice(0, 80);
  const unsupported = UNSUPPORTED_CRITERIA.filter(([, pattern]) => pattern.test(normalized)).map(([label]) => label);
  unsupported.push(...OTHER_AREAS.filter(hasPhrase).map((name) => `khu vực ${name}`));
  if (/\b(toi thieu|it nhat|tro len)\b/.test(normalized)) unsupported.push("ngân sách tối thiểu");
  if (maxBudget === undefined && /\d[\d.,]*\s*(?:trieu|tr|k|dong|vnd)\b/.test(normalized))
    unsupported.push("mức ngân sách ngoài khoảng hỗ trợ");
  const filters: SearchFilters = {
    area,
    max_budget: unsupported.includes("ngân sách tối thiểu") ? undefined : maxBudget,
    q,
    hometown,
    verified: /\b(da xac thuc|co xac thuc|co dau sinh vien)\b/.test(normalized) || undefined,
    sort: /\b(moi nhat|moi cap nhat)\b/.test(normalized) ? "newest" : undefined,
  };
  const keywords = projectWords(message, SEARCH_WORDS);
  if (consent && keywords) {
    const model = await callModel<Pick<SearchFilters, "area" | "verified" | "sort">>(ctx.db, ctx.callerId, {
      task: "assistant-search",
      system: AI_BOUNDARIES + " Diễn giải yêu cầu tìm hồ sơ. Chỉ chọn khu vực được nhắc tới, xác thực sinh viên khi được yêu cầu, và thứ tự mới nhất khi được yêu cầu. Bỏ các trường không được yêu cầu.",
      payload: { tu_khoa: keywords, ngan_sach_toi_da_nghin_dong: filters.max_budget },
      schema: {
        type: "OBJECT",
        properties: {
          area: { type: "STRING", enum: AREAS },
          verified: { type: "BOOLEAN" },
          sort: { type: "STRING", enum: ["newest"] },
        },
      },
      validate(value) {
        if (!value || typeof value !== "object" || Array.isArray(value)) return null;
        const { area, verified, sort } = value as Record<string, unknown>;
        if ((area !== undefined && (typeof area !== "string" || !AREAS.includes(area))) ||
            (verified !== undefined && typeof verified !== "boolean") ||
            (sort !== undefined && sort !== "newest")) return null;
        return {
          area: typeof area === "string" && hasPhrase(area) ? area : undefined,
          verified: verified === true && keywords.includes("xac thuc") ? true : undefined,
          sort: sort === "newest" && keywords.includes("moi") ? sort : undefined,
        };
      },
    });
    if (model) {
      filters.area ??= model.data.area;
      filters.verified ??= model.data.verified;
      filters.sort ??= model.data.sort;
    }
  }
  return { filters, unsupported };
}

type Target = { id: string; name: string };

interface SearchSnapshot {
  ids: string[];
  filters?: SearchFilters;
  unsupported?: string[];
}

async function readSearch(ctx: AssistantServerContext, searchToken: string | undefined): Promise<SearchSnapshot | undefined> {
  if (!searchToken || !ctx.sessionId) return undefined;
  const snapshot = await ctx.db.get<{ profile_ids: string }>(
    "SELECT profile_ids FROM assistant_searches WHERE id=? AND session_hash=? AND expires>?",
    searchToken, ctx.sessionId, now(),
  );
  if (!snapshot) return undefined;
  const stored: SearchSnapshot | string[] = JSON.parse(snapshot.profile_ids);
  return Array.isArray(stored) ? { ids: stored } : stored;
}

async function resolveTarget(db: Queries, ids: string[], ref: string) {
  const ordinal = ref.match(/^(?:(?:nguoi|ban|ho so)\s+)?(?:(?:thu|so)\s+)?(\d+|dau tien|nhat|hai|ba|tu|nam)$/)?.[1];
  if (ordinal) {
    const words = ["nhat", "hai", "ba", "tu", "nam"];
    const index = ordinal === "dau tien" ? 0 : /^\d+$/.test(ordinal) ? Number(ordinal) - 1 : words.indexOf(ordinal);
    return ids[index];
  }
  const name = ref.replace(/^(?:nguoi|ban|ho so)\s+/, "").trim();
  if (!name || !ids.length) return undefined;
  const users = await db.all<Target>(
    `SELECT id,name FROM users WHERE id IN (${ids.map(() => "?").join(",")})`, ...ids,
  );
  const exact = users.filter((user) => stripVietnameseDiacritics(user.name) === name);
  const matches = exact.length ? exact : users.filter((user) => stripVietnameseDiacritics(user.name).includes(name));
  return matches.length === 1 ? matches[0].id : undefined;
}

async function answerProductQuestion(ctx: AssistantServerContext, message: string, consent: boolean): Promise<AssistantResult> {
  const entries = searchKnowledge(message).slice(0, 3).map(({ entry }) => entry);
  if (!entries.length) {
    return {
      type: "answer", source: "rules", sources: [],
      text: "Mình chưa tìm thấy thông tin xác nhận về câu hỏi này trong tài liệu RoommateMatch.",
    };
  }

  const sources = entries.map(({ id, title, source }) => ({ title, source, url: assistantHelpUrl(id) }));
  const vocabulary = entries.flatMap(({ title, keywords }) => [title, ...keywords]).join(" ");
  const keywords = projectWords(message, QUESTION_WORDS + " " + vocabulary);
  if (consent && keywords) {
    const answer = await callModel<string>(ctx.db, ctx.callerId, {
      task: "assistant-qa",
      system: AI_BOUNDARIES + " Trả lời bằng tiếng Việt dựa trên tài liệu, tập trung vào các từ khóa của câu hỏi. Phân biệt tính năng đang có với tính năng dự kiến. Nếu tài liệu thiếu thông tin, nói rõ.",
      payload: {
        tai_lieu: entries.map(({ title, content }) => ({ title, content })),
        tu_khoa_cau_hoi: keywords,
      },
      schema: { type: "OBJECT", required: ["answer"], properties: { answer: { type: "STRING" } } },
      maxOutputTokens: 650,
      validate(value) {
        if (!value || typeof value !== "object" || !("answer" in value)) return null;
        return typeof value.answer === "string" && value.answer.trim() && value.answer.length <= 2400
          ? value.answer.trim() : null;
      },
    });
    if (answer) return { type: "answer", text: answer.data, sources, source: "model", privacy_filtered: true };
  }
  return { type: "answer", text: entries[0].content, sources: [sources[0]], source: "rules" };
}

export async function processAssistantMessage(
  ctx: AssistantServerContext,
  message: string,
  { consent, searchToken, messageInviteId }: AssistantContext,
): Promise<AssistantResult> {
  const { db, user, sessionId } = ctx;
  const sanitized = scrubPII(message).text;
  const norm = stripVietnameseDiacritics(sanitized).trim().replace(/[.!?]+$/, "");
  const isQuota = !/\b(basic|advance|premium|landlord|chu nha)\b/.test(norm) &&
    /\b(con (bao nhieu|may) luot|xem luot|kiem tra (luot|han muc)|luot con lai|luot moi.*cua toi)\b/.test(norm);
  const informationQuestion = /\b(la gi|lam sao|the nao|khi nao|bao lau|o dau)\b/;
  const asksHow = informationQuestion.test(norm);
  const command = norm.replace(/^(?:(?:toi|minh) (?:muon|can)|giup (?:toi|minh))\s+/, "");
  const listing = command.match(/^(?:soan|viet|tao|dang|dang lai) tin(?: dang)? (?:o ghep|tim phong|tim (?:ban|nguoi) o ghep)\b\s*[:.,]?\s*(.*)$/s);
  const listingRequest = listing !== null && informationQuestion.exec(listing[1])?.index !== 0;
  const compose = command.match(/^(?:(?:soan|viet|goi y|gui|nhan) tin(?: nhan)?|nhan(?= (?:cho|toi|voi)\b))(?:\s+(.*))?$/);
  const messageRequest = compose?.[1] ?? "";
  const composeRequest = compose !== null && informationQuestion.exec(messageRequest)?.index !== 0;
  const save = !asksHow && command.match(/^luu\s+(.+)$/);
  const invite = !asksHow && command.match(/^(?:gui loi moi|gui moi|moi ket noi|ket noi voi|moi)\s+(?:(?:cho|toi|voi)\s+)?(.+)$/);
  const search = !asksHow && /^(?:tim|kiem|loc|goi y)(?: (?:giup|ho) (?:toi|minh))? (?:ban|nguoi|ho so)\b/.test(command);
  const followUpText = command.match(/^(?:(?:con|doi sang|chuyen sang)\s+(.+?)|(.+?)\s+thi sao)(?:\s+thi sao)?$/);
  const followUp = followUpText?.[1] ?? followUpText?.[2];
  const followUpArea = followUp && [...AREAS, ...OTHER_AREAS].find((area) =>
    followUp === stripVietnameseDiacritics(area) || followUp.startsWith(stripVietnameseDiacritics(area) + " "),
  );
  const refineSearch = Boolean(followUp && (followUpArea ||
    (/^(?:duoi|toi da|ngan sach|khoang|tam)\s+/.test(followUp) && extractBudget(followUp) !== undefined)));

  if (!isQuota && !save && !invite && !search && !refineSearch && !composeRequest && !listingRequest)
    return answerProductQuestion(ctx, sanitized, consent);
  if (!user || !sessionId)
    return { type: "login_required", text: "Bạn vui lòng đăng nhập RoommateMatch để thực hiện thao tác này.", needs_login: true };

  if (listingRequest) {
    const draft = await ctx.prepareListing(user, sessionId, sanitized, consent);
    return { type: "listing_draft", draft, text: "Mở bản nháp để kiểm tra, bổ sung thông tin và xác nhận đăng công khai." };
  }

  if (composeRequest) {
    return prepareAssistantMessage({
      db, userId: user.id, sessionId, request: messageRequest, inviteId: messageInviteId, consent,
      recipients: await ctx.messageRecipients(user.id),
    });
  }

  if (isQuota) {
    const quota = await ctx.limits(db, user);
    const planSpec = PLAN_BY_ID[quota.plan as Plan];
    const planLabel = (planSpec?.name ?? quota.plan).toUpperCase();
    const windowDays = quota.invite_window_days ?? planSpec?.invite_window_days ?? 7;
    const reset = new Date(quota.reset_at * 1000).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
    return {
      type: "quota", quota,
      text: `Gói **${planLabel}** còn **${quota.remaining}/${quota.limit}** lượt mời/${windowDays} ngày. Hạn mức làm mới vào ngày **${reset}**.`,
    };
  }
  const target = save || invite;
  if (target) {
    const snapshot = await readSearch(ctx, searchToken);
    const targetId = snapshot && await resolveTarget(db, snapshot.ids, target[1]);
    if (!targetId) {
      return {
        type: "ask_clarification",
        text: "Chưa xác định được hồ sơ. Bạn hãy chọn thẻ kết quả hoặc cho mình biết số thứ tự trong lần tìm gần nhất. Nếu kết quả đã hết hạn, hãy tìm lại nhé.",
      };
    }
    if (save) {
      const { name } = await ctx.saveProfile(user, targetId);
      return { type: "save_result", text: `Đã lưu hồ sơ của **${name}**.`, saved_profile: { id: targetId, name } };
    }
    const { recipient, remaining } = await ctx.checkInvite(db, user, targetId);
    const token = randomUUID();
    const timestamp = now();
    const expires = timestamp + REFERENCE_AGE;
    await db.write(async (tx) => {
      await tx.run("DELETE FROM assistant_actions WHERE user_id=? AND expires<=?", user.id, timestamp);
      await tx.run(
        "INSERT INTO assistant_actions(id,user_id,action_type,target_id,payload,created,expires) VALUES(?,?,?,?,?,?,?)",
        token, user.id, "send_invite", targetId, sessionId, timestamp, expires,
      );
    });
    return {
      type: "invite_preview",
      text: `Bạn có muốn gửi lời mời kết nối tới **${recipient}** không?`,
      preview: { confirmation_token: token, recipient_id: targetId, recipient_name: recipient, cost: 1, remaining_after: remaining - 1, expires_at: expires },
    };
  }

  const previous = refineSearch ? await readSearch(ctx, searchToken) : undefined;
  if (refineSearch && !previous?.filters) {
    return {
      type: "ask_clarification",
      text: "Mình chưa có bộ lọc của lần tìm trước. Hãy tìm lại, ví dụ “Tìm bạn ở ghép Hà Đông dưới 3 triệu”.",
    };
  }
  const saveAfterSearch = search ? command.match(/\s+(?:roi|sau do|va)\s+luu\s+(.+)$/)?.[1] : undefined;
  const searchText = saveAfterSearch
    ? sanitized.split(/\s+(?:rồi|roi|sau đó|sau do|và|va)\s+(?:lưu|luu)\s+/iu, 1)[0]
    : sanitized;
  const criteria = await searchCriteria(ctx, searchText, consent);
  const filters: SearchFilters = { ...previous?.filters };
  if (followUpArea) filters.area = undefined;
  if (criteria.unsupported.includes("ngân sách tối thiểu") ||
      criteria.unsupported.includes("mức ngân sách ngoài khoảng hỗ trợ")) filters.max_budget = undefined;
  Object.assign(filters, Object.fromEntries(Object.entries(criteria.filters).filter(([, value]) => value !== undefined)));
  const unsupported = [...new Set([
    ...(previous?.unsupported ?? []).filter((item) => !(followUpArea && item.startsWith("khu vực ")) &&
      !(criteria.filters.max_budget !== undefined && item.includes("ngân sách"))),
    ...criteria.unsupported,
  ])];
  const { profiles } = await ctx.discoverProfiles(user, filters);
  const results = profiles.slice(0, 5).map(({ match, ...profile }, index) => ({ ...profile, index: index + 1, score: match.score }));
  const ids = results.map(({ id }) => id);
  const token = randomUUID();
  const timestamp = now();
  await db.write(async (tx) => {
    await tx.run("DELETE FROM assistant_searches WHERE expires<=?", timestamp);
    await tx.run("INSERT INTO assistant_searches VALUES(?,?,?,?)",
      token, sessionId, JSON.stringify({ ids, filters, unsupported }), timestamp + REFERENCE_AGE);
  });
  let savedProfile: Target | undefined;
  let saveStatus = "";
  if (saveAfterSearch) {
    const id = await resolveTarget(db, ids, saveAfterSearch);
    if (id) {
      const { name } = await ctx.saveProfile(user, id);
      savedProfile = { id, name };
      const result = results.find((profile) => profile.id === id);
      if (result) result.saved = true;
      saveStatus = `\nĐã lưu hồ sơ của **${name}**.`;
    } else {
      saveStatus = results.length
        ? "\nChưa xác định được hồ sơ để lưu. Bạn có thể chọn số thứ tự hoặc bấm Lưu hồ sơ trên thẻ."
        : "\nChưa có hồ sơ để lưu.";
    }
  }
  const applied = [
    filters.area && `khu vực ${filters.area}`,
    filters.max_budget && `tối đa ${(filters.max_budget * 1000).toLocaleString("vi-VN")}đ/tháng`,
    filters.q && `từ khóa ${filters.q}`,
    filters.hometown && `quê quán ${filters.hometown}`,
    filters.verified && "đã xác thực sinh viên",
    filters.sort && "mới cập nhật trước",
  ].filter(Boolean);
  const filterText = applied.length ? applied.join(", ") : "mặc định của Khám phá";
  const warning = unsupported.length ? `\nTiêu chí chưa được hỗ trợ lọc trực tiếp: ${unsupported.join(", ")}.` : "";
  return {
    type: "search_results", search_token: token, profiles: results, filters,
    saved_profile: savedProfile,
    unsupported_criteria: unsupported.length ? unsupported : undefined,
    text: (results.length
      ? `Hiển thị **${results.length}** hồ sơ phù hợp. Bộ lọc: ${filterText}.`
      : `Chưa tìm thấy hồ sơ phù hợp. Bộ lọc: ${filterText}.`) + warning + saveStatus,
  };
}
