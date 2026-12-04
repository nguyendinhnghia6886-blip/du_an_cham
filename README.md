# TouchAudio Map (Bản Đồ Thị Giác Không Gian v2.4)
**Hệ thống hỗ trợ học sinh khiếm thị khám phá bản đồ học tập, đồ thị toán học và sơ đồ mạch điện qua Camera, Âm thanh Không gian 3D và Xúc giác Rung vi mô.**

- **Đơn vị**: Trường THPT Thạch Thất — Đề tài dự thi Sáng tạo trẻ Hà Nội 2026
- **Nhóm tác giả**: Nguyễn Đình Nghĩa, Trần Thị Thanh Huyền, Cấn Trọng Nghĩa, Ngô Thảo My

---

## 1. Cấu trúc Thư mục Chia nhỏ (Dễ dàng Chỉnh sửa & Bảo trì)

```text
touchaudio-map/
├── index.html                  # Giao diện chính 5 màn hình SPA (100% Tiếng Việt)
├── css/
│   ├── tailwind.config.js      # Cấu hình bảng màu Dark Telemetry & kiểu chữ
│   └── styles.css              # CSS tùy chỉnh, thanh cuộn & Chế độ Tương phản Cao
├── js/
│   ├── presets.js              # Dữ liệu 4 bài học mẫu (Himalaya, Việt Nam, Toán học, Vật lý) & điểm POI
│   ├── state.js                # Trạng thái toàn cục của hệ thống & khởi tạo 3 Canvas ngầm
│   ├── audio-tts.js            # Bộ tổng hợp âm thanh 3D (Web Audio API) & Giọng đọc AI (Web Speech TTS)
│   ├── serial-haptic.js        # Giao tiếp Web Serial API (115200 bps) với Arduino Nano V3 & Mô-tơ rung
│   ├── map-layers.js           # Xử lý & vẽ 3 lớp bản đồ (RGB gốc, Biên nhị phân Sobel 50ms, Độ xám)
│   ├── webcam-tracker.js       # Nhận diện đầu ngón tay qua Webcam lọc màu HSV & Homography 4 góc A4
│   ├── telemetry-charts.js     # Bản đồ nhiệt lưu vết ngón tay & Biểu đồ Telemetry 60 FPS
│   └── main.js                 # Điều hướng 5 màn hình SPA, sự kiện nút bấm & vòng lặp 60 FPS
├── firmware/
│   └── touchaudio_nano_v24.ino # Mã nguồn C++ nạp cho mạch Arduino Nano V3 (chân PWM D9)
└── README.md                   # Hướng dẫn chỉnh sửa, chạy ứng dụng & đẩy code lên GitHub
```

---

## 2. Hướng dẫn Chỉnh sửa Nhanh theo Nhu cầu

- **Muốn sửa tên bài học, tọa độ điểm mốc hoặc lời thuyết minh giọng đọc AI**: Mở file [`js/presets.js`](./js/presets.js).
- **Muốn đổi màu sắc chủ đạo hoặc cỡ chữ**: Mở file [`css/tailwind.config.js`](./css/tailwind.config.js) hoặc [`css/styles.css`](./css/styles.css).
- **Muốn chỉnh tần số âm thanh (440Hz – 880Hz) hoặc giọng đọc Tiếng Việt**: Mở file [`js/audio-tts.js`](./js/audio-tts.js).
- **Bản đồ 34 tỉnh, thành** có trong danh sách **Bản đồ Việt Nam** của màn hình tương tác. Dữ liệu ghép từ bản đồ 63 tỉnh theo Nghị quyết 202/2025/QH15. Khi cần tạo lại dữ liệu, cài Shapely 2.x rồi chạy `python tools/build-vn34-map.py`.
- **Lời thuyết minh Việt Nam** và nguồn theo địa danh nằm trong [`js/vn-narration.js`](./js/vn-narration.js) cho bản đồ 63 tỉnh và hai quần đảo, và [`js/vn34-narration.js`](./js/vn34-narration.js) cho bản đồ 34 tỉnh. Sau khi sửa lời đọc, chạy `node tools/gen-tts-audio.mjs` (cần Internet) để cập nhật MP3 dự phòng cho máy thiếu giọng tiếng Việt hoặc khi giọng trình duyệt gặp lỗi.
- **Muốn dùng camera**: chọn **In A4** hoặc **In A3** trên bản đồ, rồi in dọc ở **100%** (không chọn "Vừa trang"). Bật camera và để lộ ít nhất 3 trong 4 mã góc. Cạnh mã đen dài 18 mm trên A4 và khoảng 25,5 mm trên A3. Tay đưa vào từ mép dưới tờ giấy, đầu ngón đeo bao màu khác với màu bản đồ. Kiểm thử thuật toán: `node tests/tracking.test.mjs`.
- **Muốn chỉnh lệnh truyền USB Serial hoặc xung PWM mô-tơ rung**: Mở file [`js/serial-haptic.js`](./js/serial-haptic.js) và [`firmware/touchaudio_nano_v24.ino`](./firmware/touchaudio_nano_v24.ino).
- **Muốn chỉnh thuật toán tách biên bản đồ hoặc vẽ hình**: Mở file [`js/map-layers.js`](./js/map-layers.js).

---

## 3. Hướng dẫn Đẩy Code lên GitHub (Git)

Thư mục này đã được khởi tạo sẵn **Git Repository** (`branch: main`) và tạo bản commit đầu tiên. Để đẩy code lên GitHub của bạn, chỉ cần mở Terminal tại thư mục `touchaudio-map` và chạy 2 lệnh:

```bash
git remote add origin https://github.com/<TEN_TAI_KHOAN>/<TEN_REPO>.git
git push -u origin main
```
