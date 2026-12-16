# Quy tắc làm việc cho Claude Code — ROOMMATE-MATCH AI

Tài liệu đặc tả sản phẩm đầy đủ nằm tại `PRD.md`. Luôn đối chiếu `PRD.md` trước khi đề xuất hoặc sửa mã.

## Bối cảnh & Phạm vi
- **Sản phẩm:** ROOMMATE-MATCH AI — hỗ trợ sinh viên tìm bạn ở ghép tại Hà Nội; đợt thử nghiệm đầu tiên tập trung tại Hà Đông (ưu tiên PTIT và các trường đại học lân cận).
- **Happy Path 5 bước cần giữ đúng:** Mở liên kết mời → Đồng ý hiển thị hồ sơ → Hoàn thành hồ sơ → Xem gợi ý phù hợp (0, 1 hoặc từ 2 hồ sơ) → Gửi lời mời (kèm chấp nhận/từ chối) hoặc bỏ qua.
- **Ưu tiên điện thoại:** Tối ưu luồng chính trên điện thoại; chỉ chỉnh trải nghiệm máy tính nếu có lỗi cản trở Happy Path.
- **Giữ nguyên phần mô phỏng:** Không tự chuyển đối chiếu thủ công thành ghép tự động bằng AI. Nội dung ghép và giải thích bản B do nhóm chuẩn bị thủ công và phải hiển thị rõ ghi chú minh bạch theo `PRD.md`.
- **Phân nhóm A/B:** Tách riêng trường hợp 0 và 1 hồ sơ phù hợp; chỉ phân ngẫu nhiên gần 1:1 vào đúng một phiên bản (A hoặc B) khi có từ 2 hồ sơ phù hợp và giữ cố định phiên bản đã chia.
- **Ngoài phạm vi:** Giữ nguyên các chức năng hiện có không liên quan; không xóa và không sửa chúng nếu không cần cho Happy Path; không thêm thanh toán, xác minh danh tính hay nhắn tin mới.

## Quy tắc kỹ thuật & Quy trình
- **Ngăn xếp cố định:** Giữ nguyên TypeScript, Node.js 24, Express 5, REST API, SQLite cục bộ, Turso (libSQL) trực tuyến và Vercel.
- **Triển khai từng phần nhỏ:** Trước khi sửa mã, kiểm tra kiến trúc hiện hành và liệt kê điểm khác biệt; đề xuất và thực hiện từng phần nhỏ theo thứ tự đã được Huy duyệt; không tự mở rộng phạm vi.
- **Phối hợp vai trò:** Chỉ Claude Code chỉnh sửa mã trong một lượt; Codex rà soát độc lập ở chế độ chỉ đọc để tránh ghi đè.
- **Cô lập dữ liệu & Môi trường thử:** Phát triển trên nhánh riêng (`pilot-prd`) và dùng cơ sở dữ liệu riêng cho cục bộ/bản xem trước Preview; không kết nối hoặc sửa cơ sở dữ liệu đang chứa 32 tài khoản demo. Hồ sơ thử nghiệm không được lọt vào luồng khám phá hoặc trợ lý tìm kiếm ngoài phạm vi.
- **Quyền riêng tư & Bảo mật:** Không đưa hồ sơ vào đối chiếu trước khi người dùng đồng ý hiển thị. Không để lộ thông tin liên hệ (email tài khoản) trước khi cả hai bên đồng ý. Không đưa khóa truy cập, bí mật, tệp `.env` hoặc dữ liệu cá nhân của sinh viên vào GitHub hay prompt.
- **Kiểm thử bắt buộc:** Sau mỗi phần, chạy kiểm thử liên quan; trước khi hoàn tất, chạy đầy đủ `npm test`, `npm run build` và `npm run build:vercel`.
