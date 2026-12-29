# blocade-bot — Engine + Bot chơi Blocade (100% local)

Bot chơi **Blocade** (game 1v1 kiểu Quoridor: bàn 9×9, mỗi bên 10 tường, đua quân
sang hàng đích đối diện). Toàn bộ chạy local: alpha-beta negamax + transposition
table, không cần API, không cần mạng.

Luật đã được đối chiếu với module luật thật của Blocade (bản `r1`) — xem
[`docs/LUAT_BLOCADE.md`](docs/LUAT_BLOCADE.md).

## Yêu cầu

- Node.js ≥ 18 (đã test trên Node 24).

## Cài đặt & kiểm tra

```bash
npm install        # không bắt buộc (không có dependency ngoài node:test)
npm test           # 18 test: luật + đối chiếu engine Blocade (fuzz)
```

## Chơi để luyện tập

```bash
npm run play                        # bạn là G (đi trước), bot trung bình
npm run play -- --preset hard       # bot khó
npm run play -- --preset master --side R   # bạn cầm R (đi sau)
npm run play -- --time 2000 --depth 10     # tuỳ chỉnh trực tiếp
npm run play -- --fen "e3 e7 8 8 1 | d5h,f5h"   # bắt đầu từ một thế cờ (FEN)
```

Gõ nước đi theo ký hiệu đại số:

- **Đi quân**: `e2`, `d1`, `f5`… (ô đến)
- **Tường ngang**: `d8h` (chặn giữa hàng 8-9, phủ cột d-e)
- **Tường dọc**: `e5v` (chặn giữa cột e-f, phủ hàng 5-6)

Các lệnh trong game: `hint` (gợi ý nước hay nhất), `eval` (điểm thế cờ),
`moves` (nước hợp lệ), `undo` (lùi 1 lượt), `fen` (xuất FEN), `help`, `quit`.

### Độ khó

| Preset | Ý nghĩa | Thời gian/nước | Depth tối đa |
|---|---|---|---|
| `beginner` | Mới học | 40ms | 1 |
| `easy` | Dễ | 100ms | 2 |
| `normal` | Trung bình | 300ms | 3 |
| `hard` | Khó | 1200ms | 6 |
| `master` | Cao thủ | 3000ms | 10 |
| `grandmaster` | Đại kiện tướng | 8000ms | 14 |

## Tự đấu & đo sức mạnh

```bash
npm run selfplay                      # bot vs bot, 40 ván, cùng cấu hình mặc định
npm run selfplay -- --games 100 --timeA 200 --depthA 4 --timeB 2000 --depthB 8
npm run arena -- --games 60 --a-time 2000 --a-depth 8 --b-time 300 --b-depth 3
npm run arena -- --a-preset hard --b-preset normal
```

`arena` đổi bên mỗi ván (triệt tiêu lợi thế đi trước) và báo tỷ số theo màu —
dùng để kiểm chứng xem một thay đổi có thực sự mạnh hơn không.

Ghi chú: engine đánh giá **lặp thế cờ 3 lần = hoà** (điểm 0), nên bên đang thua
sẽ chủ động lặp; vòng chơi/selfplay/arena phát hiện lặp 3 lần và tính là hoà để
ván luôn kết thúc.

## Kiểm tra move generator / tốc độ

```bash
npm run perft                        # depth 1..3 từ thế ban đầu (nhanh, ~1-2s)
node tools/perft.mjs 4               # depth 4 (~70s với move generator hiện tại)
node tools/perft.mjs 6 "e3 e7 8 8 0 | d5h,f5h"   # depth 6 từ thế giữa ván (rất lâu)
```

Lưu ý: depth 1 từ thế ban đầu phải bằng **131** (3 nước quân + 128 nước tường).

## Chơi trên web (giao diện đầy đủ)

```bash
npm run web
# mở trình duyệt: http://localhost:8123
```

Web game chơi người vs bot với bàn cờ click-to-play:

- **Đi quân**: click ô sáng xung quanh quân của bạn.
- **Đặt tường**: hover rãnh để xem bóng tường, click để đặt; Escape bỏ chọn.
- Đổi bên (G đi trước / R đi sau), đổi độ khó preset, **Lùi nước**, **Gợi ý**,
  copy/nạp FEN, xem lịch sử nước đi, điểm thế cờ, đường ngắn nhất hai bên.

Engine chạy **100% trong trình duyệt** (Web Worker + alpha-beta) — server chỉ
phục vụ file tĩnh, không cần mạng, không cần API.

## Cấu trúc

```
src/rules.mjs    Luật (đã kiểm chứng với engine Blocade r1) + BFS bitmask + ký hiệu + FEN
src/eval.mjs     Hàm lượng giá (chênh lệch đường đi, kho tường, cửa ngõ)
src/race.mjs     Tablebase "đua thuần" chính xác (cả hai hết tường) — retrograde theo cấu hình tường
src/search.mjs   Alpha-beta negamax: ID + PVS + LMR + TT + sinh tường 2 tầng
src/cli.mjs      play (người vs bot) + selfplay
src/arena.mjs    Đấu 2 cấu hình engine
tools/perft.mjs  Đếm nút / đo tốc độ
tests/           Test luật + đối chiếu chéo với engine Blocade + tablebase đua thuần
docs/            Tài liệu luật, nguồn, ghi chú chiến thuật
```

## Lộ trình làm bot "siêu giỏi"

Thứ tự ưu tiên đề xuất (mỗi bước đều đo bằng `arena`):

1. **Đo trình độ hiện tại** — selfplay + đấu thử với bot trên playblocade.com
   (preset hard/master), ghi lại thế cờ thua làm fixture.
2. **Sinh candidate tường rộng hơn** — engine Blocade bỏ sót 36,5% tường mà
   người mạnh đặt (tường nằm ngoài 8 ô đầu lộ trình đối thủ). Mở rộng cửa sổ
   quét + thêm tường "combo 2-3 nước" là thay đổi rẻ nhất, ăn điểm ngay.
3. **Hàm lượng giá tốt hơn** — bottleneck thật sự (theo blog tác giả Blocade:
   depth 6-7 không sửa được lỗi định giá). Hướng: tường "vô dụng ngay, mạnh
   2 nước sau", giá trị kho tường theo giai đoạn, chống tự nhốt (self-cage),
   rồi tới eval học từ self-play / corpus người mạnh.
4. **Tốc độ & độ sâu** — tăng node/s (WebAssembly, SIMD cho BFS bitmask),
   tinh chỉnh pruning, rồi mới tăng ngân sách thời gian.
5. **Nếu muốn tầm "super-human"** — MCTS + mạng nơ-ron (kiểu AlphaZero),
   cần pipeline self-play + train; là bước dài hơi, chỉ làm sau 1-4.

Nguyên tắc đo lường: không tin self-play đơn thuần (2 bot cùng eval sẽ cùng
khuất mắt nhau); luôn đối chiếu bằng **bộ thế phòng thủ chuẩn** (fixture) và
**corpus nước đi của người mạnh**, giống cách tác giả Blocade làm.

## Tham khảo

- Luật & nguồn chính thức: `docs/LUAT_BLOCADE.md`
- Blog kỹ thuật của tác giả Blocade:
  [Searching Deeper Fixed Nothing](https://playblocade.com/blog/quoridor-engine-searching-deeper),
  [Quoridor Strategy](https://playblocade.com/blog/quoridor-strategy),
  [Quoridor Statistics](https://playblocade.com/blog/quoridor-statistics)
