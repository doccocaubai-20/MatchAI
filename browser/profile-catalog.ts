// Each option identifies one Hanoi campus. Zones are coarse groups of nearby
// campuses, not road distances or estimates of a commute.
export const SCHOOL_CAMPUSES = [
  { value: "PTIT", label: "Học viện Công nghệ Bưu chính Viễn thông (PTIT) · Hà Đông", zone: "nguyen-trai",
    aliases: ["Học viện Công nghệ Bưu chính Viễn thông", "Học viện Bưu chính Viễn thông", "Học viện Bưu chính"] },
  { value: "Đại học Kiến trúc", label: "Đại học Kiến trúc Hà Nội · Nguyễn Trãi", zone: "nguyen-trai",
    aliases: ["ĐH Kiến trúc", "Đại học Kiến trúc Hà Nội", "HAU"] },
  { value: "Học viện An ninh", label: "Học viện An ninh nhân dân · Trần Phú", zone: "nguyen-trai",
    aliases: ["Học viện An ninh nhân dân", "HV An ninh"] },
  { value: "Đại học Hà Nội", label: "Đại học Hà Nội (HANU) · Nguyễn Trãi", zone: "nguyen-trai",
    aliases: ["ĐH Hà Nội", "HANU"] },
  { value: "Đại học Phenikaa", label: "Đại học Phenikaa · Nguyễn Trác", zone: "duong-noi",
    aliases: ["Phenikaa", "Trường Đại học Phenikaa"] },
  { value: "Đại học Đại Nam", label: "Đại học Đại Nam · Phố Xốm", zone: "pho-xom",
    aliases: ["ĐH Đại Nam", "DNU"] },
  { value: "Đại học Sư phạm Hà Nội", label: "Đại học Sư phạm Hà Nội · Xuân Thủy", zone: "xuan-thuy",
    aliases: ["HNUE", "ĐH Sư phạm Hà Nội"] },
  { value: "Đại học Ngoại ngữ - ĐHQGHN", label: "Đại học Ngoại ngữ - ĐHQGHN (ULIS) · Phạm Văn Đồng", zone: "xuan-thuy",
    aliases: ["ULIS", "ĐH Ngoại ngữ"] },
  { value: "Đại học Thương mại", label: "Đại học Thương mại (TMU) · Hồ Tùng Mậu", zone: "ho-tung-mau",
    aliases: ["TMU", "ĐH Thương mại"] },
  { value: "Đại học Công nghiệp Hà Nội", label: "Đại học Công nghiệp Hà Nội (HaUI) · Minh Khai", zone: "minh-khai",
    aliases: ["HaUI", "ĐH Công nghiệp Hà Nội"] },
  { value: "Đại học Giao thông vận tải", label: "Đại học Giao thông vận tải (UTC) · Cầu Giấy", zone: "lang",
    aliases: ["UTC", "ĐH Giao thông vận tải"] },
  { value: "Đại học Ngoại thương", label: "Đại học Ngoại thương (FTU) · Chùa Láng", zone: "lang",
    aliases: ["FTU", "Ngoại thương", "ĐH Ngoại thương"] },
  { value: "Đại học Bách Khoa", label: "Đại học Bách khoa Hà Nội (HUST) · Đại Cồ Việt", zone: "bach-mai",
    aliases: ["Bách Khoa", "HUST", "Đại học Bách khoa Hà Nội"] },
  { value: "Đại học Kinh tế Quốc dân", label: "Đại học Kinh tế Quốc dân (NEU) · Giải Phóng", zone: "bach-mai",
    aliases: ["NEU", "Kinh tế Quốc dân", "ĐH Kinh tế Quốc dân"] },
] as const;

export const NO_SCHOOL = "Đi làm";
export const OTHER_SCHOOL = "Trường ngoài danh mục";

// Current provinces and centrally governed cities (Nghị quyết 202/2025/QH15).
export const HOMETOWNS = [
  "An Giang", "Bắc Ninh", "Cà Mau", "Cần Thơ", "Cao Bằng", "Đà Nẵng", "Đắk Lắk", "Điện Biên",
  "Đồng Nai", "Đồng Tháp", "Gia Lai", "Hà Nội", "Hà Tĩnh", "Hải Phòng", "Huế", "Hưng Yên",
  "Khánh Hòa", "Lai Châu", "Lâm Đồng", "Lạng Sơn", "Lào Cai", "Nghệ An", "Ninh Bình",
  "Phú Thọ", "Quảng Ngãi", "Quảng Ninh", "Quảng Trị", "Sơn La", "Tây Ninh", "Thái Nguyên",
  "Thanh Hóa", "Thành phố Hồ Chí Minh", "Tuyên Quang", "Vĩnh Long",
] as const;

// Preserve these as distinct hometowns. Two former provinces can now share
// an administrative name without being the same hometown for the user.
export const FORMER_HOMETOWNS = [
  "Bà Rịa - Vũng Tàu", "Bạc Liêu", "Bắc Giang", "Bắc Kạn", "Bến Tre", "Bình Định", "Bình Dương",
  "Bình Phước", "Bình Thuận", "Đắk Nông", "Hà Giang", "Hà Nam", "Hải Dương", "Hậu Giang", "Hòa Bình",
  "Kiên Giang", "Kon Tum", "Long An", "Nam Định", "Ninh Thuận", "Phú Yên", "Quảng Bình", "Quảng Nam",
  "Sóc Trăng", "Thái Bình", "Thừa Thiên Huế", "Tiền Giang", "Trà Vinh", "Vĩnh Phúc", "Yên Bái",
] as const;

export function catalogKey(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("đ", "d")
    .trim().replace(/\s+/g, " ");
}

const schoolsByName = new Map(
  SCHOOL_CAMPUSES.flatMap((campus) =>
    [campus.value, campus.label, ...campus.aliases].map((name) => [catalogKey(name), campus] as const),
  ),
);
const hometownsByName = new Map<string, string>(
  [...HOMETOWNS, ...FORMER_HOMETOWNS].map((name) => [catalogKey(name), name]),
);
for (const name of ["TP HCM", "TP. HCM", "TP.HCM", "HCM", "Hồ Chí Minh"]) {
  hometownsByName.set(catalogKey(name), "Thành phố Hồ Chí Minh");
}

export function schoolCampus(value: string) {
  return schoolsByName.get(catalogKey(value));
}

export function catalogSchool(value: string) {
  const key = catalogKey(value);
  if (!key) return "";
  if (key === "di lam" || key === "nguoi di lam") return NO_SCHOOL;
  if (key === catalogKey(OTHER_SCHOOL)) return OTHER_SCHOOL;
  return schoolCampus(value)?.value;
}

export function catalogHometown(value: string) {
  const key = catalogKey(value);
  return key ? hometownsByName.get(key) : "";
}
