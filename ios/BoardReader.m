// ============================================================================
//  BoardReader.m — Vision: snapshot UIWindow -> FEN
//
//  V1 dựa trên rect đã calibrate (cfg.rects.board) + phân loại màu pixel:
//    - quân ĐỎ / XANH DƯƠNG ở tâm ô
//    - tường = thanh gỗ (nâu) dọc theo cạnh giữa 2 ô
//    - lượt = chỉ báo sáng hơn trong 2 vùng turnRed/turnBlue
//  Kèm chế độ debug: lưu screenshot + log vào Documents/BlocadeBot/.
// ============================================================================

#import "BoardReader.h"

@implementation BoardReader

+ (void)log:(NSString *)fmt, ... {
  va_list ap; va_start(ap, fmt);
  NSString *s = [[NSString alloc] initWithFormat:fmt arguments:ap];
  va_end(ap);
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
  NSString *path = [dir stringByAppendingPathComponent:name];
  NSData *d = UIImagePNGRepresentation(img);
  return d && [d writeToFile:path atomically:YES];
}

// ---------- pixel helpers ----------
typedef struct { unsigned char r, g, b, a; } RGBA;

static void rgbaFromImage(UIImage *img, unsigned char **out, int *w, int *h) {
  CGImageRef cg = img.CGImage;
  int W = (int)CGImageGetWidth(cg), H = (int)CGImageGetHeight(cg);
  unsigned char *data = calloc((size_t)W * H * 4, 1);
  CGColorSpaceRef cs = CGImageGetColorSpace(cg);
  if (!cs) cs = CGColorSpaceCreateDeviceRGB();
  CGContextRef ctx = CGBitmapContextCreate(data, W, H, 8, (size_t)W * 4, cs,
                                           kCGImageAlphaPremultipliedLast);
  if (ctx) {
    CGContextDrawImage(ctx, CGRectMake(0, 0, W, H), cg);
    CGContextRelease(ctx);
  }
  *out = data; *w = W; *h = H;
}

static RGBA pxAt(unsigned char *d, int w, int h, double x, double y) {
  int X = (int)(x * w), Y = (int)(y * h);
  if (X < 0) X = 0; if (X >= w) X = w - 1;
  if (Y < 0) Y = 0; if (Y >= h) Y = h - 1;
  size_t i = ((size_t)Y * w + X) * 4;
  RGBA p = { d[i], d[i + 1], d[i + 2], d[i + 3] };
  return p;
}

// màu trung bình trong ô (x0..x1, y0..y1) chuẩn hoá 0..1 của image
static RGBA avgColor(unsigned char *d, int w, int h, double x0, double y0, double x1, double y1) {
  int sx = (int)(x0 * w), ex = (int)(x1 * w), sy = (int)(y0 * h), ey = (int)(y1 * h);
  if (sx < 0) sx = 0; if (ex >= w) ex = w - 1; if (sy < 0) sy = 0; if (ey >= h) ey = h - 1;
  long r = 0, g = 0, b = 0, n = 0;
  for (int y = sy; y <= ey; y += 1) for (int x = sx; x <= ex; x += 1) {
    RGBA p = pxAt(d, w, h, (double)x / w, (double)y / h);
    r += p.r; g += p.g; b += p.b; n++;
  }
  if (!n) return (RGBA){0, 0, 0, 255};
  return (RGBA){(unsigned char)(r / n), (unsigned char)(g / n), (unsigned char)(b / n), 255};
}

static void rgbToHsv(RGBA p, double *hh, double *ss, double *vv) {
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

static BOOL isRed(RGBA p)   { double h, s, v; rgbToHsv(p, &h, &s, &v); return s > 0.35 && v > 0.35 && (h < 20 || h > 335); }
static BOOL isBlue(RGBA p)  { double h, s, v; rgbToHsv(p, &h, &s, &v); return s > 0.30 && v > 0.30 && h > 190 && h < 260; }
static BOOL isWood(RGBA p)  { return p.r > 110 && p.r < 215 && p.g > 60 && p.g < 165 && p.b > 35 && p.b < 130 && p.r > p.g && p.g > p.b; }

// ---------- đọc bàn ----------
+ (NSString *)fenFromImage:(UIImage *)img config:(BlocadeConfig *)cfg turnOut:(int *)turnOut myWalls:(int *)myWalls {
  *turnOut = -1;
  if (myWalls) *myWalls = 10;
  if (!img) return nil;

  unsigned char *d; int w, h;
  rgbaFromImage(img, &d, &w, &h);
  CGRect b = cfg.rects.board;
  if (b.size.width <= 0 || b.size.height <= 0) { free(d); return nil; }

  // 1) quân: tâm mỗi ô
  int p0 = -1, p1 = -1; // p0 = Đỏ (dưới), p1 = Xanh dương (trên)
  for (int r = 0; r < 9; r++) {
    for (int c = 0; c < 9; c++) {
      double cx = b.origin.x + b.size.width  * (c + 0.5) / 9.0;
      double cy = b.origin.y + b.size.height * (r + 0.5) / 9.0;
      RGBA a = avgColor(d, w, h, cx - 0.015, cy - 0.015, cx + 0.015, cy + 0.015);
      if (isRed(a)) p0 = r * 9 + c;
      else if (isBlue(a)) p1 = r * 9 + c;
    }
  }
  if (p0 < 0 || p1 < 0) {
    [self log:@"Khong nhan dien du 2 quan (p0=%d p1=%d)", p0, p1];
    free(d);
    return nil;
  }

  // 2) tường: gỗ dọc theo cạnh giữa 2 ô
  NSMutableArray *walls = [NSMutableArray array];
  for (int r = 0; r < 8; r++) {
    for (int c = 0; c < 8; c++) {
      double y = b.origin.y + b.size.height * (r + 1) / 9.0;
      double x0 = b.origin.x + b.size.width * c / 9.0;
      double x1 = b.origin.x + b.size.width * (c + 2) / 9.0;
      // tường ngang H(r,c): kiểm tra 2 đoạn 1/4 mỗi đầu (tránh giao điểm giữa)
      int woodQ = 0, tot = 0;
      for (int k = 0; k < 5; k++) {
        double xq = x0 + b.size.width * (0.15 + 0.15 * k) / 9.0;
        if (isWood(pxAt(d, w, h, xq, y))) woodQ++;
        tot++;
        double xq2 = x1 - b.size.width * (0.15 + 0.15 * k) / 9.0;
        if (isWood(pxAt(d, w, h, xq2, y))) woodQ++;
        tot++;
      }
      if (tot > 0 && woodQ * 10 / tot >= 5) {
        [walls addObject:[NSString stringWithFormat:@"%@h", [self wallAnchor:r col:c]]];
      }
      // tường dọc V(r,c)
      double x = b.origin.x + b.size.width * (c + 1) / 9.0;
      double y0 = b.origin.y + b.size.height * r / 9.0;
      double y1 = b.origin.y + b.size.height * (r + 2) / 9.0;
      woodQ = 0; tot = 0;
      for (int k = 0; k < 5; k++) {
        double yq = y0 + b.size.height * (0.15 + 0.15 * k) / 9.0;
        if (isWood(pxAt(d, w, h, x, yq))) woodQ++;
        tot++;
        double yq2 = y1 - b.size.height * (0.15 + 0.15 * k) / 9.0;
        if (isWood(pxAt(d, w, h, x, yq2))) woodQ++;
        tot++;
      }
      if (tot > 0 && woodQ * 10 / tot >= 5) {
        [walls addObject:[NSString stringWithFormat:@"%@v", [self wallAnchor:r col:c]]];
      }
    }
  }

  // 3) lượt: vùng chỉ báo nào "sống động" hơn
  RGBA tR = avgColor(d, w, h, cfg.rects.turnRed.origin.x, cfg.rects.turnRed.origin.y,
                     cfg.rects.turnRed.origin.x + cfg.rects.turnRed.size.width,
                     cfg.rects.turnRed.origin.y + cfg.rects.turnRed.size.height);
  RGBA tB = avgColor(d, w, h, cfg.rects.turnBlue.origin.x, cfg.rects.turnBlue.origin.y,
                     cfg.rects.turnBlue.origin.x + cfg.rects.turnBlue.size.width,
                     cfg.rects.turnBlue.origin.y + cfg.rects.turnBlue.size.height);
  double hR, sR, vR, hB, sB, vB;
  rgbToHsv(tR, &hR, &sR, &vR);
  rgbToHsv(tB, &hB, &sB, &vB);
  double vividR = sR * vR, vividB = sB * vB;
  if (fabs(vividR - vividB) > 0.05) *turnOut = vividR > vividB ? 0 : 1;

  // 4) tường còn (khay dưới): đếm miếng gỗ trong tray rect
  if (myWalls) {
    int cnt = 0;
    CGRect t = cfg.rects.tray;
    int rows = 3, cols = 20;
    for (int i = 0; i < rows; i++) for (int j = 0; j < cols; j++) {
      double x = t.origin.x + t.size.width * (j + 0.5) / cols;
      double y = t.origin.y + t.size.height * (i + 0.5) / rows;
      if (isWood(pxAt(d, w, h, x, y))) cnt++;
    }
    // ước lượng số miếng từ tỉ lệ pixel gỗ (cần calibrate)
    *myWalls = (int)lround(cnt / 8.0);
    if (*myWalls < 0) *myWalls = 0;
    if (*myWalls > 10) *myWalls = 10;
  }

  free(d);

  // FEN: p0(Đỏ) p1(Xanh) w0 w1 turn | walls
  NSString *p0s = [self cellName:p0], *p1s = [self cellName:p1];
  NSString *fen = [NSString stringWithFormat:@"%@ %@ %d %d %d | %@",
                   p0s, p1s, 10, 10, *turnOut == 1 ? 1 : 0,
                   [walls componentsJoinedByString:@","]];
  return fen;
}

// tên ô: file a-i + rank (9-r)
+ (NSString *)cellName:(int)cell {
  int r = cell / 9, c = cell % 9;
  return [NSString stringWithFormat:@"%c%d", 'a' + c, 9 - r];
}

// tên rãnh tường (giống moveToText của engine): ô (r+1,c) + h/v
+ (NSString *)wallAnchor:(int)r col:(int)c {
  int rr = r + 1;
  return [NSString stringWithFormat:@"%c%d", 'a' + c, 9 - rr];
}

@end
