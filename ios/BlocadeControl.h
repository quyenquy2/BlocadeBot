// ============================================================================
//  BlocadeControl.h — Nút nổi điều khiển bot
//
//  - TAP      : RELOAD ngay (đọc lại log + tính lại) khi bot đang BẬT;
//               bật bot nếu đang TẮT
//  - NHẤN GIỮ : bật/tắt bot
//  - KÉO     : đổi vị trí nút (khỏi che bàn cờ)
//  - Loading : nút hiện spinner khi bot đang suy nghĩ
//  - Stuck   : nút hiện "↻" (cam) khi lâu không thấy game → bấm để reload
// ============================================================================

#import <UIKit/UIKit.h>

@class BlocadeConfig;

@interface BlocadeControl : NSObject
+ (void)showWithConfig:(BlocadeConfig *)cfg;
+ (void)setReloadHandler:(void (^)(void))handler;
+ (void)setThinking:(BOOL)on;
+ (void)setStuck:(BOOL)stuck;
+ (void)refresh;
@end
