// ============================================================================
//  BlocadeControl.m — Nút nổi: reload / bật-tắt (nhấn giữ) / kéo thả / loading
// ============================================================================

#import "BlocadeControl.h"
#import "BlocadeConfig.h"
#import "HintOverlay.h"

@implementation BlocadeControl

static UIWindow *g_win;
static UIButton *g_btn;      // nút trên: reload
static UIButton *g_flipBtn;  // nút dưới: lật bàn
static UIActivityIndicatorView *g_spin;
static BlocadeConfig *g_cfg;
static void (^g_reload)(void);
static CGPoint g_panStart;
static CGRect g_frame0;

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

+ (void)setReloadHandler:(void (^)(void))handler { g_reload = [handler copy]; }

+ (void)showWithConfig:(BlocadeConfig *)cfg {
  g_cfg = cfg;
  CGRect sc = UIScreen.mainScreen.bounds;
  // 1 cửa sổ nổi chứa 2 nút (trên = reload, dưới = lật bàn) — kéo là di cả 2
  g_win = [[UIWindow alloc] initWithFrame:CGRectMake(sc.size.width - 70, sc.size.height * 0.26, 58, 92)];
  g_win.windowLevel = UIWindowLevelStatusBar + 200;
  g_win.backgroundColor = UIColor.clearColor;
  g_win.userInteractionEnabled = YES;
  g_win.rootViewController = [[UIViewController alloc] init];
  attachToScene(g_win);
  g_win.hidden = NO;

  // ---- NÚT RELOAD (trên) — tap 1 lần NGAY, không double-tap (tránh bấm nhầm) ----
  g_btn = [UIButton buttonWithType:UIButtonTypeSystem];
  g_btn.frame = CGRectMake(0, 0, 58, 46);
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

  // ---- NÚT LẬT BÀN (dưới) — riêng hẳn, tap 1 hoặc 2 lần đều lật ----
  g_flipBtn = [UIButton buttonWithType:UIButtonTypeSystem];
  g_flipBtn.frame = CGRectMake(0, 46, 58, 46);
  g_flipBtn.titleLabel.font = [UIFont boldSystemFontOfSize:15];
  g_flipBtn.layer.cornerRadius = 12;
  g_flipBtn.layer.borderWidth = 1.5;
  g_flipBtn.layer.borderColor = [UIColor colorWithWhite:1 alpha:0.9].CGColor;
  g_flipBtn.layer.shadowColor = UIColor.blackColor.CGColor;
  g_flipBtn.layer.shadowOpacity = 0.35;
  g_flipBtn.layer.shadowRadius = 3;
  g_flipBtn.layer.shadowOffset = CGSizeMake(0, 1);
  UITapGestureRecognizer *dt = [[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(flipTapped)];
  dt.numberOfTapsRequired = 2;
  UITapGestureRecognizer *st = [[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(flipTapped)];
  st.numberOfTapsRequired = 1;
  [st requireGestureRecognizerToFail:dt];   // giữ double-tap: 2 lần = 1 lần lật
  [g_flipBtn addGestureRecognizer:dt];
  [g_flipBtn addGestureRecognizer:st];
  [g_win addSubview:g_flipBtn];

  UILongPressGestureRecognizer *lp = [[UILongPressGestureRecognizer alloc] initWithTarget:self action:@selector(longPressed:)];
  lp.minimumPressDuration = 0.6;
  [g_btn addGestureRecognizer:lp];

  // kéo cửa sổ (di cả 2 nút) — gắn pan cho cả 2 nút
  UIPanGestureRecognizer *pan1 = [[UIPanGestureRecognizer alloc] initWithTarget:self action:@selector(panned:)];
  pan1.maximumNumberOfTouches = 1;
  [g_btn addGestureRecognizer:pan1];
  UIPanGestureRecognizer *pan2 = [[UIPanGestureRecognizer alloc] initWithTarget:self action:@selector(panned:)];
  pan2.maximumNumberOfTouches = 1;
  [g_flipBtn addGestureRecognizer:pan2];

  g_spin = [[UIActivityIndicatorView alloc] initWithActivityIndicatorStyle:UIActivityIndicatorViewStyleWhite];
  g_spin.center = CGPointMake(29, 23);
  g_spin.hidden = YES;
  [g_win addSubview:g_spin];

  [self refresh];
}

+ (void)refresh {
  if (!g_btn || !g_cfg) return;
  BOOL thinking = g_spin && !g_spin.hidden;
  if (g_cfg.enabled) {
    g_btn.backgroundColor = [UIColor colorWithRed:0.15 green:0.62 blue:0.25 alpha:0.88]; // XANH = bật
  } else {
    g_btn.backgroundColor = [UIColor colorWithWhite:0.22 alpha:0.85];                     // ĐEN = tắt
  }
  if (thinking) {
    [g_btn setTitle:@"" forState:UIControlStateNormal];
    g_btn.titleLabel.alpha = 0;
  } else {
    [g_btn setTitle:@"↻" forState:UIControlStateNormal]; // reload
    g_btn.titleLabel.alpha = 1;
  }
  g_btn.titleLabel.textColor = UIColor.whiteColor;

  // nút lật bàn: xanh dương sáng khi đang lật, xám khi bình thường
  if (g_flipBtn) {
    if (g_cfg.flip) {
      g_flipBtn.backgroundColor = [UIColor colorWithRed:0.15 green:0.45 blue:0.85 alpha:0.88];
    } else {
      g_flipBtn.backgroundColor = [UIColor colorWithWhite:0.32 alpha:0.85];
    }
    [g_flipBtn setTitle:@"⇅" forState:UIControlStateNormal];
    g_flipBtn.titleLabel.textColor = UIColor.whiteColor;
  }
}

+ (void)setThinking:(BOOL)on {
  if (!g_spin) return;
  if (on) { g_spin.hidden = NO; [g_spin startAnimating]; }
  else { g_spin.hidden = YES; [g_spin stopAnimating]; }
  [self refresh];
}

+ (void)tapped {
  if (!g_cfg) return;
  if (!g_cfg.enabled) {
    g_cfg.enabled = YES;
    [g_cfg save];
    [HintOverlay setVisible:YES]; // bật -> hiện lại số + khung gợi ý
    [self refresh];
  }
  if (g_reload) g_reload();   // RELOAD ngay (suy nghĩ + gợi ý)
}

// BẤM NÚT LẬT BÀN (nút ⇅ riêng): lật bàn thủ công — ưu tiên hoàn toàn
// (số + gợi ý + ĐÚNG LƯỢT theo màu đã chọn) cho tới khi sang ván mới.
+ (void)flipTapped {
  if (!g_cfg) return;
  g_cfg.flip = !g_cfg.flip;
  g_cfg.myColor = g_cfg.flip ? 1 : 0;
  g_cfg.manualColor = YES;   // tay chọn — không để tự động ghi đè
  [g_cfg save];
  [HintOverlay setFlip:g_cfg.flip];
  [self refresh];
  if (g_reload) g_reload();   // tính lại gợi ý theo hướng mới
}

+ (void)longPressed:(UILongPressGestureRecognizer *)g {
  if (g.state != UIGestureRecognizerStateBegan) return;
  if (!g_cfg) return;
  g_cfg.enabled = !g_cfg.enabled;
  [g_cfg save];
  if (g_cfg.enabled) [HintOverlay setVisible:YES]; // bật -> hiện số + khung gợi ý
  else [HintOverlay setVisible:NO];                // tắt -> ẩn hết
  [self refresh];
}

+ (void)panned:(UIPanGestureRecognizer *)g {
  UIView *ref = g_win.superview ?: g_win;
  if (g.state == UIGestureRecognizerStateBegan) {
    g_panStart = [g locationInView:ref];
    g_frame0 = g_win.frame;
  } else if (g.state == UIGestureRecognizerStateChanged) {
    CGPoint p = [g locationInView:ref];
    CGRect sc = UIScreen.mainScreen.bounds;
    CGPoint c = CGPointMake(g_frame0.origin.x + p.x - g_panStart.x,
                            g_frame0.origin.y + p.y - g_panStart.y);
    c.x = MAX(0, MIN(c.x, sc.size.width - g_win.frame.size.width));
    c.y = MAX(0, MIN(c.y, sc.size.height - g_win.frame.size.height));
    CGRect f = g_win.frame;
    f.origin = c;
    g_win.frame = f;
  }
}

@end
