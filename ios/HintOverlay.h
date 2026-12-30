// ============================================================================
//  HintOverlay.h — Hiển thị nước gợi ý dưới dạng overlay trong app
// ============================================================================

#import <UIKit/UIKit.h>

@interface HintOverlay : NSObject
+ (void)updateMoveText:(NSString *)text atPoint:(CGPoint)pt isWall:(BOOL)isWall;
+ (void)hide;
@end
