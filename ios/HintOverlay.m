// ============================================================================
//  HintOverlay.m — Overlay mảnh (không chặn thao tác) hiện:
//    - ô chữ "💡 Gợi ý: e2" ở dưới màn hình
//    - vòng tròn (đi quân) / thanh gỗ (đặt tường) tại điểm cần chạm
// ============================================================================

#import "HintOverlay.h"

@implementation HintOverlay

static UIWindow *g_win;
static UILabel *g_label;
static UIView *g_marker;
static NSTimer *g_pulse;

// iOS 13+: UIWindow tự tạo phải gắn vào UIWindowScene mới hiển thị được
static void attachToScene(UIWindow *win) {
  for (UIScene *s in UIApplication.sharedApplication.connectedScenes) {
    if (s.activationState == UISceneActivationStateUnattached) continue;
    if ([s isKindOfClass:UIWindowScene.class]) {
      win.windowScene = (UIWindowScene *)s;
      return;
    }
  }
  // chưa có scene (khởi động sớm): thử lại sau 0.5s
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.5 * NSEC_PER_SEC)),
                 dispatch_get_main_queue(), ^{
    if (g_win) attachToScene(g_win);
  });
}

+ (void)ensure {
  if (g_win) return;
  CGRect sc = UIScreen.mainScreen.bounds;
  g_win = [[UIWindow alloc] initWithFrame:sc];
  g_win.windowLevel = UIWindowLevelStatusBar + 100;
  g_win.backgroundColor = UIColor.clearColor;
  g_win.userInteractionEnabled = NO;          // không chặn chạm của người chơi
  g_win.rootViewController = [[UIViewController alloc] init];
  attachToScene(g_win);

  g_label = [[UILabel alloc] initWithFrame:CGRectMake(0, 0, 340, 46)];
  g_label.center = CGPointMake(sc.size.width / 2, sc.size.height * 0.90);
  g_label.backgroundColor = [[UIColor blackColor] colorWithAlphaComponent:0.62];
  g_label.textColor = UIColor.whiteColor;
  g_label.font = [UIFont boldSystemFontOfSize:20];
  g_label.textAlignment = NSTextAlignmentCenter;
  g_label.layer.cornerRadius = 13;
  g_label.layer.masksToBounds = YES;
  g_label.layer.borderWidth = 1;
  g_label.layer.borderColor = [UIColor colorWithRed:0.35 green:1 blue:0.4 alpha:0.9].CGColor;
  [g_win addSubview:g_label];

  g_marker = [[UIView alloc] initWithFrame:CGRectMake(0, 0, 36, 36)];
  g_marker.backgroundColor = [UIColor colorWithRed:0.2 green:1 blue:0.3 alpha:0.30];
  g_marker.layer.cornerRadius = 18;
  g_marker.layer.borderWidth = 3;
  g_marker.layer.borderColor = [UIColor greenColor].CGColor;
  [g_win addSubview:g_marker];

  g_win.hidden = NO;
}

+ (void)updateMoveText:(NSString *)text atPoint:(CGPoint)pt isWall:(BOOL)isWall {
  [self ensure];
  g_label.text = [NSString stringWithFormat:@"💡 Gợi ý: %@", text];
  if (isWall) {
    g_marker.frame = CGRectMake(0, 0, 96, 15);
    g_marker.layer.cornerRadius = 7.5;
  } else {
    g_marker.frame = CGRectMake(0, 0, 38, 38);
    g_marker.layer.cornerRadius = 19;
  }
  g_marker.center = pt;
  g_marker.alpha = 1;
  [g_pulse invalidate];
  g_pulse = [NSTimer scheduledTimerWithTimeInterval:0.65 repeats:YES block:^(NSTimer *t) {
    g_marker.alpha = g_marker.alpha > 0.6 ? 0.25 : 1.0;
  }];
}

+ (void)hide {
  [g_pulse invalidate];
  g_pulse = nil;
  g_label.text = @"";
  g_marker.alpha = 0;
}

@end
