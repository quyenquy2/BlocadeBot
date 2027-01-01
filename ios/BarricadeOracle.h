// ============================================================================
//  BarricadeOracle.h — Gọi AI cloud Barricade (Expert) qua socket.io /ai
// ============================================================================
#import <Foundation/Foundation.h>

@interface BarricadeOracle : NSObject

// Gửi CSV nước đi (ký hiệu engine "e2,e8,e3h" — AI chấp nhận cả "he7" site) và
// trả nước đi của AI ở ký hiệu ENGINE ("c3h"/"e2v" — tự đổi từ "hc3"/"ve2").
// Chạy async; completion gọi trên queue tuỳ ý (nội bộ). Khi lỗi/timeout -> err.
+ (void)getMove:(NSString *)csv completion:(void (^)(NSString *moveText, NSError *error))completion;

// đổi ký hiệu tường site "hc3"/"ve2" -> engine "c3h"/"e2v" (pawn giữ nguyên)
+ (NSString *)toEngine:(NSString *)move;

@end
