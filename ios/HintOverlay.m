// ============================================================================
//  HintOverlay.m — Overlay: toạ độ bàn cờ (a-i, 1-9) + marker ô cần đánh
//
//  - Vẽ nhãn file a..i dọc đáy bàn và hàng 1..9 dọc trái bàn (vì app không
//    đánh số). Khi người chơi là Xanh dương thì app xoay bàn 180° -> đánh số
//    và vị trí marker cũng lật theo (setFlip).
//  - Gợi ý: chỉ chấm sáng ô cần đi (quân) hoặc thanh tại rãnh cần đặt (tường)
//           + nhãn nước đi phía trên.
//  - Ô chữ phía dưới: "💡 e2" / "💡 e6h"
// ============================================================================

#import "HintOverlay.h"
#import <QuartzCore/QuartzCore.h>

@implementation HintOverlay

static UIWindow *g_win;
static UILabel *g_label;
static UIView *g_marker;
static UILabel *g_tag;
static CGRect g_board = {{0.033, 0.222}, {0.938, 0.433}};   // CGRectMake() không phải hằng số compile-time
static NSMutableArray<UILabel *> *g_labels;
static BOOL g_flip = NO;

static void attachToScene(UIWindow *win) {
  for (UIScene *s in UIApplication.sharedApplication.connectedScenes) {
    if (s.activationState == UISceneActivationStateUnattached) continue;
    if ([s isKindOfClass:UIWindowScene.class]) { win.windowScene = (UIWindowScene *)s; return; }
  }
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.5 * NSEC_PER_SEC)),
                 dispatch_get_main_queue(), ^{ if (g_win) attachToScene(g_win); });
}

static CGRect boardPx(void) {
  CGRect sc = UIScreen.mainScreen.bounds;
  return CGRectMake(g_board.origin.x * sc.size.width,
                    g_board.origin.y * sc.size.height,
                    g_board.size.width * sc.size.width,
                    g_board.size.height * sc.size.height);
}

+ (void)ensure {
  if (g_win) return;
  CGRect sc = UIScreen.mainScreen.bounds;
  g_win = [[UIWindow alloc] initWithFrame:sc];
  g_win.windowLevel = UIWindowLevelStatusBar + 100;
  g_win.backgroundColor = UIColor.clearColor;
  g_win.userInteractionEnabled = NO;
  g_win.rootViewController = [[UIViewController alloc] init];
  attachToScene(g_win);
  g_win.hidden = NO;
  g_labels = [NSMutableArray array];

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

  g_marker = [[UIView alloc] initWithFrame:CGRectMake(0, 0, 40, 40)];
  g_marker.backgroundColor = [UIColor colorWithRed:0.2 green:1 blue:0.3 alpha:0.15]; // mờ nhẹ, không chói
  g_marker.layer.cornerRadius = 20;
  g_marker.layer.borderWidth = 3;
  g_marker.layer.borderColor = [UIColor colorWithRed:0.25 green:1 blue:0.45 alpha:0.55].CGColor;
  [g_win addSubview:g_marker];

  g_tag = [[UILabel alloc] initWithFrame:CGRectMake(0, 0, 110, 26)];
  g_tag.backgroundColor = [[UIColor blackColor] colorWithAlphaComponent:0.7];
  g_tag.textColor = [UIColor colorWithRed:0.6 green:1 blue:0.6 alpha:1];
  g_tag.font = [UIFont boldSystemFontOfSize:16];
  g_tag.textAlignment = NSTextAlignmentCenter;
  g_tag.layer.cornerRadius = 8;
  g_tag.layer.masksToBounds = YES;
  g_tag.layer.borderWidth = 1;
  g_tag.layer.borderColor = UIColor.greenColor.CGColor;
  [g_win addSubview:g_tag];

  [self layoutLabels];
}

// toạ độ file (dưới bàn) và hàng (trái bàn) — lật theo g_flip
+ (void)layoutLabels {
  if (!g_win) return;
  for (UILabel *l in g_labels) [l removeFromSuperview];
  [g_labels removeAllObjects];
  CGRect b = boardPx();
  CGFloat cw = b.size.width / 9.0, ch = b.size.height / 9.0;
  for (int cs = 0; cs < 9; cs++) {
    UILabel *l = [[UILabel alloc] initWithFrame:CGRectMake(0, 0, 22, 16)];
    int c = g_flip ? 8 - cs : cs;   // Xanh dương: bàn lật -> chữ chạy ngược
    l.text = [NSString stringWithFormat:@"%c", 'a' + c];
    l.font = [UIFont boldSystemFontOfSize:13];
    l.textColor = [UIColor whiteColor];
    l.textAlignment = NSTextAlignmentCenter;
    l.backgroundColor = [[UIColor blackColor] colorWithAlphaComponent:0.45];
    l.layer.cornerRadius = 4;
    l.layer.masksToBounds = YES;
    l.center = CGPointMake(b.origin.x + cw * (cs + 0.5), CGRectGetMaxY(b) + 11);
    [g_win addSubview:l];
    [g_labels addObject:l];
  }
  for (int rs = 0; rs < 9; rs++) {
    UILabel *l = [[UILabel alloc] initWithFrame:CGRectMake(0, 0, 22, 16)];
    int rank = g_flip ? rs + 1 : 9 - rs;   // Xanh dương: 1..9 từ trên xuống
    l.text = [NSString stringWithFormat:@"%d", rank];
    l.font = [UIFont boldSystemFontOfSize:13];
    l.textColor = [UIColor whiteColor];
    l.textAlignment = NSTextAlignmentCenter;
    l.backgroundColor = [[UIColor blackColor] colorWithAlphaComponent:0.45];
    l.layer.cornerRadius = 4;
    l.layer.masksToBounds = YES;
    l.center = CGPointMake(b.origin.x - 11, b.origin.y + ch * (rs + 0.5));
    [g_win addSubview:l];
    [g_labels addObject:l];
  }
}

+ (void)configureBoard:(CGRect)normalizedBoard {
  g_board = normalizedBoard;
  [self ensure];
  [self layoutLabels];
}

+ (void)setFlip:(BOOL)flip {
  g_flip = flip;
  if (g_win) [self layoutLabels];
}

+ (void)showHintMove:(NSString *)move to:(CGPoint)to isWall:(BOOL)isWall {
  [self ensure];
  g_label.text = [NSString stringWithFormat:@"💡 %@", move];
  g_tag.text = move;
  g_tag.hidden = NO;
  g_tag.alpha = 0.9;
  g_tag.center = CGPointMake(to.x, MAX(30, to.y - 30));

  if (isWall) {
    // thanh theo HƯỚNG tường: ngang = rộng 2 ô, dọc = cao 2 ô (đúng footprint)
    CGRect b = boardPx();
    CGFloat cw = b.size.width / 9.0, ch = b.size.height / 9.0;
    if ([move hasSuffix:@"v"]) {
      g_marker.frame = CGRectMake(0, 0, 12, ch * 2);   // tường DỌC
      g_marker.layer.cornerRadius = 6;
    } else {
      g_marker.frame = CGRectMake(0, 0, cw * 2, 12);   // tường NGANG
      g_marker.layer.cornerRadius = 6;
    }
  } else {
    g_marker.frame = CGRectMake(0, 0, 42, 42);
    g_marker.layer.cornerRadius = 21;
  }
  g_marker.hidden = NO;
  g_marker.alpha = 1;   // hiện tĩnh, không nháy
  g_marker.center = to;
}

+ (void)setVisible:(BOOL)visible {
  [self ensure];
  if (!visible) [self hide];
  g_win.hidden = !visible;
}

+ (void)hide {
  g_label.text = @"";
  g_marker.hidden = YES;
  g_tag.hidden = YES;
}

@end
