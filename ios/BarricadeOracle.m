// ============================================================================
//  BarricadeOracle.m — Gọi AI cloud Barricade (Expert) trực tiếp từ dylib
//
//  Protocol (bắt từ traffic thật của barricade.gg/computer):
//    WS  -> wss://api.barricade.gg/socket.io/?EIO=4&transport=websocket
//    RX  "0{...}"                    (engine.IO open)
//    TX  "40/ai,{deviceId}"          (socket.io connect namespace /ai)
//    RX  "40/ai,..."                 (connected ack)
//    TX  "42/ai,0[ai:get_move,{moves,difficulty,deviceId}]"
//    RX  "43/ai,0[{ok,move}]"        (nước AI — tường kiểu site: "hc3"/"ve2")
// ============================================================================
#import "BarricadeOracle.h"

// Cấp độ AI cloud Barricade: "expert" (Chuyên gia) là MẠNH NHẤT — các cấp
// easy/medium là heuristic local (yếu), hard/advanced/expert là cloud.
// Bắt buộc expert, nếu không sẽ yếu hơn engine C local.
#define BARICADE_AI_DIFFICULTY @"expert"

@implementation BarricadeOracle

+ (NSString *)toEngine:(NSString *)move {
  if (move.length >= 3) {
    unichar c0 = [move characterAtIndex:0];
    if (c0 == 'h' || c0 == 'v') {
      return [NSString stringWithFormat:@"%@%c", [move substringFromIndex:1], c0];
    }
  }
  return move;
}

+ (void)getMove:(NSString *)csv completion:(void (^)(NSString *, NSError *))completion {
  if (!completion) return;
  NSString *deviceId = [[NSUUID UUID] UUIDString];
  NSURL *url = [NSURL URLWithString:@"wss://api.barricade.gg/socket.io/?EIO=4&transport=websocket"];
  NSURLSession *session = [NSURLSession sessionWithConfiguration:[NSURLSessionConfiguration defaultSessionConfiguration]];
  NSURLSessionWebSocketTask *task = [session webSocketTaskWithURL:url];
  if (!task) {
    completion(nil, [NSError errorWithDomain:@"oracle" code:-1 userInfo:@{NSLocalizedDescriptionKey: @"không tạo được WebSocket"}]);
    return;
  }

  __block BOOL done = NO;
  void (^finish)(NSString *, NSError *) = ^(NSString *mv, NSError *err) {
    if (done) return;
    done = YES;
    [task cancel];
    [session finishTasksAndInvalidate];
    completion(mv, err);
  };

  // timeout an toàn
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(15 * NSEC_PER_SEC)), dispatch_get_global_queue(0, 0), ^{
    if (!done) finish(nil, [NSError errorWithDomain:@"oracle" code:-2 userInfo:@{NSLocalizedDescriptionKey: @"timeout"}]);;
  });

  void (^sendText)(NSString *) = ^(NSString *s) {
    NSURLSessionWebSocketMessage *msg = [[NSURLSessionWebSocketMessage alloc] initWithString:s];
    [task sendMessage:msg completionHandler:^(NSError *e) {
      if (e) finish(nil, e);
    }];
  };

  __block void (^receiveLoop)(void);
  receiveLoop = ^{
    [task receiveMessageWithCompletionHandler:^(NSURLSessionWebSocketMessage *msg, NSError *err) {
      if (err || !msg) { finish(nil, err ?: [NSError errorWithDomain:@"oracle" code:-3 userInfo:@{NSLocalizedDescriptionKey: @"mất kết nối"}]); return; }
      NSString *s = msg.string;
      if (s.length == 0 && msg.type == NSURLSessionWebSocketMessageTypeData) {
        s = [[NSString alloc] initWithData:msg.data encoding:NSUTF8StringEncoding];
      }
      if ([s hasPrefix:@"0"]) {                       // engine.IO open
        sendText([NSString stringWithFormat:@"40/ai,{\"deviceId\":\"%@\"}", deviceId]);
      } else if ([s hasPrefix:@"40"]) {               // connected /ai
        sendText([NSString stringWithFormat:@"42/ai,0[\"ai:get_move\",{\"moves\":\"%@\",\"difficulty\":\"%@\",\"deviceId\":\"%@\"}]", csv, BARICADE_AI_DIFFICULTY, deviceId]);
      } else if ([s hasPrefix:@"43"]) {               // trả lời nước
        NSRange r1 = [s rangeOfString:@"["];
        NSRange r2 = [s rangeOfString:@"]" options:NSBackwardsSearch];
        if (r1.location != NSNotFound && r2.location != NSNotFound && r2.location > r1.location) {
          NSString *json = [s substringWithRange:NSMakeRange(r1.location + 1, r2.location - r1.location - 1)];
          NSData *d = [json dataUsingEncoding:NSUTF8StringEncoding];
          NSDictionary *o = [NSJSONSerialization JSONObjectWithData:d options:0 error:nil];
          NSString *mv = o[@"move"];
          if ([o[@"ok"] boolValue] && mv.length > 0) {
            finish([BarricadeOracle toEngine:mv], nil);
            return;
          }
        }
        finish(nil, [NSError errorWithDomain:@"oracle" code:-4 userInfo:@{NSLocalizedDescriptionKey: @"phản hồi lạ"}]);;
        return;
      }
      receiveLoop();  // chờ frame kế tiếp
    }];
  };

  [task resume];
  receiveLoop();
}

@end
