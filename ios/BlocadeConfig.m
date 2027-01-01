// ============================================================================
//  BlocadeConfig.m
// ============================================================================

#import "BlocadeConfig.h"
#import <UIKit/UIKit.h>   // CGRectFromString / NSStringFromCGRect

@implementation BlocadeConfig

+ (instancetype)loadOrCreate {
  BlocadeConfig *c = [[BlocadeConfig alloc] init];
  c.enabled = YES;
  c.autoPlay = NO;        // mặc định chỉ gợi ý
  c.oracle = YES;         // mặc định DÙNG AI cloud Barricade (Expert) làm đầu não
                          // (người dùng yêu cầu; fallback search local khi lỗi mạng)
  c.debug = NO;
  c.myColor = 1;          // mặc định bot cầm Xanh dương (người chơi trong vs máy)
  c.manualColor = NO;     // mặc định tự nhận màu từ log
  c.timeMs = 4000;        // mạnh nhất mặc định
  c.depth = 16;
  c.threads = 2;          // Lazy SMP: 2 luồng search song song (cân bằng pin/lợi ích)
  c.pollEvery = 0.6;
  // Toạ độ mặc định (chuẩn hoá 0..1) — đo từ screenshot thật (iPhone 16 Plus,
  // theme sáng): bàn vuông x[36-1246] y[616-1826] trong ảnh 1290x2796.
  // BoardReader tự dò lưới 9×9 trước; rect này chỉ là dự phòng.
  // struct trả về từ property không phải lvalue trong C -> phải gán qua biến tạm
  BlocadeRects rects;
  rects.board = CGRectMake(0.033, 0.222, 0.938, 0.433);
  rects.tray = CGRectMake(0.10, 0.91, 0.80, 0.05);
  rects.turnRed = CGRectMake(0.0, 0.0, 0.0, 0.0);   // lượt được dò bằng vòng xanh lá
  rects.turnBlue = CGRectMake(0.0, 0.0, 0.0, 0.0);
  c.rects = rects;

  // Nạp file cấu hình nếu có (Documents/BlocadeBot/config.plist)
  NSArray *paths = NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES);
  NSString *dir = [paths.firstObject stringByAppendingPathComponent:@"BlocadeBot"];
  [[NSFileManager defaultManager] createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
  NSString *plist = [dir stringByAppendingPathComponent:@"config.plist"];
  NSDictionary *d = [NSDictionary dictionaryWithContentsOfFile:plist];
  if (d) {
    if (d[@"enabled"]) c.enabled = [d[@"enabled"] boolValue];
    if (d[@"autoPlay"]) c.autoPlay = [d[@"autoPlay"] boolValue];
    if (d[@"oracle"]) c.oracle = [d[@"oracle"] boolValue];
    if (d[@"debug"]) c.debug = [d[@"debug"] boolValue];
    if (d[@"myColor"]) c.myColor = [d[@"myColor"] intValue];
    if (d[@"timeMs"]) c.timeMs = [d[@"timeMs"] doubleValue];
    if (d[@"depth"]) c.depth = [d[@"depth"] intValue];
    if (d[@"threads"]) c.threads = [d[@"threads"] intValue];
    if (d[@"pollEvery"]) c.pollEvery = [d[@"pollEvery"] doubleValue];
    if (d[@"manualColor"]) c.manualColor = [d[@"manualColor"] boolValue];
    BlocadeRects rr = c.rects;
    if (d[@"board"]) { rr.board = CGRectFromString(d[@"board"]); }
    if (d[@"tray"]) { rr.tray = CGRectFromString(d[@"tray"]); }
    if (d[@"turnRed"]) { rr.turnRed = CGRectFromString(d[@"turnRed"]); }
    if (d[@"turnBlue"]) { rr.turnBlue = CGRectFromString(d[@"turnBlue"]); }
    c.rects = rr;
  }
  // manualColor: LUÔN tắt — khóa tay (⇅) từ bản cũ để lại trong plist gây KẸT
  // MÀU vĩnh viễn: A-inference + updateLocalColor bị vô hiệu -> bot tưởng mình
  // luôn là Xanh -> reject mọi tap ở ván 2+ (lỗi "chua toi luot" triền miên).
  // Giờ màu luôn tự nhận từ lượt bấm (A) và nước đi thật; ⇅ chỉ là chỉnh TẠM.
  c.manualColor = NO;
  // flip mặc định theo màu đã biết (màu Xanh dương -> lật bàn 180°)
  c.flip = (c.myColor == 1);
  return c;
}

- (void)save {
  NSArray *paths = NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES);
  NSString *dir = [paths.firstObject stringByAppendingPathComponent:@"BlocadeBot"];
  NSString *plist = [dir stringByAppendingPathComponent:@"config.plist"];
  NSDictionary *d = @{
    @"enabled": @(self.enabled),
    @"autoPlay": @(self.autoPlay),
    @"oracle": @(self.oracle),
    @"debug": @(self.debug),
    @"myColor": @(self.myColor),
    @"flip": @(self.flip),
    @"manualColor": @(self.manualColor),
    @"timeMs": @(self.timeMs),
    @"depth": @(self.depth),
    @"threads": @(self.threads),
    @"pollEvery": @(self.pollEvery),
    @"board": NSStringFromCGRect(self.rects.board),
    @"tray": NSStringFromCGRect(self.rects.tray),
    @"turnRed": NSStringFromCGRect(self.rects.turnRed),
    @"turnBlue": NSStringFromCGRect(self.rects.turnBlue),
  };
  [d writeToFile:plist atomically:YES];
}

@end
