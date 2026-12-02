# ROOMMATEMATCH – BẢN ỨNG DỤNG CÓ MÁY CHỦ (PILOT 1.0)

**Sản phẩm:** Website tìm bạn ở ghép theo mức tương thích hai chiều, hỗ trợ kết nối và quản lý chi phí sau khi ở chung. Giao diện bằng tiếng Việt, dùng được trên điện thoại và máy tính.

**Công nghệ**: TypeScript cho backend và logic giao diện, Node.js 24+ với Express, cơ sở dữ liệu SQLite. Giao diện dùng HTML và CSS. TypeScript được biên dịch thành JavaScript để Node.js và trình duyệt chạy.

## A. Chạy trên Windows – cách đơn giản nhất

1. Cài **Node.js 24 trở lên** từ https://nodejs.org/. Kiểm tra bằng `node -v` và `npm -v`.
2. Nhấp đúp [CHAY_WEBSITE_WINDOWS.bat](../CHAY_WEBSITE_WINDOWS.bat) trong thư mục gốc. Script dùng Internet để tải thư viện npm và biên dịch ứng dụng.
3. Khi cửa sổ báo máy chủ đã chạy, mở **http://127.0.0.1:8000**. Tạo tài khoản và nhập hồ sơ.
4. Giữ cửa sổ chương trình đang chạy. Đóng cửa sổ hoặc nhấn `Ctrl+C` để dừng máy chủ.

Nếu dùng terminal, mở tại thư mục có `package.json` và chạy `npm ci`, sau đó `npm run dev`. Lệnh `dev` biên dịch rồi khởi động máy chủ. Sau khi sửa mã, dừng máy chủ và chạy lại `npm run dev`. Khi đã có bản build, `npm start` chạy lại bản build đó.

**Trải nghiệm 2 tài khoản.** Đăng ký hai tài khoản với hai email khác nhau. Đăng nhập tài khoản A trên Chrome và tài khoản B trong cửa sổ ẩn danh hoặc Edge. Cả hai hoàn thành hồ sơ khu vực Hà Đông, ngân sách giao nhau và mức thói quen tương thích, sau đó thử kết nối, nhắn tin và tạo Góc sống chung.

Trang `static/index.html` dùng API của máy chủ. Để xem demo giao diện độc lập, chạy `npm run build` rồi mở tệp `XEM_GIAO_DIEN_OFFLINE.html` được tạo ở thư mục gốc. Mọi dữ liệu trong demo này chỉ lưu trên trình duyệt.

## B. Chạy trên macOS / Linux

Sau khi cài Node.js 24+, mở Terminal tại thư mục dự án và chạy lệnh sau.

```bash
bash CHAY_WEBSITE_MAC_LINUX.sh
```

Sau đó mở http://127.0.0.1:8000.

## C. Docker (nếu đã cài)

```bash
docker compose up --build -d
```

Mở http://127.0.0.1:8000. Dữ liệu được lưu ở Docker volume `roommate_data` qua các lần khởi động lại. Dừng: `docker compose down` (không thêm tùy chọn `-v` nếu muốn giữ dữ liệu).

## D. Tạo tài khoản quản trị

Sau khi biên dịch hoặc chạy thử một lần, mở terminal tại thư mục dự án.

```bash
npm run manage -- create-admin
```

Nếu chạy bằng Docker, dùng `docker compose exec roommate npm run manage -- create-admin`.

Nhập tên, email và mật khẩu mạnh theo hướng dẫn. Sau đó đăng nhập bằng tài khoản đó và chọn mục **Quản trị**.

- Yêu cầu nâng cấp Advance/Premium/Chủ nhà (**chỉ duyệt khi đã xác nhận thanh toán hoặc quyền lợi bên ngoài hệ thống**).
- Thưởng giới thiệu đã đủ điều kiện (**chỉ duyệt sau khi xác minh người được giới thiệu là người thật và có nhu cầu**).
- Báo cáo người dùng và yêu cầu hỗ trợ. Có quyền khóa tài khoản vi phạm.
- Mục **Người dùng** cho phép tìm theo tên hoặc email, lọc tài khoản bị khóa, xem trạng thái hồ sơ và khóa hoặc mở khóa tài khoản thường. Khi mở khóa, người dùng có thể đăng nhập và tự bật lại hồ sơ tìm bạn.
- Thẻ sinh viên chờ duyệt. Mở ảnh để đối chiếu tên và trường với hồ sơ. Chọn **Duyệt thẻ** nếu khớp hoặc **Yêu cầu gửi lại** nếu ảnh không rõ, thiếu thông tin hoặc còn hiện dữ liệu cần che.

Không tạo mật khẩu mặc định; người dùng tự đặt mật khẩu quản trị khi cài đặt.

### Đăng nhập và đăng ký bằng Google

1. Tạo OAuth Client loại **Web application** trong [Google Auth Platform](https://console.cloud.google.com/auth/clients). Đặt nguồn gốc JavaScript là `https://roommatematch-pilot.vercel.app` nếu điền mục này.
2. Thêm `https://roommatematch-pilot.vercel.app/api/auth/google/callback` vào **Các URI chuyển hướng được cho phép**.
3. Lưu `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET` trong biến môi trường Production của Vercel rồi triển khai lại. Đặt `GOOGLE_OAUTH_REDIRECT_URI` nếu dùng tên miền khác. Nếu ứng dụng OAuth ở chế độ Testing, thêm tài khoản vào danh sách người dùng thử trên Google.
4. Để thử ở máy cá nhân, đăng ký URI `http://localhost:8000/api/auth/google/callback`, đặt các biến trong `.env` và mở `http://localhost:8000`.

Người đã đăng ký bằng mật khẩu có thể liên kết trong **Hồ sơ của tôi → Quyền của bạn** bằng mật khẩu RoommateMatch và tài khoản Google cùng email. Người mới đăng ký bằng Google sẽ thiết lập hồ sơ như bình thường.

## E. Những tính năng đã có

| Nhóm chức năng | Tình trạng |
|---|---|
| Tạo tài khoản, đăng nhập, đăng xuất | Hoạt động; mật khẩu lưu dưới dạng Argon2 hash |
| Hồ sơ, ngân sách, khu vực, thời điểm chuyển, ưu tiên giới tính | Hoạt động |
| Trường và quê quán | Chọn cơ sở học và tỉnh/thành từ danh mục. Có thể để trống. Khám phá có bộ lọc quê quán |
| Thói quen thực tế và khoảng ranh giới chấp nhận 1–5 | Hoạt động |
| Bộ lọc cứng, chấm điểm hai chiều, giải thích độ phù hợp | Hoạt động (thuật toán dựa trên quy tắc) |
| Lời mời, phản hồi, hết hạn 48 giờ, hoàn lượt tự động | Hoạt động |
| Nhắn tin giữa hai tài khoản sau khi chấp nhận | Hoạt động; làm mới tự động khoảng 12 giây |
| Góc sống chung, hóa đơn, chia tiền 50/50, thỏa thuận | Hoạt động |
| Basic/Advance/Premium/Chủ nhà và yêu cầu nâng cấp | Hoạt động; cấp gói qua quản trị viên |
| Mã giới thiệu, duyệt thưởng, chuyển Room Credit | Hoạt động |
| Dùng Room Credit để giảm chi phí nâng cấp | Hoạt động khi quản trị viên duyệt |
| Báo cáo/chặn tài khoản, yêu cầu hỗ trợ | Hoạt động |
| Xác minh thẻ sinh viên | Tùy chọn, quản trị viên đối chiếu và duyệt thủ công |
| Hồ sơ đã lưu | Danh sách riêng, chỉ hiển thị hồ sơ còn công khai |
| Tin ở ghép | Đăng tin đã có phòng hoặc tìm người cùng thuê, lọc và chia sẻ link công khai, gửi lời mời sau khi đăng nhập |
| Bắt đầu tìm bạn ở ghép | Trả lời câu hỏi thói quen, chọn ranh giới, thử tình huống ở chung và viết giới thiệu |
| Tình huống ở chung | Đối chiếu câu trả lời chung và gợi ý chủ đề trao đổi, hiển thị riêng với điểm ghép đôi |
| So sánh hồ sơ | Đối chiếu tối đa ba người trong Khám phá hoặc Hồ sơ đã lưu |
| Hoạt động kết nối | Đếm lời mời đến, tin nhắn chưa đọc và lịch hẹn cần phản hồi |
| Lịch hẹn | Đề xuất, xác nhận, từ chối hoặc hủy trong cuộc trò chuyện |
| Trợ lý ở ghép | Soạn giới thiệu, giải thích độ phù hợp, gợi ý tin mở đầu và câu hỏi khi xem phòng |
| Xuất dữ liệu, tạm ẩn và xóa tài khoản | Hoạt động |
| Bảng điều khiển quản trị | Hoạt động |

Trợ lý dùng Gemini khi máy chủ có biến bí mật `GEMINI_API_KEY`. Trên Vercel, thêm biến cho môi trường Production và triển khai lại. Trợ lý dùng gợi ý theo quy tắc khi chưa có key, khi Gemini không trả kết quả hoặc khi chạm giới hạn 5 lượt/tài khoản/ngày và 50 lượt/ngày cho toàn bộ ứng dụng.

## F. Cách tính điểm

1. **Điều kiện cứng:** Cùng khu vực, ngân sách giao nhau, thời gian chuyển vào không quá chênh lệch, không xung đột điều kiện hút thuốc/thú cưng và ưu tiên bạn cùng phòng.
2. **Điểm A chấp nhận B:** Đối chiếu thói quen B với khoảng chấp nhận của A, tính điểm từng đặc trưng và lấy trung bình trọng số theo mức ưu tiên A.
3. **Điểm B chấp nhận A:** Làm tương tự theo chiều ngược lại.
4. Mức chấp nhận hai chiều là trung bình nhân của hai điểm trên. Hồ sơ đạt điều kiện khi mỗi chiều từ 65/100 và mức chấp nhận hai chiều từ 70/100.
5. Điểm xếp hạng có 90 điểm nền tối đa. Mức chấp nhận hai chiều đóng góp 32 điểm, độ giống thói quen 20, ngân sách 14, thời điểm chuyển vào 10 và tình huống sống chung 14. Ngân sách tính theo phần giao trên toàn khoảng của hai bên. Thiếu câu trả lời chung thì phần tình huống đóng góp 7 điểm. Khi số câu chung còn ít, kết quả được làm dịu về mức trung tính.
6. Cùng trường và cơ sở cộng 4 điểm, cùng cụm cơ sở cộng 3, khu vực lân cận cộng 1 và cụm xa trừ 4. Cùng quê cộng 2 điểm. Khác quê hoặc thiếu thông tin về trường hay quê quán có điều chỉnh 0 cho mục tương ứng. Danh mục quê quán gồm tỉnh/thành hiện hành và tên cũ để người dùng chọn địa danh phù hợp.

Hệ thống sử dụng thuật toán quy tắc có khả năng giải thích, **không phải mô hình học máy đã được huấn luyện hay một hệ thống xác minh an toàn cá nhân**.

## G. Sao lưu dữ liệu

Dữ liệu được lưu tại `data/roommate.db` sau lần đầu chạy. Giữ file này riêng tư vì có thông tin tài khoản và lịch sử trao đổi. Chạy lệnh sau để tạo bản sao lưu nhất quán khi hệ thống đang chạy.

```bash
npm run manage -- backup backups/roommate_backup.db
```

Lệnh này tạo bản sao lưu không có ảnh thẻ sinh viên. Yêu cầu đang chờ được đánh dấu hết hạn trong bản sao để người dùng có thể gửi lại sau khi khôi phục. Đặt cả thư mục cơ sở dữ liệu và thư mục sao lưu ở nơi chỉ người vận hành được truy cập.

Khuyến nghị tự thiết lập lịch sao lưu, giới hạn quyền truy cập máy chủ và mã hóa bản sao lưu khi triển khai thực địa. Muốn chuyển ứng dụng sang máy khác, sử dụng bản sao lưu SQLite và đặt tại `data/roommate.db` của máy đích (khi máy chủ đang dừng).

Nếu chuyển từ bản Python, sao lưu cơ sở dữ liệu cũ trước, dừng máy chủ cũ, rồi trỏ `ROOMMATE_DB` tới file SQLite cần dùng. Tài khoản hiện có tiếp tục dùng mật khẩu cũ. Bản TypeScript cũng mở được cơ sở dữ liệu ở đường dẫn mặc định nếu file đã nằm trong `data/roommate.db`.

## H. Giới hạn trước khi mở dịch vụ công khai

Bản này **có thể chạy để thử nghiệm thực tế trên máy chủ do nhóm kiểm soát**, nhưng **chưa được triển khai lên Internet** và không nên coi là hệ thống đã đạt chuẩn vận hành thương mại/99% production.

Các đầu việc cần hoàn tất để mở cho cộng đồng gồm: tên miền và HTTPS; máy chủ có sao lưu/giám sát; dịch vụ xác minh email/khôi phục mật khẩu; kiểm thử tải và bảo mật độc lập; chính sách dữ liệu/điều khoản được duyệt; quy trình e-KYC phù hợp nếu nhóm thực sự sử dụng; tích hợp thanh toán hợp lệ nếu muốn thu trực tuyến; hỗ trợ vận hành và giải quyết khiếu nại; khảo sát kiểm chứng hiệu quả ghép đôi.

**Lưu ý:** Không nhập CCCD hoặc thu tiền trên phiên bản chưa có hạ tầng bảo mật và thanh toán thật. Không chạy ứng dụng trực tiếp trên mạng Internet với `ROOMMATE_ENV=development` và HTTP trần.

## I. Cấu trúc mã nguồn

- `src/server.ts` chứa các REST API và phân quyền. Khi chạy local, xem tài liệu tại `/api/docs`.
- `src/db.ts`, `src/schema.ts` và `src/matching.ts` xử lý SQLite và tính điểm ghép.
- `src/student-verification.ts` chuẩn hóa ảnh tải lên và dọn ảnh hết hạn.
- `browser/app.ts` chứa logic giao diện. HTML và CSS nằm trong `static/`.
- `browser/offline.ts` và `browser/offline.template.html` tạo bản demo `XEM_GIAO_DIEN_OFFLINE.html` khi build.
- `src/manage.ts` chứa lệnh tạo admin, thống kê và sao lưu.
- `tests/` chứa kiểm thử tích hợp chạy bằng `npm test`. Các bài kiểm thử tự mở máy chủ với cơ sở dữ liệu tạm.
- `.env.example` liệt kê các biến cấu hình. Sao chép thành `.env` nếu cần đổi cổng, chế độ chạy hoặc đường dẫn DB khi dùng npm.
- `Dockerfile` và `compose.yaml` dùng để chạy trong Docker.
