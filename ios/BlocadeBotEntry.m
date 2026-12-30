// ============================================================================
//  BlocadeBotEntry.m — Điểm vào dylib + vòng điều khiển bot
//
//  Constructor chạy khi app load; controller đọc bàn -> tính nước -> đi nước,
//  lặp theo pollEvery giây. Chỉ hành động khi phát hiện đúng lượt của bot.
// ============================================================================

#import <UIKit/UIKit.h>
#import "BlocadeConfig.h"
#import "BlocadeEngineBridge.h"
#import "BoardReader.h"
#import "TapInjector.h"
#import "HintOverlay.h"
#import "BlocadeControl.h"

static BlocadeConfig *g_cfg;

// ---------------------------------------------------------------------------
// Thay walls-left bên 0 trong FEN ("p0 p1 w0 w1 turn | walls")
// ---------------------------------------------------------------------------
static NSString *fenWithWalls(NSString *fen, int w0) {
  NSArray *parts = [fen componentsSeparatedByString:@"|"];
  NSArray *left = [parts[0] componentsSeparatedByString:@" "];
  if (left.count >= 5) {
    NSString *head = [NSString stringWithFormat:@"%@ %@ %d %@ %@",
                      left[0], left[1], w0, left[3], left[4]];
    return parts.count > 1 ? [head stringByAppendingFormat:@" | %@", parts[1]] : head;
  }
  return fen;
}

// ---------------------------------------------------------------------------
// Chuyển nước đi ("e2" / "d8h" / "e5v") -> điểm tap hoặc cặp điểm kéo tường
// ---------------------------------------------------------------------------
static BOOL moveToPoints(NSString *move, BlocadeConfig *cfg,
                         CGPoint *tap, CGPoint *wallFrom, CGPoint *wallTo, BOOL *isWall) {
  CGRect b = cfg.rects.board;
  *isWall = NO;
  if (move.length == 2) { // đi quân: e2
    int c = [move characterAtIndex:0] - 'a';
    int rank = [move characterAtIndex:1] - '0';
    if (c < 0 || c > 8 || rank < 1 || rank > 9) return NO;
    int r = 9 - rank;
    tap->x = b.origin.x + b.size.width  * (c + 0.5) / 9.0;
    tap->y = b.origin.y + b.size.height * (r + 0.5) / 9.0;
    return YES;
  }
  if (move.length == 3) { // tường: d8h / e5v
    int c = [move characterAtIndex:0] - 'a';
    int rank = [move characterAtIndex:1] - '0';
    unichar o = [move characterAtIndex:2];
    if (c < 0 || c > 7 || rank < 2 || rank > 8) return NO;
    int anchorRow = 9 - rank; // hàng engine của ô anchor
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
// Vòng điều khiển
// ---------------------------------------------------------------------------
static void scheduleNext(void) {
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(g_cfg.pollEvery * NSEC_PER_SEC)),
                 dispatch_get_main_queue(), ^{ runLoop(); });
}

static void runLoop(void) {
  if (!g_cfg.enabled) {
    [HintOverlay hide];
    scheduleNext(); // vẫn lặp để khi bật lại qua nút thì hoạt động ngay
    return;
  }

  UIImage *img = [BoardReader snapshot];
  if (!img) {
    [BoardReader log:@"Khong chup duoc man hinh"];
  } else {
    if (g_cfg.debug) [BoardReader saveDebugImage:img name:@"last_board.png"];

    int turn = -1, myWalls = 10;
    NSString *fen = [BoardReader fenFromImage:img config:g_cfg turnOut:&turn myWalls:&myWalls];
    if (fen && turn == g_cfg.myColor) {
      NSString *fenAdj = (g_cfg.myColor == 0 && myWalls >= 0 && myWalls <= 10)
                       ? fenWithWalls(fen, myWalls) : fen;
      NSString *res = [BlocadeEngineBridge computeMoveFromFEN:fenAdj timeMs:g_cfg.timeMs depth:g_cfg.depth];
      // res = "moveText|score|depth|ok"
      NSArray *parts = [res componentsSeparatedByString:@"|"];
      if (parts.count >= 4 && [parts[3] isEqualToString:@"1"]) {
        NSString *move = parts[0];
        CGPoint tap = CGPointZero, wf = CGPointZero, wt = CGPointZero;
        BOOL isWall = NO;
        if (moveToPoints(move, g_cfg, &tap, &wf, &wt, &isWall)) {
          if (g_cfg.autoPlay) {
            BOOL ok = isWall ? [TapInjector dragFrom:wf to:wt steps:10] : [TapInjector tapAtPoint:tap];
            [BoardReader log:@"[auto] Di %@ (%@) -> %@", move, isWall ? @"tường" : @"quân", ok ? @"OK" : @"THAT BAI"];
          } else {
            [HintOverlay updateMoveText:move atPoint:(isWall ? wt : tap) isWall:isWall];
            [BoardReader log:@"[hint] Goi y: %@ (lượt=%d)", move, turn];
          }
        }
      }
    } else if (!fen) {
      [BoardReader log:@"Chua nhan dien duoc ban co"];
    } else {
      [HintOverlay hide]; // không phải lượt bot -> ẩn gợi ý
    }
  }

  scheduleNext();
}

__attribute__((constructor))
static void BlocadeBotEntry(void) {
  g_cfg = [BlocadeConfig loadOrCreate];
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 1 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
    [BlocadeControl showWithConfig:g_cfg]; // nút nổi = bằng chứng dylib đã load + điều khiển
    [BoardReader log:@"Bot khoi dong (enabled=%d debug=%d myColor=%d)",
        g_cfg.enabled, g_cfg.debug, g_cfg.myColor];
    runLoop();
  });
}
