// ============================================================================
//  BlocadeControl.h — Nút nổi điều khiển bot (đơn giản)
//
//  - NỀN XANH : bot đang BẬT        NỀN ĐEN : bot đang TẮT
//  - Icon ↻   : rảnh — TAP = reload ngay (hoặc bật bot nếu đang tắt)
//  - Spinner  : bot đang suy nghĩ
//  - NHẤN GIỮ: bật/tắt bot          KÉO : đổi vị trí nút
// ============================================================================

#import <UIKit/UIKit.h>

@class BlocadeConfig;

@interface BlocadeControl : NSObject
+ (void)showWithConfig:(BlocadeConfig *)cfg;
+ (void)setReloadHandler:(void (^)(void))handler;
+ (void)setThinking:(BOOL)on;
+ (void)refresh;
@end
