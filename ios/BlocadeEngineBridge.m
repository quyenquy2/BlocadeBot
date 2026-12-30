// ============================================================================
//  BlocadeEngineBridge.m — Chạy engine JS của Blocade bên trong JavaScriptCore
//
//  - Load engine.js (bundle từ src/*.mjs bằng tools/bundle-engine.mjs)
//  - Shim performance.now (JSC không có sẵn)
//  - computeMoveFromFEN: FEN -> nước đi tốt nhất (chuỗi "e2|score|depth")
//
//  Lưu ý: file này build cùng dylib, cần liên kết JavaScriptCore.framework và
//  đưa engine.js vào bundle resource.
// ============================================================================

#import <Foundation/Foundation.h>
#import <JavaScriptCore/JavaScriptCore.h>

@interface BlocadeEngineBridge : NSObject
+ (JSContext *)sharedContext;
+ (NSString *)computeMoveFromFEN:(NSString *)fen
                         timeMs:(NSInteger)timeMs
                          depth:(NSInteger)depth;
+ (NSString *)legalMovesFromFEN:(NSString *)fen; // debug
@end

@implementation BlocadeEngineBridge

+ (JSContext *)sharedContext {
  static JSContext *ctx = nil;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    ctx = [[JSContext alloc] init];
    ctx.exceptionHandler = ^(JSContext *c, JSValue *ex) {
      NSLog(@"[BlocadeBot] JS exception: %@", ex);
    };
    // shim: JSC chưa có performance.now
    [ctx evaluateScript:
      @"if (typeof performance === 'undefined') {"
       "  globalThis.performance = { now: function(){ return Date.now(); } };"
       "}"];
    NSURL *url = [[NSBundle mainBundle] URLForResource:@"engine" withExtension:@"cjs"];
    if (!url) {
      NSLog(@"[BlocadeBot] KHONG TIM THAY engine.cjs trong bundle!");
      return;
    }
    NSError *err = nil;
    NSString *src = [NSString stringWithContentsOfURL:url encoding:NSUTF8StringEncoding error:&err];
    if (err) NSLog(@"[BlocadeBot] loi doc engine.cjs: %@", err);
    [ctx evaluateScript:src withSourceURL:url];
  });
  return ctx;
}

+ (NSString *)jsString:(NSString *)s {
  // escape đơn giản cho chuỗi JS
  NSMutableString *o = [s mutableCopy];
  [o replaceOccurrencesOfString:@"\\" withString:@"\\\\" options:0 range:NSMakeRange(0, o.length)];
  [o replaceOccurrencesOfString:@"'" withString:@"\\'" options:0 range:NSMakeRange(0, o.length)];
  return [NSString stringWithFormat:@"'%@'", o];
}

+ (NSString *)computeMoveFromFEN:(NSString *)fen
                         timeMs:(NSInteger)timeMs
                          depth:(NSInteger)depth {
  JSContext *ctx = [self sharedContext];
  NSString *script =
    [NSString stringWithFormat:
      @"(function(){"
       "  var api = globalThis.__BlocadeBot;"
       "  var p = api.fenToPos(%@);"
       "  var r = api.findBestMove(p, { timeMs: %ld, maxDepth: %ld });"
       "  var ok = api.legalMoves(p).indexOf(r.move) >= 0;"
       "  return api.moveToText(r.move) + '|' + r.score + '|' + r.depth + '|' + (ok ? 1 : 0);"
       "})()",
      [self jsString:fen], (long)timeMs, (long)depth];
  JSValue *v = [ctx evaluateScript:script];
  return [v toString];
}

+ (NSString *)legalMovesFromFEN:(NSString *)fen {
  JSContext *ctx = [self sharedContext];
  NSString *script =
    [NSString stringWithFormat:
      @"(function(){"
       "  var api = globalThis.__BlocadeBot;"
       "  var p = api.fenToPos(%@);"
       "  return api.legalMoves(p).map(api.moveToText).join(' ');"
       "})()",
      [self jsString:fen]];
  return [[ctx evaluateScript:script] toString];
}

@end
