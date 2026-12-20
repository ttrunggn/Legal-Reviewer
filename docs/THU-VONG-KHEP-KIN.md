# Hướng dẫn thử vòng khép kín (bằng tiếng Việt)

Mục tiêu: thấy câu trả lời của quỹ ở vòng 1 quay lại thành gợi ý ở vòng 2, và chạy bộ đo dựng từ chính các câu trả lời đó.

## Chuẩn bị (một lần)

1. Cài Node.js bản 20 trở lên.
2. Mở thư mục `legal-reviewer` trong Terminal, chạy `npm install`, rồi `npm run dev`.
3. Mở trình duyệt tại http://localhost:3000.
4. Gõ tên bạn vào ô **Reviewer** ở góc trên bên phải. Mọi quyết định sẽ ghi tên này.

## Vòng 1: hồ sơ gốc, quỹ đã trả lời

5. Vào **New review**, kéo xuống mục **Closed-loop demo**, bấm **Load demo round 1 (fund already answered)**.
6. App mở bản rà soát hồ sơ Kestrel Bay (bản gốc). Vào tab **Checklist for the fund**: checklist C-1 đã gửi, và cả 18 mục đã có câu trả lời của quỹ. Các câu trả lời này là dữ liệu bịa cho buổi thử, được ghi rõ "demo setup" trong tab **Audit trail**.
7. Để ý ba mục quỹ trả lời **"No change needed"**: Key Person, Exhibit D, và "as soon as practicable". Các mục còn lại quỹ trả lời **"Resolved"**. Riêng mục phí quản lý, quỹ nói "phí là 1.75%, Question 4 sẽ sửa".

## Vòng 2: quỹ gửi lại bản đã sửa

8. Quay lại **New review**, ở thẻ **Kestrel Bay ... revised (round 2)** bấm **Review Word copy**.
9. Ở đầu trang có dòng xanh "... open finding(s) look like items a fund has answered before".
10. Ở tab **Findings**, bạn sẽ thấy:
    - **Phí quản lý 1.75% vs 2.0%** có khung **đỏ**: ở vòng 1 quỹ nói đã sửa, nhưng bản mới vẫn ghi 2.0%. Đây là chỗ người duyệt cần hỏi lại quỹ.
    - **Key Person**, **Exhibit D**, **as soon as practicable** có khung **xanh**: quỹ từng nói không cần sửa. Bấm **Use this answer to dismiss…**: app chép câu trả lời cũ vào ô lý do. Bạn vẫn phải tự bấm **Dismiss with this reason** thì mới tính. App không tự quyết thay bạn.
    - **General Partner viết thường** ở Section 4.4 (lỗi mới chen vào): khung đỏ, vì lần trước quỹ đã sửa đúng loại lỗi này.
    - Các lỗi quỹ đã sửa thật (chính tả, Investment Period, Section 7.6, dòng chữ nhắm vào máy, câu hỏi cho người không đủ điều kiện, danh sách AML cho trust) **không còn xuất hiện**.

## Bộ đo dựng từ câu trả lời của quỹ

11. Vào **Learning from funds** trên thanh menu.
12. Bảng **How often funds confirmed each check**: tỉ lệ quỹ xác nhận lỗi theo từng loại kiểm tra. Ví dụ kiểm tra "định nghĩa không dùng" có 0% xác nhận, nghĩa là quỹ coi đó là chuyện bình thường.
13. Bảng **Fund-answer eval**: chạy lại các kiểm tra hiện tại trên những hồ sơ quỹ đã trả lời. Hôm nay hai cột đều đầy (15/15 và 3/3), vì các kiểm tra chưa đổi. Sau này mỗi lần sửa một kiểm tra, bấm **Re-run**. Nếu cột đầu giảm, nghĩa là bản sửa làm mất một lỗi quỹ từng xác nhận. Nếu cột hai giảm, nghĩa là đã bớt báo nhầm.
14. **Download as golden set (JSON)** tải bộ đáp án dựng từ câu trả lời của quỹ, cùng định dạng với bộ đáp án mẫu trong `samples/ground-truth`.

## Nạp lại demo vòng 1

Bấm **Load demo round 1** lần nữa thì app thay bản demo vòng 1 cũ bằng bản mới (cùng một bản rà soát, cùng đường dẫn), không tạo bản thứ hai. Số câu trả lời của quỹ vẫn là 18, trang **Learning from funds** không bị nhân đôi. Tab **Audit trail** vẫn giữ lần nạp trước, sau đó là dòng `demo-reloaded` và các bước của lần nạp mới.

## Trình bày lớp AI khi không có khóa

1. Dừng app, chạy lại bằng `AI_PROVIDER=file npm run dev` (hoặc ghi `AI_PROVIDER=file` vào `.env.local`).
2. Trang **New review** hiện khung viền đứt màu xanh: "AI layer source: findings file, not a live model". Ô **Also run the AI layer** bật được.
3. Bấm **Review Word copy** ở một hồ sơ mẫu. Ô **AI layer** ở đầu trang ghi "findings file, not a live model", từng phát hiện AI có nhãn "AI layer (file, not a live model)", và Audit trail cũng ghi rõ nguồn file.
4. Ở hồ sơ **Lanternfield**, phát hiện "Drawdown due date may be counted in calendar days" có nhãn **Needs human review**: câu trích của nó là câu diễn đạt lại Section 3.1, không có trong văn bản. Phát hiện này được cài cố ý để thấy lớp chặn chạy thật. App không cho đưa nó vào checklist gửi quỹ cho đến khi một người đọc lại Section 3.1 và ghi nhận (hoặc bác bỏ).
5. Các phát hiện này viết sẵn trong `samples/demo/ai-findings.json`. Chúng vẫn đi qua các lớp chặn thật: trích dẫn được so với văn bản, câu không tìm thấy thành "cần người xem", trùng với lỗi của quy tắc thì gộp. Đây không phải số đo của gpt-6.2-sol.

## Muốn thử lại từ đầu

Dừng app, xóa thư mục `.data`, rồi chạy lại `npm run dev`.
