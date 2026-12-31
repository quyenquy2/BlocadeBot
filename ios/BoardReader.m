// ============================================================================
//  BoardReader.m — Vision tự calibrate: dò lưới 9×9, quân, lượt, tường
//
//  Chiến lược (không phụ thuộc màn hình/cấu hình cứng):
//    1. Dò 10 đường ngang + 10 đường dọc (màu lưới xám nhạt trên nền sáng)
//       -> khung bàn cờ; nếu thất bại, dùng cfg.rects.board làm dự phòng.
//    2. Quân: centroid đốm màu ĐỎ / XANH DƯƠNG trong bàn.
//    3. Lượt: đốm XANH LÁ (vòng chỉ báo) gần quân nào -> lượt quân đó.
//    4. Tường: đoạn cạnh giữa 2 ô có màu khác hẳn nền bàn (bắt mọi màu tường).
//  Debug: cfg.debug=1 lưu screenshot + log vào Documents/BlocadeBot/.
// ============================================================================

#import "BoardReader.h"
#import <limits.h>

@implementation BoardReader

+ (void)log:(NSString *)fmt, ... {
  va_list ap; va_start(ap, fmt);
  NSString *s = [[NSString alloc] initWithFormat:fmt arguments:ap];
  va_end(ap);
  // timestamp để chẩn đoán thứ tự sự kiện (tap trước/sau khi trận bắt đầu)
  static NSDateFormatter *df;
  static dispatch_once_t once;
  dispatch_once(&once, ^{ df = [[NSDateFormatter alloc] init]; df.dateFormat = @"HH:mm:ss.SSS"; });
  s = [NSString stringWithFormat:@"%@ %@", [df stringFromDate:[NSDate date]], s];
  NSLog(@"[BlocadeBot] %@", s);
  NSArray *paths = NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES);
  NSString *dir = [paths.firstObject stringByAppendingPathComponent:@"BlocadeBot"];
  [[NSFileManager defaultManager] createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
  NSString *log = [dir stringByAppendingPathComponent:@"bot.log"];
  NSFileHandle *fh = [NSFileHandle fileHandleForWritingAtPath:log];
  if (!fh) { [s writeToFile:log atomically:YES encoding:NSUTF8StringEncoding error:nil]; }
  else {
    [fh seekToEndOfFile];
    [fh writeData:[[s stringByAppendingString:@"\n"] dataUsingEncoding:NSUTF8StringEncoding]];
    [fh closeFile];
  }
}

+ (UIImage *)snapshot {
  UIWindow *win = UIApplication.sharedApplication.keyWindow ?: UIApplication.sharedApplication.windows.firstObject;
  if (!win) return nil;
  UIGraphicsImageRenderer *r = [[UIGraphicsImageRenderer alloc] initWithBounds:win.bounds];
  return [r imageWithActions:^(UIGraphicsImageRendererContext *_Nonnull c) {
    [win drawViewHierarchyInRect:win.bounds afterScreenUpdates:NO];
  }];
}

+ (BOOL)saveDebugImage:(UIImage *)img name:(NSString *)name {
  NSArray *paths = NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES);
  NSString *dir = [paths.firstObject stringByAppendingPathComponent:@"BlocadeBot"];
  [[NSFileManager defaultManager] createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
  NSData *d = UIImagePNGRepresentation(img);
  return d && [d writeToFile:[dir stringByAppendingPathComponent:name] atomically:YES];
}

// ---------- pixel ----------
typedef struct { unsigned char r, g, b; } RGB;

static unsigned char *rgbaFromImage(UIImage *img, int *w, int *h) {
  CGImageRef cg = img.CGImage;
  int W = (int)CGImageGetWidth(cg), H = (int)CGImageGetHeight(cg);
  unsigned char *data = calloc((size_t)W * H * 4, 1);
  CGColorSpaceRef cs = CGImageGetColorSpace(cg) ?: CGColorSpaceCreateDeviceRGB();
  CGContextRef ctx = CGBitmapContextCreate(data, W, H, 8, (size_t)W * 4, cs,
                                           kCGImageAlphaPremultipliedLast);
  if (ctx) { CGContextDrawImage(ctx, CGRectMake(0, 0, W, H), cg); CGContextRelease(ctx); }
  *w = W; *h = H;
  return data;
}

static RGB pxAt(unsigned char *d, int w, int h, int x, int y) {
  if (x < 0) x = 0; if (x >= w) x = w - 1;
  if (y < 0) y = 0; if (y >= h) y = h - 1;
  size_t i = ((size_t)y * w + x) * 4;
  return (RGB){ d[i], d[i + 1], d[i + 2] };
}

static void rgbToHsv(RGB p, double *hh, double *ss, double *vv) {
  double r = p.r / 255.0, g = p.g / 255.0, b = p.b / 255.0;
  double mx = fmax(r, fmax(g, b)), mn = fmin(r, fmin(g, b)), d = mx - mn;
  *vv = mx;
  *ss = mx == 0 ? 0 : d / mx;
  double h = 0;
  if (d > 0) {
    if (mx == r) h = 60 * fmod((g - b) / d, 6);
    else if (mx == g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  *hh = h;
}

static BOOL isRedRGB(RGB p)   { double h, s, v; rgbToHsv(p, &h, &s, &v); return s > 0.40 && v > 0.40 && (h < 20 || h > 338); }
static BOOL isBlueRGB(RGB p)  { double h, s, v; rgbToHsv(p, &h, &s, &v); return s > 0.35 && v > 0.35 && h > 190 && h < 260; }
static BOOL isGreenRGB(RGB p) { double h, s, v; rgbToHsv(p, &h, &s, &v); return s > 0.45 && v > 0.45 && h > 78 && h < 170; }
static BOOL isGridRGB(RGB p)  { // lưới xám nhạt trên nền sáng
  int v = (int)(fmax(p.r, fmax(p.g, p.b)));
  int mn = (int)(fmin(p.r, fmin(p.g, p.b)));
  return v > 140 && v < 248 && (v - mn) < 60;
}

// ---------- dò lưới ----------
// Tìm 10 đường (hàng/cột) cách đều nhau nhất từ danh sách vị trí đã lọc
static BOOL pickTen(int *vals, int n, int *out, int maxSpan) {
  int best = INT_MAX, bi = -1;
  for (int i = 0; i + 9 < n; i++) {
    int span = vals[i + 9] - vals[i];
    if (span <= 0 || span > maxSpan) continue;
    int mx = 0, mn = INT_MAX;
    for (int k = 0; k < 9; k++) {
      int g = vals[i + k + 1] - vals[i + k];
      if (g > mx) mx = g;
      if (g < mn) mn = g;
    }
    if (mx - mn < best) { best = mx - mn; bi = i; }
  }
  if (bi < 0) return NO;
  for (int k = 0; k < 10; k++) out[k] = vals[bi + k];
  return YES;
}

// scan lưới: hàng ngang (full width) và cột dọc (dải giữa màn hình),
// ngưỡng TƯƠNG ĐỐI theo max — bàn rộng ~94% màn hình nên không dùng ngưỡng tuyệt đối.
static int scanGridLines(unsigned char *d, int w, int h, BOOL horizontal, int *out, int maxOut) {
  int scan = horizontal ? h : w;
  int y0 = 0, y1 = h;
  if (!horizontal) { y0 = (int)(h * 0.10); y1 = (int)(h * 0.80); }
  // đếm
  int *cnt = calloc((size_t)scan, sizeof(int));
  int mx = 0;
  for (int i = 0; i < scan; i++) {
    int c = 0;
    if (horizontal) {
      for (int x = 0; x < w; x += 3) if (isGridRGB(pxAt(d, w, h, x, i))) c++;
    } else {
      for (int y = y0; y < y1; y += 3) if (isGridRGB(pxAt(d, w, h, i, y))) c++;
    }
    cnt[i] = c;
    if (c > mx) mx = c;
  }
  int th = mx * 0.35;
  if (th < 5) th = 5;
  int outN = 0;
  for (int i = 0; i < scan; i++) {
    if (cnt[i] >= th) {
      if (outN > 0 && i - out[outN - 1] <= 8) out[outN - 1] = (out[outN - 1] + i) / 2;
      else if (outN < maxOut) out[outN++] = i;
    }
  }
  free(cnt);
  return outN;
}

// ---------- đọc bàn ----------
+ (NSString *)fenFromImage:(UIImage *)img config:(BlocadeConfig *)cfg turnOut:(int *)turnOut myWalls:(int *)myWalls {
  *turnOut = -1;
  if (myWalls) *myWalls = 10;
  if (!img) return nil;

  int w, h;
  unsigned char *d = rgbaFromImage(img, &w, &h);

  // 1) khung bàn: 10 đường ngang + 10 dọc
  int hs[64], vs[64];
  int hn = scanGridLines(d, w, h, YES, hs, 64);
  int vn = scanGridLines(d, w, h, NO, vs, 64);
  int h10[10], v10[10];
  int maxSpanY = (int)(h * 0.75), maxSpanX = (int)(w * 0.98);
  BOOL okH = pickTen(hs, hn, h10, maxSpanY);
  BOOL okV = pickTen(vs, vn, v10, maxSpanX);

  CGRect board;
  double cell;
  if (okH && okV) {
    board = CGRectMake(v10[0], h10[0], v10[9] - v10[0], h10[9] - h10[0]);
    cell = board.size.width / 9.0;
  } else {
    // dự phòng: rect chuẩn hoá trong config
    board = CGRectMake(cfg.rects.board.origin.x * w, cfg.rects.board.origin.y * h,
                       cfg.rects.board.size.width * w, cfg.rects.board.size.height * h);
    cell = board.size.width / 9.0;
  }
  if (board.size.width < 50) { free(d); return nil; }

  // 2) quân: centroid màu trong bàn (mở rộng 15px)
  double rsx = 0, rsy = 0, bsx = 0, bsy = 0;
  long rn = 0, bn = 0;
  int bx0 = (int)board.origin.x, by0 = (int)board.origin.y;
  int bx1 = (int)CGRectGetMaxX(board), by1 = (int)CGRectGetMaxY(board);
  for (int y = by0; y <= by1; y += 2) {
    for (int x = bx0; x <= bx1; x += 2) {
      RGB p = pxAt(d, w, h, x, y);
      if (isRedRGB(p)) { rsx += x; rsy += y; rn++; }
      else if (isBlueRGB(p)) { bsx += x; bsy += y; bn++; }
    }
  }
  if (rn < 20 || bn < 20) {
    [self log:@"Khong tim du 2 quan (do=%ld xanh=%ld)", rn, bn];
    free(d);
    return nil;
  }
  int p0r = (int)((rsy / rn - board.origin.y) / cell); // ô Đỏ
  int p0c = (int)((rsx / rn - board.origin.x) / cell);
  int p1r = (int)((bsy / bn - board.origin.y) / cell); // ô Xanh
  int p1c = (int)((bsx / bn - board.origin.x) / cell);
  p0r = MAX(0, MIN(8, p0r)); p0c = MAX(0, MIN(8, p0c));
  p1r = MAX(0, MIN(8, p1r)); p1c = MAX(0, MIN(8, p1c));
  int p0 = p0r * 9 + p0c, p1 = p1r * 9 + p1c;
  if (p0 == p1) { free(d); return nil; }

  // 3) lượt: đốm xanh lá gần quân nào
  double gsx = 0, gsy = 0; long gn = 0;
  for (int y = by0; y <= by1; y += 2) {
    for (int x = bx0; x <= bx1; x += 2) {
      if (isGreenRGB(pxAt(d, w, h, x, y))) { gsx += x; gsy += y; gn++; }
    }
  }
  int turn = -1;
  if (gn > 30) {
    double gx = gsx / gn, gy = gsy / gn;
    double dR = hypot(gx - rsx / rn, gy - rsy / rn);
    double dB = hypot(gx - bsx / bn, gy - bsy / bn);
    turn = dR <= dB ? 0 : 1;
  }
  *turnOut = turn;

  // 4) tường: cạnh giữa 2 ô khác hẳn nền bàn
  // nền bàn = trung bình 4 góc lệch trong 2 ô trống trung tâm
  RGB bg = { 0, 0, 0 }; long bgN = 0;
  for (int r = 3; r <= 5; r++) for (int c = 2; c <= 6; c++) {
    if (r == p0r && c == p0c) continue;
    if (r == p1r && c == p1c) continue;
    int cx = bx0 + (int)(cell * (c + 0.5)), cy = by0 + (int)(cell * (r + 0.5));
    RGB q = pxAt(d, w, h, cx + (int)(cell * 0.22), cy + (int)(cell * 0.22));
    bg.r += q.r; bg.g += q.g; bg.b += q.b; bgN++;
  }
  if (bgN > 0) { bg.r /= bgN; bg.g /= bgN; bg.b /= bgN; }

  NSMutableArray *walls = [NSMutableArray array];
  static const int OFF[5] = { 1, 2, 3, 4, 6 };
  for (int r = 0; r < 8; r++) {
    for (int c = 0; c < 8; c++) {
      int xh = bx0 + (int)(cell * (c + 1)), yh = by0 + (int)(cell * (r + 1));
      // H(r,c): yêu cầu CẢ 2 đoạn 1/4 (trái & phải) khác nền — tránh bắt nhầm
      // tường của ô kế bên (mỗi tường phủ 2 ô nên cạnh kề chỉ dính 1 nửa).
      int hl = 0, hr = 0;
      for (int k = 0; k < 5; k++) {
        RGB a = pxAt(d, w, h, xh - (int)(cell * OFF[k] * 0.18), yh);
        RGB b2 = pxAt(d, w, h, xh + (int)(cell * OFF[k] * 0.18), yh);
        if (ABS((int)a.r - bg.r) + ABS((int)a.g - bg.g) + ABS((int)a.b - bg.b) > 60) hl++;
        if (ABS((int)b2.r - bg.r) + ABS((int)b2.g - bg.g) + ABS((int)b2.b - bg.b) > 60) hr++;
      }
      if (hl >= 3 && hr >= 3) [walls addObject:[NSString stringWithFormat:@"%@h", [self wallAnchor:r col:c]]];
      // V(r,c): cả 2 đoạn trên & dưới
      int vt = 0, vb = 0;
      for (int k = 0; k < 5; k++) {
        RGB a = pxAt(d, w, h, xh, yh - (int)(cell * OFF[k] * 0.18));
        RGB b2 = pxAt(d, w, h, xh, yh + (int)(cell * OFF[k] * 0.18));
        if (ABS((int)a.r - bg.r) + ABS((int)a.g - bg.g) + ABS((int)a.b - bg.b) > 60) vt++;
        if (ABS((int)b2.r - bg.r) + ABS((int)b2.g - bg.g) + ABS((int)b2.b - bg.b) > 60) vb++;
      }
      if (vt >= 3 && vb >= 3) [walls addObject:[NSString stringWithFormat:@"%@v", [self wallAnchor:r col:c]]];
    }
  }

  if (myWalls) *myWalls = 10;
  free(d);

  // FEN: p0(Đỏ) p1(Xanh) w0 w1 turn | walls
  NSString *fen = [NSString stringWithFormat:@"%@ %@ %d %d %d | %@",
                   [self cellName:p0], [self cellName:p1], 10, 10, turn == 1 ? 1 : 0,
                   [walls componentsJoinedByString:@","]];
  if (cfg.debug) [self log:@"FEN: %@ (lượt=%d)", fen, turn];
  return fen;
}

+ (NSString *)cellName:(int)cell {
  int r = cell / 9, c = cell % 9;
  return [NSString stringWithFormat:@"%c%d", 'a' + c, 9 - r];
}

+ (NSString *)wallAnchor:(int)r col:(int)c {
  return [NSString stringWithFormat:@"%c%d", 'a' + c, 9 - (r + 1)];
}

@end
