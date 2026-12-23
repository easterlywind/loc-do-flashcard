# Lọc Đồ — Phân loại đồ đạc bằng Flashcard

Website đơn giản bằng tiếng Việt để tải ảnh đồ vật lên, vuốt flashcard phân loại (**Cần** / **Không cần** / **Chưa rõ & bình luận**), xem lại theo nhóm và chia sẻ đường link cho người khác cùng xem, phân loại, bình luận và tải thêm ảnh mới — **không cần Firebase**.

## Tính năng chính

- **Flashcard vuốt mượt** trên điện thoại & máy tính:
  - Vuốt phải / nhấn `→` / bấm **Cần**
  - Vuốt trái / nhấn `←` / bấm **Không cần**
  - Vuốt lên / nhấn `↑` / bấm **Chưa rõ & bình luận** để ghi chú
- **Tải ảnh lên nhanh** (kéo thả hoặc chọn nhiều ảnh từ điện thoại/máy tính, tự động nén nhẹ phía trình duyệt)
- **Đồng bộ trực tiếp không cần Firebase** (`server.mjs` + SSE):
  - Mọi người mở cùng link đều thấy đồ mới, trạng thái phân loại và bình luận ngay lập tức
  - Ảnh tải lên được lưu thành file thật trong `data/uploads/`, dữ liệu bảng lưu trong `data/boards/`
  - Tạo nhiều bảng khác nhau bằng tham số `?board=ten-bang` (ví dụ `?board=don-nha-tet`)
- **Sao lưu / nhập nhanh JSON** trong mục **Chia sẻ link**

## Chạy ngay (mở được cả trên điện thoại cùng Wi-Fi)

```bash
npm install
npm run build
npm start
```

Mở trên máy tính: `http://localhost:5173`  
Mở trên điện thoại (cùng Wi-Fi): `http://<IP-máy-tính>:5173`

## Đẩy lên mạng để dùng luôn (không cần Firebase)

Lưu ý ngắn gọn: **Google AI Studio Build** chỉ host giao diện tĩnh (không có ổ đĩa chung giữa các điện thoại), nên nếu chỉ đẩy mỗi HTML/JS tĩnh thì người này up ảnh người kia sẽ **không thấy được**.

Để **đẩy 1 lần là dùng luôn, không cần tạo Firebase**, bạn có thể deploy nguyên repo này (có sẵn `server.mjs` + `Dockerfile`):
- **Render / Railway / Fly.io**: chọn repo → build `npm run build` → start `npm start` (gắn Persistent Disk vào `/app/data` để dữ liệu không mất khi restart).
- **VPS / máy cá nhân**: chạy `npm run build && npm start` (cổng mặc định `5173`, đổi qua biến `PORT`).
