// ============================================================================
//  BlocadeEngineBridge.h
// ============================================================================

#import <Foundation/Foundation.h>
#import <JavaScriptCore/JavaScriptCore.h>

@interface BlocadeEngineBridge : NSObject
+ (JSContext *)sharedContext;
+ (NSString *)computeMoveFromFEN:(NSString *)fen timeMs:(NSInteger)timeMs depth:(NSInteger)depth;
+ (NSString *)legalMovesFromFEN:(NSString *)fen;
@end
