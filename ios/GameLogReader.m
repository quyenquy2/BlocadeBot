// ============================================================================
//  GameLogReader.m
// ============================================================================

#import "GameLogReader.h"

@implementation GameLogReader

static NSString *documentsPath(void) {
  return NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES).firstObject;
}

// Nút "ván mới": KHÔNG cắt log nữa (cắt giữa ván làm hỏng CSV). Ranh giới ván
// giờ do engine tự nhận (bc_sync: nước bất hợp lệ / có người thắng = đầu ván mới).
// Phương thức giữ lại để tương thích với nút (chỉ là dấu "đã bấm").
+ (void)markNewGame {
}

+ (void)readMovesCSV:(NSString **)csvOut turnOut:(int *)turnOut localOut:(int *)localOut remainingOut:(double *)remainingOut {
  *csvOut = nil;
  *turnOut = -1;
  *localOut = -1;
  *remainingOut = -1;

  NSString *path = [documentsPath() stringByAppendingPathComponent:@"barricade-debug-current.log"];
  NSString *text = [NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:nil];
  if (!text || text.length == 0) return;

  NSArray *lines = [text componentsSeparatedByString:@"\n"];
  NSMutableArray *states = [NSMutableArray array];   // {lineIdx, v, last, cp}
  NSInteger lastV1Line = -1;                          // dòng của state v=1 gần cuối
  NSInteger lastV0Line = -1;                          // dòng v=0 gần cuối (mốc kết thúc ván trước)

  for (NSInteger li = 0; li < lines.count; li++) {
    NSString *l = lines[li];
    NSRange rV = [l rangeOfString:@"state v="];
    if (rV.location != NSNotFound) {
      NSRange rLast = [l rangeOfString:@" last="];
      NSRange rCp = [l rangeOfString:@" cp="];
      if (rLast.location != NSNotFound && rCp.location != NSNotFound &&
          rLast.location > rV.location + rV.length && rCp.location >= rLast.location + rLast.length) {
        // LƯU Ý: dùng ">=" chứ không phải ">": khi "last=" RỖNG (state v=1 đầu ván
        // mới, state v=0 mốc reset) thì rCp nằm ĐÚNG tại rLast+6; dùng ">" sẽ loại
        // bỏ các dòng này -> start/scan màu bám nhầm vào ván cũ (lỗi kẹt màu).
        NSString *v = [l substringWithRange:NSMakeRange(rV.location + rV.length,
                                                       rLast.location - (rV.location + rV.length))];
        NSString *mv = [l substringWithRange:NSMakeRange(rLast.location + rLast.length,
                                                        rCp.location - (rLast.location + rLast.length))];
        NSString *cp = [l substringFromIndex:rCp.location + rCp.length];
        int vN = v.intValue, cpN = cp.intValue;
        if (vN == 0) { lastV0Line = li; continue; }   // reset ván trước
        if (vN > 0 && cpN >= 1 && cpN <= 2) {
          [states addObject:@[ @(li), @(vN), mv ?: @"", @(cpN) ]];
          if (vN == 1) lastV1Line = li;
        }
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

  // màu local: dòng "sent move" ĐẦU TIÊN TRONG ván hiện tại. Bắt đầu đúng từ
  // dòng state v=1 của ván này (đã được parse — xem fix điều kiện >= ở trên):
  // KHÔNG dùng lastV0Line vì đó là mốc của ván cũ, quét từ đó sẽ lấy nhầm nước
  // đi của ván trước làm màu. Nếu nước đi đầu ghi trước dòng v=1 (hiếm) thì
  // local=-1 và A-inference sẽ suy từ lượt bấm.
  NSInteger gameStartLine = [states[start][0] integerValue];
  NSInteger scanStart = gameStartLine;
  // CHỈ quét trong ván hiện tại: dừng ở state v=1 của ván KẾ (nếu có). Không
  // giới hạn thì "sent move" của ván SAU (CSV tích lũy nhiều ván) lọt vào làm
  // sai màu ván đang chơi.
  NSInteger scanEnd = lines.count;
  for (NSInteger i = start + 1; i < states.count; i++) {
    if ([states[i][1] intValue] == 1) { scanEnd = [states[i][0] integerValue]; break; }
  }
  *localOut = -1;
  for (NSInteger li = scanStart; li < scanEnd; li++) {
    NSString *l = lines[li];
    NSRange rs = [l rangeOfString:@"sent move "];
    if (rs.location != NSNotFound) {
      NSArray *parts = [[l substringFromIndex:rs.location + rs.length] componentsSeparatedByString:@","];
      if (parts.count >= 1) {
        int row = [parts[0] intValue];
        if (row >= 0) *localOut = row <= 4 ? 1 : 0; // hàng thấp (phía trên) = Xanh dương
      }
      break;
    }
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

  // đồng hồ còn lại của NGƯỜI CHƠI CỤC BỘ: dòng "[sync] time A B" cuối cùng
  // (A = Đỏ, B = Xanh). Dùng để chia ngân sách suy nghĩ cho khỏi hết giờ.
  if (*localOut >= 0) {
    for (NSInteger li = lines.count - 1; li >= 0; li--) {
      NSString *l = lines[li];
      NSRange rT = [l rangeOfString:@"[sync] time "];
      if (rT.location == NSNotFound) continue;
      NSArray *parts = [[l substringFromIndex:rT.location + rT.length] componentsSeparatedByString:@" "];
      if (parts.count >= 2) {
        double red = [parts[0] doubleValue], blue = [parts[1] doubleValue];
        if (red > 0 && blue > 0) {
          *remainingOut = (*localOut == 0) ? red : blue;
          break;
        }
      }
    }
  }
}

@end
