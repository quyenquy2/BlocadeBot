// ============================================================================
//  BlocadeControl.h — Nút nổi điều khiển bot (bằng chứng dylib đã load)
// ============================================================================

#import <UIKit/UIKit.h>

@class BlocadeConfig;

@interface BlocadeControl : NSObject
+ (void)showWithConfig:(BlocadeConfig *)cfg;
+ (void)refresh;
@end
