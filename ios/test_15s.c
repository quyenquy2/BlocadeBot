// 15s: 1 vs 3 luồng trên 2 vị trí
#include "engine_c.h"
#include <stdio.h>
#include <time.h>
static double now_ms(void){ struct timespec ts; clock_gettime(CLOCK_MONOTONIC,&ts); return ts.tv_sec*1000.0+ts.tv_nsec/1e6; }
int main(void){
  const char *csv = "e2,e8,d7v,e7,e6h,f7,g6h,g7,e3,e3h,e2,h7,h5h,i7,h6v,i6,e8v,i7,f7v,i8";
  for (int t = 1; t <= 3; t++) {
    bc_sync_reset(); bc_sync(csv); bc_set_threads(t);
    double t0 = now_ms(); const char *b = bc_best(15000, 20);
    char mv[8]; int sc, dp; sscanf(b, "%7[^|]|%d|%d", mv, &sc, &dp);
    printf("middle threads=%d depth=%d move=%s score=%d time=%dms\n", t, dp, mv, sc, (int)(now_ms()-t0));
  }
  // vị trí khác: mới 12 nước (nhiều lựa chọn)
  bc_sync_reset(); bc_sync("e2,e8,e3,e7,e4,e6,e5h,d6,c5h,f4v,e3,f2v");
  for (int t = 1; t <= 3; t++) {
    bc_set_threads(t);
    double t0 = now_ms(); const char *b = bc_best(15000, 20);
    char mv[8]; int sc, dp; sscanf(b, "%7[^|]|%d|%d", mv, &sc, &dp);
    printf("early  threads=%d depth=%d move=%s score=%d time=%dms\n", t, dp, mv, sc, (int)(now_ms()-t0));
  }
  return 0;
}
