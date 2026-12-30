// ============================================================================
//  BoardReader.h — Đọc bàn cờ Barricade từ ảnh màn hình (vision)
// ============================================================================

#import <UIKit/UIKit.h>
#import "BlocadeConfig.h"

@interface BoardReader : NSObject
+ (UIImage *)snapshot;                                    // chụp cửa sổ chính
+ (NSString *)fenFromImage:(UIImage *)img
                   config:(BlocadeConfig *)cfg
                  turnOut:(int *)turnOut                  // 0=Đỏ, 1=Xanh, -1=chưa rõ
                  myWalls:(int *)myWalls;                 // tường còn của bên dưới
+ (BOOL)saveDebugImage:(UIImage *)img name:(NSString *)name;
+ (void)log:(NSString *)fmt, ...;
@end
