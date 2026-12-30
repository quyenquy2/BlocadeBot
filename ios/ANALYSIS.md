# Phân tích IPA Barricade (3.8.8) — cho BlocadeBot.dylib

Nguồn: `com.quoridor.gg.App-3.8.8-Decrypted.ipa` (26.8 MB, đã decrypt).

## Thông tin cơ bản

| Mục | Giá trị |
|---|---|
| Bundle ID | `com.quoridor.gg.App` |
| Tên | Barricade (o7 Games) |
| Version | 3.8.8, iOS 15.1+ |
| Binary chính | `Payload/Barricade.app/Barricade` — **Mach-O 64-bit arm64** |
| Framework | **React Native (Expo)**, JS bundle = **Hermes bytecode v96** (`main.jsbundle`) |
| SDK | Firebase, RevenueCat, GoogleSignIn/MobileAds, UnityAds, RNSVG, react-native-reanimated, react-native-gesture-handler |

## Kết luận kỹ thuật quan trọng

1. **Logic game nằm trong Hermes bytecode** (không đọc được JS nguồn trực tiếp), nhưng
   trích chuỗi cho thấy mô hình dữ liệu dùng các tên: `myTurn`, `currentPlayer`,
   `wallsLeft`, `legalMoves`, `lastMove`, `moveList`, `winner`, `gameState`…
   → game là **Quoridor chuẩn**: 9×9, 10 tường, đi quân hoặc đặt tường, không chặn kín.

2. **Tương tác**: chuỗi UI xác nhận — đi quân bằng tap ô; **tường phải KÉO** miếng
   barricade "Horizontal/Vertical" từ **khay dưới bàn** thả vào rãnh (giống hệt web
   Blocade của chúng ta). → Bot phải mô phỏng **cả tap lẫn drag** khi đi nước.

3. **Màu quân**: Đỏ (dưới, đi lên) vs Xanh dương (trên, đi xuống).
   Map với engine: player 0 = Đỏ (row 8 → 0), player 1 = Xanh dương (row 0 → 8).

4. **Bàn cờ render bằng React Native views** (RCTRootView/RCTBridge) → chụp
   `UIWindow` trong tiến trình là đọc được toàn bộ bàn cờ (vision), không cần hook
   vào logic JS.

## Kiến trúc bot (không jailbreak)

```
Barricade.app
 └─ BlocadeBot.dylib (LC_LOAD_DYLIB, ký lại p12, cài qua ideviceinstaller/Sideloadly)
     ├─ Entry: constructor → controller thread (dispatch_after, đọc config)
     ├─ BoardReader (vision): snapshot UIWindow → nhận diện lưới 9×9, quân Đỏ/Xanh,
     │     tường, khay tường, lượt → FEN
     ├─ EngineBridge: JavaScriptCore chạy engine.cjs (đã có) → nước đi tốt nhất
     └─ TapInjector: tổng hợp UITouch/UIEvent gửi qua [UIApplication sendEvent:]
           - tap ô để đi quân
           - chuỗi down→move→up để kéo tường từ khay xuống rãnh
```

## Đường build trên Ubuntu

1. Build dylib cần iOS SDK → dùng **GitHub Actions (runner macOS)** biên dịch,
   tải `.dylib` về.
2. **Inject**: script python sửa Mach-O (thêm LC_LOAD_DYLIB) — chạy được trên Linux
   (đang viết + test trên chính binary Barricade).
3. **Ký**: `zsign` với p12 + provisioning (Linux OK).
4. **Cài**: `ideviceinstaller` (libimobiledevice, Linux OK) hoặc Sideloadly (Win/Mac).

## Việc cần calibrate trên thiết bị thật

- Toạ độ khung bàn cờ + vị trí khay tường trong UI (theo kích thước màn hình).
- Cách nhận biết **lượt ai đi** (turn indicator) — dylib sẽ có chế độ log screenshot
  để tinh chỉnh bằng ảnh thật.
- Màu chính xác của quân/tường trong bản đồ màu của app.

Các file đã có: `tools/bundle-engine.mjs` → `engine.cjs`, `BlocadeEngineBridge.m`.
