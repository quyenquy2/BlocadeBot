// ============================================================================
//  TapInjector.m — Mô phỏng chạm bằng UITouch/UIEvent (KVC, private API)
//
//  Lưu ý: kỹ thuật này phụ thuộc bản iOS và cần kiểm thử trên máy thật;
//  nếu một bước thất bại, bot sẽ bỏ qua và thử lại ở poll tiếp theo.
// ============================================================================

#import "TapInjector.h"
#import <QuartzCore/QuartzCore.h>

@implementation TapInjector

static UIWindow *mainWindow(void) {
  return UIApplication.sharedApplication.keyWindow ?: UIApplication.sharedApplication.windows.firstObject;
}

static UIEvent *makeEvent(UITouch *touch, NSTimeInterval ts) {
  UIEvent *event = [[UIEvent alloc] init];
  [event setValue:@(UIEventTypeTouches) forKey:@"_type"];
  [event setValue:@(UIEventSubtypeNone) forKey:@"_subtype"];
  [event setValue:[[NSSet alloc] initWithObjects:touch, nil] forKey:@"_touches"];
  [event setValue:@(ts) forKey:@"_timestamp"];
  return event;
}

static UITouch *makeTouch(CGPoint pt, UITouchPhase phase, UIWindow *window, NSTimeInterval ts) {
  UITouch *touch = [[UITouch alloc] init];
  [touch setValue:window forKey:@"_window"];
  [touch setValue:[NSValue valueWithCGPoint:pt] forKey:@"_locationInWindow"];
  [touch setValue:@((int)phase) forKey:@"_phase"];
  [touch setValue:@(1) forKey:@"_tapCount"];
  [touch setValue:@(1) forKey:@"_isTap"];
  [touch setValue:@(ts) forKey:@"_timestamp"];
  [touch setValue:@(0) forKey:@"_edge"];
  return touch;
}

static void sendEvent(UIEvent *event) {
  [[UIApplication sharedApplication] sendEvent:event];
}

+ (BOOL)tapAtPoint:(CGPoint)pt {
  UIWindow *win = mainWindow();
  if (!win) return NO;
  NSTimeInterval ts = CACurrentMediaTime();

  UITouch *b = makeTouch(pt, UITouchPhaseBegan, win, ts);
  sendEvent(makeEvent(b, ts));

  UITouch *e = makeTouch(pt, UITouchPhaseEnded, win, ts + 0.05);
  sendEvent(makeEvent(e, ts + 0.05));
  return YES;
}

+ (BOOL)dragFrom:(CGPoint)from to:(CGPoint)to steps:(int)steps {
  UIWindow *win = mainWindow();
  if (!win) return NO;
  NSTimeInterval ts = CACurrentMediaTime();

  UITouch *t = makeTouch(from, UITouchPhaseBegan, win, ts);
  sendEvent(makeEvent(t, ts));

  if (steps < 2) steps = 8;
  for (int i = 1; i <= steps; i++) {
    double k = (double)i / steps;
    CGPoint p = CGPointMake(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k);
    UITouch *m = makeTouch(p, UITouchPhaseMoved, win, ts + i * 0.012);
    sendEvent(makeEvent(m, ts + i * 0.012));
  }

  UITouch *e = makeTouch(to, UITouchPhaseEnded, win, ts + steps * 0.012 + 0.02);
  sendEvent(makeEvent(e, ts + steps * 0.012 + 0.02));
  return YES;
}

@end
