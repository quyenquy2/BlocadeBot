// ============================================================================
//  BlocadeControl.m — Nút nổi (top-phải, luôn hiện khi dylib đã load):
//    - "🧱"  xám   : bot TẮT
//    - "💡"  xanh  : bật GỢI Ý (mặc định)
//    - "💡+" xanh dương: GỢI Ý + chụp ảnh debug
//  Tap để vòng qua 3 trạng thái; cấu hình tự lưu vào Documents/BlocadeBot/.
// ============================================================================

#import "BlocadeControl.h"
#import "BlocadeConfig.h"
#import "HintOverlay.h"

@implementation BlocadeControl

static UIWindow *g_win;
static UIButton *g_btn;
static BlocadeConfig *g_cfg;

// iOS 13+: UIWindow tự tạo phải gắn vào UIWindowScene mới hiển thị được
static void attachToScene(UIWindow *win) {
  for (UIScene *s in UIApplication.sharedApplication.connectedScenes) {
    if (s.activationState == UISceneActivationStateUnattached) continue;
    if ([s isKindOfClass:UIWindowScene.class]) {
      win.windowScene = (UIWindowScene *)s;
      return;
    }
  }
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.5 * NSEC_PER_SEC)),
                 dispatch_get_main_queue(), ^{
    if (g_win) attachToScene(g_win);
  });
}

+ (void)showWithConfig:(BlocadeConfig *)cfg {
  g_cfg = cfg;
  CGRect sc = UIScreen.mainScreen.bounds;
  g_win = [[UIWindow alloc] initWithFrame:CGRectMake(sc.size.width - 66, sc.size.height * 0.28, 56, 46)];
  g_win.windowLevel = UIWindowLevelStatusBar + 200;
  g_win.backgroundColor = UIColor.clearColor;
  g_win.userInteractionEnabled = YES;
  g_win.rootViewController = [[UIViewController alloc] init];
  attachToScene(g_win);
  g_win.hidden = NO;

  g_btn = [UIButton buttonWithType:UIButtonTypeSystem];
  g_btn.frame = g_win.bounds;
  g_btn.titleLabel.font = [UIFont boldSystemFontOfSize:15];
  g_btn.layer.cornerRadius = 12;
  g_btn.layer.borderWidth = 1.5;
  g_btn.layer.borderColor = [UIColor colorWithWhite:1 alpha:0.9].CGColor;
  g_btn.layer.shadowColor = UIColor.blackColor.CGColor;
  g_btn.layer.shadowOpacity = 0.35;
  g_btn.layer.shadowRadius = 3;
  g_btn.layer.shadowOffset = CGSizeMake(0, 1);
  [g_btn addTarget:self action:@selector(tapped) forControlEvents:UIControlEventTouchUpInside];
  [g_win addSubview:g_btn];
  [self refresh];
}

+ (void)refresh {
  if (!g_btn || !g_cfg) return;
  if (g_cfg.enabled && g_cfg.debug) {
    g_btn.backgroundColor = [UIColor colorWithRed:0.10 green:0.45 blue:1 alpha:0.88];
    [g_btn setTitle:@"💡+" forState:UIControlStateNormal];
  } else if (g_cfg.enabled) {
    g_btn.backgroundColor = [UIColor colorWithRed:0.15 green:0.62 blue:0.25 alpha:0.88];
    [g_btn setTitle:@"💡" forState:UIControlStateNormal];
  } else {
    g_btn.backgroundColor = [UIColor colorWithWhite:0.25 alpha:0.80];
    [g_btn setTitle:@"🧱" forState:UIControlStateNormal];
  }
  g_btn.titleLabel.textColor = UIColor.whiteColor;
}

+ (void)tapped {
  if (!g_cfg) return;
  if (g_cfg.enabled && g_cfg.debug) {      // 💡+ -> 🧱 : tắt
    g_cfg.enabled = NO;
    g_cfg.debug = NO;
    [HintOverlay hide];
  } else if (g_cfg.enabled) {              // 💡 -> 💡+ : bật + debug (vẫn CHẠY bot)
    g_cfg.debug = YES;
  } else {                                 // 🧱 -> 💡 : bật gợi ý
    g_cfg.enabled = YES;
    g_cfg.debug = NO;
  }
  [g_cfg save];
  [self refresh];
}

@end
