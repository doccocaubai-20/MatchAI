# RoommateMatch

Ứng dụng tìm bạn ở ghép dựa trên mức tương thích hai chiều về ngân sách, khu vực và thói quen sinh hoạt. Người dùng có thể gửi lời mời, nhắn tin và quản lý chi phí trong Góc sống chung.

## Chạy trên máy

Cần Node.js 24 trở lên. Chạy hai lệnh sau tại thư mục chứa `package.json`.

```sh
npm ci
npm run dev
```

Mở [ứng dụng](http://127.0.0.1:8000) hoặc [tài liệu API](http://127.0.0.1:8000/api/docs). SQLite sẽ tạo cơ sở dữ liệu tại `data/roommate.db` khi chạy lần đầu. Để cấu hình Gemini, Google OAuth hoặc email, sao chép `.env.example` thành `.env` và điền các biến cần dùng.

## Mã nguồn

| Đường dẫn | Nội dung |
| --- | --- |
| [src/](src/) | Máy chủ Express, cơ sở dữ liệu, ghép đôi và trợ lý |
| [browser/](browser/) | TypeScript cho giao diện web và demo offline |
| [static/](static/) | HTML, CSS và tài nguyên giao diện |
| [api/](api/) | Điểm vào API khi triển khai trên Vercel |
| [tests/](tests/) | Kiểm thử đơn vị và tích hợp |
| [docs/](docs/) | Tài liệu sản phẩm, vận hành và trình diễn |

## Kiểm thử và build

- `npm test` biên dịch dự án và chạy kiểm thử.
- `npm run build` biên dịch dự án và tạo `XEM_GIAO_DIEN_OFFLINE.html` ở thư mục gốc để mở trực tiếp trong trình duyệt.
- `npm run build:vercel` chuẩn bị bản build cho cấu hình [Vercel](vercel.json).

## Tài liệu

- [Cài đặt, Docker và vận hành](docs/README_BAT_DAU.md)
- [Hướng dẫn tính năng](docs/HUONG_DAN_TINH_NANG.md)
- [Kịch bản trình diễn](docs/KICH_BAN_DEMO.md)
- [Kế hoạch phát triển](docs/KE_HOACH_PHAT_TRIEN.md)
- [Thông báo về dữ liệu](docs/THONG_BAO_DU_LIEU.md)
