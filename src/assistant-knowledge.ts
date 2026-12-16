import { caseFold } from "unicode-case-folding";
import { PLAN_BY_ID } from "./db.js";

function formatVnd(amount: number): string {
  return `${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}đ`;
}

export interface KnowledgeEntry {
  id: string;
  title: string;
  category: string;
  content: string;
  source: string;
  keywords: string[];
}

export const KNOWLEDGE_BASE: KnowledgeEntry[] = [
  {
    id: "invites",
    title: "Thời hạn và cơ chế hoàn lượt của lời mời kết nối",
    category: "Lời mời và kết nối",
    content:
      "Lời mời kết nối trên RoommateMatch có thời hạn 48 giờ. " +
      "Nếu sau 48 giờ người nhận không phản hồi, lời mời sẽ tự động hết hạn (trạng thái expired) và hệ thống tự động hoàn lại lượt kết nối cho người gửi. " +
      "Người nhận có thể bấm Chấp nhận hoặc Từ chối (kèm lý do khảo sát ẩn danh). " +
      "Khi lời mời được chấp nhận hai chiều, tính năng Trò chuyện (Chat), Thử sống chung trước (mô phỏng tình huống) và Thỏa thuận sống chung sẽ được mở. " +
      "Trong Trợ lý RoommateMatch, chọn Soạn tin nhắn hoặc nhập tên người đã kết nối và chủ đề. Kiểm tra người nhận, sửa bản nháp nếu cần rồi bấm Xác nhận gửi.",
    source: "HUONG_DAN_TINH_NANG.md (Mục Kết nối) & README_BAT_DAU.md",
    keywords: [
      "lời mời",
      "hết hạn",
      "thời hạn",
      "48 giờ",
      "48h",
      "hoàn lượt",
      "tự động hoàn",
      "lời mời hết hạn khi nào",
      "kết nối",
      "phản hồi",
      "chấp nhận",
      "từ chối",
    ],
  },
  {
    id: "matching",
    title: "Quy tắc ghép đôi và cách tính điểm tương thích hai chiều",
    category: "Khám phá và ghép đôi",
    content:
      "RoommateMatch ghép đôi dựa trên nguyên tắc tương thích hai chiều (bạn chấp nhận họ và họ chấp nhận bạn) gồm 2 phần: " +
      "1. Điều kiện bắt buộc (điều kiện cứng - nếu không đạt sẽ ghi rõ lý do chưa phù hợp): cùng khu vực tìm kiếm, ngân sách giao nhau, ngày chuyển vào lệch không quá 45 ngày, không xung đột hút thuốc/thú cưng, phù hợp giới tính mong muốn, và mức chấp nhận thói quen của cả hai bên đều từ 65% trở lên. " +
      "2. Điểm xếp hạng có tối đa 90 điểm nền: mức chấp nhận hai chiều 32 điểm, thói quen giống nhau 20, ngân sách giao nhau 14, ngày chuyển vào gần nhau 10 và tình huống sống chung 14. Nếu chưa có câu trả lời chung, phần tình huống tính ở mức trung tính 7 điểm. Ít câu trả lời cũng được làm dịu về mức trung tính. " +
      "3. Cùng trường và cơ sở cộng 4 điểm, hai cơ sở gần cộng 3, khu vực lân cận cộng 1, khu vực xa trừ 4. Hệ thống so theo cụm cơ sở. Cùng quê cộng 2 điểm, khác quê hoặc thiếu thông tin không đổi điểm. Điểm hỗ trợ xếp hạng hồ sơ và nên được xem cùng phần giải thích trước khi quyết định ở ghép. " +
      "Chỉ hiển thị các hồ sơ còn hoạt động trong vòng 72 giờ gần đây.",
    source: "HUONG_DAN_TINH_NANG.md (Mục Khám phá) & README_BAT_DAU.md",
    keywords: [
      "cách ghép đôi",
      "tính điểm",
      "điểm tương thích",
      "điều kiện ghép",
      "chưa phù hợp",
      "thói quen",
      "hai chiều",
      "ngân sách",
      "khu vực",
      "hút thuốc",
      "thú cưng",
      "cùng trường",
      "quê quán",
      "cơ sở học",
      "72 giờ",
    ],
  },
  {
    id: "limits",
    title: "Hạn mức lượt kết nối và quyền lợi các gói dịch vụ",
    category: "Gói dịch vụ và hạn mức",
    content:
      "RoommateMatch cung cấp 4 gói dịch vụ: " +
      `- Gói Basic (${formatVnd(PLAN_BY_ID.basic.price)}): Tạo 01 hồ sơ, 01 nhu cầu, xem giải thích matching, tối đa ${PLAN_BY_ID.basic.invites} lời mời chủ động/${PLAN_BY_ID.basic.invite_window_days} ngày, dùng checklist cơ bản (${PLAN_BY_ID.basic.validity_label}). ` +
      `- Gói Advance (${formatVnd(PLAN_BY_ID.advance.price)}): Tối đa ${PLAN_BY_ID.advance.invites} lời mời chủ động; bộ lọc nâng cao; theo dõi kết nối; xuất 01 thỏa thuận PDF (${PLAN_BY_ID.advance.validity_label}). ` +
      `- Gói Premium (${formatVnd(PLAN_BY_ID.premium.price)}): Tối đa ${PLAN_BY_ID.premium.invites} lời mời; mô phỏng 8 tình huống; so sánh 03 ứng viên; xuất thỏa thuận/nhắc kiểm tra ngày 7/30 (${PLAN_BY_ID.premium.validity_label}). ` +
      `- Gói Chủ nhà (${formatVnd(PLAN_BY_ID.landlord.price)}): Tối đa 05 tin chỗ trống, bảng quản lý trạng thái, nhắc xác nhận 72h, thống kê liên hệ và yêu cầu; tối đa ${PLAN_BY_ID.landlord.invites} lời mời chủ động/${PLAN_BY_ID.landlord.invite_window_days} ngày (${PLAN_BY_ID.landlord.validity_label}). ` +
      "Lời mời bị hết hạn sau 48 giờ hoặc bị hủy sẽ được hoàn lại lượt kết nối. " +
      "Về hạn mức AI (Gemini): giới hạn 5 lượt/tài khoản/ngày và 50 lượt/ngày cho toàn hệ thống. Khi hết lượt AI hoặc không có key, ứng dụng tự động dùng gợi ý theo quy tắc (fallback rules). " +
      "Nâng cấp gói: gửi yêu cầu trong mục Gói dịch vụ để quản trị viên duyệt; có thể dùng Room Credit từ việc giới thiệu bạn bè để giảm phí.",
    source: "HUONG_DAN_TINH_NANG.md (Mục Gói dịch vụ) & README_BAT_DAU.md",
    keywords: [
      "hạn mức",
      "gói dịch vụ",
      "lượt kết nối",
      "lượt mời",
      "basic",
      "advance",
      "premium",
      "chủ nhà",
      "landlord",
      "hết lượt",
      "lượt ai",
      "5 lượt",
      "nâng cấp gói",
      "room credit",
    ],
  },
  {
    id: "listings",
    title: "Tin ở ghép và cảnh báo an toàn phòng trọ",
    category: "Tin ở ghép",
    content:
      "Mục Tìm trọ và tin ở ghép chuẩn hóa thông tin phòng trọ: " +
      "- Phân loại rõ: Tìm bạn ở ghép (đã có phòng / tìm người cùng thuê), Cho thuê nguyên phòng và Sang nhượng phòng trọ. " +
      "- Thông tin chuẩn hóa gồm: khu vực, tiền phòng, tiền cọc, giá điện/nước, phí dịch vụ ước tính, diện tích, tiện nghi và nội quy. Hệ thống tự ước tính tổng chi phí dự kiến/tháng và gợi ý các mục còn thiếu cần hỏi chủ nhà. " +
      "- Khách chưa đăng nhập có thể xem danh sách tin công khai, lọc theo khu vực/giá/loại hình và chia sẻ liên kết trực tiếp. " +
      "- Đăng nhập để tự đăng tin của mình, gửi lời mời kết nối trực tiếp từ tin đăng hoặc báo cáo tin vi phạm. " +
      "- Cảnh báo rủi ro an toàn: Tin có dấu hiệu lừa đảo (đòi chuyển cọc gấp, chỉ còn hôm nay...) sẽ hiển thị banner cảnh báo an toàn cho người xem. " +
      "- Để soạn bằng trợ lý, chọn Soạn tin ở ghép, nhập loại tin và các thông tin đã biết. Mở bản nháp để sửa, bổ sung mục còn trống và xác nhận đăng công khai.",
    source: "HUONG_DAN_TINH_NANG.md (Mục Tin ở ghép) & README_BAT_DAU.md",
    keywords: [
      "tin ở ghép",
      "đã có phòng",
      "tìm người cùng thuê",
      "đăng tin",
      "phòng trọ",
      "cảnh báo rủi ro",
      "lừa đảo",
      "đặt cọc",
      "công khai",
    ],
  },
  {
    id: "household",
    title: "Góc sống chung, quản lý chi phí và tính năng hiện có / dự kiến",
    category: "Góc sống chung",
    content:
      "Góc sống chung dành cho nhóm đã chấp nhận kết nối và chuyển về ở cùng nhau: " +
      "- Quản lý chi phí: Thêm hóa đơn chi tiêu chung (tiền nhà, điện nước, mạng...), hệ thống tự động chia đều 50/50 và tính toán rõ ràng ai đang nợ ai. " +
      "- Thỏa thuận sống chung: Tạo thỏa thuận các điều khoản sinh hoạt, hai bên ký điện tử, có thể in hoặc xuất PDF. " +
      "- Xác nhận chuyển vào: Hai bên bấm xác nhận ngày chính thức chuyển vào ở chung. " +
      "- Phân biệt rõ tính năng đang có và tính năng dự kiến: " +
      "  + Tính năng ĐANG CÓ: Sau khi xác nhận chuyển vào, hệ thống tự động hiển thị mốc thời gian nhắc nhở ngày thứ 7 và ngày thứ 30. " +
      "  + Tính năng DỰ KIẾN: Khảo sát check-in đánh giá mức độ hòa hợp tại mốc ngày 7 và ngày 30 hiện chưa mở (được lên kế hoạch cho phiên bản sau).",
    source: "HUONG_DAN_TINH_NANG.md (Mục Góc sống chung) & README_BAT_DAU.md",
    keywords: [
      "góc sống chung",
      "chi phí chung",
      "chia tiền",
      "hóa đơn",
      "50/50",
      "thỏa thuận",
      "xác nhận chuyển vào",
      "mốc ngày 7",
      "mốc ngày 30",
      "ngày 7",
      "ngày 30",
      "check-in",
      "khảo sát",
      "dự kiến",
      "chưa mở",
    ],
  },
  {
    id: "simulation",
    title: "Thử sống chung trước và Thỏa thuận sống chung",
    category: "Thử sống chung trước",
    content:
      "Trước khi chính thức thuê nhà chung, hai người có thể dùng tính năng 'Thử sống chung trước' trong khung Chat: " +
      "- Hai người trả lời riêng 3 tình huống sống thực tế (chọn theo các điểm lệch nhau nhiều nhất giữa hai hồ sơ). " +
      "- Sau khi cả hai hoàn thành, hệ thống mở hiển thị kết quả: điểm đã đồng ý, khác biệt cần bàn thảo kỹ và gợi ý dung hòa từ AI/quy tắc. " +
      "- Từ kết quả mô phỏng, hai người có thể tạo Thỏa thuận sống chung, sửa điều khoản, cả hai cùng ký điện tử và in lưu trữ.",
    source: "HUONG_DAN_TINH_NANG.md (Mục Kết nối) & README_BAT_DAU.md",
    keywords: [
      "thử sống chung",
      "thử sống chung trước",
      "mô phỏng",
      "tình huống",
      "dung hòa",
      "thỏa thuận sống chung",
      "ký",
    ],
  },
  {
    id: "profile_verification",
    title: "Hồ sơ cá nhân, xác minh giấy tờ và thời hạn hiển thị",
    category: "Hồ sơ và an toàn",
    content:
      "Hồ sơ RoommateMatch bảo vệ tính riêng tư và độ an toàn: " +
      "- Thông tin gồm: ngân sách, khu vực, ngày chuyển, thói quen sinh hoạt (giờ ngủ, sạch sẽ, đón khách, thú cưng) và trọng số ưu tiên. " +
      "- Xác minh giấy tờ là tùy chọn trong Hồ sơ của tôi. Quản trị viên đối chiếu họ tên và trường trên thẻ sinh viên hoặc giấy chứng nhận nhập học để cấp huy hiệu sinh viên. Với CCCD, quản trị viên chỉ đối chiếu họ tên. Che số định danh, ảnh chân dung, ngày sinh, địa chỉ, mã QR và thông tin không cần đối chiếu trước khi gửi. Ảnh bị xóa khi xử lý, khi rút yêu cầu hoặc khi hết hạn sau 7 ngày. " +
      "- Thời hạn hiển thị hồ sơ (Freshness): Hồ sơ tự động tạm ẩn sau 72 giờ không hoạt động để tránh liên hệ người không còn nhu cầu; người dùng chỉ cần bấm 'Vẫn đang tìm' để gia hạn thêm 72 giờ.",
    source: "HUONG_DAN_TINH_NANG.md (Mục Hồ sơ của tôi) & README_BAT_DAU.md",
    keywords: [
      "hồ sơ",
      "xác thực sinh viên",
      "thẻ sinh viên",
      "xác minh giấy tờ",
      "giấy chứng nhận nhập học",
      "cccd",
      "72 giờ",
      "vẫn đang tìm",
      "tươi mới",
      "tạm ẩn",
    ],
  },
  {
    id: "pass_items",
    title: "Chợ Pass đồ sinh viên và chuyển trọ",
    category: "Chợ Pass đồ",
    content:
      "Chợ Pass đồ giúp sinh viên và người ở ghép nhượng lại hoặc tặng đồ dùng phòng trọ gần khu vực (bàn học, ghế, tủ lạnh mini, quạt, bếp từ, đệm, giá phơi...). " +
      "- Ai cũng có thể xem và lọc đồ pass theo khu vực, danh mục, tình trạng, mức giá hoặc mục Tặng miễn phí. " +
      "- Người đã đăng nhập có thể đăng tối đa 10 món đang mở, dùng tính năng gợi ý khoảng giá pass hợp lý, đổi trạng thái (Còn đồ / Đang giữ gạch / Đã pass) và nhận lời nhắn hỏi mua ngay trong ứng dụng. " +
      "- Hệ thống tự động gắn lưu ý an toàn nếu tin đăng hoặc lời nhắn có dấu hiệu đòi cọc chuyển khoản trước khi xem đồ trực tiếp.",
    source: "HUONG_DAN_TINH_NANG.md (Chợ Pass đồ)",
    keywords: [
      "pass đồ",
      "pass do",
      "thanh lý",
      "chợ pass",
      "đồ cũ",
      "tặng đồ",
      "nội thất",
      "bàn học",
      "tủ lạnh",
      "chuyển trọ",
    ],
  },
];

export function assistantHelpUrl(id: string) {
  return `/api/assistant/help/${id}`;
}

export function assistantHelpPage(id: string) {
  const entry = KNOWLEDGE_BASE.find((item) => item.id === id);
  if (!entry) return undefined;
  const html = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const title = html(entry.title);
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · RoommateMatch</title>
  <style>
    body { margin: 0; background: #f7f9f8; color: #172c27; font: 1rem/1.65 system-ui, sans-serif; }
    main { max-width: 42rem; margin: auto; padding: 2rem 1.25rem; }
    h1 { line-height: 1.25; }
    a { color: #08685a; }
  </style>
</head>
<body>
  <main>
    <a href="/">RoommateMatch</a>
    <h1>${title}</h1>
    <p>${html(entry.content)}</p>
  </main>
</body>
</html>`;
}

export function stripVietnameseDiacritics(str: string): string {
  return caseFold(str.normalize("NFD"))
    .replace(/\p{M}/gu, "")
    .replaceAll("đ", "d");
}

export function searchKnowledge(
  query: string,
  threshold = 0.2,
): Array<{ entry: KnowledgeEntry; score: number }> {
  const qRaw = caseFold(query.trim());
  const qFolded = stripVietnameseDiacritics(query.trim());
  if (!qFolded) return [];

  const qTokensRaw = qRaw.split(/\s+/).filter((t) => t.length > 1);
  const qTokensFolded = qFolded.split(/\s+/).filter((t) => t.length > 1);

  const results: Array<{ entry: KnowledgeEntry; score: number }> = [];

  for (const entry of KNOWLEDGE_BASE) {
    let score = 0;
    const titleRaw = caseFold(entry.title);
    const titleFolded = stripVietnameseDiacritics(entry.title);
    const contentRaw = caseFold(entry.content);
    const contentFolded = stripVietnameseDiacritics(entry.content);

    // Exact title or keyword matches
    for (const kw of entry.keywords) {
      const kwRaw = caseFold(kw);
      const kwFolded = stripVietnameseDiacritics(kw);
      if (qRaw.includes(kwRaw) || qFolded.includes(kwFolded)) {
        score += 0.45;
      }
    }

    if (titleRaw.includes(qRaw) || titleFolded.includes(qFolded)) {
      score += 0.5;
    }

    // Token matches in title
    let titleTokenMatches = 0;
    for (const tok of qTokensFolded) {
      if (titleFolded.includes(tok)) titleTokenMatches++;
    }
    if (qTokensFolded.length > 0) {
      score += (titleTokenMatches / qTokensFolded.length) * 0.4;
    }

    // Token matches in content
    let contentTokenMatches = 0;
    for (const tok of qTokensFolded) {
      if (contentFolded.includes(tok)) contentTokenMatches++;
    }
    if (qTokensFolded.length > 0) {
      score += (contentTokenMatches / qTokensFolded.length) * 0.3;
    }

    if (score >= threshold) {
      results.push({ entry, score });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}
