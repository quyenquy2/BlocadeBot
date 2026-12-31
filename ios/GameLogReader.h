// ============================================================================
//  GameLogReader.h — Đọc log nội bộ của app Barricade để lấy trạng thái ván
//
//  App ghi `Documents/barricade-debug-current.log` (chỉ khi chơi ONLINE):
//    [sync] state v=2 last=e2 cp=2
//    [sync] state v=13 last=vf5 cp=1
//  Từ đó ta ghép lịch sử nước đi (chính xác 100%), biết lượt ai, và màu
//  của người chơi cục bộ (qua dòng "sent move ...").
// ============================================================================

#import <Foundation/Foundation.h>

@interface GameLogReader : NSObject
// csvOut: nước đi chuẩn engine, vd "e2,e8,e6h,f5v"
// turnOut: 0 = Đỏ tới lượt, 1 = Xanh dương tới lượt, -1 = chưa rõ
// localOut: màu người chơi cục bộ (0 = Đỏ, 1 = Xanh dương), -1 = chưa rõ
// remainingOut: giây CÒN LẠI của người chơi cục bộ (từ "[sync] time A B",
//               A = đồng hồ Đỏ, B = đồng hồ Xanh), -1 = chưa rõ
+ (void)readMovesCSV:(NSString *_Nullable *_Nonnull)csvOut
             turnOut:(int *_Nonnull)turnOut
           localOut:(int *_Nonnull)localOut
        remainingOut:(double *_Nonnull)remainingOut;
// Bấm nút "ván mới": ranh giới ván do ENGINE tự nhận (bc_sync: nước bất hợp
// lệ / có người thắng = đầu ván mới) — nút chỉ giữ vai trò reset engine.
+ (void)markNewGame;
@end
