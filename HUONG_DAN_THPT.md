# Tin học THPT – hướng dẫn chạy và kiểm tra
## Chạy bản thử
Cài Node.js 24, mở terminal tại thư mục có package.json và chạy:
```sh
node tests/studio-demo.cjs --serve
```
Mở http://localhost:38413/student. Trong terminal thứ hai, chạy `node tests/studio-demo.cjs --probe` để kiểm tra các luồng và tạo bài mẫu, phản hồi, bài nộp và thông báo. Chỉ chạy lệnh probe một lần nếu muốn tránh bản ghi mẫu trùng. Máy chủ thử dùng bộ nhớ, khởi động lại sẽ xóa dữ liệu thử. Câu trả lời AI trong chế độ này được mô phỏng. Các tài khoản student-10, student-11, student-a, teacher-a và admin-qa cùng có mật khẩu NoiBo-ICT12-123.

## Thử một vòng từ quản trị tới học sinh
1. Đăng nhập /admin. Mở Quản lý giáo viên để cấp tài khoản. Trong Lớp học, tạo một lớp như 10A1, phân công giáo viên, rồi nhập danh sách học sinh trong lớp. Phần đầu tên lớp xác định bộ lọc khối.
2. Đăng nhập /teacher, mở Tạo đề, tìm Góc soạn bài cùng Chip. Chọn lớp, loại học liệu và viết mục tiêu rõ ràng. Với đề kiểm tra, chọn thêm chủ đề A–G. Có thể soạn tay hoặc yêu cầu AI gợi ý. Giáo viên sửa nội dung, phương án, đáp án và nhãn mức độ trước khi lưu.
3. Bài giảng và bài thực hành xuất hiện trong Tủ học liệu lớp. Đề kiểm tra được lưu riêng vào danh sách đề của giáo viên. Mở Giao bài để chọn đề, lớp, lịch, số lần thi và thời điểm hiện đáp án.
4. Đăng nhập học sinh. Tủ học liệu → Mở bài nộp của tôi cho phép gửi bài thực hành dạng văn bản. Giáo viên mở Tạo đề → Bài thực hành đã giao → Xem bài nộp để nhận xét. Học sinh mở lại bài để đọc nhận xét. Khi nộp bản mới, nhận xét của bản cũ được xóa. Bài thực hành chưa có điểm rubric.
5. Trong Phân tích lớp, chọn khối rồi chọn lớp. Mỗi ô ma trận có tử số là số câu trả lời đúng, mẫu số là số câu trả lời thuộc cùng chủ đề và mức độ. Mỗi lượt kiểm tra đã nộp đóng góp riêng; lượt luyện tập và câu thiếu nhãn không tham gia. Ô trống khác với 0%. Chọn tên học sinh để mở báo cáo cá nhân, xuất Excel để lấy số liệu lớp. Báo cáo học sinh chỉ hiện ô ma trận từ bài đã cho xem đáp án, và ẩn ma trận khi một lượt thi còn mở.
6. Giáo viên mở Thông báo và chọn lớp để mở Góc hỏi đáp. Học sinh mở Góc hỏi đáp để đặt câu hỏi hoặc trả lời. Mục Thông báo lớp ghi trạng thái đã đọc riêng từng tài khoản.

## Dữ liệu Supabase hiện hữu
Ứng dụng đăng nhập bằng phiên cookie riêng và giao tiếp qua API Node. lib/db.js gọi public.ict12_access bằng SUPABASE_URL, SUPABASE_KEY và DB_SECRET ở máy chủ. Bản này tận dụng cấu trúc documents ở schema ict12_private. Máy chủ xác định quyền từ phiên đăng nhập. Giáo viên chỉ ghi đề và học liệu qua scoped_put vào lớp phụ trách.

| Dữ liệu | Collection trong documents |
| --- | --- |
| Tài khoản, lớp, phiên | users, classes, sessions |
| Đề đã soạn, lịch giao, lượt làm | exams, assignments, attempts |
| Học liệu lớp, thông báo, luồng hỏi đáp | announcements, phân biệt theo materialKind và forum |
| Bài nộp thực hành, nhận xét, dấu đã đọc | preferences, khóa riêng theo loại bản ghi và người dùng |
| Tiến độ tự học Tin học 12 | progress, studytasks, materials |

Hai truy vấn chỉ đọc dưới đây giúp kiểm tra cấu trúc và số lượng mà không hiển thị thông tin cá nhân:
```sql
select column_name, data_type
from information_schema.columns
where table_schema = 'ict12_private' and table_name = 'documents'
order by ordinal_position;

select collection, count(*) as so_ban_ghi
from ict12_private.documents
group by collection
order by collection;
```
## Chạy bằng dịch vụ thực
Máy chủ cần các biến SUPABASE_URL, SUPABASE_KEY, DB_SECRET của chính dự án v4. Chức năng AI cần OPENAI_API_KEY và OPENAI_MODEL ở phía máy chủ. Cấu hình trong môi trường triển khai hoặc tệp .env riêng ở máy phát triển. Không đưa giá trị thật vào mã, trình duyệt hay ZIP. Khi đã có cấu hình, dùng `node --env-file=.env server.js` để khởi động. Khi chạy bằng HTTP trên localhost, bật LOCAL_DEV=1 ở môi trường phát triển. Trong production bỏ LOCAL_DEV và dùng HTTPS. Hệ thống dựng sẵn đã có migration v4 nên phần giao diện, AI, ma trận và tủ học liệu lần này không cần chạy lại migration.

## Đọc mã theo luồng
Bắt đầu ở public/workspace.js để xem biểu mẫu và lệnh API. Trong lib/portal.js, tìm teachingDraft và teachingPublish để theo dõi quyền lớp, bước AI, duyệt và lưu. Trong api/index.js tìm exerciseWork, exerciseSubmit và exerciseFeedback để xem cách người dùng được gắn với bài nộp. lib/report.js tính ma trận từ câu trả lời đã chấm. lib/ai.js kiểm cấu trúc dữ liệu AI trước khi trả cho trình duyệt. tests/studio-demo.cjs minh họa cách viết kiểm thử có cả tình huống đúng quyền và khác lớp.

## Phạm vi học liệu
Kho bài học đầy đủ đi kèm ZIP gốc là Tin học 12. Khối 10 và 11 có bài khởi động tự biên soạn và nhận học liệu, bài thực hành, đề riêng theo lớp. Thư viện PDF SGK, duyệt phiên bản đề nhiều cấp, lưu lịch sử các lần sửa bài thực hành và chấm rubric chi tiết chưa có trong bản này.
