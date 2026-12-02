# KỊCH BẢN DEMO ROOMMATE-MATCH AI (6–7 phút)

## A. Chuẩn bị (làm trước buổi demo 15 phút)

1. Tạo file `.env` trong thư mục `ROOMMATE_MATCH_READY` (không commit file này):
   ```text
   ROOMMATE_ENV=development
   ROOMMATE_DB=./data/demo.db
   GEMINI_API_KEY=<key lấy ở aistudio.google.com>
   AI_ACCOUNT_LIMIT=200
   AI_GLOBAL_LIMIT=2000
   DEMO_MODE=1
   ```
   Dùng `data/demo.db` riêng để không lẫn với dữ liệu thử nghiệm thật.
2. Build và tạo dữ liệu mẫu:
   ```bash
   npm run build
   ```
   ```bash
   npm run manage -- seed-demo
   ```
   **Chép lại 2 mật khẩu** của `demo-a@roommate.test` (Minh Anh) và `demo-b@roommate.test` (Thu Hà). Quên thì chạy lại lệnh để có mật khẩu mới (dữ liệu demo được làm mới).
3. Tạo tài khoản quản trị (một lần): `npm run manage -- create-admin`.
4. Chạy: `npm start`, mở http://127.0.0.1:8000.
5. Mở **2 trình duyệt**: Chrome đăng nhập Minh Anh, Edge (hoặc cửa sổ ẩn danh) đăng nhập Thu Hà. Xếp cạnh nhau.
6. Mở sẵn `DEMO_MAU.md` để copy đoạn tin mẫu.
7. Thử nhanh một lượt AI (bấm "AI điền giúp" một lần) để chắc key hoạt động. Nếu thấy nhãn "Gợi ý theo quy tắc" thay vì "✦ AI" thì key sai hoặc hết hạn mức; demo vẫn chạy được bằng quy tắc.

## A2. Chuẩn bị nếu demo trên prod (Vercel + Turso)

Thay cho các bước 1–4 ở trên. Các bước 5–7 giữ nguyên, chỉ thay địa chỉ bằng `https://roommatematch-pilot.vercel.app`.

1. Tạo file `.env.cloud` trong `ROOMMATE_MATCH_READY` (đã được `.gitignore` chặn, không commit):
   ```text
   TURSO_DATABASE_URL=libsql://<tên-db>.turso.io
   TURSO_AUTH_TOKEN=<token>
   ```
   Lấy 2 giá trị này ở Turso dashboard, hoặc chạy `vercel env pull .env.cloud` nếu chúng đã được lưu trên Vercel.
2. Trên Vercel → Settings → Environment Variables, đặt `GEMINI_API_KEY`, `AI_ACCOUNT_LIMIT=200`, `AI_GLOBAL_LIMIT=2000`, rồi **Redeploy**. Nếu không đặt, mặc định chỉ có 5 lượt mỗi tài khoản và 50 lượt mỗi ngày cho toàn ứng dụng.
3. Build, rồi tạo dữ liệu demo trên Turso:
   ```bash
   npm run build
   ```
   ```bash
   npm run manage:cloud -- seed-demo --force
   ```
   Lệnh in ra tên host Turso đích; kiểm tra lại cho đúng. **Chép lại 2 mật khẩu** ngay vì chúng chỉ hiện một lần.
4. Nếu trên prod chưa có admin: `npm run manage:cloud -- create-admin`. Kiểm tra số lượng bản ghi: `npm run manage:cloud -- stats`.
5. ⚠ Trong lúc dữ liệu demo còn trên prod, **người dùng thật sẽ thấy** 32 hồ sơ `[Demo]` và 6 tin ở ghép mẫu (có 1 tin lừa đảo mẫu). Hãy seed sát giờ demo và dọn ngay sau đó (mục D).

## B. Kịch bản

### 1. Vấn đề (30 giây, nói)
"Tìm bạn ở ghép qua nhóm Facebook: tin không chuẩn hóa, không biết hợp nhau không, dễ gặp lừa đảo cọc trước, và khi ở chung thì cãi nhau vì những chuyện chưa bao giờ nói trước. ROOMMATE-MATCH AI hỗ trợ cả ba lớp: trước khi kết nối, trước khi chuyển vào, và sau khi ở chung."

### 2. AI điền hồ sơ từ tin Facebook (1 phút) – trình duyệt Minh Anh
- Vào **Hồ sơ của tôi** → panel **✦ Để AI điền giúp**.
- Dán **Đoạn 1** trong `DEMO_MAU.md` (có số điện thoại), tick đồng ý, bấm **AI điền giúp**.
- Chỉ ra:
  - Dòng **"Đã ẩn số điện thoại trước khi gửi cho AI"**: dữ liệu cá nhân không rời hệ thống.
  - Các ô **Khu vực**, **Ngân sách tối thiểu**, **Dự kiến chuyển đến** có chip **✦ AI**, di chuột để thấy **trích dẫn bằng chứng** từ câu gốc. Phần thói quen sinh hoạt (cột phải) cũng được điền theo.
  - Giá "2tr4 chia đôi" thành **1.200 nghìn/người**.
  - Ô không có thông tin để **"Chưa rõ – bạn chọn giúp"**: AI không bịa.
- Câu chốt: "AI chỉ đề xuất, người dùng xác nhận rồi mới lưu."
- (Không cần bấm Lưu, để hồ sơ demo giữ nguyên điểm ghép.)

### 3. Ghép đôi hai chiều có giải thích (45 giây) – Minh Anh
- Vào **Khám phá**: điểm tương thích hai chiều ("bạn chấp nhận họ" và "họ chấp nhận bạn"), lý do loại trừ.
- Mở hồ sơ **Thu Hà (demo)**. Chọn **Xem chi tiết** để xem điểm từng phần, gồm mức chấp nhận hai chiều, giờ ngủ, khách đến chơi, vị trí trường và quê quán. Sau đó chọn **Gửi lời mời**.
- Chuyển sang Edge (Thu Hà) → **Kết nối** → **Chấp nhận**.

### 3b. Trợ lý RoommateMatch (Hỏi đáp RAG, tìm bạn & gửi lời mời có xác nhận) (1.5 phút) ⭐
- **Khách vãng lai (chưa đăng nhập):**
  - Mở trang chủ (hoặc tab ẩn danh chưa đăng nhập), bấm nút bong bóng **💬 Trợ lý RoommateMatch** ở góc dưới bên phải.
  - Hỏi: *"Lời mời hết hạn khi nào?"* → Trợ lý trả lời chính xác: lời mời tự động hết hạn sau 48 giờ, kèm nguồn trích dẫn từ tài liệu sản phẩm.
  - Bấm chip gợi ý *"Kiểm tra hạn mức lời mời của tôi"* → Trợ lý báo yêu cầu cần đăng nhập và hiển thị nút **Đăng nhập để tiếp tục**.
- **Người dùng đã đăng nhập (Minh Anh):**
  - Mở lại khung chat Trợ lý từ tài khoản Minh Anh:
  - Bấm chip: *"Kiểm tra hạn mức lời mời của tôi"* → Trợ lý đọc hạn mức thật từ máy chủ (số lượt còn lại của gói Basic).
  - Gõ: *"Tìm bạn ở ghép Cầu Giấy dưới 3 triệu có điều hòa"* → Trợ lý chuyển câu tự nhiên thành bộ lọc Khám phá (Cầu Giấy, tối đa 3tr), thông báo tiêu chí chưa được hỗ trợ ("có điều hòa"), và hiển thị các thẻ hồ sơ đồng bộ với trang Khám phá.
  - Gõ: *"Lưu người thứ hai"* → Trợ lý giải mã số thứ tự từ danh sách kết quả vừa hiển thị, lưu hồ sơ vào mục Hồ sơ đã lưu và thông báo thành công.
  - Gõ: *"Gửi lời mời cho Thu Hà"* → Trợ lý hiển thị **Thẻ xem trước lời mời** (tên người nhận, số lượt mời sẽ dùng, nút Xác nhận gửi).
  - Bấm **Xác nhận gửi**: Lời mời được gửi an toàn qua máy chủ. Thử bấm lại lần nữa → hệ thống chặn trùng lặp (idempotent), thông báo đã được xử lý trước đó.
  - Kiểm tra bên Edge (Thu Hà) trong mục **Kết nối**: lời mời mới xuất hiện chính xác.

### 4. Cảnh báo lừa đảo (45 giây)
- Minh Anh gửi tin trong chat: copy **tin nhắn rủi ro** trong `DEMO_MAU.md` (ví dụ "chuyển cọc trước giữ chỗ, chỉ còn hôm nay").
- Bên **Thu Hà** (người nhận) hiện thẻ vàng **⚠ Lưu ý an toàn** kèm lý do cụ thể. Bên Minh Anh (người gửi) **không thấy** thẻ này, nên kẻ gian không dò được quy tắc.
- Gửi thêm một tin bình thường ("cọc 1 tháng khi ký hợp đồng") → không bị cảnh báo nhầm.
- (Tùy chọn) Vào **Tin ở ghép**: tin mẫu có dấu hiệu lừa đảo hiện banner cảnh báo.

### 5. "Thử sống chung trước" – mô phỏng xung đột + AI hòa giải (2 phút) ⭐
- Trong chat, bấm thẻ **🎭 Thử sống chung trước**.
- Nhấn mạnh: **3 tình huống được chọn riêng cho cặp này** dựa trên chỗ hai người lệch nhau nhiều nhất (giờ ngủ, khách...), không phải câu hỏi chung chung.
- Minh Anh trả lời → màn hình "Đang chờ Thu Hà". Thu Hà **không thấy** đáp án của Minh Anh trước khi tự trả lời (tránh bị ảnh hưởng).
- Thu Hà trả lời → kết quả hiện ở cả hai bên:
  - Xanh: **Hai bạn đã đồng ý**
  - Vàng: **Khác biệt cần bàn**, mô tả trung lập, không phán xét ai đúng
  - Tím: **Gợi ý dung hòa ✦ AI**, cụ thể và đo được (giờ, tần suất, tiền)
- Câu chốt: "Thay vì cãi nhau sau 2 tuần ở chung, hai bạn phát hiện và thương lượng khác biệt **trước khi đặt cọc**."

### 6. Thỏa thuận sống chung tự động (1 phút) ⭐
- Bấm **Tạo thỏa thuận từ kết quả này** → 6–10 điều khoản (chia tiền, hạn thanh toán, lịch dọn, giờ yên tĩnh, khách, báo trước khi chuyển đi).
- Sửa một điều khoản → chữ ký cũ bị xóa (minh bạch phiên bản).
- Cả hai bấm **Ký** → badge **"Đã có hiệu lực – phiên bản N"**.
- Bấm **In / Lưu PDF** để xem bản in có ô chữ ký.

### 7. Sau khi ở chung + dữ liệu đo lường (45 giây)
- Vào **Góc sống chung** (tạo từ kết nối nếu chưa có): hóa đơn chia 50/50, **xác nhận đã chuyển vào**, mốc **check-in ngày 7 và ngày 30**.
- Đăng nhập admin → **Quản trị**:
  - **Cảnh báo rủi ro**: hàng chờ xếp theo mức độ.
  - **Kết quả**: thống kê lý do từ chối lời mời (cần ≥ 5 phản hồi mới hiện, để bảo vệ danh tính).
- Câu chốt: "Mỗi lời mời bị từ chối và mỗi check-in ngày 30 là một nhãn dữ liệu. Giai đoạn tiếp theo, mô hình sẽ **học lại trọng số tiêu chí** từ kết quả sống chung thật, không phải từ phỏng đoán."

## C. Nếu bị hỏi

| Câu hỏi | Trả lời |
|---|---|
| AI ở đâu? | 4 chỗ AI tham gia quyết định: trích xuất hồ sơ, sinh tình huống theo cặp, hòa giải, soạn thỏa thuận; cộng phân loại rủi ro tin phòng. Giai đoạn 2: học trọng số từ phản hồi ngày 30. |
| Gửi dữ liệu gì cho AI? | Chỉ chủ đề và lựa chọn đã ẩn danh ("Người 1/Người 2"). Số điện thoại, email, link, số tài khoản bị lọc trước. Không gửi tên, email, tin nhắn chat. |
| AI sai thì sao? | Mọi kết quả AI được kiểm tra lại ở server; sai cấu trúc hoặc mất mạng thì dùng quy tắc. Người dùng luôn sửa và xác nhận. |
| Có chấm điểm nhân cách / an toàn người dùng không? | Không. Prompt cấm suy đoán giới tính, tuổi, nhân cách, độ an toàn. Cảnh báo rủi ro mô tả **nội dung tin nhắn**, không kết luận về con người, và không tự khóa tài khoản. |
| Nên đọc điểm tương thích thế nào? | Dùng điểm để xếp hạng các hồ sơ đã qua điều kiện bắt buộc. Điểm dựa chủ yếu vào thói quen, ngân sách, ngày chuyển vào và câu trả lời tình huống. Vị trí trường điều chỉnh từ −4 đến +4 điểm, cùng quê cộng 2 điểm. Xem từng phần điểm rồi trao đổi thêm trước khi quyết định ở cùng. |

## D. Dọn dẹp sau demo

```bash
npm run manage -- clear-demo
```

Nếu đã demo trên prod:

```bash
npm run manage:cloud -- clear-demo --force
```

Lệnh này xóa các tài khoản demo và mọi dữ liệu gắn với chúng (lời mời, tin nhắn, thỏa thuận, góc sống chung tạo trong lúc demo). Tài khoản admin không bị xóa.
