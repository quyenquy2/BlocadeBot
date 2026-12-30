// ============================================================================
//  BlocadeBotEntry.m — Điểm vào dylib + vòng điều khiển bot (LOG-BASED, online)
//
//  Pipeline (chạy trên queue nền, không block UI):
//    đọc barricade-debug-current.log -> csv nước đi
//    -> bcSync (dựng bàn tăng dần, chịu log truncate)
//    -> bcBest (search mạnh nhất mặc định) -> hiện gợi ý nếu tới lượt local
//  Nút nổi: tap = reload ngay · nhấn giữ = bật/tắt · kéo = đổi vị trí.
// ============================================================================

#import <UIKit/UIKit.h>
#import "BlocadeConfig.h"
#import "BlocadeEngineBridge.h"
#import "GameLogReader.h"
#import "BoardReader.h"   // chỉ dùng hàm log
#import "TapInjector.h"
#import "HintOverlay.h"
#import "BlocadeControl.h"

static BlocadeConfig *g_cfg;
static dispatch_queue_t g_botQ;
static int g_lastCsvCount = -1;
static int g_lastTurn = -1;

static void scheduleNext(void);

// ---------------------------------------------------------------------------
// Chuyển nước đi -> điểm tap (px) hoặc cặp điểm kéo tường (px)
// ---------------------------------------------------------------------------
static CGRect boardScreenRect(BlocadeConfig *cfg) {
  CGRect sc = UIScreen.mainScreen.bounds;
  CGRect b = cfg.rects.board;
  return CGRectMake(b.origin.x * sc.size.width, b.origin.y * sc.size.height,
                    b.size.width * sc.size.width, b.size.height * sc.size.height);
}

static CGPoint cellToPoint(int cell, BlocadeConfig *cfg) {
  CGRect b = boardScreenRect(cfg);
  int r = cell / 9, c = cell % 9;
  return CGPointMake(b.origin.x + b.size.width * (c + 0.5) / 9.0,
                     b.origin.y + b.size.height * (r + 0.5) / 9.0);
}

static BOOL moveToPoints(NSString *move, BlocadeConfig *cfg,
                         CGPoint *tap, CGPoint *wallFrom, CGPoint *wallTo, BOOL *isWall) {
  CGRect b = boardScreenRect(cfg);
  *isWall = NO;
  if (move.length == 2) {
    int c = [move characterAtIndex:0] - 'a';
    int rank = [move characterAtIndex:1] - '0';
    if (c < 0 || c > 8 || rank < 1 || rank > 9) return NO;
    int r = 9 - rank;
    tap->x = b.origin.x + b.size.width  * (c + 0.5) / 9.0;
    tap->y = b.origin.y + b.size.height * (r + 0.5) / 9.0;
    return YES;
  }
  if (move.length == 3) {
    int c = [move characterAtIndex:0] - 'a';
    int rank = [move characterAtIndex:1] - '0';
    unichar o = [move characterAtIndex:2];
    if (c < 0 || c > 7 || rank < 2 || rank > 8) return NO;
    int anchorRow = 9 - rank;
    *isWall = YES;
    if (o == 'h') {
      wallTo->x = b.origin.x + b.size.width * (c + 1) / 9.0;
      wallTo->y = b.origin.y + b.size.height * anchorRow / 9.0;
    } else {
      wallTo->x = b.origin.x + b.size.width * (c + 1) / 9.0;
      wallTo->y = b.origin.y + b.size.height * (anchorRow - 0.5) / 9.0;
    }
    CGRect t = cfg.rects.tray;
    wallFrom->x = t.origin.x + t.size.width * (o == 'h' ? 0.2 : 0.8);
    wallFrom->y = t.origin.y + t.size.height * 0.5;
    return YES;
  }
  return NO;
}

// ---------------------------------------------------------------------------
// Vòng điều khiển (chạy trên g_botQ)
// ---------------------------------------------------------------------------
static void runLoop(void) {
  if (!g_cfg.enabled) {
    dispatch_async(dispatch_get_main_queue(), ^{ [HintOverlay setVisible:NO]; });
    scheduleNext();
    return;
  }
  dispatch_async(dispatch_get_main_queue(), ^{ [HintOverlay setVisible:YES]; });

  NSString *csv = nil;
  int turn = -1, local = -1;
  [GameLogReader readMovesCSV:&csv turnOut:&turn localOut:&local];

  if (!csv || csv.length == 0 || turn < 0) {
    if (g_lastCsvCount != 0) {
      g_lastCsvCount = 0; g_lastTurn = -1;
      [BoardReader log:@"[poll] CHUA co data game trong log — phai dang choi ONLINE (khong phai vs may)"];
    }
    dispatch_async(dispatch_get_main_queue(), ^{ [HintOverlay hide]; });
    scheduleNext();
    return;
  }
  int csvCount = (int)[csv componentsSeparatedByString:@","].count;
  if (csvCount != g_lastCsvCount || turn != g_lastTurn) {
    g_lastCsvCount = csvCount; g_lastTurn = turn;
    [BoardReader log:@"[poll] csv=%d luot=%@ local=%@", csvCount, turn ? @"Xanh" : @"Đỏ", local < 0 ? @"?" : (local ? @"Xanh" : @"Đỏ")];
  }

  // dựng bàn tăng dần + search (nặng — ở nền). Bot LUÔN ở mức mạnh nhất:
  const NSInteger kTimeMs = 5000; // ngân sách mỗi nước
  const int kDepth = 20;          // độ sâu tối đa
  dispatch_async(dispatch_get_main_queue(), ^{ [BlocadeControl setThinking:YES]; });
  NSString *sync = [BlocadeEngineBridge syncFromCSV:csv];
  NSString *best = [BlocadeEngineBridge bestMoveWithTimeMs:kTimeMs depth:kDepth];
  dispatch_async(dispatch_get_main_queue(), ^{ [BlocadeControl setThinking:NO]; });

  if (![sync isEqualToString:@"OK"] && ![sync isEqualToString:@"RESET"] && ![sync isEqualToString:@"TRUNC"]) {
    [BoardReader log:@"[poll] SYNC LỖI: %@ (csv=%d)", sync, csvCount];
  }

  int myTurn = local >= 0 ? local : g_cfg.myColor;
  if (turn != myTurn) {
    dispatch_async(dispatch_get_main_queue(), ^{ [HintOverlay hide]; });
    scheduleNext();
    return;
  }

  NSArray *parts = [best componentsSeparatedByString:@"|"];
  if (parts.count >= 6 && [parts[3] isEqualToString:@"1"]) {
    int engineTurn = [parts[4] intValue];
    if (engineTurn == myTurn) {
      NSString *move = parts[0];
      CGPoint tap = CGPointZero, wf = CGPointZero, wt = CGPointZero;
      BOOL isWall = NO;
      if (moveToPoints(move, g_cfg, &tap, &wf, &wt, &isWall)) {
        if (g_cfg.autoPlay) {
          BOOL ok = isWall ? [TapInjector dragFrom:wf to:wt steps:10] : [TapInjector tapAtPoint:tap];
          [BoardReader log:@"[auto] %@ -> %@", move, ok ? @"OK" : @"THAT BAI"];
        } else {
          int fromCell = parts.count >= 7 ? [parts[6] intValue] : -1;
          CGPoint from = fromCell >= 0 ? cellToPoint(fromCell, g_cfg) : CGPointZero;
          CGPoint pt = isWall ? wt : tap;
          dispatch_async(dispatch_get_main_queue(), ^{
            [HintOverlay showHintMove:move from:from to:pt isWall:isWall];
          });
          [BoardReader log:@"[hint] %@ (lượt %@, sync=%@, csv=%ld, from=%d)", move,
              engineTurn ? @"Xanh" : @"Đỏ", sync, (long)[csv componentsSeparatedByString:@","].count, fromCell];
        }
      }
    } else {
      dispatch_async(dispatch_get_main_queue(), ^{ [HintOverlay hide]; });
    }
  } else {
    [BoardReader log:@"[poll] best khong ok: %@ (sync=%@)", best, sync];
    dispatch_async(dispatch_get_main_queue(), ^{ [HintOverlay hide]; });
  }

  scheduleNext();
}

static void scheduleNext(void) {
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(g_cfg.pollEvery * NSEC_PER_SEC)),
                 g_botQ, ^{ runLoop(); });
}

__attribute__((constructor))
static void BlocadeBotEntry(void) {
  g_cfg = [BlocadeConfig loadOrCreate];
  g_botQ = dispatch_queue_create("blocade.bot", DISPATCH_QUEUE_SERIAL);
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 1 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
    [BlocadeControl setReloadHandler:^{
      // tap nút khi đang bật = reload ngay
      dispatch_async(g_botQ, ^{ runLoop(); });
    }];
    [BlocadeControl showWithConfig:g_cfg];
    [HintOverlay configureBoard:g_cfg.rects.board]; // vẽ toạ độ a-i / 1-9 quanh bàn
    [BoardReader log:@"Bot khoi dong (enabled=%d debug=%d)", g_cfg.enabled, g_cfg.debug];
    runLoop();
  });
}
