// ============================================================================
//  HintOverlay.h — Lớp phủ hiển thị gợi ý nước đi (không chặn thao tác)
// ============================================================================

#import <UIKit/UIKit.h>

@interface HintOverlay : NSObject
// khung bàn cờ (chuẩn hoá 0..1) — để vẽ toạ độ a-i / 1-9 quanh bàn
+ (void)configureBoard:(CGRect)normalizedBoard;
// lật 180° đánh số khi người chơi là Xanh dương (app xoay bàn)
+ (void)setFlip:(BOOL)flip;
// hiện marker tại ô/rãnh cần đánh + nhãn nước đi (không cần mũi tên)
+ (void)showHintMove:(NSString *)move
                  to:(CGPoint)toPx      // điểm đích (px)
              isWall:(BOOL)isWall;
+ (void)setVisible:(BOOL)visible;       // bật/tắt cả overlay (số + gợi ý)
+ (void)hide;
@end
