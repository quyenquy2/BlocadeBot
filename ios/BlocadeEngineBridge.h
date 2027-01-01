// ============================================================================
//  BlocadeEngineBridge.h
// ============================================================================

#import <Foundation/Foundation.h>

@interface BlocadeEngineBridge : NSObject
+ (NSString *)computeMoveFromFEN:(NSString *)fen timeMs:(NSInteger)timeMs depth:(NSInteger)depth;
// csv nước đi chuẩn engine ("e2,e8,e6h,f5v") -> dựng bàn + tìm nước hay nhất
// trả về "moveText|score|depth|ok|turn" (turn = bên được đi: 0 Đỏ / 1 Xanh)
+ (NSString *)computeMoveFromLogCSV:(NSString *)csv timeMs:(NSInteger)timeMs depth:(NSInteger)depth;
// Trạng thái tăng dần (chịu log truncate):
+ (NSString *)syncFromCSV:(NSString *)csv;   // OK / RESET / TRUNC / MISMATCH / ERR|mv / ILLEGAL|mv|fen
+ (NSString *)bestMoveWithTimeMs:(NSInteger)timeMs depth:(NSInteger)depth; // move|score|depth|ok|turn|fen
+ (NSString *)legalMovesFromFEN:(NSString *)fen;
// Bấm nút "ván mới": xoá trạng thái tăng dần của engine (bc_sync)
+ (void)resetState;
// Book khai cuộc: nước đi từ book cho state hiện tại (nil nếu không có), + số vị trí
+ (NSString *)bookMove;
+ (int)bookCount;
// Kiểm tra nước text có hợp lệ cho state hiện tại không (dùng cho nước AI cloud)
+ (BOOL)isLegalMove:(NSString *)move;
// số luồng search song song (Lazy SMP)
+ (void)setThreads:(int)n;
// đặt đường lưu state + khôi phục sau app restart
+ (void)setupState;
@end
