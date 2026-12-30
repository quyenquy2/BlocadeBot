// ============================================================================
//  HintOverlay.h — Lớp phủ hiển thị gợi ý nước đi (không chặn thao tác)
// ============================================================================

#import <UIKit/UIKit.h>

@interface HintOverlay : NSObject
// khung bàn cờ (chuẩn hoá 0..1) — để vẽ toạ độ a-i / 1-9 quanh bàn
+ (void)configureBoard:(CGRect)normalizedBoard;
+ (void)showHintMove:(NSString *)move
                from:(CGPoint)fromPx    // điểm xuất phát (px); CGPointZero nếu là tường
                  to:(CGPoint)toPx      // điểm đích (px)
              isWall:(BOOL)isWall;
+ (void)setVisible:(BOOL)visible;       // bật/tắt cả overlay (số + gợi ý)
+ (void)hide;
@end
