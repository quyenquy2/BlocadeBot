// Test bc_sync tự nhận ranh giới ván
#include "engine_c.h"
#include <stdio.h>
#include <string.h>

int main(void) {
  // CA 1: ván này (người chơi Red, bấm 🆕 giữa ván — CSV từ v=1 là đủ)
  const char *game1 = "e2,e8,e3,e3h,d3,c3h";
  bc_sync_reset();
  printf("CA1 sync=%s best=%s\n", bc_sync(game1), bc_best(300, 8));

  // CA 2: rematch trộn — ván 1 (20 nước) + ván 2 (đúng chuỗi: Red đi e2 đầu)
  const char *g1 = "e2,e2v,e3,d3h,d3,e8,c3,b3h,c2,e7,b2,a3v,a2,a4h,e6v,h8h,b2,f8h,c2";
  const char *g2 = "e2,e8,d7v,e7,e6h,f7,g6h,g7,e3,e3h,e2,h7,h5h,i7,h6v,i6,e8v,i7,f7v,i8,d2,h8,b3h,g8,g8h,h8,d3,i8,d4,c4h,d3,i9,d2,h9,d3,g9,d2,f9,d3,f8,d2,f7,d3,e7,d2,e8,d3,e9,d2,d9,d3,d8,d2,d7,d3,d6,d4,c6,d3,c5,d4,b5,d3,b4,a4v,c4,d4,e4,c4,d4,b4,d3,b5,d2,b6,b6h,a6,a7h,a7,a6v";
  char mixed[4096];
  snprintf(mixed, sizeof(mixed), "%s,%s", g1, g2);
  bc_sync_reset();
  printf("CA2 (mixed %d nuoc) sync=%s\n", (int)(strlen(mixed) - strlen(strchr(mixed, ',')) - 1) ? 1 : 0, bc_sync(mixed));
  printf("CA2 best=%s\n", bc_best(300, 8));

  // CA 3: tiếp tục ván 2 (extension sau RESET)
  printf("CA3 sync=%s best=%s\n", bc_sync("e8,ve8,hf3,c1,vd1,c2,e7"), bc_best(300, 8));
  return 0;
}
