// ============================================================================
//  BlocadeControl.h — Nút nổi điều khiển bot (bằng chứng dylib đã load)
//  Vòng trạng thái: 🧱 (tắt) -> 💡 (gợi ý) -> 💡+ (gợi ý + chụp debug) -> 🧱
// ============================================================================

#import <UIKit/UIKit.h>

@class BlocadeConfig;

@interface BlocadeControl : NSObject
+ (void)showWithConfig:(BlocadeConfig *)cfg;
+ (void)refresh;
@end
