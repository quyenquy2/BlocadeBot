// Test: 2 ván thắng chồng nhau + ván 3 đang chơi -> bc_sync phải rơi đúng ván 3
#include "engine_c.h"
#include <stdio.h>
#include <string.h>

// chơi 1 ván: bên turn=1 (Xanh) cố thắng, trả CSV
static void playWinGame(char *out, size_t sz) {
  BlocadePos p;
  bc_new_game(&p);
  out[0] = 0;
  int guard = 0;
  while (guard++ < 80) {
    int sc, dp;
    int mv = bc_find_best_move(&p, 200, 20, &sc, &dp);
    if (mv < 0) break;
    if (out[0]) strncat(out, ",", sz - strlen(out) - 1);
    char mt[8];
    bc_move_to_text(mv, mt);
    strncat(out, mt, sz - strlen(out) - 1);
    bc_make_move(&p, mv);
    if ((p.p0 / 9) == 0 || (p.p1 / 9) == 8) break;   // có người thắng
  }
}

int main(void) {
  char g1[1024], g2[1024], g3[1024];
  playWinGame(g1, sizeof(g1));
  playWinGame(g2, sizeof(g2));
  playWinGame(g3, sizeof(g3));
  printf("V1 (%d nuoc): %.60s...\n", (int)(strlen(g1) + 1) / 3, g1);
  printf("V2 (%d nuoc): %.60s...\n", (int)(strlen(g2) + 1) / 3, g2);

  // nối 3 ván thành 1 CSV "dài"
  char all[4096];
  snprintf(all, sizeof(all), "%s,%s,%s", g1, g2, g3);
  bc_sync_reset();
  printf("SYNC (3 van chong)=%s\n", bc_sync(all));
  printf("BEST=%s\n", bc_best(300, 8));
  return 0;
}
