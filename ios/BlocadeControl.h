// ============================================================================
//  BlocadeControl.h — 2 nút nổi điều khiển bot (đơn giản)
//
//  NÚT TRÊN (↻) — reload:
//  - NỀN XANH : bot đang BẬT        NỀN ĐEN : bot đang TẮT
//  - Icon ↻   : rảnh — TAP = reload ngay (hoặc bật bot nếu đang tắt)
//  - Spinner  : bot đang suy nghĩ
//  - NHẤN GIỮ : bật/tắt bot
//  NÚT DƯỚI (⇅) — lật bàn:
//  - NHẤN GIỮ = lật bàn 180° (số + gợi ý xoay theo), nền XANH DƯƠNG sáng khi
//    đang lật, XÁM khi bình thường (chỉ nhấn giữ để tránh bấm nhầm)
//  KÉO nút = đổi vị trí (di cả 2 nút)
// ============================================================================

#import <UIKit/UIKit.h>

@class BlocadeConfig;

@interface BlocadeControl : NSObject
+ (void)showWithConfig:(BlocadeConfig *)cfg;
+ (void)setReloadHandler:(void (^)(void))handler;
+ (void)setThinking:(BOOL)on;
+ (void)refresh;
@end
