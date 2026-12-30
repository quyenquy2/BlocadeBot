// ============================================================================
//  BlocadeEngineBridge.h
// ============================================================================

#import <Foundation/Foundation.h>
#import <JavaScriptCore/JavaScriptCore.h>

@interface BlocadeEngineBridge : NSObject
+ (JSContext *)sharedContext;
+ (NSString *)computeMoveFromFEN:(NSString *)fen timeMs:(NSInteger)timeMs depth:(NSInteger)depth;
// csv nước đi chuẩn engine ("e2,e8,e6h,f5v") -> dựng bàn + tìm nước hay nhất
// trả về "moveText|score|depth|ok|turn" (turn = bên được đi: 0 Đỏ / 1 Xanh)
+ (NSString *)computeMoveFromLogCSV:(NSString *)csv timeMs:(NSInteger)timeMs depth:(NSInteger)depth;
+ (NSString *)legalMovesFromFEN:(NSString *)fen;
@end
