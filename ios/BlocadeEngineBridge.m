// ============================================================================
//  BlocadeEngineBridge.m — Cầu nối ObjC <-> engine C (engine_c.c)
//
//  Trước đây chạy engine JS qua JavaScriptCore; giờ dùng bản C thuần chạy
//  NATIVE (nhanh hơn ~3x, cùng luật — perft khớp 100%, cùng nước đi).
// ============================================================================

#import "BlocadeEngineBridge.h"
#import "engine_c.h"

@implementation BlocadeEngineBridge

+ (NSString *)computeMoveFromFEN:(NSString *)fen
                         timeMs:(NSInteger)timeMs
                          depth:(NSInteger)depth {
  BlocadePos pos;
  if (!bc_fen_to_pos(fen.UTF8String, &pos)) return @"ERR|FEN";
  int score = 0, dp = 0;
  int move = bc_find_best_move(&pos, (int)timeMs, (int)depth, &score, &dp);
  char mtext[8];
  bc_move_to_text(move, mtext);
  int lms[512];
  int nl = bc_legal_moves(&pos, lms);
  int ok = 0;
  for (int i = 0; i < nl; i++) if (lms[i] == move) { ok = 1; break; }
  return [NSString stringWithFormat:@"%s|%d|%d|%d", mtext, score, dp, ok];
}

+ (NSString *)computeMoveFromLogCSV:(NSString *)csv
                            timeMs:(NSInteger)timeMs
                             depth:(NSInteger)depth {
  bc_sync_reset();
  const char *r = bc_sync(csv.UTF8String);
  if (r[0] == 'E' || r[0] == 'I') return [NSString stringWithUTF8String:r];
  const char *best = bc_best((int)timeMs, (int)depth);
  return [NSString stringWithUTF8String:best];
}

+ (NSString *)syncFromCSV:(NSString *)csv {
  return [NSString stringWithUTF8String:bc_sync(csv.UTF8String)];
}

+ (NSString *)bestMoveWithTimeMs:(NSInteger)timeMs depth:(NSInteger)depth {
  return [NSString stringWithUTF8String:bc_best((int)timeMs, (int)depth)];
}

+ (NSString *)legalMovesFromFEN:(NSString *)fen {
  BlocadePos pos;
  if (!bc_fen_to_pos(fen.UTF8String, &pos)) return @"ERR|FEN";
  int lms[512];
  int n = bc_legal_moves(&pos, lms);
  NSMutableArray *arr = [NSMutableArray arrayWithCapacity:n];
  for (int i = 0; i < n; i++) {
    char mt[8];
    bc_move_to_text(lms[i], mt);
    [arr addObject:[NSString stringWithUTF8String:mt]];
  }
  return [arr componentsJoinedByString:@" "];
}

+ (void)resetState {
  bc_sync_reset();
}

+ (NSString *)bookMove {
  int m = bc_sync_book_move();
  if (m <= 0) return nil;
  char mt[8];
  bc_move_to_text(m, mt);
  return [NSString stringWithUTF8String:mt];
}

+ (BOOL)isLegalMove:(NSString *)move {
  if (!move) return NO;
  return bc_sync_move_is_legal(move.UTF8String) == 1;
}

+ (int)bookCount {
  return bc_book_count();
}

+ (void)setThreads:(int)n {
  bc_set_threads(n);
}

+ (void)setupState {
  NSArray *paths = NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES);
  NSString *dir = [paths.firstObject stringByAppendingPathComponent:@"BlocadeBot"];
  [[NSFileManager defaultManager] createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
  NSString *path = [dir stringByAppendingPathComponent:@"state.dat"];
  bc_sync_set_path(path.UTF8String);
  bc_sync_load();   // khôi phục state nếu log bị mất phần đầu (app restart)
  // KHÔNG nạp book khai cuộc nữa (oracle Barricade làm đầu não — bỏ book theo yêu cầu)
}

@end
