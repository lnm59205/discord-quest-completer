# Discord Quest Auto-Completer

Bộ công cụ tự động hoàn thành nhiệm vụ (**Discord Quests**) để nhận điểm **Orbs** hoặc phần thưởng sự kiện trên Discord Desktop App (Windows).

## Tính năng chính

- **Không gãy khi Discord cập nhật Webpack:** Tự động quét toàn bộ exports của `webpackChunkdiscord_app` dựa trên chữ ký Flux Store (`_dispatchToken`, phương thức nội bộ) thay vì viết cứng tên export (`.Z`, `.ZP`, `.Ay`, `.A`).
- **Hỗ trợ đầy đủ các loại task chuẩn trên PC:**
  - `WATCH_VIDEO` / `WATCH_VIDEO_ON_MOBILE`
  - `PLAY_ON_DESKTOP` / `PLAY_ON_DESKTOP_V2`
  - `STREAM_ON_DESKTOP`
  - `PLAY_ACTIVITY`
- **Tự động nhận & chạy hết danh sách:** Bật sẵn `AUTO_ENROLL: true`, tự động nhận các quest khả dụng, ưu tiên chạy các quest video nhanh trước rồi tới Activity / Play / Stream, và **quét lại 1 lượt cuối** để không bỏ sót quest mới.
- **Nhịp chạy tự nhiên giống người thật:**
  - Xem video ở tốc độ thật (`VIDEO_SPEED: 1`), gửi tiến độ theo chu kỳ ngẫu nhiên **5–9 giây/lần**.
  - Độ trễ ngẫu nhiên giữa các bước nhận quest và chuyển quest.
  - Giữ nguyên các game/ứng dụng khác đang chạy trong `RunningGameStore`.
- **Dọn dẹp sạch sẽ:** Hỗ trợ lệnh `window.__questCompleterStop()` để dừng giữa chừng và khôi phục trạng thái gốc của Discord.

---

## Cấu trúc thư mục

| File | Mô tả |
| :--- | :--- |
| [`quest-completer.js`](./quest-completer.js) | Script chính dán vào Console của Discord Desktop App. |
| [`enable-devtools.ps1`](./enable-devtools.ps1) | Script PowerShell tự đóng Discord, bật DevTools (`Ctrl + Shift + I`) chuẩn UTF-8 không BOM và mở lại Discord. |
| [`fake-game-runner.py`](./fake-game-runner.py) | Công cụ Python chạy ngoài (không cần mở DevTools) để giả lập tiến trình `.exe` cho quest `PLAY_ON_DESKTOP`. |

---

## Hướng dẫn sử dụng (Từ lúc chưa mở Discord)

### Bước 1: Bật DevTools cho Discord (chỉ cần làm 1 lần)
Mặc định bản Discord Stable tắt phím tắt `Ctrl + Shift + I`.

1. Mở thư mục chứa tool trong File Explorer.
2. Click vào **thanh địa chỉ** phía trên, gõ `powershell` rồi nhấn **Enter**.
3. Chạy lệnh sau:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\enable-devtools.ps1
   ```
   Script sẽ tự động thoát hoàn toàn Discord, bật cờ DevTools vào `%APPDATA%\discord\settings.json` (có sao lưu `settings.json.bak`) và mở lại Discord.

### Bước 2: Chạy script hoàn thành Quest
1. Mở **Discord Desktop App** và đăng nhập tài khoản của bạn.
2. Nhấn **`Ctrl + Shift + I`** để mở **DevTools**, chọn tab **Console**.
3. *(Nếu là lần đầu tiên)* Gõ `allow pasting` vào Console rồi nhấn **Enter**.
4. Mở file [`quest-completer.js`](./quest-completer.js), copy toàn bộ nội dung (`Ctrl + A` -> `Ctrl + C`), dán vào **Console** (`Ctrl + V`) và nhấn **Enter**.
5. Chờ script tự nhận và hoàn thành lần lượt từng quest. Theo dõi tiến độ `%` trực tiếp trong Console.
   - **Lưu ý với `STREAM_ON_DESKTOP`:** Khi Console báo đã hook stream, bạn hãy vào một kênh thoại (Voice Channel) bất kỳ và bật **Share Screen** (chia sẻ màn hình/cửa sổ bất kỳ) để Discord gửi heartbeat.
   - **Muốn dừng giữa chừng:** Gõ `window.__questCompleterStop()` vào Console và nhấn **Enter**.

### Bước 3: Nhận thưởng (Claim Reward)
Sau khi Console báo hoàn thành, vào mục **Quests** trên Discord và bấm **Claim Reward** (hoàn thành xác minh CAPTCHA nếu Discord yêu cầu) để nhận Orbs.

---

## Cách dự phòng: Chạy ngoài không cần DevTools (`PLAY_ON_DESKTOP`)

Nếu bạn chỉ cần làm nhiệm vụ chơi game `PLAY_ON_DESKTOP` mà không muốn mở DevTools, dùng [`fake-game-runner.py`](./fake-game-runner.py) (yêu cầu Python 3):

```powershell
# Tự động lấy tên file .exe từ Discord Application ID của game
python .\fake-game-runner.py --app-id <APPLICATION_ID>

# Hoặc truyền trực tiếp tên file .exe
python .\fake-game-runner.py --exe "GameName.exe"
```

Nhấn `Ctrl + C` trong cửa sổ terminal để dừng và tự động dọn dẹp file tạm.

---

## Câu hỏi thường gặp

- **Vì sao hiện thông báo *"Bạn bận rộn quá!"* và khóa 24 giờ?**
  Discord giới hạn **tối đa 3 Quest / ngày** đối với các tài khoản bị xếp vào nhóm tuổi **13–17** (kể cả khi bạn đã trên 18 tuổi nếu ngày sinh/xác minh tuổi chưa được cập nhật). Hết đồng hồ đếm ngược 24h bạn có thể làm tiếp bình thường.
- **Script có tự vượt CAPTCHA hoặc tự Claim Reward không?**
  Không. Discord thường yêu cầu CAPTCHA ở bước nhận thưởng, bạn cần tự bấm Claim và xác minh trên giao diện Discord.
- **Nhiệm vụ Console (`PLAY_ON_XBOX`, `PLAY_ON_PLAYSTATION`) hoặc `ACHIEVEMENT_*` có chạy được không?**
  Không, các nhiệm vụ này yêu cầu tín hiệu từ máy console hoặc server game nên script sẽ tự bỏ qua an toàn.

---

> **Lưu ý:** Việc tự động hóa thao tác trên client Discord có thể vi phạm Điều khoản dịch vụ (ToS) của Discord. Hãy cân nhắc và tự chịu trách nhiệm khi sử dụng.
