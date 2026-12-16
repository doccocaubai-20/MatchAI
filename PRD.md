# Task 11 — Tài liệu đặc tả sản phẩm (PRD)

*Tài liệu này là hướng dẫn xây dựng cho Task 12 — viết cho công cụ lập trình được nêu ở mục 7. Các phần mô phỏng được đánh dấu; công cụ sẽ xây dựng phần mô phỏng.*

#### 1. Tổng quan

- **Sản phẩm:** ROOMMATE-MATCH AI giúp sinh viên tìm bạn ở ghép bằng cách đối chiếu hai chiều hồ sơ và giải thích điểm phù hợp, khác biệt để họ quyết định có liên hệ hay không.
- **Khách hàng lý tưởng:** Sinh viên đang thuê trọ hoặc cần tìm bạn ở ghép tại Hà Nội. Đợt thử nghiệm đầu tiên tập trung ở Hà Đông, ưu tiên sinh viên PTIT và các trường đại học lân cận.
- **Nền tảng:** Website tối ưu cho điện thoại, có thể mở bằng liên kết mời.

#### 2. Câu chuyện sản phẩm

Một sinh viên mở liên kết mời và đọc cách hồ sơ của mình sẽ được sử dụng trước khi đồng ý hiển thị. Bạn điền tình trạng chỗ ở, thời điểm chuyển vào, ngân sách, khu vực, thói quen và điều kiện ở ghép có thể chấp nhận. Website hiển thị hai hồ sơ phù hợp đã được nhóm đối chiếu thủ công; người dùng thấy hồ sơ cơ bản hoặc hồ sơ kèm giải thích tương thích. Sau khi cân nhắc, người dùng có thể gửi lời mời tới một người cụ thể; thông tin liên hệ chỉ được chia sẻ khi cả hai đồng ý.

#### 3. Mục tiêu & thước đo thành công

- **Mục tiêu:** Kiểm tra người thử có tự hoàn thành được luồng từ mở liên kết đến gửi lời mời hay không.
- **Mục tiêu:** Đo khả năng cung cấp đủ hồ sơ phù hợp, tách riêng người có 0, 1 và ít nhất 2 hồ sơ phù hợp.
- **Mục tiêu:** So sánh quyết định gửi lời mời giữa hồ sơ cơ bản và hồ sơ có giải thích tương thích; tìm hiểu người dùng có hiểu lý do phù hợp, điểm cần cân nhắc và câu hỏi gợi ý hay không.
- **Thước đo thành công:** Số và tỷ lệ người mở liên kết hoàn thành hồ sơ, xem gợi ý và tự gửi ít nhất một lời mời; ghi nhận riêng nơi họ cần trợ giúp hoặc dừng lại.
- **Thước đo thành công:** Số và tỷ lệ hồ sơ hoàn tất có 0, 1 hoặc ít nhất 2 hồ sơ phù hợp; ghi nguyên nhân khi không đủ lựa chọn.
- **Thước đo thành công:** Với người đủ ít nhất 2 hồ sơ phù hợp, so sánh tỷ lệ gửi lời mời giữa hai phiên bản A/B; ghi lại lý do gửi hoặc bỏ qua và câu trả lời về mức độ hiểu phần giải thích. Không đặt ngưỡng phần trăm trước khi có kết quả.

#### 4. Khối lượng công việc trong 1 tuần

- **Chốt đưa vào:** Mở liên kết mời; đọc và đồng ý cho hiển thị hồ sơ; hoàn thành hồ sơ; xem hai hồ sơ phù hợp; gửi hoặc bỏ qua lời mời. Giữ nguyên website hiện có và chỉ sửa phần cần thiết cho luồng này.
- **Mô phỏng:** Nhóm tự đối chiếu điều kiện bắt buộc và tương thích hai chiều theo quy trình thống nhất. Nhóm chuẩn bị thủ công nội dung về điểm phù hợp, khác biệt cần cân nhắc và câu hỏi gợi ý. Website phải ghi rõ nội dung ghép và giải thích do nhóm chuẩn bị từ thông tin người dùng tự khai, không phải kết quả đã được xác minh độc lập.
- **Mẫu nội dung mô phỏng:** “Điểm phù hợp: Cả hai đang tìm bạn ở ghép tại [khu vực đã chọn]. Điểm khác biệt cần cân nhắc: [khác biệt nhóm ghi nhận từ hai hồ sơ]. Câu hỏi gợi ý: Bạn thường sinh hoạt vào khung giờ nào, và bạn linh hoạt ra sao khi lịch sinh hoạt của bạn cùng phòng khác mình?” Đây là câu chữ mẫu, không phải kết luận áp cho mọi cặp hồ sơ.
- **Phân nhóm A/B:** Chỉ người có ít nhất hai hồ sơ phù hợp được phân ngẫu nhiên gần 1:1; họ chỉ xem một phiên bản. Hai phiên bản dùng cùng hồ sơ và chức năng; bản B thêm phần giải thích do nhóm chuẩn bị. Trường hợp có 0 hoặc 1 hồ sơ phù hợp được ghi nhận riêng; nếu có 1 hồ sơ, người dùng vẫn có thể gửi lời mời.
- **Gác lại:** Ghép tự động bằng AI; xác minh danh tính hoặc thông tin; nhắn tin trong ứng dụng; thanh toán; tìm phòng hoặc thanh lý đồ; mở rộng vận hành sang các quận khác. Không xóa chức năng hiện có ngoài phạm vi; không sửa chúng nếu không cần cho Happy Path.

#### 5. User story cốt lõi

1. Là sinh viên nhận liên kết mời, tôi muốn biết mục đích sử dụng thông tin trước khi tham gia để tự quyết định có đồng ý hay không.
2. Là sinh viên đang tìm bạn ở ghép, tôi muốn nhập tình trạng chỗ ở, thời điểm chuyển vào, ngân sách, khu vực, thói quen và điều kiện chấp nhận để nhóm có thể đối chiếu hồ sơ.
3. Là người đã hoàn thành hồ sơ, tôi muốn thấy số hồ sơ phù hợp và hai hồ sơ được chọn để biết mình có lựa chọn thực tế hay không.
4. Là người xem gợi ý, tôi muốn thấy hồ sơ cơ bản hoặc phần giải thích phù hợp, khác biệt và câu hỏi gợi ý để cân nhắc việc liên hệ.
5. Là người chọn một hồ sơ, tôi muốn gửi lời mời và thấy trạng thái đã gửi; thông tin liên hệ của tôi chỉ được chia sẻ khi cả hai đồng ý.

#### 6. Giao diện & Luồng trải nghiệm chính

- **Giao diện/đường dẫn:**
  - Trang liên kết mời: giới thiệu mục đích, cách sử dụng thông tin và nút bắt đầu.
  - Trang đồng ý: ghi nhận lựa chọn đồng ý hiển thị hồ sơ trước khi hồ sơ được đưa vào đối chiếu.
  - Trang hoàn thành hồ sơ: các trường cần thiết cho Happy Path và xác nhận đã lưu.
  - Trang gợi ý: trạng thái 0, 1 hoặc ít nhất 2 hồ sơ phù hợp; trạng thái A hoặc B chỉ áp dụng cho người đủ điều kiện.
  - Trang chi tiết và lời mời: hồ sơ, nút gửi lời mời/bỏ qua, xác nhận trạng thái; không hiển thị thông tin liên hệ trước khi hai bên đồng ý.
- **Luồng chính:** Liên kết mời → đồng ý hiển thị hồ sơ → hoàn thành hồ sơ → xem gợi ý phù hợp → gửi lời mời tới một người cụ thể.
- **Mô hình tham chiếu:** EZHouse — đưa khu vực và chi phí lên phần hồ sơ/gợi ý; RoomSync — để người dùng tự xem và chọn hồ sơ; RoomieMatch — các yếu tố ngân sách và thói quen được thể hiện trong đối chiếu. Đây là tham khảo về cách trình bày, không phải bằng chứng rằng người dùng của nhóm muốn các chức năng này. Nguồn đã ghi trong Task 10: [EZHouse](https://ezhouse.vn/o-ghep), [RoomSync](https://www.roomsync.com/), [RoomieMatch](https://rommie-match.vercel.app/).

#### 7. Mô hình dữ liệu & chi tiết kỹ thuật

- **Vai trò & quyền truy cập:** Người thử chỉ xem và sửa hồ sơ của mình, xem hồ sơ được phép dùng để ghép và gửi lời mời. Chỉ thành viên nhóm được xem dữ liệu thử nghiệm cần cho việc đối chiếu thủ công. Dùng cổng truy cập hiện có hoặc giới hạn bản xem trước cho nhóm thử; không công khai hồ sơ hoặc thông tin liên hệ.
- **Mô hình dữ liệu:** Dùng cấu trúc hiện có nếu đáp ứng luồng. Tối thiểu cần hồ sơ người dùng (đồng ý, tình trạng chỗ ở, thời điểm chuyển vào, ngân sách, khu vực, thói quen, điều kiện chấp nhận); bản ghi đối chiếu (hai hồ sơ, điều kiện phù hợp, ghi chú thủ công, phiên bản A/B); lời mời (người gửi, người nhận, trạng thái); sự kiện luồng (hoàn tất hồ sơ, số hồ sơ phù hợp, xem hồ sơ, gửi/bỏ qua lời mời).
- **Chi tiết kỹ thuật:** Cập nhật kho mã nguồn hiện có: TypeScript, Node.js 24, Express 5, REST API, SQLite khi chạy cục bộ, Turso (libSQL) khi chạy trực tuyến và Vercel để triển khai. Giữ nguyên quy tắc biến môi trường; không đưa bí mật vào mã nguồn hoặc GitHub. Kho mã nguồn công khai hiện liệt kê `src/`, `browser/`, `static/`, `api/`, `tests/`, `docs/` và các lệnh `npm test`, `npm run build`, `npm run build:vercel`; người triển khai phải kiểm tra cấu trúc và lệnh hiện hành trước khi sửa. [Kho mã nguồn](https://github.com/doccocaubai-20/MatchAI). Website hiện tại: https://roommatematch-pilot.vercel.app/.
- **Hướng triển khai & Kế hoạch:** Claude Code là công cụ triển khai chính; Codex là người rà soát độc lập, chạy kiểm thử và kiểm tra trải nghiệm. Chỉ Claude Code sửa mã trong một lượt; Codex rà soát ở chế độ chỉ đọc để tránh hai công cụ ghi đè lẫn nhau. Huy duyệt kế hoạch và thay đổi mã. Dùng gói nhóm đang trả phí; không mua thêm công cụ hoặc dịch vụ.
  1. **Rà soát trước khi sửa:** Claude Code đọc README, cấu trúc mã, kiểm thử và luồng đang có; chạy kiểm thử/build; so sánh với PRD và liệt kê khác biệt. Chưa sửa cho tới khi Huy duyệt kế hoạch.
  2. **Hoàn thiện luồng trên website hiện có:** sửa từng phần còn thiếu của năm bước Happy Path; không viết lại kiến trúc hoặc chức năng ngoài phạm vi.
  3. **Thêm điều kiện thử nghiệm:** ghi nhận đồng ý và sự kiện; giữ đối chiếu thủ công; phân A/B ngẫu nhiên gần 1:1 chỉ khi có ít nhất hai hồ sơ phù hợp; ghi riêng 0 và 1 hồ sơ.
  4. **Rà soát độc lập:** Codex đọc PRD và thay đổi, chạy `npm test`, `npm run build`, `npm run build:vercel`, ghi lỗi và bước tái hiện mà không sửa mã.
  5. **Sửa và phát hành bản xem trước:** Claude Code xử lý lỗi đã xác nhận; Huy kiểm tra lại tiêu chí nghiệm thu rồi triển khai bản xem trước trên Vercel, giới hạn người được truy cập.

  **Nội dung quy tắc cho `CLAUDE.md` và `AGENTS.md`:**
  > Sản phẩm: ROOMMATE-MATCH AI; khách hàng: sinh viên tìm bạn ở ghép tại Hà Nội; đợt thử đầu ở Hà Đông. Làm theo PRD và giữ Happy Path năm bước. Trước khi sửa, kiểm tra kiến trúc và ghi các khác biệt; chỉ sửa phần cần cho PRD. Giữ TypeScript, Node.js 24, Express 5, SQLite/Turso và Vercel hiện có. Không tự chuyển đối chiếu thủ công thành ghép bằng AI. Giữ nguyên ngoài phạm vi các chức năng không liên quan; không thêm thanh toán, xác minh danh tính hoặc nhắn tin. Không để lộ thông tin liên hệ trước khi hai bên đồng ý. Không đưa bí mật hoặc tệp `.env` lên GitHub. Sau mỗi phần, chạy kiểm thử liên quan; trước khi hoàn tất chạy `npm test`, `npm run build`, `npm run build:vercel`.
- **Cách dùng PRD:**
  1. Huy mở kho GitHub hiện có và yêu cầu Claude Code đọc PRD này cùng README, kiểm tra trạng thái mã hiện tại, liệt kê điểm khác biệt và đề xuất kế hoạch; chưa cho sửa ở bước này.
  2. Huy duyệt kế hoạch; lưu PRD vào kho mã dưới tên `PRD.md` và phần quy tắc vào `CLAUDE.md`, `AGENTS.md`.
  3. Claude Code thực hiện lần lượt từng phần; sau mỗi phần, Huy kiểm tra luồng và tiêu chí nghiệm thu.
  4. Codex nhận PRD và phần thay đổi để rà soát chỉ đọc, chạy các lệnh kiểm thử, trả về lỗi và cách tái hiện.
  5. Claude Code sửa lỗi đã xác nhận; Huy kiểm tra lại và triển khai bản xem trước trên Vercel.

#### 8. Tiêu chí nghiệm thu

1. Người thử mở được liên kết mời và thấy mục đích sử dụng thông tin trước khi quyết định.
2. Hồ sơ không được đưa vào đối chiếu trước khi người dùng đồng ý hiển thị.
3. Người thử có thể hoàn thành hồ sơ trên điện thoại và thấy trạng thái hoàn tất.
4. Hệ thống ghi nhận riêng người có 0, 1 và ít nhất 2 hồ sơ phù hợp; trường hợp 0 hoặc 1 không bị đưa vào so sánh A/B.
5. Người có ít nhất 2 hồ sơ phù hợp được phân vào đúng một phiên bản; cả hai phiên bản có cùng thông tin và chức năng, bản B có nội dung giải thích mô phỏng như quy định.
6. Người thử có thể gửi lời mời hoặc bỏ qua; trạng thái hành động được ghi nhận và có thể kiểm tra sau đó.
7. Thông tin liên hệ không xuất hiện với người khác trước khi hai bên đồng ý chia sẻ.
8. Một người không tham gia nhóm phát triển có thể tự hoàn thành toàn bộ Happy Path mà không cần hướng dẫn trực tiếp.
9. Các sự kiện đủ để tính ba thước đo ở mục 3; người kiểm tra có thể phân biệt người cần trợ giúp, hồ sơ không đủ lựa chọn và quyết định gửi/bỏ qua.
10. `npm test`, `npm run build` và `npm run build:vercel` chạy thành công; bản xem trước Vercel mở được cho người thử được phép truy cập.

#### 9. Thách thức & phát hiện

- **Thách thức**
  - Khoảng trống kiểm chứng: chưa biết Hà Đông có đủ hồ sơ được đồng ý và phù hợp để người dùng lựa chọn; PRD tách riêng số hồ sơ và hành vi gửi lời mời (đang tiếp diễn)
  - Rủi ro khả thi kinh tế: mục tiêu doanh thu và mức giá một lần hiện tại chưa khớp ngay cả với ước tính rất rộng về số sinh viên Hà Nội (đang tiếp diễn)
- **Nhật ký phát hiện**
  - Nhóm mở rộng thị trường mục tiêu ra toàn Hà Nội nhưng giữ Hà Đông làm nơi thử trước, dựa trên khả năng tiếp cận, kiểm soát chi phí và tập hợp hồ sơ hai chiều (founder experience)
  - README kho GitHub liệt kê cấu trúc mã và lệnh kiểm thử/build; cần giữ nguyên kiến trúc khi cập nhật (market research)

#### 10. Ghi chú từ Miko

- **Đóng góp của team**
  - **Làm sắc nét qua thảo luận:** Team phân biệt thị trường mục tiêu toàn Hà Nội với nơi thử ban đầu ở Hà Đông; giữ nguyên Happy Path, đối chiếu thủ công và thử nghiệm A/B.
  - **Phát hiện được bổ sung:** Team chia sẻ kho mã GitHub, công nghệ đang dùng và kế hoạch phối hợp Claude Code với Codex.
  - **Phát hiện độc quyền từ team:** Không có.
- **Nhận định của Miko**
  - Problem: Sinh viên cần thông tin đáng tin cậy và cách đánh giá độ phù hợp trước khi sống chung; 3/5 người được phỏng vấn lo thông tin tự khai thiếu chính xác (mẫu nhỏ).
  - Gain: Chưa định lượng thời gian tiết kiệm, tiền thuê tránh được hay lợi ích trên mỗi sinh viên; mức giá so với lợi ích chưa tính được.
  - Economics: Giá giả định một lần ₫49.000–₫99.000; đánh giá trước cho thấy biên thấp. Lợi ích chưa định lượng nên chưa biết mức giá có đủ nhỏ so với giá trị không.
  - Volume: Hà Nội được dự báo có 650.000–700.000 sinh viên vào năm 2030 ([VnExpress](https://vnexpress.net/ha-noi-se-chuyen-phan-lon-sinh-vien-dai-hoc-ra-khoi-noi-do-4952781.html)); đây không phải số sinh viên đang tìm bạn ở ghép. Ngay cả nếu cả 700.000 người đều mua một lần mỗi năm ở mức ₫99.000, doanh thu chỉ khoảng ₫69,3 tỷ, tương đương khoảng US$2,8 triệu/năm theo tỷ giá quy đổi ₫25.000/US$ trong tài liệu công cụ; vẫn thấp hơn mốc US$5 triệu. Đây là phép tính trần rất thuận lợi, không phải dự báo. Muốn giữ tham vọng hiện tại, cần một đòn bẩy khác như doanh thu định kỳ, giá trị mỗi khách hàng cao hơn hoặc thêm nhóm khách hàng.
  - Distribution: Hà Đông, PTIT và các trường lân cận là điểm tiếp cận ban đầu do team chọn; khả năng đăng bài và số sinh viên có thể mời vẫn cần kiểm chứng.
  - Setting: Team có Huy phụ trách xây dựng, Dũng có thế mạnh điều phối và tiếp xúc sinh viên, Ngọc Anh phụ trách bán hàng; có sẵn website, kho mã và hai công cụ lập trình trả phí. Chưa có quyền truy cập cụ thể của nhóm người thử.
  - Biggest risk: Không tập hợp đủ hồ sơ có sự đồng ý và phù hợp để người dùng gửi lời mời; ngay cả khi nhu cầu được xác nhận, mô hình giá một lần có thể không đạt tham vọng doanh thu.
  - My bet: Bản thử tại Hà Đông có thể cho biết luồng có tự vận hành và phần giải thích có ảnh hưởng tới quyết định liên hệ không; giữ ghép thủ công và đo hành vi sẽ học nhanh hơn xây ghép tự động.
  - The team: Team đã xây được website và mã nguồn có cấu trúc để cập nhật; hướng tiếp cận rõ hơn khi tách thị trường rộng khỏi địa bàn thử.
- **Nhật ký cập nhật hồ sơ**
  - market_focus: "Start in Hà Đông, Vietnam, where the team plans to reach target students" → "Mục tiêu: sinh viên thuê trọ hoặc tìm bạn ở ghép trên toàn Hà Nội; thử nghiệm ban đầu tại Hà Đông, ưu tiên PTIT và trường lân cận; mở rộng sau khi kiểm chứng" (founder_decision) — lợi thế tiếp cận, chi phí và mật độ hồ sơ
  - prototype_scope: 5 bước Happy Path tại Hà Đông; ghép hai chiều và giải thích do nhóm chuẩn bị thủ công; ghi riêng trường hợp 0, 1 và từ 2 hồ sơ phù hợp (founder_decision)
  - prototype_success_metrics: hoàn tất luồng tự phục vụ; mức đủ hồ sơ phù hợp; so sánh hành vi gửi lời mời và mức độ hiểu phần giải thích A/B (founder_decision)
  - prototype_exists: Claude Code và Codex; cập nhật website và kho mã hiện có trên Vercel (founder_decision)
  - activity: 2 (reasoning)
  - contribution: 2 (insights)
  - submitted: 2026-12-16
  - **Bài nộp cần xem lại**
    - Task 6 — Đánh giá thị trường: quy mô và khả năng tiếp cận mới cần tính theo toàn Hà Nội, không chỉ Hà Đông.
    - Task 8 — Quyết định & Giả thuyết sáng lập: điểm đánh giá thị trường và mức hấp dẫn cần xem lại sau khi tính lại quy mô.
