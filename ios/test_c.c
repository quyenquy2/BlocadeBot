// Test harness cho engine C: perft, sync, best move (in ra để đối chiếu với JS)
#include "engine_c.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

static double now_ms(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return (double)ts.tv_sec * 1000.0 + (double)ts.tv_nsec / 1e6;
}

static int perft(BlocadePos *p, int depth) {
  if (depth == 0) return 1;
  int moves[512];
  int n = bc_legal_moves(p, moves);
  if (depth == 1) return n;
  long long total = 0;
  for (int i = 0; i < n; i++) {
    int undo = bc_make_move(p, moves[i]);
    total += perft(p, depth - 1);
    bc_unmake_move(p, moves[i], undo);
  }
  return (int)total;
}

int main(void) {
  // 1) perft khai cuộc
  {
    BlocadePos p;
    bc_new_game(&p);
    int lm = bc_legal_moves(&p, (int[512]){0});
    printf("PERFT d0=%d\n", 1);
    printf("LEGAL d1=%d\n", bc_legal_moves(&p, (int[512]){0}));
    printf("PERFT d2=%d\n", perft(&p, 2));
    printf("PERFT d3=%d\n", perft(&p, 3));
    printf("PERFT d4=%d\n", perft(&p, 4));
  }

  // 2) FEN parse
  {
    BlocadePos p;
    if (bc_fen_to_pos("c5 e6 10 8 1 | c6h,e6h", &p)) {
      char fen[128];
      bc_pos_to_fen(&p, fen);
      printf("FEN_ROUNDTRIP=%s\n", fen);
      int lm = bc_legal_moves(&p, (int[512]){0});
      printf("LEGAL_FEN=%d\n", lm);
    } else {
      printf("FEN_PARSE_ERR\n");
    }
  }

  // 3) bc_sync theo CSV thật (ván e1 của log cũ) + best
  {
    bc_sync_reset();
    const char *s1 = bc_sync("e2,e8,e3,e7,e4,e6,e5h,d6,c5h,f4v,e3,f2v,e2");
    const char *b1 = bc_best(300, 8);
    printf("SYNC1=%s\nBEST1=%s\n", s1, b1);
    const char *s2 = bc_sync("e2,e8,e3,e7,e4,e6,e5h,d6,c5h,f4v,e3,f2v,e2,d2h,e1");
    const char *b2 = bc_best(300, 8);
    printf("SYNC2=%s\nBEST2=%s\n", s2, b2);
  }

  // 4) ván 2 (Red, nhiều tường) — tái hiện 1 số mốc
  {
    const char *csv20 = "e2,e8,d7v,e7,e6h,f7,g6h,g7,e3,e3h,e2,h7,h5h,i7,h6v,i6,e8v,i7,f7v,i8,d2,h8,b3h,g8,g8h,h8,d3,i8,d4,c4h,d3,i9,d2,h9,d3,g9,d2,f9,d3,f8,d2,f7,d3,e7,d2,e8,d3,e9,d2,d9,d3,d8,d2,d7,d3,d6,d4,c6,d3,c5,d4,b5,d3,b4,a4v,c4,d4,e4,c4,d4,b4,d3,b5,d2,b6,b6h,a6,a7h,a7,a6v";
    bc_sync_reset();
    const char *s = bc_sync(csv20);
    printf("SYNC_V2_CSV20=%s\n", s);
    double t0 = now_ms();
    const char *b = bc_best(500, 12);
    double dt = now_ms() - t0;
    printf("BEST_V2_CSV20=%s (%dms)\n", b, (int)dt);
  }

  // 5) tốc độ: khai cuộc, 1s
  {
    BlocadePos p;
    bc_new_game(&p);
    double t0 = now_ms();
    int sc, dp;
    int mv = bc_find_best_move(&p, 1000, 20, &sc, &dp);
    double dt = now_ms() - t0;
    char mt[8];
    bc_move_to_text(mv, mt);
    printf("SPEED_START move=%s score=%d depth=%d time=%dms nodes=%lld\n", mt, sc, dp, (int)dt, (long long)bc_last_nodes());
  }
  return 0;
}
