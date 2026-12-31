// Stress test: chạy nhiều search song song liên tiếp — tìm race/crash
#include "engine_c.h"
#include <stdio.h>
#include <time.h>

static double now_ms(void){ struct timespec ts; clock_gettime(CLOCK_MONOTONIC,&ts); return ts.tv_sec*1000.0+ts.tv_nsec/1e6; }

int main(void) {
  bc_set_threads(2);
  // chạy 40 lượt search ngắn (0.4s) trên nhiều vị trí khác nhau
  for (int it = 0; it < 40; it++) {
    BlocadePos p;
    bc_new_game(&p);
    // sinh vị trí ngẫu nhiên: đi vài nước ngẫu nhiên hợp lệ
    int moves[512];
    int nm = bc_legal_moves(&p, moves);
    for (int k = 0; k < 3; k++) {
      int undo = bc_make_move(&p, moves[(it * 7 + k * 13) % nm]);
      nm = bc_legal_moves(&p, moves);
      (void)undo;
    }
    int sc, dp;
    int mv = bc_find_best_move(&p, 400, 20, &sc, &dp);
    if (mv < 0) { printf("LỖI: move < 0 tại lần %d\n", it); return 1; }
    if ((it % 10) == 0) printf("  lần %d ok (depth %d, %lld nodes)\n", it, dp, (long long)bc_last_nodes());
  }
  printf("STRESS OK (40 lượt, không crash)\n");
  return 0;
}
