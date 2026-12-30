// ============================================================================
//  HintOverlay.m — Overlay: toạ độ bàn cờ (a-i, 1-9) + mũi tên + marker đích
//
//  - Vẽ nhãn file a..i dọc đáy bàn và hàng 1..9 dọc trái bàn (vì app không đánh số)
//  - Gợi ý: mũi tên xanh từ quân tới ô cần đi (đi quân)
//           thanh gỗ + nhãn tại rãnh cần đặt (đặt tường)
//  - Ô chữ phía dưới: "💡 e2" / "💡 e6h"
// ============================================================================

#import "HintOverlay.h"
#import <QuartzCore/QuartzCore.h>

@implementation HintOverlay

static UIWindow *g_win;
static UILabel *g_label;
static UIView *g_marker;
static UILabel *g_tag;
static CAShapeLayer *g_arrow;
static NSTimer *g_pulse;
static CGRect g_board = {{0.033, 0.222}, {0.938, 0.433}};   // CGRectMake() không phải hằng số compile-time
static NSMutableArray<UILabel *> *g_labels;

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
  g_marker.backgroundColor = [UIColor colorWithRed:0.2 green:1 blue:0.3 alpha:0.30];
  g_marker.layer.cornerRadius = 20;
  g_marker.layer.borderWidth = 3.5;
  g_marker.layer.borderColor = UIColor.greenColor.CGColor;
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

  g_arrow = [CAShapeLayer layer];
  g_arrow.strokeColor = UIColor.greenColor.CGColor;
  g_arrow.fillColor = UIColor.greenColor.CGColor;
  g_arrow.lineWidth = 4;
  g_arrow.lineCap = kCALineCapRound;
  g_arrow.lineJoin = kCALineJoinRound;
  g_arrow.frame = sc;
  [g_win.layer addSublayer:g_arrow];

  [self layoutLabels];
}

// toạ độ file a..i (dưới bàn) và hàng 1..9 (trái bàn)
+ (void)layoutLabels {
  if (!g_win) return;
  for (UILabel *l in g_labels) [l removeFromSuperview];
  [g_labels removeAllObjects];
  CGRect b = boardPx();
  CGFloat cw = b.size.width / 9.0, ch = b.size.height / 9.0;
  for (int c = 0; c < 9; c++) {
    UILabel *l = [[UILabel alloc] initWithFrame:CGRectMake(0, 0, 22, 16)];
    l.text = [NSString stringWithFormat:@"%c", 'a' + c];
    l.font = [UIFont boldSystemFontOfSize:13];
    l.textColor = [UIColor whiteColor];
    l.textAlignment = NSTextAlignmentCenter;
    l.backgroundColor = [[UIColor blackColor] colorWithAlphaComponent:0.45];
    l.layer.cornerRadius = 4;
    l.layer.masksToBounds = YES;
    l.center = CGPointMake(b.origin.x + cw * (c + 0.5), CGRectGetMaxY(b) + 11);
    [g_win addSubview:l];
    [g_labels addObject:l];
  }
  for (int r = 0; r < 9; r++) {
    UILabel *l = [[UILabel alloc] initWithFrame:CGRectMake(0, 0, 22, 16)];
    l.text = [NSString stringWithFormat:@"%d", 9 - r];
    l.font = [UIFont boldSystemFontOfSize:13];
    l.textColor = [UIColor whiteColor];
    l.textAlignment = NSTextAlignmentCenter;
    l.backgroundColor = [[UIColor blackColor] colorWithAlphaComponent:0.45];
    l.layer.cornerRadius = 4;
    l.layer.masksToBounds = YES;
    l.center = CGPointMake(b.origin.x - 11, b.origin.y + ch * (r + 0.5));
    [g_win addSubview:l];
    [g_labels addObject:l];
  }
}

+ (void)configureBoard:(CGRect)normalizedBoard {
  g_board = normalizedBoard;
  [self ensure];
  [self layoutLabels];
}

+ (void)drawArrowFrom:(CGPoint)a to:(CGPoint)b {
  UIBezierPath *p = [UIBezierPath bezierPath];
  [p moveToPoint:a];
  [p addLineToPoint:b];
  double ang = atan2(b.y - a.y, b.x - a.x);
  CGFloat L = 14;
  [p addLineToPoint:CGPointMake(b.x - L * cos(ang - 0.42), b.y - L * sin(ang - 0.42))];
  [p moveToPoint:b];
  [p addLineToPoint:CGPointMake(b.x - L * cos(ang + 0.42), b.y - L * sin(ang + 0.42))];
  g_arrow.path = p.CGPath;
  g_arrow.hidden = NO;
}

+ (void)showHintMove:(NSString *)move from:(CGPoint)from to:(CGPoint)to isWall:(BOOL)isWall {
  [self ensure];
  g_label.text = [NSString stringWithFormat:@"💡 %@", move];
  g_tag.text = move;
  g_tag.center = CGPointMake(to.x, MAX(30, to.y - 30));

  if (isWall) {
    g_marker.frame = CGRectMake(0, 0, 96, 15);
    g_marker.layer.cornerRadius = 7.5;
    g_marker.hidden = NO;
    g_arrow.hidden = YES;
  } else {
    g_marker.frame = CGRectMake(0, 0, 42, 42);
    g_marker.layer.cornerRadius = 21;
    g_marker.hidden = NO;
    if (from.x > 0 && from.y > 0) [self drawArrowFrom:from to:to];
    else g_arrow.hidden = YES;
  }
  g_marker.center = to;
  g_marker.alpha = 1;
  [g_pulse invalidate];
  g_pulse = [NSTimer scheduledTimerWithTimeInterval:0.6 repeats:YES block:^(NSTimer *t) {
    g_marker.alpha = g_marker.alpha > 0.6 ? 0.25 : 1.0;
    g_tag.alpha = g_tag.alpha > 0.7 ? 0.5 : 1.0;
  }];
}

+ (void)setVisible:(BOOL)visible {
  [self ensure];
  if (!visible) [self hide];
  g_win.hidden = !visible;
}

+ (void)hide {
  [g_pulse invalidate];
  g_pulse = nil;
  g_label.text = @"";
  g_marker.hidden = YES;
  g_tag.hidden = YES;
  g_arrow.hidden = YES;
}

@end
