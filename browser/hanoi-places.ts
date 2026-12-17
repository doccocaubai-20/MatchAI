// Shared Hanoi university landmarks, transit stations, and old/new ward search aliases.
// Imported by both src/server.ts (search expansion) and browser UI modules (quick chips & map).

export interface HanoiLandmark {
  id: string;
  shortName: string;
  name: string;
  area: "Hà Đông" | "Thanh Xuân" | "Cầu Giấy" | "Hai Bà Trưng";
  lat: number;
  lng: number;
  kind: "university" | "metro";
  searchQuery: string;
}

export const HANOI_UNIVERSITIES: readonly HanoiLandmark[] = [
  {
    id: "ptit",
    shortName: "PTIT",
    name: "Học viện Công nghệ Bưu chính Viễn thông (PTIT)",
    area: "Hà Đông",
    lat: 20.9809,
    lng: 105.7874,
    kind: "university",
    searchQuery: "PTIT",
  },
  {
    id: "hau",
    shortName: "ĐH Kiến Trúc",
    name: "Đại học Kiến trúc Hà Nội",
    area: "Hà Đông",
    lat: 20.9803,
    lng: 105.7889,
    kind: "university",
    searchQuery: "Kiến Trúc",
  },
  {
    id: "hanu",
    shortName: "ĐH Hà Nội",
    name: "Đại học Hà Nội (HANU)",
    area: "Thanh Xuân",
    lat: 20.9889,
    lng: 105.7948,
    kind: "university",
    searchQuery: "ĐH Hà Nội",
  },
  {
    id: "vnu-tx",
    shortName: "KHTN / Nhân Văn",
    name: "ĐH Khoa học Tự nhiên và XHNV (Nguyễn Trãi)",
    area: "Thanh Xuân",
    lat: 20.9951,
    lng: 105.808,
    kind: "university",
    searchQuery: "Thanh Xuân",
  },
  {
    id: "vnu-cg",
    shortName: "ĐH Quốc Gia",
    name: "Đại học Quốc gia Hà Nội (Xuân Thủy)",
    area: "Cầu Giấy",
    lat: 21.0378,
    lng: 105.7826,
    kind: "university",
    searchQuery: "Cầu Giấy",
  },
  {
    id: "hust",
    shortName: "ĐH Bách Khoa",
    name: "Đại học Bách khoa Hà Nội",
    area: "Hai Bà Trưng",
    lat: 21.0054,
    lng: 105.8431,
    kind: "university",
    searchQuery: "Bách Khoa",
  },
];

export const HANOI_TRANSIT_STATIONS: readonly HanoiLandmark[] = [
  {
    id: "ga-phung-khoang",
    shortName: "Ga Phùng Khoang",
    name: "Ga tàu điện Phùng Khoang (Cát Linh – Hà Đông)",
    area: "Hà Đông",
    lat: 20.9866,
    lng: 105.7932,
    kind: "metro",
    searchQuery: "Phùng Khoang",
  },
  {
    id: "ga-van-quan",
    shortName: "Ga Văn Quán",
    name: "Ga tàu điện Văn Quán (Cát Linh – Hà Đông)",
    area: "Hà Đông",
    lat: 20.9768,
    lng: 105.785,
    kind: "metro",
    searchQuery: "Văn Quán",
  },
  {
    id: "ga-ha-dong",
    shortName: "Ga Hà Đông",
    name: "Ga tàu điện Hà Đông (Cát Linh – Hà Đông)",
    area: "Hà Đông",
    lat: 20.9708,
    lng: 105.7794,
    kind: "metro",
    searchQuery: "Hà Đông",
  },
  {
    id: "ga-la-khe",
    shortName: "Ga La Khê",
    name: "Ga tàu điện La Khê (Cát Linh – Hà Đông)",
    area: "Hà Đông",
    lat: 20.9647,
    lng: 105.7689,
    kind: "metro",
    searchQuery: "La Khê",
  },
  {
    id: "ga-vanh-dai-3",
    shortName: "Ga Vành đai 3",
    name: "Ga tàu điện Vành đai 3 (Nguyễn Trãi)",
    area: "Thanh Xuân",
    lat: 20.9927,
    lng: 105.8027,
    kind: "metro",
    searchQuery: "Thanh Xuân",
  },
  {
    id: "ga-thuong-dinh",
    shortName: "Ga Thượng Đình",
    name: "Ga tàu điện Thượng Đình",
    area: "Thanh Xuân",
    lat: 20.9977,
    lng: 105.8118,
    kind: "metro",
    searchQuery: "Thượng Đình",
  },
];

// Old and post-2025 administrative ward/neighborhood aliases for Hanoi student hubs.
const HANOI_ALIAS_GROUPS: readonly (readonly string[])[] = [
  ["mộ lao", "mỗ lao", "đại mỗ", "mo lao", "dai mo"],
  ["văn quán", "phúc la", "yết kiêu", "van quan", "phuc la"],
  ["triều khúc", "tân triều", "thanh liệt", "trieu khuc", "tan trieu", "thanh liet"],
  ["phùng khoang", "trung văn", "đại mỗ", "phung khoang", "trung van"],
  ["chiến thắng", "trần phú", "văn quán", "chien thang"],
  ["la khê", "vạn phúc", "dương nội", "kiến hưng", "yên nghĩa", "hà đông", "ha dong"],
  ["nhân chính", "thượng đình", "khương trung", "khương đình", "hạ đình", "thanh xuân", "thanh xuan"],
  ["dịch vọng", "dịch vọng hậu", "mai dịch", "yên hòa", "trung hòa", "quan hoa", "xuân thủy", "cầu giấy", "cau giay"],
  ["ptit", "bưu chính", "học viện bưu chính", "mộ lao", "mỗ lao", "hà đông"],
  ["kiến trúc", "đh kiến trúc", "hau", "văn quán", "mộ lao", "mỗ lao", "hà đông"],
  ["đh hà nội", "hanu", "phùng khoang", "triều khúc", "trung văn", "thanh xuân"],
  ["quốc gia", "đh quốc gia", "vnu", "xuân thủy", "dịch vọng", "cầu giấy"],
];

export function stripVnAccents(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

/**
 * Expand a folded query into related Hanoi old/new ward and school keywords (max 8 terms)
 * so searching e.g. "Mộ Lao", "Đại Mỗ", "PTIT", or "Thanh Liệt" matches relevant listings.
 */
export function expandHanoiSearchTerms(foldedQuery: string): string[] {
  const q = foldedQuery.trim().toLowerCase();
  if (!q) return [];
  const plain = stripVnAccents(q);
  const out = new Set<string>([q]);
  if (plain && plain !== q) out.add(plain);

  for (const group of HANOI_ALIAS_GROUPS) {
    const matched = group.some((alias) => {
      const aPlain = stripVnAccents(alias);
      return q === alias || plain === aPlain || q.includes(alias) || (aPlain.length >= 4 && plain.includes(aPlain));
    });
    if (matched) {
      for (const alias of group) {
        out.add(alias);
        if (out.size >= 8) break;
      }
    }
    if (out.size >= 8) break;
  }
  return [...out].slice(0, 8);
}

interface AreaCoordDef {
  keywords: readonly string[];
  lat: number;
  lng: number;
  label: string;
}

const AREA_COORDS: readonly AreaCoordDef[] = [
  { keywords: ["mộ lao", "mỗ lao", "mo lao", "ptit", "bưu chính"], lat: 20.9788, lng: 105.7848, label: "Mộ Lao · Hà Đông" },
  { keywords: ["văn quán", "van quan", "kiến trúc", "chiến thắng", "phúc la"], lat: 20.9746, lng: 105.7906, label: "Văn Quán · Hà Đông" },
  { keywords: ["triều khúc", "trieu khuc", "tân triều", "thanh liệt"], lat: 20.9838, lng: 105.7985, label: "Triều Khúc · Thanh Xuân" },
  { keywords: ["phùng khoang", "phung khoang", "trung văn", "đại mỗ", "hanu", "đh hà nội"], lat: 20.9882, lng: 105.7924, label: "Phùng Khoang · Đại Mỗ" },
  { keywords: ["la khê", "la khe", "vạn phúc", "dương nội"], lat: 20.9675, lng: 105.7684, label: "La Khê · Hà Đông" },
  { keywords: ["yên nghĩa", "yen nghia", "kiến hưng"], lat: 20.9554, lng: 105.7568, label: "Yên Nghĩa · Hà Đông" },
  { keywords: ["nhân chính", "nhan chinh", "thượng đình", "khương trung", "khương đình", "hạ đình"], lat: 20.9968, lng: 105.8095, label: "Nhân Chính · Thanh Xuân" },
  { keywords: ["xuân thủy", "xuan thuy", "dịch vọng", "mai dịch", "quốc gia"], lat: 21.0366, lng: 105.7852, label: "Xuân Thủy · Cầu Giấy" },
  { keywords: ["yên hòa", "yen hoa", "trung hòa", "quan hoa"], lat: 21.0218, lng: 105.7966, label: "Yên Hòa · Cầu Giấy" },
  { keywords: ["hà đông", "ha dong"], lat: 20.9718, lng: 105.7788, label: "Hà Đông" },
  { keywords: ["thanh xuân", "thanh xuan"], lat: 20.9936, lng: 105.8048, label: "Thanh Xuân" },
  { keywords: ["cầu giấy", "cau giay"], lat: 21.0313, lng: 105.7938, label: "Cầu Giấy" },
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function estimateRoomLocation(
  id: string,
  area: string,
  title: string,
): { lat: number; lng: number; label: string } {
  const haystack = stripVnAccents(`${area} ${title}`);
  let base: AreaCoordDef = AREA_COORDS[9];
  for (const def of AREA_COORDS) {
    if (def.keywords.some((kw) => haystack.includes(stripVnAccents(kw)))) {
      base = def;
      break;
    }
  }
  const seed = hashSeed(id || haystack);
  const angle = ((seed % 360) * Math.PI) / 180;
  const dist = 0.0012 + ((seed >> 8) % 18) * 0.00014;
  return {
    lat: Number((base.lat + Math.sin(angle) * dist).toFixed(5)),
    lng: Number((base.lng + Math.cos(angle) * dist).toFixed(5)),
    label: base.label,
  };
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistanceLabel(km: number): string {
  if (km < 1) return `~${Math.max(100, Math.round((km * 1000) / 50) * 50)} m`;
  return `~${km.toFixed(1).replace(".", ",")} km`;
}

export function nearestUniversityForListing(
  id: string,
  area: string,
  title: string,
): { university: HanoiLandmark; distanceKm: number; label: string } {
  const pos = estimateRoomLocation(id, area, title);
  let best = HANOI_UNIVERSITIES[0];
  let bestKm = Infinity;
  for (const uni of HANOI_UNIVERSITIES) {
    const d = haversineKm(pos.lat, pos.lng, uni.lat, uni.lng);
    if (d < bestKm) {
      bestKm = d;
      best = uni;
    }
  }
  return {
    university: best,
    distanceKm: bestKm,
    label: `${formatDistanceLabel(bestKm)} tới ${best.shortName}`,
  };
}

export function formatCompactPriceVnd(vnd: number): string {
  if (vnd <= 0) return "0đ";
  if (vnd >= 1_000_000) {
    const tr = vnd / 1_000_000;
    const text = Number.isInteger(tr) ? String(tr) : tr.toFixed(1).replace(".", ",");
    return `${text} triệu`;
  }
  return `${Math.round(vnd / 1000).toLocaleString("vi-VN")}k`;
}

export function buildGoogleMapsUrl(area: string): string {
  const q = `${area.trim() || "Hà Đông"}, Hà Nội`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export interface QuickChipDef {
  label: string;
  query?: string;
  area?: string;
  maxPrice?: string;
  listingType?: string;
  freeOnly?: boolean;
  category?: string;
}

export const HERO_LANDMARK_CHIPS: readonly QuickChipDef[] = [
  { label: "Gần PTIT", query: "PTIT" },
  { label: "Gần ĐH Kiến Trúc", query: "Kiến Trúc" },
  { label: "Gần ĐH Hà Nội", query: "ĐH Hà Nội" },
  { label: "Mộ Lao", query: "Mộ Lao" },
  { label: "Triều Khúc", query: "Triều Khúc" },
  { label: "Cầu Giấy", query: "Cầu Giấy" },
];

export const LISTING_QUICK_CHIPS: readonly QuickChipDef[] = [
  { label: "Gần PTIT", query: "PTIT" },
  { label: "Gần Kiến Trúc", query: "Kiến Trúc" },
  { label: "Mộ Lao / Đại Mỗ", query: "Mộ Lao" },
  { label: "Triều Khúc / Thanh Liệt", query: "Triều Khúc" },
  { label: "Cầu Giấy", query: "Cầu Giấy" },
  { label: "Dưới 2,5 triệu", maxPrice: "2500000" },
  { label: "Cho nuôi thú cưng", query: "thú cưng" },
  { label: "Nhận xe điện", query: "xe điện" },
  { label: "Có điều hòa", query: "điều hòa" },
];

export const LISTING_BUDGET_PRESETS: readonly { label: string; value: string }[] = [
  { label: "Mọi mức giá", value: "" },
  { label: "Dưới 2 triệu", value: "2000000" },
  { label: "Dưới 2,5 triệu", value: "2500000" },
  { label: "Dưới 3,5 triệu", value: "3500000" },
  { label: "Dưới 5 triệu", value: "5000000" },
];

export const PASS_QUICK_CHIPS: readonly QuickChipDef[] = [
  { label: "Đồ tặng 0đ", freeOnly: true },
  { label: "Dưới 500k", maxPrice: "500000" },
  { label: "Hà Đông", query: "Hà Đông" },
  { label: "Thanh Xuân", query: "Thanh Xuân" },
  { label: "Cầu Giấy", query: "Cầu Giấy" },
  { label: "Bàn học", category: "study" },
  { label: "Điện gia dụng", category: "appliance" },
];

export const PASS_BUDGET_PRESETS: readonly { label: string; value: string }[] = [
  { label: "Mọi mức giá", value: "" },
  { label: "Dưới 200k", value: "200000" },
  { label: "Dưới 500k", value: "500000" },
  { label: "Dưới 1 triệu", value: "1000000" },
  { label: "Dưới 2 triệu", value: "2000000" },
];

export const DISCOVER_QUICK_CHIPS: readonly QuickChipDef[] = [
  { label: "Hà Đông", area: "Hà Đông" },
  { label: "Thanh Xuân", area: "Thanh Xuân" },
  { label: "Cầu Giấy", area: "Cầu Giấy" },
  { label: "Sinh viên PTIT", query: "PTIT" },
  { label: "Dưới 2,5 triệu", maxPrice: "2500" },
];

export const DISCOVER_BUDGET_PRESETS: readonly { label: string; value: number }[] = [
  { label: "Mọi ngân sách", value: 0 },
  { label: "Dưới 2 triệu", value: 2000 },
  { label: "Dưới 2,5 triệu", value: 2500 },
  { label: "Dưới 3,5 triệu", value: 3500 },
  { label: "Dưới 5 triệu", value: 5000 },
];
