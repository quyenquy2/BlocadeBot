// Mô phỏng C: ván 1 (đầy đủ) -> ván 2 (người chơi đi vài nước rồi mới bấm)
// So với JS xem bc_sync C có kẹt không.
#include "engine_c.h"
#include <stdio.h>

int main(void) {
  const char *g1 = "e2,e8,e3,e7,e4,e6,e5h,d6,c5h,f4v,e3,f2v,e2,d2h,e1,e1v,d1,b2h,c1,e3v,f1h,a8h,b1,c8h,a1";
  const char *g2a = "e2,e8,d7v,e7,e6h,f7,g6h,g7,e3,e3h,e2";   // ván 2, đã đi vài nước
  const char *g2b = "e2,e8,d7v,e7,e6h,f7,g6h,g7,e3,e3h,e2,h7,h5h,i7";

  bc_sync_reset();
  printf("V1 sync=%s\n", bc_sync(g1));
  printf("V1 best=%s\n", bc_best(200, 8));

  // ván 2: sync liên tiếp các CSV ngắn dần/dài dần để mô phỏng tap nhiều lần
  const char *stages[] = {g2a, g2b, g2a, g2b};
  for (int i = 0; i < 4; i++) {
    const char *s = bc_sync(stages[i]);
    const char *b = bc_best(200, 8);
    printf("V2[%d] sync=%s best=%s\n", i, s, b);
  }
  return 0;
}
