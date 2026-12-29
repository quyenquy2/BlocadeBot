# Luật Blocade (bản 2 người) — ghi chú học luật

> Tài liệu này chốt luật chuẩn của **Blocade** (game 1v1 kiểu Quoridor trên
> playblocade.com) để làm nền cho bot về sau. Đã đối chiếu cả trang luật chính
> thức lẫn module luật nhúng trong web app của Blocade.

## 0. Nguồn

- Trang chủ: <https://playblocade.com/>
- Luật chính thức (bài của tác giả game):
  - [How to Play Blocade](https://playblocade.com/blog/how-to-play-blocade)
  - [Quoridor Rules Explained](https://playblocade.com/blog/quoridor-rules-explained)
  - [Blocade vs Quoridor vs Barricade](https://playblocade.com/blog/blocade-vs-barricade-vs-quoridor)
  - [Quoridor 4-Player Rules / Bullseye](https://playblocade.com/blog/quoridor-4-player-rules)
- Chiến thuật / engine (dùng cho giai đoạn làm bot):
  - [Quoridor Strategy](https://playblocade.com/blog/quoridor-strategy)
  - [Quoridor Openings](https://playblocade.com/blog/quoridor-openings)
  - [Quoridor Statistics](https://playblocade.com/blog/quoridor-statistics)
  - [Notes From Building a Quoridor Engine](https://playblocade.com/blog/quoridor-engine-searching-deeper)
- Đối chiếu mã nguồn: bundle JS của web app `playblocade.com` có module luật với
  `ENGINE_RULES_VERSION = 'r1'` (các hàm `createGame`, `wallSets`, `stepBlocked`,
  `legalMoveTargets`, `shortestDist`, `wallFits`, `canPlaceWall`, `applyAction`).
  Bản chép lại để test nằm ở `tests/official-reference.test.mjs`.
- Ngày truy cập: 2026-12-29.

## 1. Tóm tắt 20 giây

- Bàn **9×9**. Hai quân đứng giữa hai hàng nhà đối diện. Mỗi bên **10 tường**.
- Mỗi lượt chọn **đúng một** trong hai việc: **đi quân 1 ô** (lên/xuống/trái/phải)
  **hoặc đặt 1 tường**.
- Tường dài **2 ô**, chặn **cả hai bên** và không bao giờ được gỡ.
- Không được đặt tường chồng/chéo lên tường khác, và **không bao giờ được chặn kín**
  đường về đích của bất kỳ quân nào.
- Gặp quân đối phương đứng sát cạnh thì được **nhảy qua** (thẳng, hoặc chéo nếu
  nhảy thẳng bị chặn).
- Ai đưa quân vào **hàng đích đối diện** trước thì **thắng ngay**.

## 2. Bàn cờ, quân, hướng đi

- Toạ độ nội bộ: hàng `r = 0..8` từ **trên xuống**, cột `c = 0..8` từ **trái sang phải**.
- Tên ô: cột `a..i` + hàng `1..9` tính từ dưới lên (`a1` là góc dưới-trái, `e1` là
  giữa cạnh dưới, `e9` là giữa cạnh trên).
- **G (Green, người 0)**: bắt đầu `e1 = (8,4)`, đích là **hàng 9** (`r = 0`), đi lên.
- **R (Red, người 1)**: bắt đầu `e9 = (0,4)`, đích là **hàng 1** (`r = 8`), đi xuống.
- **G đi trước** (`FIRST_TO_MOVE = 0`).
- Mỗi bên **10 tường** (tổng 20). Hết tường thì chỉ còn đi quân.

```
     a   b   c   d   e   f   g   h   i
   +---+---+---+---+---+---+---+---+---+
 9 |   |   |   |   | R |   |   |   |   |   <- đích của G (hàng 9)
   +---+---+---+---+---+---+---+---+---+
 8 |   |   |   |   |   |   |   |   |   |
   ...
 1 |   |   |   |   | G |   |   |   |   |   <- đích của R (hàng 1)
   +---+---+---+---+---+---+---+---+---+
     a   b   c   d   e   f   g   h   i
```

## 3. Lượt đi

- Mỗi lượt **đúng 1 hành động**: đi quân **hoặc** đặt tường. Không được làm cả hai,
  không được bỏ lượt (ở bản 2 người).
- Nước đi quân phải nằm trong danh sách nước hợp lệ (mục 4–5); nước đặt tường phải
  thoả mục 6. Nếu không, nước bị từ chối.
- Thắng được kiểm tra ngay sau nước đi quân; ván dừng ngay lập tức.

## 4. Đi quân thường

- Đi **1 ô** theo 4 hướng: lên, xuống, trái, phải.
- Không đi chéo, không đi xuyên tường, không ra ngoài bàn.
- Không được dừng lại ở ô đối phương đang đứng (chỉ có thể nhảy qua — mục 5).

## 5. Nhảy qua quân đối phương

Khi ô kề theo hướng muốn đi đang bị **quân đối phương** chiếm:

1. **Nhảy thẳng**: nếu ô ngay sau quân đối phương nằm trong bàn và không bị tường
   chặn (và không có quân khác — bản 2 người chỉ có 2 quân) thì quân **phải nhảy
   thẳng** tới ô đó. Khi nhảy thẳng mở, **không** được chọn nhảy chéo.
2. **Nhảy chéo**: chỉ khi nhảy thẳng không thực hiện được (ô sau bị **tường** chặn
   hoặc bị **mép bàn** chặn), quân được nhảy chéo sang một trong hai ô **bên cạnh**
   quân đối phương (vuông góc với hướng nhảy), với điều kiện:
   - ô đó nằm trong bàn,
   - không bị tường chặn ở cạnh giữa ô đó và quân đối phương,
   - ô đó không phải ô xuất phát của chính mình.
3. Nếu có **tường nằm giữa mình và quân đối phương** thì không thể nhảy theo hướng
   đó (không có nhảy xuyên tường).

Ví dụ (p0 = G ở `e5`, p1 = R ở `e6`, G đi lên):

- Không có tường: G nhảy thẳng `e7`; **không** có lựa chọn `d6`/`f6`.
- Có `d6h = H(2,3)` chặn ô sau `e7`: G nhảy chéo `d6` hoặc `f6` (nếu cạnh tới ô đó mở).
- Có thêm `d5v = V(3,3)`: tường này chặn cạnh `d6–e6` nên mất hướng `d6`, **đồng thời**
  chặn cạnh `e5–d5` nên nước đi thường sang `d5` cũng mất.
- Có tường giữa `e5` và `e6`: G không nhảy được theo hướng lên.

## 6. Đặt tường

### 6.1. Hình dạng và vị trí

- Một tường dài **2 ô** (gồm 2 đoạn kề nhau), đặt trên rãnh giữa các ô.
- `H(r,c)` với `r,c ∈ 0..7`: tường **ngang** nằm giữa hàng `r` và `r+1`, phủ cột
  `c` và `c+1`. Nó chặn đi lên/xuống tại hai cạnh:
  `(r,c)–(r+1,c)` và `(r,c+1)–(r+1,c+1)`.
- `V(r,c)` với `r,c ∈ 0..7`: tường **dọc** nằm giữa cột `c` và `c+1`, phủ hàng
  `r` và `r+1`. Nó chặn đi trái/phải tại hai cạnh:
  `(r,c)–(r,c+1)` và `(r+1,c)–(r+1,c+1)`.
- Tường đã đặt chặn **cả hai bên**, tồn tại đến hết ván, không di chuyển/không gỡ.
- Có tất cả `64` vị trí ngang + `64` vị trí dọc = **128** slot tường.

### 6.2. Xung đột tường (không chồng, không cắt)

- **Cùng hướng**:
  - `H(r,c)` xung đột với `H(r,c')` nếu `|c − c'| ≤ 1` (cùng hàng, lấn nhau).
    Lệch `2` (nối đuôi nhau) thì hợp lệ.
  - `V(r,c)` xung đột với `V(r',c)` nếu `|r − r'| ≤ 1` (cùng cột, lấn nhau).
    Lệch `2` (nối đuôi) thì hợp lệ.
- **Khác hướng**: `H(r,c)` và `V(r',c')` chỉ xung đột khi **cùng toạ độ**
  `r' = r` và `c' = c` (cắt nhau tại tâm ô 2×2, hình chữ `+`).
  - Chạm đầu (hình `L`) **được phép**.
  - Chữ `T` (đầu tường này chạm giữa tường kia) **được phép**.
- Lý do từ chối trong engine: `overlap`.

### 6.3. Luật không chặn kín (no-full-block)

- Sau khi đặt tường, **cả hai quân** (không chỉ đối thủ!) đều phải còn ít nhất một
  đường đi tới hàng đích của mình.
- Nếu chỉ cần một quân mất hết đường tới đích → nước đặt tường **bất hợp lệ**
  (lý do `traps`), kể cả khi đó là tường cuối cùng hay đang nhốt đối thủ.
- Ví dụ hợp lệ: p0 ở `e5`, đã có `d5h = H(3,3)` (bít trên), `e4h = H(4,4)` (bít dưới),
  `d4v = V(4,3)` (bít trái). Đặt thêm `e5v = V(3,4)` (bít phải) sẽ nhốt p0 trong
  đúng 1 ô → **cấm**. FEN: `e5 a9 10 10 0 | d5h,e4h,d4v`.
- Lưu ý hình học: bàn rộng 9 cột (số lẻ), mỗi tường ngang phủ 2 cột, nên **không thể**
  cắt ngang cả bàn chỉ bằng tường ngang. Nhưng bao vây cục bộ (như ví dụ trên, hoặc
  nhốt vào một vùng kín) thì hoàn toàn có thể, nên luật này vẫn rất quan trọng.
- Thứ tự kiểm tra của engine khi đặt tường: còn tường → toạ độ/hướng hợp lệ →
  không xung đột → không chặn kín (kiểm tra cả 2 bên).

## 7. Thắng / kết thúc

- Ngay khi quân bước vào **bất kỳ ô nào trên hàng đích đối diện** (kể cả bằng nhảy),
  bên đó thắng và ván kết thúc; không cần dùng hết tường, tường còn lại không tính điểm.
- Module luật 2 người không định nghĩa hoà; app ngoài đời có thể có đầu hàng/hết giờ
  nhưng không ảnh hưởng luật đi quân.

## 8. Ký hiệu nước đi (dùng trong engine / test)

- **Ô**: `a1..i9` (file + rank, `a1` góc dưới-trái theo góc nhìn của G).
- **Nước đi quân**: tên ô đến, ví dụ `e2`, `d1`, `f1`.
- **Nước đặt tường**: tên ô **gần `a1` nhất** trong 4 ô mà tường chạm vào + `h`/`v`.
  - `H(r,c)` ↔ ô `(r+1, c)` + `h` (ví dụ `H(0,3) = d8h`, `H(3,3) = d5h`).
  - `V(r,c)` ↔ ô `(r+1, c)` + `v` (ví dụ `V(3,3) = d5v`, `V(3,4) = e5v`).
- **Mã nước nội bộ trong `src/rules.mjs`**:
  - `1..81`: đi quân tới ô `move − 1` (chỉ số ô `r*9+c`).
  - `128..191`: tường ngang `H`, `slot = move − 128 = r*8 + c`.
  - `192..255`: tường dọc `V`, `slot = move − 192 = r*8 + c`.
- **FEN nội bộ**: `p0 p1 w0 w1 turn | danh_sách_tường`
  ví dụ `e5 a9 10 10 0 | d5h,e4h,d4v`.

## 9. Biến thể 4 người Bullseye (tóm tắt — không thuộc phạm vi bot 2 người)

- Bàn **11×11**, 4 quân ở giữa 4 cạnh, cùng đua tới **ô vàng chính giữa**.
- Mỗi người **10 tường**, đi theo chiều kim đồng hồ.
- Vẫn move-or-wall; không tường nào được cắt đường của **bất kỳ** quân nào tới tâm.
- Chỉ nhảy **một** quân mỗi lần, không nhảy hai quân liên tiếp.
- Nếu bị kẹt (không có nước đi quân và không có tường hợp lệ) thì **bỏ lượt** cho tới
  khi có đường; ai vào tâm trước thắng.
- Khác với 4-player Quoridor chuẩn (9×9, 5 tường/người, đích là cạnh đối diện).

## 10. Đối chiếu với code hiện tại

- `src/rules.mjs` **khớp** module luật Blocade `r1` ở toàn bộ luật lõi:
  hằng số bàn/đích/10 tường/người 0 đi trước, `stepBlocked`, `genPawnMoves` (nhảy),
  `fitsH`/`fitsV`, `wallLegal`, `legalMoves`, `bfsDist`, điều kiện thắng.
- `tests/official-reference.test.mjs` kiểm chứng chéo bằng bản tham chiếu chép từ
  engine Blocade:
  - 80 cấu hình ngẫu nhiên cho `fitsH`/`fitsV`;
  - 400 thế ngẫu nhiên cho `stepBlocked`, `bfsDist`, `genPawnMoves` (cả hai bên);
  - 12 ván × 60 ply cho `legalMoves` + `wallLegal` so với bản tham chiếu.
- **Cảnh báo khi dùng API**: `toggleH`/`toggleV` cập nhật bitmask bằng XOR, nên chỉ
  đúng khi các tường **không chồng lấn** (trạng thái hợp lệ). Không dùng `toggleH`/
  `toggleV` để nhồi các tường chồng nhau; dùng `fenToPos` với danh sách tường hợp lệ.
- 3 test cũ từng sai (đã sửa trong `tests/rules.test.mjs`):
  1. Test "chặn kín" cũ đặt `H(0,0)..H(0,6)` — các tường này chồng lấn nhau nên
     thế cờ bất hợp lệ. Đã thay bằng bao vây hợp lệ quanh `e5`.
  2. `d5v = V(3,3)` chặn cả cạnh `e5–d5`, nên `d5` không phải nước hợp lệ; và nó
     chặn cạnh `d6–e6` nên nhảy chéo `d6` bị loại.
  3. `H(0,3)` chỉ phủ 2 cột (3,4), nên p1 chỉ cần 1 bước ngang + 8 bước xuống = **9**,
     không phải 10.

## 11. Ghi chú chiến thuật & engine (để dành cho giai đoạn làm bot)

- **Một con số quan trọng nhất**: hiệu đường đi ngắn nhất (BFS) của mình và đối thủ.
  Mỗi nước nên làm giảm đường mình hoặc tăng đường đối thủ; nước không làm được
  điều nào là nước lãng phí.
- Thống kê từ blog chính thức (33.165 ván ranked, 3,4 triệu nước):
  - 97,3% mở màn bằng đi quân; 94,3% nước đầu là đi thẳng.
  - Đặt tường đầu tiên ở ply 0–3: thắng 41,9%; càng để muộn càng tốt (≥ ply 26: 59,9%).
  - Người đi trước thắng 49,8% — lợi thế tiên thực tế không đo được.
  - Người dùng 7–9 trong 10 tường thắng 60,9%.
- Tường nên **neo** vào tường khác hoặc mép bàn (hàng rào dài); tường đơn lẻ thường
  bị vòng qua với 1–2 ô. Chú ý "cửa ngõ" (gates), tempo nhảy, và bẫy **tự nhốt mình**
  (self-cage: tường của mình cắt đôi đường của chính mình).
- Engine Blocade (theo blog):
  - Alpha-beta + transposition table; eval = chênh lệch đường đi ngắn nhất + số tường
    + parity/tempo.
  - Bot luyện depth 1–5, node budget tới 200k; bot mạnh nhất ~1700–1800 rating.
  - Điểm yếu: eval lá; **over-wall** (muốn đặt tường 56% lượt so với 29,6% ở người
    mạnh); bỏ sót tường ngoài 8 ô đầu lộ trình đối thủ (36,5% tường của người mạnh
    nằm ngoài candidate list); 31,6% tường của người mạnh không tăng path ngay
    (tường combo tương lai); khi thua thì giữ tường (còn trung bình 3,28 tường cuối ván).
  - Khi sample cho đa dạng: nếu nước tốt nhất là tường thì chỉ sample trong các tường.
  - Tăng depth gần như không sửa được các lỗi định giá (trong 182 thế sai: depth 6
    sửa 2, depth 7 sửa 0) → hướng cải thiện nằm ở **hàm lượng giá**, không chỉ ở độ sâu.
- Độ phức tạp: quyết định thắng/thua của thế cờ là **PSPACE-complete**; bàn 9×9 chưa
  được giải; bàn 5×5 đã giải (hậu thủ thắng nếu mỗi bên ≤ 4 tường, tiên thủ thắng nếu
  nhiều hơn).
- Hướng cho bot "siêu giỏi" sau này (chưa làm): eval học/ML hoặc eval xử lý combo
  tường, sinh candidate tường rộng hơn (ngoài 8 ô đầu), kiểm thử bằng bộ thế phòng thủ
  + corpus người mạnh thay vì chỉ self-play.

### 11.1. Hai bug eval đã tìm và sửa trong cuộc điều tra "bias R thắng"

Điều tra selfplay thấy "R (hậu thủ) thắng nhiều" → hoá ra là hai bug eval thật:

1. **Parity artifact từ hằng số tempo (36)** — eval cộng `+tempo` cố định cho bên được
   đi; trong negamax, hằng số này bị nhân `(-1)^depth` nên người thắng **đảo theo
   chẵn/lẻ độ sâu** (đo được: depth 2→G, 3→R, 4→G, 5→R, 6→G, mỗi mức 20 ván đều
   100%). Sửa: bỏ hằng số tempo khỏi eval (tempo do search xử lý qua thứ tự nước đi).
2. **Eval "đua thuần" sai** — khi cả hai hết tường, eval cũ kết luận người thắng bằng
   `dm <= dO` (so đường BFS). Sai trong **144/10242 thế cờ không tường (1,41%)**, và
   100% ca sai là **hai quân cùng cột**: hiệu ứng nhảy qua nhau (jump) làm đảo người
   thắng so với phép so đơn giản — thậm chí thế mở đầu không tường (e1/e9) bị đánh giá
   "G thắng" trong khi kết quả thật là "R thắng". Sửa: `src/race.mjs` — tablebase
   retrograde chính xác cho từng cấu hình tường (cache theo cấu hình, ~10-50ms/lần),
   dùng trong eval khi cả hai hết tường. Đã đối chiếu 0 sai với bản tham chiếu độc lập
   trên bàn trống (10242 trạng thái) và 5 cấu hình tường ngẫu nhiên.

Sau khi sửa: hết đảo chẵn/lẻ. Kết quả selfplay vẫn nhạy cảm với depth/mở đầu
(depth ≤4 thiên R do bot **đặt tường sớm vô ích** — đúng hiện tượng "tường sớm thua"
trong thống kê chính thức; depth ≥5 thiên G) — đây là điểm yếu **sức mạnh** (wall
economy), thuộc giai đoạn làm mạnh tiếp theo, không phải bug luật.

## 12. Checklist luật để test khi làm bot

- [x] Thế ban đầu: 3 nước quân + 128 tường = 131 nước hợp lệ; G đi trước; 10 tường/bên.
- [x] Tường cùng hướng lấn khi lệch 1, cho phép lệch 2 (nối đuôi).
- [x] Tường khác hướng: cấm cắt tại cùng `(r,c)`; cho phép chạm đầu và chữ T.
- [x] Không được chặn kín đường của **cả hai** bên (tự nhốt mình hoặc nhốt đối thủ).
- [x] Nhảy thẳng khi đối mặt và ô sau mở; không có nhảy chéo tuỳ chọn.
- [x] Nhảy chéo khi ô sau bị tường hoặc mép bàn chặn; tường cạnh bên chặn đúng hướng chéo.
- [x] Không nhảy xuyên tường giữa hai quân.
- [x] Tường chặn cả hai bên; vào hàng đích là thắng ngay (kể cả nhảy).
- [x] Ký hiệu nước đi, FEN, `makeMove`/`unmakeMove`, hash, bitmask BFS.
- [x] Đối chiếu chéo với engine Blocade `r1` (fuzz).
