# Cổng Đăng Ký Lớp Học HSK 1 – Nhà Hán Ngữ (`dangky.nhahanngu.io.vn`)

Gói triển khai Cloudflare Workers + Static Assets + D1 + R2 dành riêng cho **Nhà Hán Ngữ**.

## 1. Tài nguyên Cloudflare đã gắn sẵn trong `wrangler.jsonc`
- **D1 Database:** `dangky` (`7d76a17a-27ab-414d-8d89-0057eaa821ef`)
- **R2 Object Storage:** `dangky`
- **Địa chỉ gửi email:** `noreply@nhahanngu.io.vn` (ẩn khỏi giao diện công khai)
- **Đường dẫn công khai:** `/` (Đăng ký) và `/tra-cuu` (Tra cứu đơn)
- **Đường dẫn quản trị ẩn:** `/admin` (không gắn liên kết công khai, chặn lập chỉ mục `noindex`)

## 2. Hướng dẫn triển khai (Deploy)

### Bước 1: Cài đặt gói phụ thuộc
```bash
npm install
```

### Bước 2: Khởi tạo bảng dữ liệu D1 (chạy 1 lần duy nhất)
```bash
npm run db:init
```

### Bước 3: Cài đặt tài khoản Admin & Secret (bắt buộc)
Thiết lập trong **Cloudflare Dashboard → Workers & Pages → dangky-nhahanngu → Settings → Variables and Secrets** hoặc chạy lệnh:

```bash
npx wrangler secret put ADMIN_USERNAME
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put SESSION_SECRET
npx wrangler secret put RESEND_API_KEY
```

- `ADMIN_USERNAME`: Tên đăng nhập quản trị `/admin` do bạn tự đặt.
- `ADMIN_PASSWORD`: Mật khẩu đăng nhập `/admin` do bạn tự đặt (khuyến nghị từ 12 ký tự trở lên).
- `SESSION_SECRET`: Chuỗi ngẫu nhiên bất kỳ (tối thiểu 32 ký tự) để ký phiên đăng nhập.
- `RESEND_API_KEY`: API key từ [Resend](https://resend.com) (gói miễn phí 3.000 email/tháng) đã xác thực domain `nhahanngu.io.vn` để gửi email HTML tự động từ `noreply@nhahanngu.io.vn`.

### Bước 4: Triển khai lên Cloudflare
```bash
npm run deploy
```

### Bước 5: Gắn tên miền `dangky.nhahanngu.io.vn`
Vào **Cloudflare Dashboard → Workers & Pages → dangky-nhahanngu → Settings → Domains & Routes → Add Custom Domain** → nhập `dangky.nhahanngu.io.vn`.
