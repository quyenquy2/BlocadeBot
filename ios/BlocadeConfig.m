// ============================================================================
//  BlocadeConfig.m
// ============================================================================

#import "BlocadeConfig.h"

@implementation BlocadeConfig

+ (instancetype)loadOrCreate {
  BlocadeConfig *c = [[BlocadeConfig alloc] init];
  c.enabled = YES;
  c.autoPlay = NO;        // mặc định chỉ gợi ý
  c.debug = NO;
  c.myColor = 1;          // mặc định bot cầm Xanh dương (người chơi trong vs máy)
  c.timeMs = 4000;        // mạnh nhất mặc định
  c.depth = 16;
  c.pollEvery = 0.6;
  // Toạ độ mặc định (chuẩn hoá 0..1) — đo từ screenshot thật (iPhone 16 Plus,
  // theme sáng): bàn vuông x[36-1246] y[616-1826] trong ảnh 1290x2796.
  // BoardReader tự dò lưới 9×9 trước; rect này chỉ là dự phòng.
  c.rects.board = CGRectMake(0.033, 0.222, 0.938, 0.433);
  c.rects.tray = CGRectMake(0.10, 0.91, 0.80, 0.05);
  c.rects.turnRed = CGRectMake(0.0, 0.0, 0.0, 0.0);   // lượt được dò bằng vòng xanh lá
  c.rects.turnBlue = CGRectMake(0.0, 0.0, 0.0, 0.0);

  // Nạp file cấu hình nếu có (Documents/BlocadeBot/config.plist)
  NSArray *paths = NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES);
  NSString *dir = [paths.firstObject stringByAppendingPathComponent:@"BlocadeBot"];
  [[NSFileManager defaultManager] createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
  NSString *plist = [dir stringByAppendingPathComponent:@"config.plist"];
  NSDictionary *d = [NSDictionary dictionaryWithContentsOfFile:plist];
  if (d) {
    if (d[@"enabled"]) c.enabled = [d[@"enabled"] boolValue];
    if (d[@"autoPlay"]) c.autoPlay = [d[@"autoPlay"] boolValue];
    if (d[@"debug"]) c.debug = [d[@"debug"] boolValue];
    if (d[@"myColor"]) c.myColor = [d[@"myColor"] intValue];
    if (d[@"timeMs"]) c.timeMs = [d[@"timeMs"] doubleValue];
    if (d[@"depth"]) c.depth = [d[@"depth"] intValue];
    if (d[@"pollEvery"]) c.pollEvery = [d[@"pollEvery"] doubleValue];
    if (d[@"board"]) { c.rects.board = CGRectFromString(d[@"board"]); }
    if (d[@"tray"]) { c.rects.tray = CGRectFromString(d[@"tray"]); }
    if (d[@"turnRed"]) { c.rects.turnRed = CGRectFromString(d[@"turnRed"]); }
    if (d[@"turnBlue"]) { c.rects.turnBlue = CGRectFromString(d[@"turnBlue"]); }
  }
  return c;
}

- (void)save {
  NSArray *paths = NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES);
  NSString *dir = [paths.firstObject stringByAppendingPathComponent:@"BlocadeBot"];
  NSString *plist = [dir stringByAppendingPathComponent:@"config.plist"];
  NSDictionary *d = @{
    @"enabled": @(self.enabled),
    @"autoPlay": @(self.autoPlay),
    @"debug": @(self.debug),
    @"myColor": @(self.myColor),
    @"timeMs": @(self.timeMs),
    @"depth": @(self.depth),
    @"pollEvery": @(self.pollEvery),
    @"board": NSStringFromCGRect(self.rects.board),
    @"tray": NSStringFromCGRect(self.rects.tray),
    @"turnRed": NSStringFromCGRect(self.rects.turnRed),
    @"turnBlue": NSStringFromCGRect(self.rects.turnBlue),
  };
  [d writeToFile:plist atomically:YES];
}

@end
