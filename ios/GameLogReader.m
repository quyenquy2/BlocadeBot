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
  NSMutableArray *states = [NSMutableArray array]; // {v, last, cp}
  int firstSentRow = -1; // hàng của nước "sent move" đầu tiên (để đoán màu local)

  for (NSString *l in lines) {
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
          [states addObject:@[ @(vN), mv ?: @"", @(cpN) ]];
        }
      }
    } else if (firstSentRow < 0) {
      // "sent move 1,4" — toạ độ (row,col) khớp engine (r,c)
      NSRange rs = [l rangeOfString:@"sent move "];
      if (rs.location != NSNotFound) {
        NSString *rest = [l substringFromIndex:rs.location + rs.length];
        NSArray *parts = [rest componentsSeparatedByString:@","];
        if (parts.count >= 1) firstSentRow = [parts[0] intValue];
      }
    }
  }

  if (states.count == 0) return;

  // ván hiện tại: state v=1 gần cuối
  int start = 0;
  for (NSInteger i = states.count - 1; i >= 0; i--) {
    if ([states[i][0] intValue] == 1) { start = (int)i; break; }
  }

  // lượt: cp của state cuối cùng trong ván
  *turnOut = [states.lastObject[2] intValue] - 1; // 1->0(Đỏ), 2->1(Xanh)

  // màu local: nước "sent move" đầu có row thấp (phía trên) = Xanh
  if (firstSentRow >= 0) *localOut = firstSentRow <= 4 ? 1 : 0;

  // nước đi: đổi hX->Xh, vX->Xv; bỏ trùng liên tiếp (v19/v20 cùng last)
  NSMutableArray *moves = [NSMutableArray array];
  NSString *prev = @"";
  for (NSInteger i = start; i < states.count; i++) {
    NSString *mv = states[i][1];
    if (mv.length == 0) continue;
    NSString *out = mv;
    unichar c0 = [mv characterAtIndex:0];
    if (c0 == 'h' || c0 == 'v') {
      out = [NSString stringWithFormat:@"%@%c", [mv substringFromIndex:1], c0];
    }
    if ([out isEqualToString:prev]) continue;
    prev = out;
    [moves addObject:out];
  }
  *csvOut = [moves componentsJoinedByString:@","];
}

@end
