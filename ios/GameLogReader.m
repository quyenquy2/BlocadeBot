// ============================================================================
//  GameLogReader.m
// ============================================================================

#import "GameLogReader.h"

@implementation GameLogReader

static NSString *documentsPath(void) {
  return NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES).firstObject;
}

+ (void)readMovesCSV:(NSString **)csvOut turnOut:(int *)turnOut localOut:(int *)localOut {
  *csvOut = nil;
  *turnOut = -1;
  *localOut = -1;

  NSString *path = [documentsPath() stringByAppendingPathComponent:@"barricade-debug-current.log"];
  NSString *text = [NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:nil];
  if (!text || text.length == 0) return;

  NSArray *lines = [text componentsSeparatedByString:@"\n"];
  NSMutableArray *states = [NSMutableArray array];   // {lineIdx, v, last, cp}
  NSInteger lastV1Line = -1;                          // dòng của state v=1 gần cuối
  NSInteger firstSentLine = -1;                       // dòng "sent move" đầu tiên
  int firstSentRow = -1;

  for (NSInteger li = 0; li < lines.count; li++) {
    NSString *l = lines[li];
    NSRange rV = [l rangeOfString:@"state v="];
    if (rV.location != NSNotFound) {
      NSRange rLast = [l rangeOfString:@" last="];
      NSRange rCp = [l rangeOfString:@" cp="];
      if (rLast.location != NSNotFound && rCp.location != NSNotFound &&
          rLast.location > rV.location + rV.length && rCp.location > rLast.location + rLast.length) {
        NSString *v = [l substringWithRange:NSMakeRange(rV.location + rV.length,
                                                       rLast.location - (rV.location + rV.length))];
        NSString *mv = [l substringWithRange:NSMakeRange(rLast.location + rLast.length,
                                                        rCp.location - (rLast.location + rLast.length))];
        NSString *cp = [l substringFromIndex:rCp.location + rCp.length];
        int vN = v.intValue, cpN = cp.intValue;
        if (vN > 0 && cpN >= 1 && cpN <= 2) {
          [states addObject:@[ @(li), @(vN), mv ?: @"", @(cpN) ]];
          if (vN == 1) lastV1Line = li;
        }
      }
    } else if (firstSentLine < 0) {
      NSRange rs = [l rangeOfString:@"sent move "];
      if (rs.location != NSNotFound) {
        firstSentLine = li;
        NSArray *parts = [[l substringFromIndex:rs.location + rs.length] componentsSeparatedByString:@","];
        if (parts.count >= 1) firstSentRow = [parts[0] intValue];
      }
    }
  }

  if (states.count == 0) return;

  // ván hiện tại: state v=1 gần cuối (theo dòng)
  int start = 0;
  for (NSInteger i = states.count - 1; i >= 0; i--) {
    if ([states[i][1] intValue] == 1) { start = (int)i; break; }
  }

  // lượt: cp của state cuối cùng
  *turnOut = [states.lastObject[3] intValue] - 1; // 1->0(Đỏ), 2->1(Xanh)

  // màu local: "sent move" đầu tiên TRONG ván hiện tại
  NSInteger gameStartLine = [states[start][0] integerValue];
  if (firstSentLine >= gameStartLine && firstSentRow >= 0) {
    *localOut = firstSentRow <= 4 ? 1 : 0; // hàng thấp (phía trên) = Xanh dương
  }

  // nước đi: đổi tường hX->Xh, vX->Xv — CHỈ khi là tường (3 ký tự: h/v + ô).
  // Lưu ý: nước quân tới cột h (h1..h9, 2 ký tự) KHÔNG được đổi — đây là bug
  // khiến state bot quay lui và gợi ý kẹt mãi một nước (ERR|1h).
  NSMutableArray *moves = [NSMutableArray array];
  NSString *prev = @"";
  for (NSInteger i = start; i < states.count; i++) {
    NSString *mv = states[i][2];
    if (mv.length == 0) continue;
    NSString *out = mv;
    unichar c0 = [mv characterAtIndex:0];
    if (mv.length >= 3 && (c0 == 'h' || c0 == 'v')) {
      out = [NSString stringWithFormat:@"%@%c", [mv substringFromIndex:1], c0];
    }
    if ([out isEqualToString:prev]) continue;
    prev = out;
    [moves addObject:out];
  }
  *csvOut = [moves componentsJoinedByString:@","];
}

@end
