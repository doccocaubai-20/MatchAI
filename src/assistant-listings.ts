import type { ListingDraftFields } from "../browser/api-types.js";
import { callModel, scrubPII } from "./ai.js";
import { stripVietnameseDiacritics } from "./assistant-knowledge.js";
import type { Database } from "./queries.js";

const knownAreas = ["Cầu Giấy", "Hà Đông", "Thanh Xuân"];
const amounts = "(\\d+(?:[.,]\\d+)?\\s*(?:trieu|tr\\d?|k)|\\d{1,2}(?:[. ]\\d{3}){2}|\\d{6,8})";
const costPerPerson = new RegExp(
  `(?:${amounts}\\s*(?:dong|vnd|d)?\\s*(?:/|moi\\s+)(?:nguoi|ban)\\b|moi\\s+(?:nguoi|ban)\\s*[:=]?\\s*${amounts})`,
);

function pricePerPerson(input: string) {
  const match = input.match(costPerPerson);
  const value = (match?.[1] ?? match?.[2])?.replace(/\s/g, "").replace(",", ".");
  if (!value) return undefined;
  const compact = value.match(/^(\d+)tr(\d)$/);
  const price = compact
    ? Number(compact[1]) * 1_000_000 + Number(compact[2]) * 100_000
    : value.endsWith("trieu") || value.endsWith("tr")
      ? parseFloat(value) * 1_000_000
      : value.endsWith("k") ? parseFloat(value) * 1000 : Number(value.replaceAll(".", ""));
  return Number.isSafeInteger(price) && price >= 300_000 && price <= 30_000_000 ? price : undefined;
}

function moveInDate(input: string) {
  const iso = input.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  const local = input.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  const value = iso ?? (local && `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`);
  if (!value) return undefined;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value ? value : undefined;
}

export async function draftRoomListing(db: Database, userId: string, request: string, consent: boolean) {
  const scrubbed = scrubPII(request).text;
  const norm = stripVietnameseDiacritics(scrubbed);
  const hasRoom = /\b(da co phong|phong co san|con trong|con [1-6] cho)\b/.test(norm);
  const seekTogether = /\b(cung thue|thue chung|chua co phong|tim phong chung)\b/.test(norm);
  const kind = hasRoom === seekTogether ? undefined : hasRoom ? "has-room" : "seek-together";
  const knownArea = knownAreas.find((name) => norm.includes(stripVietnameseDiacritics(name)));
  const area = scrubbed.match(/khu vực\s*:\s*([^,;\n]{2,80})/i)?.[1].trim() || knownArea;
  const slots = Number(norm.match(/\b(?:con|tim|can)\s+([1-6])\s+(?:cho|nguoi|ban)\b/)?.[1]) || undefined;
  const price = pricePerPerson(norm);
  const move_in = moveInDate(norm);
  const title = kind
    ? `${kind === "has-room" ? "Có phòng, tìm bạn ở ghép" : "Tìm bạn cùng thuê phòng"}${area ? ` tại ${area}` : ""}`.slice(0, 100)
    : undefined;
  const description = scrubbed.match(/mô tả\s*:\s*([\s\S]+)/i)?.[1].trim() || (kind
    ? kind === "has-room" ? "Mình đã có phòng và đang tìm bạn ở ghép. Có thể trao đổi thêm về phòng và chi phí."
      : "Mình đang tìm bạn cùng thuê phòng. Có thể trao đổi thêm về khu vực và nhu cầu ở ghép."
    : undefined);
  const fields: Partial<ListingDraftFields> = { kind, title, area, price, slots, move_in, description };

  const suggestion = consent && kind && await callModel<{ title: string; description: string }>(db, userId, {
    task: "assistant-listing-draft",
    system: "Viết tiêu đề và mô tả tin ở ghép bằng tiếng Việt. Chỉ dùng dữ kiện có trong đầu vào. Không bịa tiện nghi, giá, ngày, địa chỉ, số chỗ hoặc thông tin liên hệ. Không suy đoán thuộc tính nhạy cảm, nhân cách hay độ an toàn của người khác.",
    payload: { loai_tin: kind, khu_vuc: knownArea, gia_moi_nguoi: price, so_cho: slots, ngay_vao: move_in },
    schema: {
      type: "OBJECT", required: ["title", "description"],
      properties: { title: { type: "STRING" }, description: { type: "STRING" } },
    },
    validate(value) {
      if (!value || typeof value !== "object" || !("title" in value) || !("description" in value) ||
          typeof value.title !== "string" || typeof value.description !== "string") return null;
      const title = value.title.trim();
      const description = value.description.trim();
      if (title.length < 8 || title.length > 100 || description.length < 15 || description.length > 1200 ||
          scrubPII(title + "\n" + description).removed.length) return null;
      return { title, description };
    },
  });
  if (suggestion) {
    fields.title = suggestion.data.title;
    if (!/mô tả\s*:/i.test(scrubbed)) fields.description = suggestion.data.description;
  }
  return { fields, source: suggestion ? "model" as const : "rules" as const };
}
