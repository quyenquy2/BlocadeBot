// Đo scaling Lazy SMP: 1/2/3/4 luồng, cùng 5s, cùng thế cờ tầng giữa
#include "engine_c.h"
#include <stdio.h>
#include <time.h>

static double now_ms(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return (double)ts.tv_sec * 1000.0 + (double)ts.tv_nsec / 1e6;
}

int main(void) {
  // vị trí tầng giữa: 20 nước đầu của ván 2 (Đỏ tới lượt, thế thực sự căng)
  const char *csv = "e2,e8,d7v,e7,e6h,f7,g6h,g7,e3,e3h,e2,h7,h5h,i7,h6v,i6,e8v,i7,f7v,i8";
  for (int t = 1; t <= 4; t++) {
    bc_sync_reset();
    bc_sync(csv);
    bc_set_threads(t);
    double t0 = now_ms();
    const char *b = bc_best(5000, 20);
    double dt = now_ms() - t0;
    char mv[8]; int sc, dp, ok;
    sscanf(b, "%7[^|]|%d|%d|%d", mv, &sc, &dp, &ok);
    printf("threads=%d depth=%d move=%s score=%d time=%dms nodes=%lld\n",
           t, dp, mv, sc, (int)dt, (long long)bc_last_nodes());
  }
  // khai cuộc
  for (int t = 1; t <= 4; t++) {
    BlocadePos p;
    bc_new_game(&p);
    bc_set_threads(t);
    double t0 = now_ms();
    int sc, dp;
    bc_find_best_move(&p, 5000, 20, &sc, &dp);
    printf("open  threads=%d depth=%d score=%d time=%dms nodes=%lld\n",
           t, dp, sc, (int)(now_ms() - t0), (long long)bc_last_nodes());
  }
  return 0;
}
