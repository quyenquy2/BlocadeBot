// Profile harness: chạy search vài thế cờ đại diện (để perf/gprof đo)
#include "engine_c.h"
#include <stdio.h>
#include <string.h>

int main(void) {
  // khai cuộc
  {
    BlocadePos p;
    bc_new_game(&p);
    int sc, dp;
    bc_find_best_move(&p, 2000, 20, &sc, &dp);
    printf("opening depth=%d score=%d nodes=%lld\n", dp, sc, (long long)bc_last_nodes());
  }
  // tầng giữa (csv=20 position — nhiều tường)
  {
    bc_sync_reset();
    bc_sync("e2,e8,d7v,e7,e6h,f7,g6h,g7,e3,e3h,e2,h7,h5h,i7,h6v,i6,e8v,i7,f7v,i8,d2,h8,b3h,g8,g8h,h8,d3,i8,d4,c4h,d3,i9,d2,h9,d3,g9,d2,f9,d3,f8,d2,f7,d3,e7,d2,e8,d3,e9,d2,d9,d3,d8,d2,d7,d3,d6,d4,c6,d3,c5,d4,b5,d3,b4,a4v,c4,d4,e4,c4,d4,b4,d3,b5,d2,b6,b6h,a6,a7h,a7,a6v");
    const char *b = bc_best(2000, 20);
    printf("middle best=%s\n", b);
  }
#ifdef BC_PROFILE
  bc_profile_dump();
#endif
  return 0;
}
