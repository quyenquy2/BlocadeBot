// ============================================================================
//  BlocadeConfig.h — Cấu hình + calibrate bot trong Barricade
//
//  Toạ độ chuẩn hoá (0..1 theo màn hình). Mặc định đoán theo iPhone 16 Plus
//  (1290x2796 pt — dùng điểm). Cần tinh chỉnh bằng screenshot thật:
//  bật cfg.debug = 1, dylib sẽ lưu ảnh + log vào Documents/BlocadeBot/.
// ============================================================================

#import <Foundation/Foundation.h>
#import <CoreGraphics/CoreGraphics.h>

typedef struct {
  CGRect board;        // vùng bàn cờ 9x9
  CGRect tray;         // vùng khay tường phía dưới bàn
  CGRect turnRed;      // chỉ báo lượt của Đỏ
  CGRect turnBlue;     // chỉ báo lượt của Xanh dương
} BlocadeRects;

@interface BlocadeConfig : NSObject
@property (nonatomic) BOOL enabled;     // bật bot?
@property (nonatomic) BOOL autoPlay;    // NO = chỉ gợi ý (overlay), YES = tự đi
@property (nonatomic) BOOL oracle;       // YES = dùng AI cloud Barricade (Expert) thay search local
@property (nonatomic) BOOL debug;       // lưu screenshot + log?
@property (nonatomic) int myColor;      // 0 = Đỏ (dưới, đi lên), 1 = Xanh dương
@property (nonatomic) BOOL flip;              // YES = người chơi Xanh dương (lật toạ độ 180°)
@property (nonatomic) BOOL manualColor;        // YES = người dùng đã bấm ⇅ (ưu tiên màu tay)
@property (nonatomic) double timeMs;    // ngân sách search
@property (nonatomic) int depth;        // max depth
@property (nonatomic) int threads;            // số luồng search song song (1..4, Lazy SMP)
@property (nonatomic) double pollEvery; // giây giữa các lần đọc bàn
@property (nonatomic) BlocadeRects rects;
+ (instancetype)loadOrCreate;
- (void)save;
@end
