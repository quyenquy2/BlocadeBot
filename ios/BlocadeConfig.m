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
  c.myColor = 0;          // mặc định bot cầm Đỏ
  c.timeMs = 800;
  c.depth = 8;
  c.pollEvery = 0.6;
  // Toạ độ mặc định (chuẩn hoá 0..1) — iPhone 16 Plus, cần calibrate lại bằng
  // screenshot thật. Bàn cờ giả định vuông giữa màn hình, khay tường dưới bàn.
  c.rects.board = CGRectMake(0.06, 0.18, 0.88, 0.88);
  c.rects.tray = CGRectMake(0.10, 0.62, 0.80, 0.12);
  c.rects.turnRed = CGRectMake(0.05, 0.10, 0.10, 0.05);
  c.rects.turnBlue = CGRectMake(0.85, 0.10, 0.10, 0.05);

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
