# Quy tắc làm việc cho Agents / Codex — ROOMMATE-MATCH AI

Tài liệu đặc tả sản phẩm đầy đủ nằm tại `PRD.md`. Quy tắc dưới đây đồng bộ với `CLAUDE.md`.

## Bối cảnh & Phạm vi
- **Sản phẩm:** ROOMMATE-MATCH AI — hỗ trợ sinh viên tìm bạn ở ghép tại Hà Nội; đợt thử nghiệm đầu tiên tập trung tại Hà Đông (ưu tiên PTIT và các trường đại học lân cận).
- **Happy Path 5 bước:** Mở liên kết mời → Đồng ý hiển thị hồ sơ → Hoàn thành hồ sơ → Xem gợi ý phù hợp (tách riêng 0, 1 và từ 2 hồ sơ) → Gửi lời mời (kèm chấp nhận/từ chối) hoặc bỏ qua.
- **Nguyên tắc phạm vi:** Giữ đối chiếu thủ công và nội dung giải thích bản B do nhóm chuẩn bị kèm dòng công bố minh bạch; không tự chuyển thành ghép tự động bằng AI. Không thêm thanh toán, xác minh danh tính hoặc nhắn tin; không xóa hoặc sửa chức năng hiện có ngoài phạm vi nếu không cần cho Happy Path.
- **Phân nhóm A/B:** Chỉ phân bổ ngẫu nhiên gần 1:1 vào đúng một phiên bản (A hoặc B) khi có từ 2 hồ sơ phù hợp và giữ cố định phiên bản đã chia; không đưa nhóm 0 hoặc 1 hồ sơ vào so sánh A/B.
- **Ưu tiên nền tảng:** Ưu tiên tự hoàn thành luồng trên điện thoại; chỉ yêu cầu sửa máy tính nếu có lỗi cản trở Happy Path.

## Vai trò, Bảo mật & Kiểm chứng
- **Rà soát độc lập (Codex):** Hoạt động ở chế độ chỉ đọc (không sửa mã, không ghi đè thay đổi của công cụ triển khai chính), đối chiếu `PRD.md` với mã và kiểm thử, báo lỗi kèm bằng chứng và bước tái hiện; tách rõ điều đã xác nhận khỏi điều chưa thể xác minh.
- **Ngăn xếp cố định:** Giữ TypeScript, Node.js 24, Express 5, REST API, SQLite cục bộ, Turso (libSQL) trực tuyến và Vercel.
- **Cô lập dữ liệu & Quyền riêng tư:** Mọi phát triển thử nghiệm chạy trên nhánh riêng (`pilot-prd`) và cơ sở dữ liệu riêng, tách biệt khỏi cơ sở dữ liệu đang chứa 32 tài khoản demo. Hồ sơ chưa đồng ý không được đưa vào đối chiếu và không được lọt vào luồng khám phá hay trợ lý tìm kiếm công khai. Thông tin liên hệ (email tài khoản) tuyệt đối không hiển thị trước khi cả hai bên đồng ý.
- **Bảo mật kho mã:** Không đưa bí mật, khóa truy cập, tệp `.env` hoặc dữ liệu người dùng thật vào mã nguồn, báo cáo hay GitHub.
- **Lệnh kiểm chứng chuẩn:** Kiểm tra từng phần nhỏ theo kế hoạch đã duyệt; xác nhận `npm test`, `npm run build` và `npm run build:vercel` chạy thành công trước khi chốt hoàn tất.
