# Kiểm thử RoommateMatch

## Bản TypeScript

Sau khi cài Node.js 24+, chạy từ thư mục dự án.

```bash
npm ci
npm test
```

Bộ kiểm thử tự biên dịch mã, mở máy chủ trên cổng trống và tạo cơ sở dữ liệu tạm. Nội dung bao gồm hành trình ghép đôi, phân quyền chat và Góc sống chung, chặn liên hệ, thao tác quản trị, bảo vệ yêu cầu khác nguồn và mở lại dữ liệu từ bản sao lưu.

Luồng xác minh dùng ảnh mẫu để kiểm tra giới hạn tải lên, phân quyền xem ảnh, duyệt và gửi lại, nhãn xác minh, dọn ảnh hết hạn và sao lưu không chứa ảnh thẻ.

## Kết quả của bản trước khi chuyển sang TypeScript (08/11/2026)

## Đã chạy thành công

1. Hai tài khoản độc lập đăng ký, đăng nhập và tạo hồ sơ trên cơ sở dữ liệu chung.
2. Bộ lọc tìm người đủ điều kiện và điểm tương thích hai chiều.
3. Gửi lời mời, từ chối/đồng ý, giới hạn số lời mời.
4. Không thể đọc tin nhắn khi chưa được chấp nhận hoặc chưa đăng nhập.
5. Hai tài khoản nhắn tin qua API và xem được nội dung của nhau.
6. Tạo Góc sống chung dùng chung, ghi hóa đơn, tính tiền chia 50/50, thêm thỏa thuận.
7. Giới thiệu người dùng, duyệt thưởng qua quản trị viên, chuyển credit, trừ credit khi duyệt nâng cấp.
8. Yêu cầu hỗ trợ, quản trị viên trả lời và đóng phiếu hỗ trợ.
9. Báo cáo, quản trị viên xử lý và khóa tài khoản.
10. Kiểm tra giao diện desktop 1440px và mobile 390px, không có lỗi JavaScript trong các màn hình được kiểm tra.
11. Thử nghiệm hành trình giao diện với hai trình duyệt độc lập được kết nối tới REST API qua cầu thử nghiệm của trình duyệt: đăng ký → hồ sơ → gửi lời mời → chấp nhận → chat → góc sống chung → ghi hóa đơn, không lỗi JavaScript.

## Giới hạn kiểm thử

Chưa thực hiện pentest độc lập, kiểm thử tải đồng thời, kiểm thử trong hạ tầng cloud thật, email, e-KYC, cổng thanh toán hay chu trình pháp lý. Đây là **bản pilot có chức năng thực**, không phải chứng nhận sẵn sàng sản xuất.
