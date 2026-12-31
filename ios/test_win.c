// Test: ván 1 kết thúc bằng chiến thắng -> bàn trống -> nước mở đầu ván kế
#include "engine_c.h"
#include <stdio.h>

int main(void) {
  // VÁN 1 THẬT (bạn Xanh thắng, quân tới e1 cuối cùng) — 88 nước
  const char *g1 = "e2,e8,e3,d3h,d3,c2v,d2,e8h,d1,d8,c1,d7,c2,b2h,b2,d6,a2,g8h,a3,c8h,c6v,c4v,c7h,e6,f3h,a7h,a2,f7h,e6v,h7h,b2,e5,c2,f5,c1,f4,d1,g4,g4v,g5,e1,g6,f1,h6,f2,h5,h4v,h4,g2,h3,g3,h2,h1h,g2,f1h,f2,e1v,f3,h3,e3,e2h,d3,h4,d2,h5,e2,h6,d2,g6,e2,g5,d2,f5,e2,e5,d2,e6,e2,e7,d2,e8,e2,d8,d2,c8,e2,b8,e1";
  bc_sync_reset();
  printf("G1 sync(88 nuoc, thang)=%s\n", bc_sync(g1));
  printf("G1 best (nước mở đầu ván kế)=%s\n", bc_best(300, 8));

  // VÁN 2 bắt đầu (rematch, Red đi e2 trước)
  printf("G2 sync(e2,e8)=%s\n", bc_sync("e2,e8"));
  printf("G2 best=%s\n", bc_best(300, 8));
  return 0;
}
