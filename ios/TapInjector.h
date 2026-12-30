// ============================================================================
//  TapInjector.h — Gửi sự kiện chạm (tap + kéo) trong tiến trình
// ============================================================================

#import <UIKit/UIKit.h>

@interface TapInjector : NSObject
+ (BOOL)tapAtPoint:(CGPoint)pt;                          // tap 1 điểm
+ (BOOL)dragFrom:(CGPoint)from to:(CGPoint)to steps:(int)steps; // kéo (đặt tường)
@end
