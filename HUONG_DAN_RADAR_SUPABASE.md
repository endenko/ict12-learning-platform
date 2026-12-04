# Kiểm thử radar trắc nghiệm ICT12

## 1. Chạy nhanh hoàn toàn trên máy

Mở Terminal tại thư mục chứa `package.json`. Cài Node.js 24 nếu máy chưa có. ICT12 không có gói npm phải cài thêm để chạy bản demo.

```powershell
node --version
npm.cmd run demo
```

Chờ thông báo `Demo ready`, rồi vào [localhost:38422](http://127.0.0.1:38422/student). Nếu cổng đó đang được dùng, chạy trong một Terminal mới:

```powershell
$env:STUDIO_PORT = '38426'
npm.cmd run demo
```

Khi đó mở [localhost:38426](http://127.0.0.1:38426/student). Dữ liệu demo nằm trong bộ nhớ và được tạo lại khi khởi động. Dừng bằng **Ctrl+C** trong Terminal đã chạy.

| Tài khoản demo | Thao tác |
|---|---|
| `hs-radar10` | Vào **Báo cáo của tôi → Radar trắc nghiệm A–F theo khối → Khối 10**. Chọn thử khối 11 hoặc 12, rồi quay lại khối 10. |
| `gv-demo` | Vào **Báo cáo & đánh giá**, lọc **Khối 10 → 10A1 Demo Radar**, mở hồ sơ học sinh đối chiếu 41 câu. |
| `gv-khoi11` | Thử phạm vi của giáo viên lớp 11A1. Lớp 10A1 không xuất hiện. |
| `qtv-demo` | Xem hồ sơ trên cùng với quyền quản trị. |

Mật khẩu chung của bản demo là `ICT12-Local-2026`.

### Mục 9 trên Windows

Trong `chon-kiem-thu.cmd`, chọn **9 → 1** để mở `tuy-chinh-kiem-thu.cjs`. Sửa dòng mẫu hoặc thêm dòng mới, rồi lưu UTF-8. Chọn **2** để đối chiếu dữ liệu trước và sau, hoặc **3** rồi **Y** để ghi vào phiên demo đang chạy.

- `student` dùng mã học sinh và cho sửa `name`, `className`.
- `teacher` dùng mã giáo viên và cho sửa `name`.
- `class` dùng tên lớp chính xác và cho sửa `note`, `schoolYear`.

Mục 9 chạy mã JavaScript bạn lưu trong file và thao tác qua API demo tại `127.0.0.1`. Chỉ mở mã từ nguồn bạn tin cậy. Dữ liệu tùy chỉnh nằm trong phiên demo đang chạy. Dừng và khởi động lại demo sẽ nạp lại dữ liệu gốc; có thể áp dụng lại file tùy chỉnh đã lưu.

### Đối chiếu tập 41 câu

| Chủ đề | Tổng | Đúng | Sai | Bỏ trống | Radar |
|---|---:|---:|---:|---:|---:|
| A | 10 | 8 | 2 | 0 | 80% |
| B | 9 | 6 | 3 | 0 | 66,7% |
| C | 5 | 5 | 0 | 0 | 100% |
| D | 4 | 4 | 0 | 0 | 100% |
| E | 3 | 3 | 0 | 0 | 100% |
| F | 10 | 5 | 5 | 0 | 50% |

Điểm radar là số đúng × 100 / tổng câu, tính cả câu bỏ trống. Dưới 3 câu hiện **Chưa đủ dữ liệu**. Ba câu sai cho **0%**. Radar này chỉ tính câu trắc nghiệm A–F. Ma trận năng lực của ICT12 tiếp tục tính cả các ý đúng/sai và chủ đề G khi có.

### Chạy bộ kiểm thử

Trong Terminal thứ hai, ở cùng thư mục:

```powershell
npm.cmd run test:assessment
npm.cmd run test:blackbox
npm.cmd run test:radar
```

Nếu demo chạy cổng 38426, đặt `$env:STUDIO_PORT = '38426'` trong Terminal thứ hai trước hai lệnh HTTP. `test:radar` kiểm bộ 41 câu và đối chiếu quyền của học sinh với giáo viên qua API. Trong cổng giáo viên cũng có **Kiểm thử báo cáo → Chạy kiểm thử hộp đen → Tải biên bản CSV**.

## 2. Chạy ICT12 local với Supabase thật

1. Dùng một dự án Supabase **kiểm thử/staging** đã cài backend ICT12 và có tài khoản quản trị ICT12. Một dự án Supabase trống cần được khởi tạo bằng bộ triển khai ICT12 trước. Tài liệu Word mô tả hệ TinScope với RPC và Supabase Auth riêng.
2. Tại thư mục dự án, chạy `Copy-Item .env.example .env` nếu chưa có `.env`. Mở `.env` rồi điền:

   | Biến | Giá trị cần điền |
   |---|---|
   | `SUPABASE_URL` | Project URL của dự án **kiểm thử** |
   | `SUPABASE_KEY` | Publishable key hoặc legacy anon key của cùng dự án |
   | `DB_SECRET` | Bí mật RPC ICT12 đã được người vận hành cấu hình cho `ict12_access` trong dự án kiểm thử |
   | `PORT` | `3000` hoặc cổng local còn trống |

   Giữ `.env` trên máy. Biến `DB_SECRET` là bí mật riêng của backend ICT12. Vị trí tra Project URL và loại khóa được mô tả trong [tài liệu API keys của Supabase](https://supabase.com/docs/guides/getting-started/api-keys).

3. Chạy `npm.cmd run dev`, mở [localhost:3000](http://127.0.0.1:3000/) và đăng nhập quản trị ICT12 của staging. Kiểm tra trình duyệt đang mở cổng dev, không phải cổng demo.

### Tạo tài khoản cho giáo viên xem

1. Trong tài khoản quản trị, mở **Giáo viên** và cấp tài khoản giáo viên thử. Tạo lớp thử có tên bắt đầu bằng khối, ví dụ **10A9 Demo Radar**, rồi chọn giáo viên vừa tạo làm người phụ trách.
2. Mở **Lớp học → Nhập học sinh vào lớp**. Chọn đúng lớp, dùng CSV với hai cột `Họ tên` và `Tài khoản`, ví dụ:

   ```csv
   Họ tên,Tài khoản
   Học sinh thử 01,test.radar01
   Học sinh thử 02,test.radar02
   ```

   Xem trước danh sách, xác nhận nhập và lưu mật khẩu ngẫu nhiên do ứng dụng cấp ngay lúc tạo. Gửi tài khoản thử riêng cho người cần kiểm tra.
3. Đăng nhập giáo viên, giao đề cho lớp thử và đặt **Hiện đáp án ngay khi nộp** nếu cần học sinh đối chiếu radar ngay. Dùng tài khoản học sinh thử để nộp đề có ít nhất ba câu trắc nghiệm ở một chủ đề.
4. Đăng nhập lại giáo viên, mở **Báo cáo & đánh giá → chọn lớp → tên học sinh** để so sánh. Nếu một giáo viên khác chỉ cần xem, quản trị cấp quyền xem báo cáo ở **Lớp học**. Sau buổi thử, có thể khóa tài khoản thử và lưu trữ lớp.

Tài khoản ICT12 được tạo qua chính ứng dụng và được lưu qua RPC ICT12. Mục **Authentication → Users** của Supabase thuộc luồng Supabase Auth được minh họa trong tài liệu TinScope. Tài khoản và 41 câu của bản demo bộ nhớ cần được chuẩn bị lại trên staging nếu muốn sử dụng ở đó.

## 3. Nếu cần chạy nguyên bộ TinScope trong tài liệu Word

1. Làm theo phần 8 của [tài liệu kiểm thử gốc](https://chatgpt.com/library?file_id=libfile_7dd8d6089230819189ea6c78fa6072b2&account_id=personal) để lấy ZIP ở `word/embeddings` từ một bản sao của Word. Mở Terminal ở thư mục TinScope chứa `package.json`.
2. Chạy `npm.cmd ci`, `npm.cmd run verify`, rồi `npm.cmd run test:mutation` để chạy lại bộ kiểm của TinScope.
3. Nếu cần chạy với Supabase, dùng dự án thử riêng cho TinScope. Chạy `supabase/radar.sql` trên dự án mới của TinScope, tạo người dùng thử trong **Authentication → Users**, rồi thay email trong `supabase/demo.sql` và chạy file đó theo phần 9 của Word.
4. Điền `SUPABASE_URL` và `SUPABASE_PUBLISHABLE_KEY` theo mẫu của TinScope. Mở hai Terminal để chạy `npm.cmd run dev:api` và `npm.cmd run dev:web`, rồi mở [localhost:5173](http://127.0.0.1:5173/).

Kết quả kiểm thử trong tài liệu Word áp dụng cho TinScope. Các lệnh ở phần 1 kiểm tra bản triển khai ICT12.
