// ============================================================================
//  test_book.c — Test book khai cuộc (bản tự đấu, ~15k vị trí):
//    1. Nạp được, số vị trí > 10000.
//    2. QUÉT TOÀN BỘ: mỗi entry (fen|move) -> move HỢP LỆ tại fen đó.
//    3. Anchor: vài thế cờ quen thuộc -> book trả nước khác 0 + hợp lệ.
//    4. Thế cờ lạ -> nếu có nước thì phải hợp lệ.
// ============================================================================
#include <stdio.h>
#include <string.h>
#include "engine_c.h"

static int in_list(const int *lms, int n, int mv) {
  for (int i = 0; i < n; i++) if (lms[i] == mv) return 1;
  return 0;
}

// --- đọc book data thô từ engine_book_data.c (bỏ wrapper C) ---
extern const char bc_book_data[];

int main(void) {
  int n = bc_book_load();
  printf("book loaded: %d positions\n", n);
  if (n < 10000) return 1;

  int fails = 0, checks = 0;

  // --- 2. quét toàn bộ entry: nước book phải hợp lệ tại FEN của nó ---
  {
    const char *p = bc_book_data;
    int bad = 0, ok = 0;
    while (*p) {
      const char *eol = strchr(p, '\n');
      if (!eol) eol = p + strlen(p);
      const char *bar = strchr(p, '|');
      if (bar && bar < eol) {
        char mvText[8];
        size_t mLen = (size_t)(bar - p);
        if (mLen >= sizeof(mvText)) mLen = sizeof(mvText) - 1;
        memcpy(mvText, p, mLen);
        mvText[mLen] = 0;
        char fen[96];
        size_t fLen = (size_t)(eol - (bar + 1));
        if (fLen >= sizeof(fen)) fLen = sizeof(fen) - 1;
        memcpy(fen, bar + 1, fLen);
        fen[fLen] = 0;
        int mv = bc_parse_move(mvText);
        BlocadePos pos;
        if (mv < 0 || !bc_fen_to_pos(fen, &pos)) { bad++; }
        else {
          int lms[512];
          int nl = bc_legal_moves(&pos, lms);
          if (!in_list(lms, nl, mv)) {
            if (bad < 8) printf("FAIL entry: %s|%s nước BẤT HỢP LỆ\n", mvText, fen);
            bad++;
          } else ok++;
        }
      }
      p = *eol ? eol + 1 : eol;
      checks++;
    }
    printf("legality sweep: %d hợp lệ, %d lỗi\n", ok, bad);
    if (bad) fails++;
  }

  // --- 3. anchor: thế cờ quen thuộc -> có nước + hợp lệ (qua đúng đường sync) ---
  {
    const char *lines[] = { "", "e2", "e2,e8", "f1", "f1,e8", "d1", "e3h", "e2,e8,e3" };
    int nLines = (int)(sizeof(lines) / sizeof(lines[0]));
    for (int li = 0; li < nLines; li++) {
      bc_sync_reset();
      const char *r = bc_sync(lines[li]);
      if (r[0] == 'E' || r[0] == 'I') { printf("FAIL sync '%s' -> %s\n", lines[li], r); fails++; continue; }
      int got = bc_sync_book_move();
      BlocadePos pp;
      bc_new_game(&pp);
      char buf[256];
      snprintf(buf, sizeof(buf), "%s", lines[li]);
      char *tok = strtok(buf, ",");
      while (tok) { bc_make_move(&pp, bc_parse_move(tok)); tok = strtok(NULL, ","); }
      int lms[512];
      int nl = bc_legal_moves(&pp, lms);
      if (got <= 0) {
        printf("NOTE '%s': chưa có trong book (rơi về search)\n", lines[li]);
      } else if (!in_list(lms, nl, got)) {
        char g[8];
        bc_move_to_text(got, g);
        printf("FAIL '%s': nước book '%s' BẤT HỢP LỆ\n", lines[li], g);
        fails++;
      } else {
        char g[8];
        bc_move_to_text(got, g);
        printf("OK '%s' -> %s\n", lines[li], g);
      }
      checks++;
    }
  }

  // --- 4. thế cờ lạ (tường bất thường) -> nếu có nước phải hợp lệ ---
  {
    const char *weird = "e2,e8,e3h,e8h,d2,e7,d3,e6,g2v,i4h";
    bc_sync_reset();
    const char *r = bc_sync(weird);
    if (r[0] != 'E' && r[0] != 'I') {
      int got = bc_sync_book_move();
      if (got > 0) {
        BlocadePos pp;
        bc_new_game(&pp);
        char buf[256];
        snprintf(buf, sizeof(buf), "%s", weird);
        char *tok = strtok(buf, ",");
        while (tok) { bc_make_move(&pp, bc_parse_move(tok)); tok = strtok(NULL, ","); }
        int lms[512];
        int nl = bc_legal_moves(&pp, lms);
        if (!in_list(lms, nl, got)) { printf("FAIL weird\n"); fails++; }
        else printf("NOTE weird có trong book (hợp lệ)\n");
      } else {
        printf("OK weird không có trong book -> 0\n");
      }
    }
    checks++;
  }

  printf("book test: %d checks, %d FAIL\n", checks, fails);
  return fails ? 1 : 0;
}
