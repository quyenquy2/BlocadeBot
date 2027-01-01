// ============================================================================
//  BlocadeBotEntry.m — Điểm vào dylib (LOG-BASED, online, THỦ CÔNG)
//
//  CHẾ ĐỘ THỦ CÔNG: bot KHÔNG tự suy nghĩ. Chỉ khi người dùng BẤM NÚT RELOAD
//  mới đọc log -> dựng bàn -> search -> hiện gợi ý tại ô cần đánh.
//  Nút nổi: tap = reload (suy nghĩ + gợi ý) · nhấn giữ = bật/tắt · kéo = vị trí.
//  Toạ độ tự lật 180° khi người chơi là Xanh dương (app xoay bàn cho quân
//  mình luôn ở dưới) — nên đánh số và gợi ý luôn đúng chiều.
// ============================================================================

#import <UIKit/UIKit.h>
#import "BlocadeConfig.h"
#import "BlocadeEngineBridge.h"
#import "GameLogReader.h"
#import "BoardReader.h"   // chỉ dùng hàm log
#import "TapInjector.h"
#import "HintOverlay.h"
#import "BlocadeControl.h"
#import "BarricadeOracle.h"

static BlocadeConfig *g_cfg;
static dispatch_queue_t g_botQ;
static BOOL g_busy = NO;   // đang suy nghĩ (chống tap spam xếp hàng 5s liên tiếp)

// ---------------------------------------------------------------------------
// Toạ độ: engine (r,c) -> điểm màn hình (px), tự lật khi người chơi là Xanh
// ---------------------------------------------------------------------------
static CGRect boardScreenRect(BlocadeConfig *cfg) {
  CGRect sc = UIScreen.mainScreen.bounds;
  CGRect b = cfg.rects.board;
  return CGRectMake(b.origin.x * sc.size.width, b.origin.y * sc.size.height,
                    b.size.width * sc.size.width, b.size.height * sc.size.height);
}

// u,v theo chuẩn hoá 0..1 (engine: u=0 trái, v=0 trên). Nếu flip (Xanh dương)
// thì lật 180°: u=1-u, v=1-v — vì app xoay bàn để quân mình luôn ở dưới.
static CGPoint normToPoint(CGFloat u, CGFloat v, BlocadeConfig *cfg) {
  CGRect b = boardScreenRect(cfg);
  if (cfg.flip) { u = 1 - u; v = 1 - v; }
  return CGPointMake(b.origin.x + b.size.width * u,
                     b.origin.y + b.size.height * v);
}

static BOOL moveToPoints(NSString *move, BlocadeConfig *cfg,
                         CGPoint *tap, CGPoint *wallFrom, CGPoint *wallTo, BOOL *isWall) {
  *isWall = NO;
  if (move.length == 2) {
    int c = [move characterAtIndex:0] - 'a';
    int rank = [move characterAtIndex:1] - '0';
    if (c < 0 || c > 8 || rank < 1 || rank > 9) return NO;
    int r = 9 - rank;
    *tap = normToPoint((c + 0.5) / 9.0, (r + 0.5) / 9.0, cfg);
    return YES;
  }
  if (move.length == 3) {
    int c = [move characterAtIndex:0] - 'a';
    int rank = [move characterAtIndex:1] - '0';
    unichar o = [move characterAtIndex:2];
    // tường hợp lệ rank 1..8 (engine không sinh rank 9); rank 1 rất hay gặp
    // (chặn quân đối thủ ở hàng 1) — trước đây cấm rank<2 nên không hiện hint!
    if (c < 0 || c > 7 || rank < 1 || rank > 8) return NO;
    int anchorRow = 9 - rank;
    *isWall = YES;
    // Tâm marker = đúng TÂM của tường: ngang -> nằm trên đường giữa 2 hàng,
    // dọc -> nằm giữa đoạn 2 ô (r..r+1). Cả 2 đều là ((c+1)/9, anchorRow/9).
    *wallTo = normToPoint((c + 1) / 9.0, anchorRow / 9.0, cfg);
    CGRect t = cfg.rects.tray;
    wallFrom->x = t.origin.x + t.size.width * (o == 'h' ? 0.2 : 0.8);
    wallFrom->y = t.origin.y + t.size.height * 0.5;
    return YES;
  }
  return NO;
}

// ---------------------------------------------------------------------------
// Cập nhật màu người chơi cục bộ (từ log) -> lật toạ độ + đánh số đúng chiều
// LUÔN chạy (không còn khóa tay): màu luôn theo lượt bấm (A) và nước đi thật;
// nếu bấm ⇅ nhầm thì lần reload kế tự trả về đúng.
// ---------------------------------------------------------------------------
static void updateLocalColor(int local) {
  if (local < 0) return;
  if (g_cfg.myColor != local || g_cfg.flip != (local == 1)) {
    g_cfg.myColor = local;
    g_cfg.flip = (local == 1);
    [g_cfg save];
    dispatch_async(dispatch_get_main_queue(), ^{ [HintOverlay setFlip:g_cfg.flip]; });
  }
}

// ---------------------------------------------------------------------------
// Suy nghĩ 1 lần (chỉ gọi khi bấm nút reload). Chạy trên g_botQ.
// Spinner bật NGAY khi bấm (phản hồi mọi tap) và tắt ở mọi nhánh thoát.
// Nếu log chưa kịp ghi (đối thủ vừa đi) -> tự đọc lại tối đa kAttempts lần.
// ---------------------------------------------------------------------------
static void readAndDecide(int attempt);
static void searchLocalShow(NSString *csv, NSString *sync, int csvCount, int local, double remain, BOOL unknownLocal, int myTurn);

static void thinkOnce(void) {
  if (!g_cfg.enabled || g_busy) return;
  g_busy = YES;
  dispatch_async(dispatch_get_main_queue(), ^{ [BlocadeControl setThinking:YES]; });
  readAndDecide(0);
}

static const int kMaxAttempts = 6;        // log chưa có game: đọc lại tối đa 6 lần (~4.8s)
static const int kTurnMaxAttempts = 8;    // chưa tới lượt: chờ tối đa 8 lần (~6.4s) cho log
                                          // app FLUSH (đầu ván state đổi nhanh, file trễ ~3-4s —
                                          // bấm 1 lần không hiện, phải bấm lại)
static const double kRetryInterval = 0.8; // giây giữa các lần đọc lại

static void readAndDecide(int attempt) {
  NSString *csv = nil;
  int turn = -1, local = -1;
  double remain = -1;
  [GameLogReader readMovesCSV:&csv turnOut:&turn localOut:&local remainingOut:&remain];
  // A: chưa nhận ra màu (local<0) mà có ván đang chạy (turn>=0) -> SUY MÀU:
  // bên đang được đi = người chơi (vì họ vừa bấm nút). LUÔN chạy (không có
  // khóa tay) -> tự đúng ngay nước đầu và khi đổi ván; nếu suy nhầm (bấm lúc
  // đối thủ đang nghĩ) thì nước đi thật của bạn sẽ tự sửa lại.
  if (local < 0 && turn >= 0) {
    local = turn;
  }
  updateLocalColor(local);

  if (!csv || turn < 0) {
    if (attempt < kMaxAttempts) {
      [BoardReader log:@"[reload] tap: chua co data game (thu %d/%d), doc lai...", attempt + 1, kMaxAttempts];
      dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kRetryInterval * NSEC_PER_SEC)),
                     g_botQ, ^{ readAndDecide(attempt + 1); });
      return;
    }
    [BoardReader log:@"[reload] tap: CHUA co data game — phai dang choi ONLINE (khong phai vs may)"];
    dispatch_async(dispatch_get_main_queue(), ^{
      [BlocadeControl setThinking:NO];
      [HintOverlay hide];
    });
    g_busy = NO;
    return;
  }

  // đồng bộ state (rẻ) TRƯỚC gate lượt: phát hiện ván mới (RESET) -> bàn trống
  NSString *sync = [BlocadeEngineBridge syncFromCSV:csv];

  // GATE LƯỢT: chỉ reject khi BIẾT CHẮC màu từ nước đi thật của ván này
  // (local>=0) và khác lượt đang đi. Khi chưa biết màu (local<0 — ván mới chưa
  // có nước nào) thì KHÔNG chặn: gợi ý cho bên được đi (A đã suy local=turn).
  BOOL unknownLocal = (local < 0);
  int myTurn = (local >= 0) ? local : g_cfg.myColor;
  if (!unknownLocal && turn != myTurn) {
    if (attempt < kTurnMaxAttempts) {
      [BoardReader log:@"[reload] tap: chua toi luot (dang luot %@), thu %d/%d — doc lai...",
          turn ? @"Xanh" : @"Đỏ", attempt + 1, kTurnMaxAttempts];
      dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kRetryInterval * NSEC_PER_SEC)),
                     g_botQ, ^{ readAndDecide(attempt + 1); });
      return;
    }
    [BoardReader log:@"[reload] tap: chua toi luot ban (dang luot %@)", turn ? @"Xanh" : @"Đỏ"];
    dispatch_async(dispatch_get_main_queue(), ^{
      [BlocadeControl setThinking:NO];
      [HintOverlay hide];
    });
    g_busy = NO;
    return;
  }

  int csvCount = csv.length > 0 ? (int)[csv componentsSeparatedByString:@","].count : 0;
  [BoardReader log:@"[reload] tap: csv=%d luot=%@ local=%@ timeLeft=%.0fs", csvCount, turn ? @"Xanh" : @"Đỏ",
      local < 0 ? @"?" : (local ? @"Xanh" : @"Đỏ"), remain];

  // state không đáng tin (nước lạ/không hiểu) — KHÔNG gợi ý từ state cũ kẻo
  // gợi ý kẹt mãi một nước; chỉ log để chẩn đoán.
  BOOL syncOk = [sync isEqualToString:@"OK"] || [sync isEqualToString:@"RESET"] || [sync isEqualToString:@"TRUNC"];
  if (!syncOk) {
    [BoardReader log:@"[reload] SYNC LỖI: %@ (csv=%d) — bo qua, khong goi y tu state cu", sync, csvCount];
    dispatch_async(dispatch_get_main_queue(), ^{
      [BlocadeControl setThinking:NO];
      [HintOverlay hide];
    });
    g_busy = NO;
    return;
  }

  // BOOK khai cuộc: thế cờ có trong book -> gợi ý NGAY (không search, không
  // tốn giờ). Nước book là nước của bên được đi tại thế cờ đó.
  NSString *bookMove = [BlocadeEngineBridge bookMove];
  if (bookMove) {
    CGPoint tap = CGPointZero, wf = CGPointZero, wt = CGPointZero;
    BOOL isWall = NO;
    if (moveToPoints(bookMove, g_cfg, &tap, &wf, &wt, &isWall)) {
      if (g_cfg.autoPlay) {
        BOOL ok = isWall ? [TapInjector dragFrom:wf to:wt steps:10] : [TapInjector tapAtPoint:tap];
        [BoardReader log:@"[auto-book] %@ -> %@", bookMove, ok ? @"OK" : @"THAT BAI"];
      } else {
        CGPoint pt = isWall ? wt : tap;
        dispatch_async(dispatch_get_main_queue(), ^{
          [HintOverlay showHintMove:bookMove to:pt isWall:isWall];
        });
        [BoardReader log:@"[book] %@ (csv=%d, local=%d)", bookMove, csvCount, local];
      }
    }
    dispatch_async(dispatch_get_main_queue(), ^{ [BlocadeControl setThinking:NO]; });
    g_busy = NO;
    return;
  }

  // ORACLE AI cloud Barricade (Expert) — nếu bật, thay search local (0.7–3s/nước).
  // Chạy async; xong dispatch về g_botQ để hiện gợi ý; lỗi -> fallback search local.
  if (g_cfg.oracle) {
    [BarricadeOracle getMove:csv completion:^(NSString *mv, NSError *err) {
      dispatch_async(g_botQ, ^{
        if (mv.length > 0 && [BlocadeEngineBridge isLegalMove:mv]) {
          CGPoint tap = CGPointZero, wf = CGPointZero, wt = CGPointZero;
          BOOL isWall = NO;
          if (moveToPoints(mv, g_cfg, &tap, &wf, &wt, &isWall)) {
            if (g_cfg.autoPlay) {
              BOOL ok = isWall ? [TapInjector dragFrom:wf to:wt steps:10] : [TapInjector tapAtPoint:tap];
              [BoardReader log:@"[auto-oracle] %@ -> %@", mv, ok ? @"OK" : @"THAT BAI"];
            } else {
              CGPoint pt = isWall ? wt : tap;
              dispatch_async(dispatch_get_main_queue(), ^{
                [HintOverlay showHintMove:mv to:pt isWall:isWall];
              });
              [BoardReader log:@"[oracle] %@ (csv=%d, local=%d)", mv, csvCount, local];
            }
          }
        } else {
          [BoardReader log:@"[oracle] %@ — fallback search local",
              mv.length > 0 ? @"nước không hợp lệ" : (err ? err.localizedDescription : @"lỗi")];
          searchLocalShow(csv, sync, csvCount, local, remain, unknownLocal, myTurn);
        }
        dispatch_async(dispatch_get_main_queue(), ^{ [BlocadeControl setThinking:NO]; });
        g_busy = NO;
      });
    }];
    return;
  }

  searchLocalShow(csv, sync, csvCount, local, remain, unknownLocal, myTurn);
}

// Tìm nước bằng search local + hiển thị gợi ý (dùng cho chính + fallback oracle)
static void searchLocalShow(NSString *csv, NSString *sync, int csvCount, int local, double remain, BOOL unknownLocal, int myTurn) {
  // Ngân sách nghĩ tự điều chỉnh theo ĐỒNG HỒ: còn nhiều giờ -> tối đa 12s;
  // hết giờ dần -> co lại (tối đa 15% số giờ còn lại, chặn 1.5s..12s) để
  // không bao giờ cháy giờ giữa ván 5 phút.
  const int kDepth = 20;           // độ sâu tối đa
  NSInteger kTimeMs = 12000;
  if (remain > 0) {
    kTimeMs = (NSInteger)(remain * 150.0);   // 15% số giây * 1000ms
    if (kTimeMs > 12000) kTimeMs = 12000;
    if (kTimeMs < 1500)  kTimeMs = 1500;
  }
  NSString *best = [BlocadeEngineBridge bestMoveWithTimeMs:kTimeMs depth:kDepth];
  dispatch_async(dispatch_get_main_queue(), ^{ [BlocadeControl setThinking:NO]; });
  g_busy = NO;

  NSArray *parts = [best componentsSeparatedByString:@"|"];
  if (parts.count >= 6 && [parts[3] isEqualToString:@"1"]) {
    int engineTurn = [parts[4] intValue];
    if (unknownLocal || engineTurn == myTurn) {
      NSString *move = parts[0];
      CGPoint tap = CGPointZero, wf = CGPointZero, wt = CGPointZero;
      BOOL isWall = NO;
      if (moveToPoints(move, g_cfg, &tap, &wf, &wt, &isWall)) {
        if (g_cfg.autoPlay) {
          BOOL ok = isWall ? [TapInjector dragFrom:wf to:wt steps:10] : [TapInjector tapAtPoint:tap];
          [BoardReader log:@"[auto] %@ -> %@", move, ok ? @"OK" : @"THAT BAI"];
        } else {
          CGPoint pt = isWall ? wt : tap;
          dispatch_async(dispatch_get_main_queue(), ^{
            [HintOverlay showHintMove:move to:pt isWall:isWall];
          });
          [BoardReader log:@"[hint] %@ (luot %@, sync=%@, csv=%d, local=%d)", move,
              engineTurn ? @"Xanh" : @"Đỏ", sync, csvCount, local];
        }
      }
    } else {
      dispatch_async(dispatch_get_main_queue(), ^{ [HintOverlay hide]; });
    }
  } else {
    [BoardReader log:@"[reload] best khong ok: %@ (sync=%@)", best, sync];
    dispatch_async(dispatch_get_main_queue(), ^{ [HintOverlay hide]; });
  }
}

#define BLOCADE_BOT_VERSION "v8oracle"
__attribute__((constructor))
static void BlocadeBotEntry(void) {
  g_cfg = [BlocadeConfig loadOrCreate];
  g_botQ = dispatch_queue_create("blocade.bot", DISPATCH_QUEUE_SERIAL);
  [BlocadeEngineBridge setThreads:g_cfg.threads];
  [BlocadeEngineBridge setupState];
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 1 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
    [BlocadeControl setReloadHandler:^{
      // bấm nút = suy nghĩ + gợi ý NGAY (thủ công, không tự chạy)
      dispatch_async(g_botQ, ^{ thinkOnce(); });
    }];
    [BlocadeControl setNewGameHandler:^{
      // bấm nút "ván mới": đánh dấu mốc log + reset engine (tránh trộn 2 ván)
      dispatch_async(g_botQ, ^{
        [GameLogReader markNewGame];
        [BlocadeEngineBridge resetState];
        [BoardReader log:@"[newgame] da danh dau ván mới — log doc tu day"];
        dispatch_async(dispatch_get_main_queue(), ^{ [HintOverlay hide]; });
      });
    }];
    [BlocadeControl showWithConfig:g_cfg];
    [HintOverlay configureBoard:g_cfg.rects.board]; // vẽ toạ độ a-i / 1-9 quanh bàn
    [HintOverlay setFlip:g_cfg.flip];
    [HintOverlay setVisible:g_cfg.enabled];
    [BoardReader log:@"Bot khoi dong %s (enabled=%d myColor=%d flip=%d threads=%d book=%d oracle=%d)", BLOCADE_BOT_VERSION, g_cfg.enabled, g_cfg.myColor, g_cfg.flip, g_cfg.threads, [BlocadeEngineBridge bookCount], g_cfg.oracle];
  });
}
