// ============================================================================
//  BlocadeControl.h — 3 nút nổi điều khiển bot
//
//  NÚT TRÊN (↻) — reload:
//  - NỀN XANH : bot đang BẬT        NỀN ĐEN : bot đang TẮT
//  - Icon ↻   : rảnh — TAP = reload ngay (hoặc bật bot nếu đang tắt)
//  - Spinner  : bot đang suy nghĩ
//  - NHẤN GIỮ : bật/tắt bot
//  NÚT GIỮA (⇅) — lật bàn:
//  - NHẤN GIỮ = lật bàn 180° (số + gợi ý xoay theo), nền XANH DƯƠNG sáng khi
//    đang lật, XÁM khi bình thường (chỉ nhấn giữ để tránh bấm nhầm)
//  NÚT DƯỚI (🆕) — ván mới:
//  - NHẤN GIỮ = báo bot "đã hết ván, chuẩn bị ván mới" (reset engine; ranh giới
//    ván giờ do engine tự nhận) — chỉ nhấn giữ để tránh bấm nhầm
//  KÉO nút = đổi vị trí (di cả 3 nút)
// ============================================================================

#import <UIKit/UIKit.h>

@class BlocadeConfig;

@interface BlocadeControl : NSObject
+ (void)showWithConfig:(BlocadeConfig *)cfg;
+ (void)setReloadHandler:(void (^)(void))handler;
+ (void)setNewGameHandler:(void (^)(void))handler;
+ (void)setThinking:(BOOL)on;
+ (void)refresh;
@end
