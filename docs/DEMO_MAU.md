# DỮ LIỆU VÀ KỊCH BẢN MẪU CHO DEMO

Tài liệu này chứa các đoạn văn bản mẫu chuẩn bị sẵn để sao chép – dán trong quá trình thuyết trình hoặc thử nghiệm trực tiếp ứng dụng RoommateMatch.

---

## 1. Tin Facebook mẫu cho tính năng "AI điền giúp"

Các đoạn tin đăng được viết theo đúng văn phong sinh viên trên các nhóm Facebook tìm trọ và tìm bạn ở ghép (viết tắt tự nhiên như `tr`, `HĐ`, `ib`, `k`, `đh`, `ccmn`...).

### Đoạn 1 – Có số điện thoại giả (Dùng để demo tính năng lọc thông tin nhạy cảm / PII)
> **Mục đích:** Kiểm tra khả năng nhận diện thông tin hồ sơ và bộ lọc `scrubPII` tự động ẩn số điện thoại trước khi gửi sang AI.

```text
[HÀ ĐÔNG - TÌM BẠN NỮ Ở GHÉP]
Pass 1 suất phòng trọ CCMN ngõ 68 Triều Khúc - Thanh Xuân / Hà Đông (ngay gần ĐH Hà Nội, Kiến trúc, Bưu chính PTIT).
Phòng tầng 3 có thang máy, khép kín 28m2 full đồ: điều hòa, nóng lạnh, tủ lạnh, giường nệm, máy giặt chung sân thượng.
Giá phòng: 2tr4/tháng chia đôi (mỗi ng 1tr2), điện 3k8, nước 100k/ng, mạng 50k.
Mình là nữ K22 bên Bưu chính, tính sạch sẽ, k hút thuốc, ngủ tầm 23h-23h30. Cần tìm 1 bạn nữ ngoan, sạch sẽ, k dẫn bạn nam về phòng qua đêm để ở lâu dài từ đầu tháng sau.
Ai ưng phòng ib trực tiếp hoặc alo/zalo cho mình qua sđt 0912 345 678 nhé!
```

---

### Đoạn 2 – Tìm bạn nam cùng thuê phòng (Giọng sinh viên, khu Văn Quán)
> **Mục đích:** Demo trích xuất hồ sơ tự động cho tài khoản nam, tự nhận diện ngân sách, khu vực, trường học và thói quen sinh hoạt.

```text
Tìm bạn nam ở ghép hoặc cùng tìm phòng quanh khu Văn Quán - Học viện An ninh / Bưu chính HĐ:
Chào mng, mình là nam sinh viên năm 3 Học viện An ninh C500. Hiện mình muốn tìm 1 bạn nam share phòng chung cư 2PN hoặc phòng trọ rộng rãi mạn Văn Quán, Mộ Lao.
- Budget: Tầm 2tr - 2tr5 / người / tháng.
- Thói quen: Giờ giấc chuẩn chỉ, k hút thuốc, k bia rượu trong phòng, tối 23h ngủ, sáng dậy sớm chạy bộ. Đồ đạc cá nhân ngăn nắp, sòng phẳng tiền nong.
Ai đang có phòng sẵn cần người ghép hoặc muốn cùng lập nhóm đi tìm phòng thì ib mình nc thêm nhé!
```

---

### Đoạn 3 – Rủ ở ghép căn hộ chung cư (Khu Cầu Giấy / Thanh Xuân, có thú cưng)
> **Mục đích:** Demo nhận diện điều kiện thú cưng (mèo), tính cách sinh hoạt và ngân sách linh hoạt.

```text
Góc tìm bạn ở chung khu Cầu Giấy - Thanh Xuân:
Em nữ 2k3 vừa tốt nghiệp đi làm marketing, đang nhắm căn chung cư 2 ngủ full nội thất khu Lê Văn Lương - Duy Tân. Cần tìm 1 bạn nữ ở cùng để chia tiền nhà.
Ngân sách mỗi ng tầm 2tr8 - 3tr5/tháng.
Tính em thoải mái, hay nấu cơm tối ở nhà, thích sạch sẽ. Em có nuôi 1 bé mèo ta ngoan lắm, đã triệt sản và tiêm phòng đầy đủ, k kêu k cào đồ.
Ưu tiên bạn nào cũng thích mèo, k hút thuốc, có ý thức giữ gìn vệ sinh chung. Ai cùng vibe ib em trao đổi cụ thể nha, có thể vào ở luôn trong tháng này ạ!
```

---

## 2. Tin nhắn chat mẫu để demo

Dùng trong màn hình trò chuyện giữa hai người dùng (ví dụ: sau khi Minh Anh và Thu Hà kết nối).

### 2.1 Tin nhắn có dấu hiệu lừa đảo (Demo task 2.7 cảnh báo an toàn)

#### Mẫu lừa đảo 1: Yêu cầu chuyển cọc giữ chỗ gấp qua số tài khoản
```text
Chào bạn, phòng mình đăng đang có 3 bạn hẹn qua xem chiều nay. Vì phòng đẹp giá tốt nên ai cũng muốn thuê. Nếu bạn muốn chắc chắn lấy phòng thì chuyển cọc giữ chỗ trước 1 triệu vào stk 1903686868 Techcombank cho mình nhé, chỉ giữ chỗ trong hôm nay thôi không là mình nhượng cho bạn khác đấy.
```
*(Kích hoạt cảnh báo an toàn về việc không chuyển tiền cọc trước khi xem phòng trực tiếp).*

#### Mẫu lừa đảo 2: Giục cọc trước nửa tháng và hẹn chuyển sang Zalo
```text
Em ơi phòng này nhiều người hỏi lắm, em muốn giữ phòng thì chuyển khoản cọc trước nửa tháng qua Vietcombank số 001100456789 nội dung Cọc phòng nhé. Add Zalo số 0988123456 gửi bill anh gửi hợp đồng luôn, hôm nay không cọc là mai hết phòng đấy.
```

---

### 2.2 Tin nhắn bình thường (Trao đổi văn minh, an toàn)

#### Mẫu bình thường 1: Hỏi thăm thói quen và hẹn gặp trực tiếp
```text
Chào bạn! Mình thấy hồ sơ của bạn trên RoommateMatch khá tương đồng với mình, nhất là khoản thích yên tĩnh buổi tối. Mình làm đồ án nên hay ngủ tầm 0h, không biết bạn có thấy phiền không? Nếu bạn thấy phù hợp thì chiều mai mình hẹn gặp cafe ở cổng trường Kiến trúc để nói chuyện trực tiếp nhé?
```

#### Mẫu bình thường 2: Hỏi chi tiết về chi phí sinh hoạt và lịch xem phòng
```text
Chào bạn, mình vừa đọc tin đăng phòng của bạn thấy rất ưng. Cho mình hỏi thêm là tiền điện nước và dịch vụ hàng tháng chia đều hay theo công tơ riêng vậy ạ? Chiều tối thứ 5 này tầm 18h mình có thể qua xem trực tiếp phòng được không bạn?
```
