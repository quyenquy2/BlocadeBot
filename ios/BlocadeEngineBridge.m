// ============================================================================
//  BlocadeEngineBridge.m — Chạy engine JS của Blocade bên trong JavaScriptCore
//
//  - Load engine.cjs (bundle từ src/*.mjs bằng tools/bundle-engine.mjs)
//  - Shim performance.now (JSC không có sẵn)
//  - computeMoveFromFEN: FEN -> nước đi tốt nhất (chuỗi "e2|score|depth|ok")
//
//  engine.cjs được nhúng thẳng vào dylib (section __TEXT,__engine) nên không
//  cần đưa resource vào app bundle — ESign chỉ cần inject 1 file .dylib.
// ============================================================================

#import <Foundation/Foundation.h>
#import <JavaScriptCore/JavaScriptCore.h>
#import <mach-o/getsect.h>

// engine.cjs nhúng vào section __TEXT,__engine khi link (-sectcreate)
extern const unsigned char _engine_start[] __asm("section$start$__TEXT$__engine");
extern const unsigned char _engine_end[]   __asm("section$end$__TEXT$__engine");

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
    // engine nhúng sẵn trong dylib (section __TEXT,__engine)
    NSUInteger len = (NSUInteger)(_engine_end - _engine_start);
    if (len == 0) {
      NSLog(@"[BlocadeBot] engine section rong!");
      return;
    }
    NSString *src = [[NSString alloc] initWithBytes:_engine_start length:len encoding:NSUTF8StringEncoding];
    NSURL *url = [NSURL URLWithString:@"engine.cjs"];
    [ctx evaluateScript:src withSourceURL:url];
    // trạng thái tăng dần: chịu được log bị truncate giữa ván
    [ctx evaluateScript:
      @"(function(){"
       "  if (globalThis.__bc) return;"
       "  globalThis.__bc = { csv: '', pos: null };"
       "  function applyAll(api, pos, moves) {"
       "    for (var i = 0; i < moves.length; i++) {"
       "      var mv = api.parseMove(moves[i]);"
       "      if (mv < 0) return 'ERR|' + moves[i];"
       "      if (api.legalMoves(pos).indexOf(mv) < 0) return 'ILLEGAL|' + moves[i] + '|' + api.posToFen(pos);"
       "      api.makeMove(pos, mv);"
       "    }"
       "    return 'OK';"
       "  }"
       "  globalThis.__bcSync = function(csv) {"
       "    var api = globalThis.__BlocadeBot, st = globalThis.__bc;"
       "    var newM = csv ? csv.split(',') : [];"
       "    if (newM.length === 1 && newM[0] === '') newM = [];"
       "    var base = st.csv ? st.csv.split(',') : [];"
       "    if (newM.length === 0) { return base.length > 0 ? 'TRUNC' : 'OK'; }"
       "    if (newM.length < base.length && newM.every(function(m,i){ return m === base[i]; })) {"
       "      return 'TRUNC'; /* log rotate -> giu state, cho duoi kip */"
       "    }"
       "    var common = 0;"
       "    while (common < newM.length && common < base.length && newM[common] === base[common]) common++;"
       "    if (common === base.length) {"
       "      if (!st.pos) st.pos = api.newGame();"
       "      var fen0 = api.posToFen(st.pos);"
       "      var tail = newM.slice(base.length);"
       "      var r = applyAll(api, st.pos, tail);"
       "      if (r !== 'OK') { st.pos = api.fenToPos(fen0); return r; }"
       "      st.csv = csv;"
       "      return 'OK';"
       "    }"
       "    if (newM.length <= 2) {"
       "      var tmp = api.newGame();"
       "      var r2 = applyAll(api, tmp, newM);"
       "      if (r2 !== 'OK') return r2;"
       "      st.pos = tmp; st.csv = csv;"
       "      return 'RESET';"
       "    }"
       "    return 'MISMATCH';"
       "  };"
       "  globalThis.__bcBest = function(timeMs, maxDepth) {"
       "    var api = globalThis.__BlocadeBot, st = globalThis.__bc;"
       "    if (!st.pos) return 'NOPOS';"
       "    var r = api.findBestMove(st.pos, { timeMs: timeMs, maxDepth: maxDepth });"
       "    var ok = api.legalMoves(st.pos).indexOf(r.move) >= 0;"
       "    var fromCell = -1;"
       "    if (ok && r.move < 128) fromCell = st.pos.turn === 0 ? st.pos.p0 : st.pos.p1;"
       "    return api.moveToText(r.move) + '|' + r.score + '|' + r.depth + '|' + (ok ? 1 : 0) + '|' + st.pos.turn + '|' + api.posToFen(st.pos) + '|' + fromCell;"
       "  };"
       "})();"];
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

+ (NSString *)computeMoveFromLogCSV:(NSString *)csv
                            timeMs:(NSInteger)timeMs
                             depth:(NSInteger)depth {
  JSContext *ctx = [self sharedContext];
  NSString *script =
    [NSString stringWithFormat:
      @"(function(){"
       "  var api = globalThis.__BlocadeBot;"
       "  var p = api.newGame();"
       "  var list = %@.split(',').filter(function(s){return s;});"
       "  for (var i=0;i<list.length;i++){"
       "    var mv = api.parseMove(list[i]);"
       "    if (mv < 0) return 'ERR|' + list[i];"
       "    if (api.legalMoves(p).indexOf(mv) < 0) return 'ILLEGAL|' + list[i] + '|' + api.posToFen(p);"
       "    api.makeMove(p, mv);"
       "  }"
       "  var r = api.findBestMove(p, { timeMs: %ld, maxDepth: %ld });"
       "  var ok = api.legalMoves(p).indexOf(r.move) >= 0;"
       "  return api.moveToText(r.move) + '|' + r.score + '|' + r.depth + '|' + (ok ? 1 : 0) + '|' + p.turn;"
       "})()",
      [self jsString:csv], (long)timeMs, (long)depth];
  return [[ctx evaluateScript:script] toString];
}

+ (NSString *)syncFromCSV:(NSString *)csv {
  JSContext *ctx = [self sharedContext];
  JSValue *v = [ctx evaluateScript:[NSString stringWithFormat:@"globalThis.__bcSync(%@)", [self jsString:csv]]];
  return [v toString];
}

+ (NSString *)bestMoveWithTimeMs:(NSInteger)timeMs depth:(NSInteger)depth {
  JSContext *ctx = [self sharedContext];
  JSValue *v = [ctx evaluateScript:[NSString stringWithFormat:
    @"globalThis.__bcBest(%ld, %ld)", (long)timeMs, (long)depth]];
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
