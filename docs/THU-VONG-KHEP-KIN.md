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

## Muốn thử lại từ đầu

Dừng app, xóa thư mục `.data`, rồi chạy lại `npm run dev`.
