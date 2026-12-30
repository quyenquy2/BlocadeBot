# BlocadeBot.dylib — bot cho Barricade (iOS)

Nhúng bot alpha-beta của Blocade vào app Barricade (o7 Games) dưới dạng dylib,
không cần jailbreak: repack IPA + inject dylib + ký lại bằng p12 rồi cài qua
TrollStore / Sideloadly.

> ⚠️ Dùng trong **online ranked** là gian lận với người chơi thật và có thể bị
> ban account. Mọi chế độ offline / vs-AI / local đều an toàn.

## Kiến trúc

```
Barricade.app
  └─ BlocadeBot.dylib  (được load qua LC_LOAD_DYLIB sau khi insert_dylib)
       ├─ constructor: spawn controller thread khi app khởi động
       ├─ EngineBridge (Objective-C + JavaScriptCore)
       │     chạy engine.cjs = rules.mjs + race.mjs + eval.mjs + search.mjs
       │     (bundle bằng tools/bundle-engine.mjs — JS thuần, không đổi code)
       ├─ BoardReader (vision): chụp UIWindow → nhận diện lưới 9×9, quân,
       │     tường, lượt → xuất FEN  (điền sau khi phân tích binary IPA)
       └─ TapInjector: gửi sự kiện chạm trong tiến trình để đi nước
            (điền sau khi phân tích binary IPA)
```

## Quy trình build

1. `node ios/tools/bundle-engine.mjs` → sinh `ios/engine.cjs`
2. Build dylib bằng **Xcode (Mac)** hoặc **theos/GitHub Actions (macOS runner)**:
   - ObjC: `ios/BlocadeEngineBridge.m`, `ios/BlocadeBotEntry.m` + framework
     JavaScriptCore
3. `insert_dylib` vào main binary của IPA Barricade
4. Ký toàn bộ bằng p12 + provisioning profile của bạn
5. Cài qua TrollStore hoặc Sideloadly

## Test engine bundle (chạy được ngay trên Node/máy thường)

```bash
node -e "const api = require('./ios/engine.cjs'); const p = api.newGame(); const r = api.findBestMove(p, { timeMs: 300, maxDepth: 4 }); console.log(api.moveToText(r.move));"
```
