# Thông báo dữ liệu cá nhân – bản thử nghiệm nội bộ

RoommateMatch được thiết kế cho người dùng từ 18 tuổi trở lên. Để tạo tài khoản, ứng dụng sử dụng tên hiển thị, địa chỉ email và mật khẩu; mật khẩu được băm bằng Argon2. Hồ sơ tìm bạn có thể gồm tuổi, trường, khu vực dự kiến sống, ngân sách, giới tính tự khai, giới tính bạn cùng phòng mong muốn, thói quen sinh hoạt và ranh giới chấp nhận. Hệ thống lưu lời mời, tin nhắn, phản hồi hỗ trợ, hóa đơn và thỏa thuận do người dùng nhập.

Khi người dùng bật trạng thái tìm bạn, thông tin công khai trong danh sách bao gồm tên hiển thị, tuổi, trường, khu vực, ngân sách, giới thiệu ngắn và điểm phù hợp. Email và mật khẩu không được đưa vào danh sách hồ sơ. Chỉ người trong cuộc kết nối được chấp nhận mới đọc được tin nhắn của cuộc kết nối đó. Thành viên cùng một Góc sống chung mới truy cập chi phí của nhóm đó.

Khi bạn chọn đăng tin ở ghép, người có link có thể xem tin và tên hiển thị mà không cần đăng nhập. Tin có thể được tìm trong danh sách công khai tối đa 30 ngày kể từ lần đăng hoặc cập nhật gần nhất. Bạn có thể đóng tin bất cứ lúc nào. Email và các trường hồ sơ riêng không xuất hiện trong tin.

Quê quán là trường tùy chọn. Nếu bạn điền, tỉnh hoặc thành được hiển thị và dùng để lọc trong Khám phá khi hồ sơ đang hiển thị. Bạn có thể xóa thông tin này trong Hồ sơ của tôi.

Khi bạn chọn đăng nhập bằng Google, RoommateMatch dùng mã định danh của tài khoản Google và email đã xác minh để xác thực. Tên hồ sơ Google được dùng để điền tên hiển thị ban đầu nếu bạn tạo tài khoản mới. Ứng dụng không lưu mã truy cập Google.

Người dùng có thể tạm ẩn hồ sơ, xác nhận còn nhu cầu, xuất dữ liệu cá nhân và yêu cầu xóa tài khoản bằng mật khẩu. Hồ sơ sẽ không tiếp tục hiển thị nếu không xác nhận còn tìm bạn trong vòng 72 giờ. Nhật ký sao lưu, bản lưu bên ngoài hoặc quy trình tiếp nhận yêu cầu dữ liệu sẽ do đơn vị vận hành thiết lập và công bố trước khi triển khai rộng rãi.

**Xác minh thẻ sinh viên là tùy chọn.** Người dùng gửi ảnh đã che mã sinh viên, mã QR, mã vạch và các thông tin khác, chỉ để lại tên và tên trường. Chỉ quản trị viên đăng nhập mới mở được ảnh đang chờ duyệt. Ảnh được xóa khỏi dữ liệu ứng dụng sau khi duyệt hoặc yêu cầu gửi lại, khi người dùng rút yêu cầu hoặc xóa tài khoản. Yêu cầu hết hạn sau 7 ngày và máy chủ định kỳ dọn ảnh hết hạn. Lệnh sao lưu của ứng dụng loại ảnh khỏi file sao lưu. Sau khi duyệt, ứng dụng giữ trạng thái, tên, trường và thời điểm xử lý. Người khác chỉ thấy nhãn xác minh khi tên và trường hiện tại khớp với hồ sơ đã được duyệt.

Danh sách hồ sơ đã lưu chỉ hiển thị với người lưu. Ứng dụng ghi nhận tin nhắn cuối đã xem để tính số tin chưa đọc. Ngày giờ, địa điểm và ghi chú lịch hẹn chỉ hiển thị với hai tài khoản trong cuộc kết nối.

Khi từ chối lời mời kết nối, người nhận có thể tùy chọn cung cấp lý do từ chối (tối đa 4 lý do theo danh mục định sẵn). Lý do từ chối hoàn toàn không hiển thị cho người gửi lời mời; dữ liệu này chỉ được tổng hợp thống kê nội bộ phục vụ cải thiện chất lượng kết nối và chỉ hiển thị ở dạng tổng hợp khi có từ 5 phản hồi trở lên.

Các câu trả lời tình huống ở chung là tùy chọn. Với hồ sơ đang hiển thị, người khác có thể xem số câu trùng đáp án và chủ đề nên trao đổi nếu cả hai đã trả lời. Ứng dụng giữ lựa chọn cụ thể trong hồ sơ của bạn và không gửi chúng cho Gemini.

Khi bạn chọn tạo gợi ý, trợ lý có thể gửi các chủ đề đã rút gọn về thói quen hoặc độ phù hợp cho Google Gemini. Ứng dụng giữ tên, email, nội dung hồ sơ tự nhập, ngân sách cụ thể, ảnh và tin nhắn trong RoommateMatch. Bạn xem và chỉnh sửa lời giới thiệu hoặc tin nhắn trước khi lưu hoặc gửi. Trợ lý hiển thị nguồn của gợi ý.

**Không thu thập ảnh CCCD, sinh trắc học, thông tin tài khoản ngân hàng hoặc số dư ví điện tử qua ứng dụng thử nghiệm.** Việc xác thực email, khôi phục mật khẩu, định danh pháp lý hoặc thu phí trực tuyến chưa được kích hoạt. Dự án cần chính sách và đánh giá tuân thủ chính thức trước khi mở cho công chúng.
