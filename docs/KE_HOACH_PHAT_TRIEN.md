# KẾ HOẠCH PHÁT TRIỂN ROOMMATEMATCH – BẢN DEMO VÀ THỬ NGHIỆM NGƯỜI DÙNG

> Tài liệu giao việc cho agent lập trình (Antigravity). Làm **lần lượt từng task**, mỗi task một commit. Đọc hết mục 1–3 trước khi bắt đầu bất kỳ task nào.

## 1. Bối cảnh và mục tiêu

RoommateMatch là web app tìm bạn ở ghép theo tương thích hai chiều, thí điểm tại Hà Đông, Hà Nội. Đề tài nộp chương trình ươm tạo có tên **ROOMMATE-MATCH AI**. Bản thuyết minh hứa quy trình ba lớp:

1. Đối sánh hai chiều có điều kiện loại trừ.
2. Giải thích độ phù hợp và **mô phỏng tình huống bất đồng cụ thể**.
3. **Tạo thỏa thuận sống chung** và **ghi nhận phản hồi sau kết nối ngày 7/30**.

Hiện tại app đã có lớp 1. Lớp 2 và 3 mới ở dạng sơ khai. AI chỉ dùng để viết lại câu chữ. Mục tiêu của kế hoạch:

- **Mục tiêu A – Cho người dùng thật thử:** đo được phễu chuyển đổi và tỷ lệ còn ở chung sau 30 ngày.
- **Mục tiêu B – Demo có AI thực chất:** AI tham gia vào quyết định (trích xuất hồ sơ, mô phỏng xung đột, hòa giải, soạn thỏa thuận, cảnh báo rủi ro, học trọng số từ phản hồi), không chỉ viết lại văn bản.

## 2. Kiến trúc hiện có (đọc trước khi sửa)

| Thành phần | Vị trí | Ghi chú |
|---|---|---|
| Backend REST | `src/server.ts` (~2.450 dòng) | Express 5. Dùng helper `userRoute(method, path, handler)`, `need(cond, message, status)`, `body(req)`, `param(req, key)`. Mọi truy vấn qua đối tượng `Queries` (bất đồng bộ). |
| Hai backend CSDL | `src/db.ts` (SQLite `node:sqlite`, chạy local) và `src/cloud-db.ts` + `api/router.ts` (Turso/libSQL, chạy trên Vercel) | Cùng dùng chuỗi `SCHEMA` trong `src/schema.ts`. |
| Tính điểm | `src/matching.ts` | 4 tiêu chí `sleep, clean, guests, pets`, thang 1–5, khoảng chấp nhận `[lo, hi]`, trọng số 1–5. Điểm tổng `sqrt(A×B)`, ngưỡng mỗi chiều ≥ 65 và tổng ≥ 70. |
| AI | `src/ai.ts` | Gemini `gemini-3.5-flash-lite` qua REST, giới hạn 5 lượt/tài khoản/ngày và 50 lượt/ngày toàn app (bảng `ai_usage`), có `fallback()` theo quy tắc khi lỗi. |
| Tình huống ở chung | `browser/cohabitation.ts` | 10 tình huống cố định, lưu ở bảng `lifestyle_answers`. |
| Giao diện | `browser/app.ts` (~2.750 dòng), `static/index.html`, `static/*.css` | TypeScript thuần, render bằng template string, sự kiện qua `data-action`. Kiểu API khai báo trong `browser/api-types.ts`. |
| Demo offline | `browser/offline.ts` | Build ra `XEM_GIAO_DIEN_OFFLINE.html`. Không được làm hỏng build này. |
| Tài liệu API | `src/openapi.json`, xem tại `/api/docs` | |
| Kiểm thử | `tests/roommate.test.ts`, chạy `npm test` | Tự mở server trên cổng trống với CSDL tạm. |
| Quản trị CLI | `src/manage.ts`, chạy `npm run manage -- <lệnh>` | |
| Deploy | Vercel (`vercel.json`, region `hnd1`, có cron) | |

## 3. Quy tắc bắt buộc cho mọi task

### 3.1 Kỹ thuật

1. **Không dùng `ALTER TABLE` cho tính năng mới.** Cloud chỉ chạy `CREATE TABLE IF NOT EXISTS` từ `SCHEMA`, nên cột mới sẽ không xuất hiện trên Turso. Thêm dữ liệu mới bằng **bảng mới** liên kết khóa ngoại (`... REFERENCES users(id) ON DELETE CASCADE`). Mọi bảng mới phải có `IF NOT EXISTS`.
2. Viết truy vấn qua interface `Queries` để chạy được trên cả SQLite và Turso. Thao tác nhiều bước dùng `db.write(async (tx) => ...)`.
3. Mỗi endpoint mới phải:
   - kiểm tra đầu vào bằng `need(...)`, trả thông báo lỗi tiếng Việt;
   - kiểm tra quyền: chỉ người trong cuộc kết nối hoặc Góc sống chung được đọc dữ liệu của nó;
   - được thêm vào `src/openapi.json` và `browser/api-types.ts`;
   - có test trong `tests/` (tách thành file mới theo tính năng, ví dụ `tests/checkin.test.ts`, để file cũ không phình thêm).
4. Không thêm thư viện nặng. Học máy ở Đợt 3 viết bằng TypeScript thuần.
5. Giao diện: tiếng Việt có dấu, dùng được ở bề rộng 390px, không lỗi console, theo phong cách CSS sẵn có (`panel`, `btn`, `chip`, `side-note`...).
6. Sau mỗi task: `npm test` phải xanh, `npm run build` phải chạy được (bao gồm build bản offline).
7. Không commit `.env*`, `data/`, `.vercel/`, `*.db`. Không ghi API key vào mã.

### 3.2 Quy tắc AI (áp dụng cho mọi tính năng AI)

1. **Tách lớp gọi Gemini.** Task 0.2 tạo hàm dùng chung. Mọi tính năng AI phải dùng hàm đó.
2. **Luôn có fallback theo quy tắc.** App phải chạy đầy đủ khi không có `GEMINI_API_KEY`, khi Gemini lỗi hoặc hết lượt. Giao diện hiển thị nguồn: "AI" hoặc "Gợi ý theo quy tắc".
3. **AI chỉ đề xuất.** Người dùng xem, sửa và xác nhận trước khi lưu hoặc gửi. Không có hành động tự động nào gây ảnh hưởng tới người khác (không tự khóa tài khoản, không tự gửi tin).
4. **Không suy đoán thuộc tính nhạy cảm:** giới tính, tuổi, tôn giáo, sức khỏe, xu hướng tính dục, dân tộc, nhân cách, mức độ an toàn của một người. Prompt phải cấm rõ điều này, và server phải bỏ mọi trường ngoài schema.
5. **Tối thiểu hóa dữ liệu gửi đi.** Không gửi tên, email, ID, trường học, quê quán, tin nhắn chat. Trước khi gửi văn bản tự do, phải lọc bỏ số điện thoại, email, link, dãy số dài (CCCD, số tài khoản) bằng regex, và báo cho người dùng biết đã lọc.
6. **Có đồng ý trước khi gửi.** Dùng checkbox đồng ý như luồng hiện tại (`consent: true`).
7. **Dùng structured output** (`responseMimeType: "application/json"` + `responseSchema`) cho mọi tác vụ trả dữ liệu. Server phải validate và giới hạn lại toàn bộ kết quả. Kết quả sai schema thì chuyển sang fallback.
8. Ghi log sử dụng AI vào bảng `ai_events` (task, nguồn, độ trễ, thành công hay thất bại). Không ghi nội dung.
9. Test không được gọi mạng thật. Dùng biến `GEMINI_BASE_URL` để trỏ tới server giả lập trong test.

## 4. Cách giao việc cho Antigravity

- Mỗi lần giao **một task** (ví dụ "Làm task 1.2 trong KE_HOACH_PHAT_TRIEN.md").
- Yêu cầu agent: (1) đọc các file liên quan, (2) nêu kế hoạch ngắn và các bảng/endpoint sẽ tạo, (3) code, (4) chạy `npm test` và `npm run build`, (5) tóm tắt thay đổi và cách kiểm tra thủ công.
- Duyệt diff rồi mới commit. Mỗi task một commit, message dạng `feat(checkin): khảo sát ngày 7/30`.
- Nếu task chạm vào `matching.ts`, phải giữ tương thích với hồ sơ cũ (JSON thiếu khóa mới).

---

## ĐỢT 0 – CHUẨN BỊ (làm trước tiên)

### Task 0.1 – Khởi tạo git và dọn bí mật
- `git init` ở thư mục `ROOMMATE_MATCH_READY`, kiểm tra `.gitignore` đã chặn `.env*`, `data/`, `.vercel/`, `dist/`, rồi commit trạng thái hiện tại làm mốc.
- Kiểm tra không có key nào bị hard-code trong `src/`, `browser/`, `static/`.
- Bổ sung vào `.env.example`: `GEMINI_BASE_URL`, `AI_ACCOUNT_LIMIT`, `AI_GLOBAL_LIMIT`, `RESEND_API_KEY`, `MAIL_FROM`, `APP_BASE_URL`, `DEMO_MODE`.
- **Nghiệm thu:** `git status` sạch, không có file bí mật được track.

### Task 0.2 – Tách lớp gọi AI dùng chung
- Trong `src/ai.ts`, tách ra hàm:
  ```ts
  callModel<T>(db, userId, {
    task: string,            // tên tác vụ, dùng cho log và giới hạn
    system: string,          // system instruction
    payload: unknown,        // dữ liệu đã tối thiểu hóa
    schema?: object,         // responseSchema; có thì bật JSON mode
    maxOutputTokens?: number,
    validate?: (x: unknown) => T | null, // trả null nếu không hợp lệ
  }): Promise<{ data: T; source: "model" } | null>
  ```
  Trả `null` khi không có key, hết lượt, lỗi mạng, sai schema. Nơi gọi tự dùng fallback.
- Giữ nguyên hành vi `suggest()` hiện có, chỉ viết lại bằng `callModel`.
- Đọc giới hạn từ env `AI_ACCOUNT_LIMIT` (mặc định 5) và `AI_GLOBAL_LIMIT` (mặc định 50). Khi demo có thể tăng.
- Đọc `GEMINI_BASE_URL` (mặc định `https://generativelanguage.googleapis.com`).
- Thêm hàm `scrubPII(text): { text, removed: string[] }` để lọc số điện thoại Việt Nam, email, URL, dãy số ≥ 9 chữ số.
- Thêm bảng:
  ```sql
  CREATE TABLE IF NOT EXISTS ai_events(id TEXT PRIMARY KEY, task TEXT NOT NULL, source TEXT NOT NULL,
    ok INTEGER NOT NULL, latency_ms INTEGER NOT NULL, created INTEGER NOT NULL);
  ```
- Viết helper test `startGeminiStub(responses)` để dựng server HTTP giả trả JSON định sẵn.
- **Nghiệm thu:** test cũ xanh. Có test mới cho `callModel`: thành công, sai schema → null, 429 → null và tạm dừng, không key → null. Có test cho `scrubPII`.

---

## ĐỢT 1 – NỀN MÓNG ĐỂ CHO NGƯỜI DÙNG THỬ

### Task 1.1 – Ghi sự kiện phễu chuyển đổi
- Thêm bảng:
  ```sql
  CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL, ref_id TEXT, area TEXT, created INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_events_name_created ON events(name, created);
  ```
- Viết hàm `track(c, name, userId, refId?)`. Gọi tại: `signup`, `profile_complete`, `invite_sent`, `invite_accepted`, `invite_declined`, `chat_first_message`, `meeting_confirmed`, `household_created`, `move_in_confirmed` (task 1.2), `checkin_d7`, `checkin_d30` (task 1.3), `ai_used:<task>`.
- Không ghi nội dung hồ sơ hay tin nhắn vào events.
- **Nghiệm thu:** test chạy hành trình đăng ký → hồ sơ → lời mời → chấp nhận và kiểm tra đủ các event.

### Task 1.2 – Xác nhận đã chuyển vào
- Thêm bảng:
  ```sql
  CREATE TABLE IF NOT EXISTS move_ins(household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, move_in_date TEXT NOT NULL, created INTEGER NOT NULL,
    PRIMARY KEY(household_id, user_id));
  ```
- API: `POST /api/households/:id/move-in` nhận `{ move_in_date: "YYYY-MM-DD" }` (không quá 60 ngày về trước hoặc 90 ngày tới); `DELETE` để hủy xác nhận của chính mình.
- Cặp được tính là **đã chuyển vào** khi cả hai đã xác nhận. Ngày chuyển vào chính thức là ngày muộn hơn trong hai ngày.
- Giao diện Góc sống chung: thẻ "Hai bạn đã chuyển vào chưa?" hiển thị trạng thái từng người. Khi cả hai đã xác nhận thì hiện mốc "Check-in ngày 7: dd/mm, ngày 30: dd/mm".
- Lệnh demo: `npm run manage -- demo-shift <household_id> <so_ngay>` lùi `move_in_date` để trình diễn check-in. Chỉ chạy khi `DEMO_MODE=1` hoặc `ROOMMATE_ENV=development`.
- **Nghiệm thu:** chỉ thành viên của Góc sống chung mới gọi được API. Có event `move_in_confirmed` khi đủ hai người.

### Task 1.3 – Check-in ngày 7 và ngày 30 (chưa có AI)
- Thêm bảng:
  ```sql
  CREATE TABLE IF NOT EXISTS checkins(id TEXT PRIMARY KEY, household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, day INTEGER NOT NULL CHECK(day IN (7,30)),
    still_living INTEGER NOT NULL, satisfaction INTEGER NOT NULL CHECK(satisfaction BETWEEN 1 AND 5),
    conflict_topics TEXT NOT NULL, agreement_followed TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
    ai_summary TEXT, created INTEGER NOT NULL, UNIQUE(household_id, user_id, day));
  ```
- Cửa sổ trả lời: từ ngày chuyển vào + 7 (hoặc + 30) đến 14 ngày sau mốc đó.
- Câu hỏi:
  1. Hai bạn còn ở chung không? (Có / Không / Sắp chuyển đi)
  2. Mức hài lòng với việc ở chung, 1–5.
  3. Chủ đề từng bất đồng, chọn nhiều: giờ ngủ, vệ sinh, khách, tiếng ồn, chi phí, đồ dùng chung, khác, không có.
  4. Thỏa thuận có được thực hiện không? (Có / Một phần / Không / Chưa có thỏa thuận)
  5. Ghi chú tự do, tối đa 500 ký tự, không bắt buộc.
- **Câu trả lời là riêng tư**, người ở cùng không xem được. Ghi rõ điều này trên form.
- API: `GET /api/checkins/pending`, `POST /api/households/:id/checkins`.
- Hiện banner nhắc ở trang Tổng quan và Góc sống chung khi có check-in đến hạn. Dùng cron có sẵn (`/api/maintenance/expire`) để đánh dấu check-in quá hạn. Không gửi email ở bước này.
- Trang Quản trị → tab "Kết quả": tỷ lệ còn ở chung ngày 7 và ngày 30, điểm hài lòng trung bình, chủ đề bất đồng phổ biến. Chỉ hiển thị số tổng hợp, không hiển thị ghi chú cá nhân.
- **Nghiệm thu:** không trả lời được ngoài cửa sổ thời gian, không trả lời hai lần, người kia không đọc được câu trả lời.

### Task 1.4 – Lý do từ chối lời mời
- Thêm bảng `invite_feedback(invite_id PK REFERENCES invites(id) ON DELETE CASCADE, user_id, reasons TEXT, created)`.
- Khi bấm "Từ chối", mở hộp chọn lý do (không bắt buộc): giờ giấc, vệ sinh, khách, thú cưng, ngân sách, khu vực, thời gian chuyển vào, đã tìm được người, chưa thấy hợp, khác. **Người gửi lời mời không thấy lý do.**
- Dữ liệu này dùng cho Task 3.1.

### Task 1.5 – Xác thực email và quên mật khẩu
- Gửi mail qua Resend REST API (`RESEND_API_KEY`, `MAIL_FROM`). Ở môi trường development không có key thì in link ra console.
- Thêm bảng:
  ```sql
  CREATE TABLE IF NOT EXISTS email_tokens(token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL CHECK(purpose IN ('verify','reset')), expires INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS email_verifications(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, verified_at INTEGER NOT NULL);
  ```
- Xác thực email: gửi link lúc đăng ký. Token chỉ lưu dạng hash, hết hạn sau 24 giờ. Tài khoản Google được coi là đã xác thực. **Chưa xác thực thì vẫn tạo hồ sơ và xem được, nhưng không gửi được lời mời hay đăng tin.**
- Quên mật khẩu: link hết hạn sau 30 phút, dùng một lần. Đổi mật khẩu xong phải xóa mọi session. Luôn trả cùng một thông báo dù email có tồn tại hay không. Giới hạn 3 lần gửi mỗi giờ cho mỗi email.
- Lệnh `npm run manage -- grandfather-verified` đánh dấu đã xác thực cho mọi tài khoản tạo trước thời điểm triển khai.
- **Nghiệm thu:** có test cho token hết hạn, token dùng lại, đổi mật khẩu làm mất session cũ, chưa xác thực bị chặn gửi lời mời.

### Task 1.6 – Đồng ý tham gia thử nghiệm và trang phễu
- Thêm bảng `research_consents(user_id PK REFERENCES users(id) ON DELETE CASCADE, version TEXT, consented_at INTEGER, withdrawn_at INTEGER)`.
- Sau khi hoàn tất hồ sơ, hiện hộp mời tham gia thử nghiệm (không bắt buộc), có nêu mục đích, dữ liệu dùng, thời gian lưu và cách rút lại. Thêm nút rút lại trong Hồ sơ → Quyền của bạn.
- Quản trị → tab "Phễu":
  - bảng đếm theo tuần: đăng ký → hồ sơ hoàn tất → gửi lời mời → chấp nhận hai chiều → hẹn gặp → tạo Góc sống chung → chuyển vào → check-in ngày 30 còn ở chung;
  - tỷ lệ chuyển đổi giữa các bước, lọc theo khu vực;
  - nút xuất CSV **chỉ gồm người đã đồng ý**, đã ẩn danh (băm user_id kèm salt).
- Cập nhật `THONG_BAO_DU_LIEU.md` cho mọi dữ liệu mới thu thập ở Đợt 1.

### Task 1.7 – Thêm tiêu chí "tiếng ồn"
- Thêm `noise` vào `HABITS` trong `src/matching.ts` (1 = rất yên tĩnh, 5 = thường xuyên ồn: nhạc, gọi điện, game). Thêm nhãn vào `traitLabels`.
- Hồ sơ cũ thiếu khóa `noise`: **bỏ qua tiêu chí này khi tính điểm** (không gán mặc định). Viết `readProfile` theo hướng chịu được khóa thiếu.
- Thêm câu hỏi vào onboarding và trang hồ sơ.
- **Nghiệm thu:** điểm của các cặp hồ sơ cũ không đổi. Test riêng cho cặp có và không có `noise`.

---

## ĐỢT 2 – AI CHO DEMO

### Task 2.1 – AI điền hồ sơ từ đoạn văn tự do ⭐
- **Trải nghiệm:** ở bước đầu onboarding và trong trang Hồ sơ có ô "Dán tin bạn từng đăng trên nhóm, hoặc tự mô tả bằng lời của bạn". Bấm "AI điền giúp" thì form được điền sẵn. Ô nào do AI điền thì tô nền nhạt và có tooltip trích dẫn câu gốc. Ô AI không chắc chắn thì để trống với nhãn "Chưa rõ, hãy chọn".
- API `POST /api/ai/extract-profile` nhận `{ text (≤ 1500 ký tự), consent: true }` và trả về bản nháp, **không lưu**.
- Gọi `scrubPII` trước khi gửi, rồi trả `removed` cho giao diện để báo "Đã ẩn 1 số điện thoại trước khi gửi cho AI".
- Schema đầu ra (mọi trường có thể là `null`):
  ```json
  { "area": "Hà Đông|Thanh Xuân|Cầu Giấy|null",
    "budget_min": "số, nghìn đồng", "budget_max": "số, nghìn đồng", "move_days": "số",
    "smoking": "bool", "no_smoking": "bool", "pets": "bool", "no_pets": "bool",
    "habits": { "sleep": "1-5", "clean": "1-5", "guests": "1-5", "pets": "1-5", "noise": "1-5" },
    "tolerances": { "sleep": "[lo,hi]", "...": "..." },
    "evidence": { "<tên trường>": "trích nguyên văn ngắn" } }
  ```
- Prompt phải: giải thích thang 1–5 của từng tiêu chí bằng ví dụ cụ thể; cấm suy đoán giới tính, tuổi và các thuộc tính nhạy cảm; trường nào không có bằng chứng thì trả `null`.
- Server giới hạn giá trị vào khoảng hợp lệ và bỏ mọi trường thừa.
- **Fallback theo quy tắc** (bắt buộc, đồng thời dùng làm test):
  - giá: "2tr", "2 triệu", "1tr5", "1.5-2tr", "dưới 3 triệu";
  - khu vực: "HĐ", "Hà Đông", "Mỗ Lao", "Văn Quán", "PTIT", "Học viện Bưu chính" → Hà Đông;
  - hút thuốc và thú cưng: "không hút thuốc", "có nuôi mèo";
  - giờ ngủ: "ngủ sớm" → 1–2, "cú đêm/thức khuya" → 4–5;
  - gọn gàng: "sạch sẽ", "gọn gàng", "ngăn nắp".
- **Nghiệm thu:** bộ 15 câu mẫu tiếng Việt trong test cho fallback; test với Gemini giả lập trả JSON sai schema → dùng fallback.

### Task 2.2 – AI điền tin phòng và danh sách "Cần hỏi"
- Thêm bảng:
  ```sql
  CREATE TABLE IF NOT EXISTS listing_details(listing_id TEXT PRIMARY KEY REFERENCES room_listings(id) ON DELETE CASCADE,
    deposit INTEGER, electricity TEXT, water TEXT, internet TEXT, room_type TEXT, private_bathroom INTEGER,
    amenities TEXT NOT NULL DEFAULT '[]', rules TEXT NOT NULL DEFAULT '[]', updated INTEGER NOT NULL);
  ```
- Form đăng tin có thêm các trường có cấu trúc: tiền cọc; điện, nước, mạng (đã gồm / tính riêng kèm giá / chưa rõ); loại phòng; nhà tắm riêng; tiện nghi (điều hòa, máy giặt, nóng lạnh, chỗ để xe, thang máy, chỗ phơi); nội quy (giờ đóng cổng, khách qua đêm, thú cưng, nấu ăn).
- Có nút "AI điền từ tin có sẵn", cách làm giống task 2.1.
- Trang chi tiết tin hiển thị **"Tổng chi phí dự kiến/người"** và các chip **"Cần hỏi"** cho trường còn trống. Nút "Thêm vào câu hỏi xem phòng" chèn các mục cần hỏi vào chat.

### Task 2.3 – Kiểm tra mâu thuẫn trong hồ sơ
- Khi lưu hồ sơ có bio thay đổi, chạy kiểm tra quy tắc (từ khóa) và kiểm tra AI (nếu có consent), trả về `warnings: [{ field, message }]`.
- Ví dụ: bio ghi "hay thức khuya chơi game" nhưng `sleep = 1`.
- Cảnh báo **không chặn** việc lưu. Giao diện hiện "Có thể bạn muốn xem lại: …" kèm nút sửa nhanh.

### Task 2.4 – Mô phỏng xung đột riêng cho từng cặp + AI hòa giải ⭐ (tính mới chính)
- **Vị trí:** trong trang chat của một kết nối đã chấp nhận, có nút "Thử sống chung trước (5 phút)".
- **Chọn chủ đề (quy tắc, chạy trên server):** lấy tối đa 3 chủ đề có độ lệch lớn nhất. Nguồn gồm khoảng cách thói quen hai chiều trong `matching.ts` và các câu trả lời khác nhau trong `lifestyle_answers`.
- **Sinh tình huống (AI):** với mỗi chủ đề tạo `{ topic, situation (≤ 300 ký tự, bối cảnh sinh viên Hà Nội cụ thể), options: [3 phương án trung tính] }`. Chỉ gửi cho AI nhãn chủ đề và mức lệch, không gửi dữ liệu cá nhân. Fallback dùng tình huống tương ứng trong `browser/cohabitation.ts`.
- **Trả lời:** mỗi người chọn phương án và có thể ghi chú ngắn. **Câu trả lời của mỗi người bị ẩn cho đến khi cả hai đã trả lời.**
- **AI hòa giải:** khi đủ hai bên, tạo
  ```json
  { "agreed": ["chủ đề hai bạn đã giống nhau"],
    "differences": [{ "topic": "", "summary": "mô tả trung tính, không phán xét ai đúng" }],
    "compromises": [{ "topic": "", "proposal": "phương án dung hòa cụ thể, đo được (giờ, tần suất, số tiền)" }] }
  ```
  Ghi chú tự do phải qua `scrubPII` trước khi gửi. Fallback: liệt kê điểm giống và khác, kèm phương án dung hòa soạn sẵn cho từng chủ đề.
- Thêm bảng:
  ```sql
  CREATE TABLE IF NOT EXISTS simulations(id TEXT PRIMARY KEY, invite_id TEXT NOT NULL REFERENCES invites(id) ON DELETE CASCADE,
    status TEXT NOT NULL, items TEXT NOT NULL, result TEXT, source TEXT, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS simulation_answers(simulation_id TEXT NOT NULL REFERENCES simulations(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, answers TEXT NOT NULL, created INTEGER NOT NULL,
    PRIMARY KEY(simulation_id, user_id));
  ```
- Giới hạn: tối đa 1 mô phỏng đang mở và 3 mô phỏng cho mỗi kết nối.
- **Nghiệm thu:** người ngoài cuộc không truy cập được. Không xem được câu trả lời của người kia trước khi mình trả lời. Kết quả hòa giải hiển thị nguồn AI hoặc quy tắc.

### Task 2.5 – Soạn thỏa thuận sống chung tự động ⭐
- Từ kết quả hòa giải (task 2.4) và các điểm lệch, tạo bản nháp gồm 6–10 điều khoản, mỗi điều `{ topic, clause, detail_measurable }`. Ví dụ: "Giờ yên tĩnh 23:00–6:30, gọi điện ngoài hành lang".
- Thêm bảng:
  ```sql
  CREATE TABLE IF NOT EXISTS agreement_docs(id TEXT PRIMARY KEY, invite_id TEXT NOT NULL REFERENCES invites(id) ON DELETE CASCADE,
    clauses TEXT NOT NULL, version INTEGER NOT NULL, source TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS agreement_signatures(doc_id TEXT NOT NULL REFERENCES agreement_docs(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, version INTEGER NOT NULL, signed_at INTEGER NOT NULL,
    PRIMARY KEY(doc_id, user_id));
  ```
- Hai bên cùng sửa từng điều khoản. Mỗi lần sửa thì tăng `version` và **xóa chữ ký cũ**. Thỏa thuận chỉ có hiệu lực khi cả hai đã ký đúng version hiện tại.
- Hiển thị trong chat và trong Góc sống chung (thay thế dần danh sách `agreements` dạng text, nhưng vẫn giữ dữ liệu cũ). Có trang in hoặc xuất PDF bằng `window.print()` với CSS riêng cho bản in.
- Ghi chú pháp lý cố định: "Thỏa thuận sinh hoạt tự nguyện, không thay thế hợp đồng thuê nhà."
- Check-in ở task 1.3 bổ sung câu hỏi "Điều khoản nào chưa được thực hiện?", chọn từ danh sách điều khoản đã ký.

### Task 2.6 – AI trong check-in ngày 7/30
- Khi người dùng gửi check-in có ghi chú, AI tóm tắt thành `{ topics: [], sentiment: "tốt|trung tính|căng thẳng", suggestion: "gợi ý riêng cho người này" }`, lưu vào `ai_summary`. Gợi ý ví dụ: "Bạn có muốn đề xuất sửa điều khoản Khách qua đêm không?", kèm nút mở thỏa thuận.
- **Tín hiệu nguy hiểm** (quy tắc từ khóa là bắt buộc, AI chỉ bổ sung): bạo lực, đe dọa, quấy rối, bị giữ tiền hoặc giấy tờ. Khi phát hiện thì hiện ngay thông tin hỗ trợ (113, đường dây nóng 111 cho trẻ em và phụ nữ, nút báo cáo) và tạo phiếu hỗ trợ ưu tiên cho quản trị viên. **Không tự kết luận về người kia.**
- Gợi ý chỉ hiển thị cho người viết, không tiết lộ cho người ở cùng.

### Task 2.7 – Cảnh báo lừa đảo và nội dung rủi ro
- Thêm bảng:
  ```sql
  CREATE TABLE IF NOT EXISTS risk_flags(id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('listing','message','profile')),
    ref_id TEXT NOT NULL, level TEXT NOT NULL CHECK(level IN ('low','medium','high')), reasons TEXT NOT NULL,
    source TEXT NOT NULL, reviewed INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
  ```
- **Tin nhắn:** chỉ dùng quy tắc (để không tăng độ trễ). Bắt các mẫu như: chuyển khoản hoặc cọc trước khi xem phòng, số tài khoản, "giữ chỗ", mã OTP, link rút gọn, yêu cầu chuyển sang Zalo/Telegram ngay từ tin đầu. Khi khớp, hiện thẻ "Lưu ý an toàn" cho **người nhận**, ví dụ "Đừng chuyển tiền cọc trước khi xem phòng và gặp trực tiếp", **không chặn tin nhắn**.
- **Tin phòng và bio:** dùng quy tắc kết hợp AI phân loại `{ level, reasons[] }` khi tạo hoặc cập nhật. Mức `high` thì tạm ẩn tin khỏi danh sách công khai chờ quản trị viên duyệt, và báo cho người đăng lý do.
- Quản trị → tab "Rủi ro" xếp theo mức độ, có nút "Bỏ qua" hoặc "Xử lý" (ẩn tin, cảnh cáo, khóa: quản trị viên tự quyết).
- **Nghiệm thu:** bộ 20 câu mẫu (10 rủi ro, 10 bình thường) trong test quy tắc, tỷ lệ báo nhầm trên câu bình thường bằng 0.

### Task 2.8 – Tìm kiếm bằng ngôn ngữ tự nhiên (tùy chọn, làm nếu còn thời gian)
- Ô tìm kiếm ở Khám phá và Tin ở ghép, ví dụ: "bạn nữ không hút thuốc gần PTIT dưới 2tr5, ngủ sớm".
- AI chuyển câu thành bộ lọc JSON hiện có, rồi hiển thị bộ lọc dưới dạng chip cho người dùng sửa. Fallback dùng parser của task 2.1.

---

## ĐỢT 3 – HỌC TỪ DỮ LIỆU THẬT

### Task 3.1 – Hiệu chỉnh trọng số bằng học máy ⭐ (phần "AI" có cơ sở học thuật)
- **Dữ liệu huấn luyện:**
  - Nhãn yếu: lời mời được chấp nhận (1) hoặc từ chối (0), kèm lý do từ task 1.4.
  - Nhãn mạnh: check-in ngày 30 với `still_living = Có` và `satisfaction ≥ 4` (1), ngược lại (0). Nhãn mạnh có trọng số mẫu cao hơn.
- **Đặc trưng của một cặp:** mức phù hợp từng tiêu chí (min của hai chiều), tỷ lệ giao ngân sách, chênh lệch ngày chuyển vào, tỷ lệ trùng câu trả lời tình huống, chỉ báo cùng trường.
- **Mô hình:** hồi quy logistic có chuẩn hóa L2, viết bằng TypeScript thuần trong `src/learning.ts`. Chạy offline bằng `npm run manage -- train-weights`.
- **Đánh giá:** chia train/holdout theo thời gian. Báo AUC và log-loss của mô hình so với baseline là công thức hiện tại. Chỉ lưu mô hình nếu tốt hơn baseline.
- Thêm bảng `model_versions(id, weights TEXT, n_samples INTEGER, auc REAL, baseline_auc REAL, synthetic INTEGER, created INTEGER)`.
- **Áp dụng:** trọng số hiệu dụng của tiêu chí i = trọng số người dùng tự chọn × hệ số học được `m_i`. Hệ số trộn với 1 theo `λ = n / (n + 50)`. Khi `n < 30` thì không áp dụng (`m_i = 1`). Ngưỡng đủ điều kiện giữ nguyên.
- **Minh bạch:**
  - Ở chân trang Khám phá: "Mô hình v3 · hiệu chỉnh từ 84 phản hồi · AUC 0,71 (baseline 0,64)".
  - Trong giải thích từng cặp: "Yếu tố đóng góp nhiều nhất: giờ ngủ, vệ sinh".
  - Không bao giờ hiển thị điểm như xác suất thành công.
- **Dữ liệu mô phỏng cho demo:** lệnh `npm run manage -- seed-synthetic` sinh dữ liệu giả có cờ `synthetic`. Mặc định huấn luyện **loại trừ** dữ liệu này, trừ khi thêm `--include-synthetic`. Mô hình huấn luyện trên dữ liệu giả phải hiện nhãn "DEMO – dữ liệu mô phỏng".
- **Nghiệm thu:** có test đơn vị cho gradient descent trên bộ dữ liệu nhỏ biết trước nghiệm; test rằng khi `n < 30` thì điểm không đổi.

### Task 3.2 – Báo cáo chất lượng tiêu chí
- Quản trị → tab "Mô hình": hệ số `m_i` theo thời gian; tiêu chí nào hay xuất hiện trong lý do từ chối và bất đồng ngày 30; so sánh tỷ lệ còn ở chung ngày 30 giữa nhóm có ký thỏa thuận và nhóm không ký.
- Đây là số liệu đưa vào báo cáo kết quả của dự án.

---

## 5. Bộ demo

### Task D.1 – Dữ liệu demo
- Lệnh `npm run manage -- seed-demo`: chỉ chạy khi `DEMO_MODE=1`, từ chối nếu CSDL đã có người dùng thật.
- Tạo khoảng 30 hồ sơ ở Hà Đông với tên có tiền tố "[Demo]", đa dạng thói quen, kèm 6 tin ở ghép.
- Tạo 2 tài khoản trình diễn với mật khẩu sinh ngẫu nhiên và in ra console một lần, không ghi vào mã.
- Tạo sẵn 1 cặp đã có Góc sống chung và đã chuyển vào 7 ngày trước, để demo check-in.
- Thêm bảng `demo_users(user_id PK)`. Hồ sơ demo không bao giờ hiện cho người dùng thật khi `DEMO_MODE` tắt.

### Task D.2 – Kịch bản demo 7 phút (ghi vào `KICH_BAN_DEMO.md`)
1. Dán một tin Facebook thật đã ẩn thông tin → AI điền hồ sơ, chỉ ra các ô "Chưa rõ" (task 2.1).
2. Khám phá: điểm hai chiều, giải thích, so sánh ba hồ sơ, dòng "Mô hình v… hiệu chỉnh từ … phản hồi" (task 3.1).
3. Gửi lời mời → tài khoản B chấp nhận → nhắn một tin chứa "chuyển cọc trước" → thẻ cảnh báo hiện cho người nhận (task 2.7).
4. "Thử sống chung trước": 3 tình huống riêng cho cặp → AI hòa giải (task 2.4).
5. Tạo thỏa thuận tự động → hai bên ký (task 2.5).
6. Góc sống chung → xác nhận chuyển vào → check-in ngày 7 với ghi chú → AI tóm tắt và gợi ý sửa điều khoản (task 1.2, 1.3, 2.6).
7. Trang Quản trị: phễu, tỷ lệ còn ở chung ngày 30, hàng chờ rủi ro, báo cáo mô hình.

---

## 6. Thứ tự đề xuất

| Thứ tự | Task | Ghi chú |
|---|---|---|
| 1 | 0.1, 0.2 | Nền tảng cho mọi task sau |
| 2 | 1.1, 1.2, 1.3, 1.4 | Đủ để bắt đầu cho người dùng thật thử |
| 3 | 2.1 | Demo ấn tượng nhất, đồng thời tăng tỷ lệ hoàn tất hồ sơ |
| 4 | 2.4, 2.5 | Tính mới chính của đề tài |
| 5 | 1.5, 1.6, 1.7 | Hoàn thiện để mở rộng thử nghiệm |
| 6 | 2.7, 2.6, 2.2, 2.3 | |
| 7 | D.1, D.2 | Chuẩn bị trình diễn |
| 8 | 3.1, 3.2 | Chạy khi đã có từ 30 phản hồi thật; dùng dữ liệu mô phỏng cho demo |
| — | 2.8 | Tùy chọn |

Nếu cần demo gấp, đi theo thứ tự: 0.2 → 2.1 → 2.4 → 2.5 → 2.7 → D.1 → D.2.

## 7. Không làm trong giai đoạn này

- Cổng thanh toán và thu tiền cọc hoặc tiền thuê hộ. Nâng cấp gói vẫn do quản trị viên duyệt.
- eKYC, thu ảnh CCCD, sinh trắc học, OTP qua SMS.
- Ứng dụng native.
- Tự động khóa tài khoản dựa trên kết quả AI.
- Dùng AI để chấm điểm nhân cách, độ tin cậy hay độ an toàn của một người.
- Gửi hồ sơ đầy đủ, tin nhắn chat hoặc thông tin định danh cho bên AI.
