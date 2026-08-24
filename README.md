# Vì Con Người — Tư tưởng Hồ Chí Minh

Trò chơi ghép cặp luận điểm và nội dung, tập trung vào hai phần: quan niệm của Hồ Chí Minh về con người và vai trò của con người trong cách mạng.

## Chạy dự án

```bash
npm install
npm run dev
```

Kiểm tra chất lượng và tạo bản production:

```bash
npm run lint
npm run build
```

## Cách chơi

1. Nhập tên người chơi và chọn **Bắt đầu bài học**.
2. Lật một thẻ **Luận điểm** và một thẻ **Nội dung** mà bạn cho là tương ứng.
3. Ghép sai bị ghi nhận 1 lần sai; không có thời gian đếm ngược.
4. Mỗi cặp đúng tăng 25% **Sức mạnh nhân dân**. Khi đạt 100%, bạn nhận một lượt xem nhanh một cặp.
5. Hoàn thành đủ 8 cặp để kết thúc bài học và lưu thành tích. Bảng xếp hạng ưu tiên số lần sai thấp nhất; nếu bằng nhau, thời gian hoàn thành nhanh hơn sẽ xếp trên.

## Cấu trúc chính

- `src/data/pairs.js`: 8 cặp luận điểm và nội dung bài học.
- `src/hooks/useGameLogic.js`: trạng thái trò chơi, thời gian hoàn thành và bảng xếp hạng.
- `src/components/`: các màn hình và thành phần giao diện.
- `public/assets/coffee-game/ho-chi-minh-con-nguoi.png`: ảnh nền Bác Hồ dùng xuyên suốt trò chơi.
- `google-apps-script/Code.gs`: backend Google Sheets cho bảng xếp hạng.

## Google Sheets leaderboard — tạo mới từ đầu (từng bước)

Làm theo đúng thứ tự, chỉ mất khoảng 5 phút:

1. **Tạo Google Sheet mới**: vào [sheets.google.com](https://sheets.google.com) → "Trống" (Blank) để tạo 1 spreadsheet mới. Đặt tên tùy ý (vd: "Bảng thành tích HCM202"). Không cần tự tạo sheet con hay cột tiêu đề — script sẽ tự tạo sheet `TuTuongHCM_ConNguoi` và điền tiêu đề khi có người chơi đầu tiên nộp điểm.

2. **Mở Apps Script**: trong Google Sheet vừa tạo, vào menu **Tiện ích mở rộng (Extensions) → Apps Script**. Một tab mới hiện ra với file mặc định `Code.gs` đang trống hoặc có sẵn `function myFunction() {}`.

3. **Dán code**: xóa hết nội dung mặc định trong `Code.gs` trên trình soạn Apps Script, rồi copy toàn bộ nội dung từ file `google-apps-script/Code.gs` trong project này vào, sau đó lưu (Ctrl+S / Cmd+S).

4. **Deploy thành Web App**:
   - Bấm nút **Deploy (Triển khai)** ở góc trên bên phải → **New deployment (Triển khai mới)**.
   - Ở mục "Select type", bấm biểu tượng bánh răng ⚙️ → chọn **Web app**.
   - Trong phần cấu hình: **Execute as** chọn "Me" (tài khoản của bạn); **Who has access** chọn **"Anyone"** (bắt buộc, vì đây là bảng xếp hạng public cho người chơi ẩn danh, không đăng nhập).
   - Bấm **Deploy**. Lần đầu Google sẽ yêu cầu **Authorize access** — chọn tài khoản Google của bạn, bấm "Advanced" → "Go to (tên project) (unsafe)" → "Allow". (Cảnh báo "unsafe" là bình thường vì đây là script tự viết, chưa qua kiểm duyệt của Google — không phải lỗi.)
   - Sau khi deploy xong, Google hiện ra 1 **Web app URL** dạng: `https://script.google.com/macros/s/AKfycb.../exec`. **Copy chính xác URL này.**

5. **Dán URL vào code**: mở file `src/services/api.js` trong project, thay dòng:
   ```js
   const URL = "DÁN_URL_WEB_APP_CỦA_BẠN_VÀO_ĐÂY";
   ```
   bằng URL bạn vừa copy ở bước 4.

6. **Kiểm tra hoạt động**: chạy `npm run dev`, chơi thử 1 ván cho đến khi ghép hết cặp. Sau đó mở lại Google Sheet — sẽ thấy sheet `TuTuongHCM_ConNguoi` tự động xuất hiện với 4 cột `Tên / Lần sai / Thời gian / Ngày chơi` và dòng kết quả vừa chơi. Nếu chưa thấy, đợi vài giây rồi bấm F5 làm mới Sheet.

7. **Khi cập nhật code sau này**: nếu bạn sửa lại `Code.gs`, phải **Deploy lại** (Deploy → Manage deployments → biểu tượng bút chì → chọn version mới → Deploy) thì thay đổi mới có hiệu lực — sửa trực tiếp trong trình soạn thảo mà không deploy lại sẽ không cập nhật cho Web App đang chạy.

> Lần deploy đầu tiên của luật mới sẽ tự động lưu trữ sheet cũ thành `TuTuongHCM_ConNguoi_legacy_...` vì điểm số cũ không thể quy đổi chính xác thành số lần sai, rồi tạo lại bảng thành tích đúng schema.

Script sử dụng sheet `TuTuongHCM_ConNguoi` với các cột:

- A: `Tên`
- B: `Lần sai`
- C: `Thời gian`
- D: `Ngày chơi`

Mỗi người bắt đầu từ Trang chính được gắn một mã 4 số (`#1234` sau tên) và có một dòng kết quả riêng. Khi chọn **Học lại**, người chơi giữ nguyên mã và kết quả vừa hoàn thành sẽ thay thế kết quả trước đó của họ, kể cả khi kết quả mới thấp hơn. Bảng xếp hạng và các dòng trong Sheet được sắp theo số lần sai tăng dần, sau đó theo thời gian hoàn thành tăng dần.
