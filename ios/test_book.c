// ============================================================================
//  test_book.c — Test book khai cuộc:
//    A. Mọi thế cờ dọc theo mọi dòng đều CÓ trong book, và nước book là HỢP LỆ.
//    B. Đường sync thật (như bot): sync k nước đầu -> bc_sync_book_move()
//       == nước thứ k+1 (k=0: vị trí bắt đầu -> nước đầu tiên của dòng).
//    C. Thế cờ KHÔNG có trong book -> 0.
// ============================================================================
#include <stdio.h>
#include <string.h>
#include "engine_c.h"

static const char *const LINES[] = {
  "e2,e8,e3,e7,e4,e6,e5,e4",
  "e2,e8,e3h,e8h,d2,e7,d3,e6,d4,e5",
  "e2,e8,c3h,g8h,e3,e7,e4,e6",
  "e2,e8,f3h,d8h,e3,e7,e4,e6",
  "e2,e8,g3h,c8h,e3,e7,e4,e6",
  "e2,d9,e3,d8,e4,d7,e5,d7h",
  "d1,e8,d2,e7,d3h,d8h,c2,e6,c3,e5",
  "e2,e8,e3,e8h,e4,e7,e5,e6",
  "e3h,e8h,e2,d9,d2,d8,d3,d7,d4,d6",
  "e2,e8,f3h,f8h,e3,e7,e4,e6",
  "e2,f9,e3,f8,e4,f7,e5,f7h",
  "e2,e8,d3h,d8h,e3,e7,f3,e6,f4,e5",
};

static int in_list(const int *lms, int n, int mv) {
  for (int i = 0; i < n; i++) if (lms[i] == mv) return 1;
  return 0;
}

int main(void) {
  int n = bc_book_load();
  printf("book loaded: %d positions\n", n);
  if (n == 0) return 1;

  int nLines = (int)(sizeof(LINES) / sizeof(LINES[0]));
  int fails = 0, checks = 0;

  // --- A. mọi vị trí trên mọi dòng đều có trong book + nước book hợp lệ ---
  for (int li = 0; li < nLines; li++) {
    BlocadePos pos;
    bc_new_game(&pos);
    char buf[512];
    snprintf(buf, sizeof(buf), "%s", LINES[li]);
    char *tok = strtok(buf, ",");
    while (tok) {
      int bm = bc_book_move(&pos);
      if (bm <= 0) {
        char fen[128];
        bc_pos_to_fen(&pos, fen);
        printf("FAIL L%d: thế cờ KHÔNG có trong book (trước '%s') fen=%s\n", li + 1, tok, fen);
        fails++;
      } else {
        int lms[512];
        int nl = bc_legal_moves(&pos, lms);
        if (!in_list(lms, nl, bm)) {
          char b[8];
          bc_move_to_text(bm, b);
          printf("FAIL L%d: nước book '%s' BẤT HỢP LỆ (trước '%s')\n", li + 1, b, tok);
          fails++;
        }
      }
      checks++;
      bc_make_move(&pos, bc_parse_move(tok));
      tok = strtok(NULL, ",");
    }
  }

  // --- B. đường sync thật (như bot): sync k nước đầu -> book CÓ nước + HỢP LỆ ---
  // (Thế cờ trùng giữa các dòng chỉ giữ nước của dòng ĐẦU TIÊN — dedup, nên
  // không so từng dòng; phần anchor cụ thể ở cuối.)
  for (int li = 0; li < nLines; li++) {
    char tokens[16][8];
    int nt = 0;
    char buf[512];
    snprintf(buf, sizeof(buf), "%s", LINES[li]);
    char *tok = strtok(buf, ",");
    while (tok && nt < 16) { snprintf(tokens[nt++], 8, "%s", tok); tok = strtok(NULL, ","); }
    for (int k = 0; k < nt; k++) {
      char csv[512];
      csv[0] = 0;
      for (int i = 0; i < k; i++) {
        if (i) strcat(csv, ",");
        strcat(csv, tokens[i]);
      }
      bc_sync_reset();
      const char *r = bc_sync(csv);
      if (r[0] == 'E' || r[0] == 'I') {
        printf("FAIL L%d sync '%s' -> %s\n", li + 1, csv, r);
        fails++;
        break;
      }
      int got = bc_sync_book_move();
      if (got <= 0) {
        printf("FAIL L%d sync '%s': thế cờ KHÔNG có trong book\n", li + 1, csv);
        fails++;
      } else {
        // dựng lại vị trí từ csv để kiểm tra tính hợp lệ của nước book
        BlocadePos pp;
        bc_new_game(&pp);
        for (int i = 0; i < k; i++) bc_make_move(&pp, bc_parse_move(tokens[i]));
        int lms[512];
        int nl = bc_legal_moves(&pp, lms);
        if (!in_list(lms, nl, got)) {
          char g[8];
          bc_move_to_text(got, g);
          printf("FAIL L%d sync '%s': nước book '%s' BẤT HỢP LỆ\n", li + 1, csv, g);
          fails++;
        }
      }
      checks++;
    }
  }

  // Anchor cụ thể (nước của dòng ĐẦU TIÊN giữ lại cho thế cờ trùng):
  {
    struct { const char *csv; const char *exp; } anchors[] = {
      { "", "e2" },                    // vị trí bắt đầu -> e2
      { "e2", "e8" },                  // sau e2 -> e8
      { "e2,e8", "e3" },               // sau e2,e8 -> e3 (dòng 1 thắng dedup)
      { "e2,e8,e3h", "e8h" },          // sau e2,e8,e3h -> e8h (dòng 2)
      { "e2,d9", "e3" },               // Xanh đi d9 -> e3 (dòng 6)
      { "d1", "e8" },                  // Đỏ đi d1 -> e8 (dòng 7)
      { "e3h,e8h,e2,d9", "d2" },       // dòng 9
      { "e2,f9", "e3" },               // Xanh đi f9 -> e3 (dòng 11)
    };
    for (size_t ai = 0; ai < sizeof(anchors) / sizeof(anchors[0]); ai++) {
      bc_sync_reset();
      const char *r = bc_sync(anchors[ai].csv);
      if (r[0] == 'E' || r[0] == 'I') {
        printf("FAIL anchor '%s' -> %s\n", anchors[ai].csv, r);
        fails++;
        continue;
      }
      int exp = bc_parse_move(anchors[ai].exp);
      int got = bc_sync_book_move();
      if (got != exp) {
        char g[8];
        bc_move_to_text(got, g);
        printf("FAIL anchor '%s': book=%s(%d) exp=%s(%d)\n", anchors[ai].csv, g, got, anchors[ai].exp, exp);
        fails++;
      } else {
        printf("OK anchor '%s' -> %s\n", anchors[ai].csv, anchors[ai].exp);
      }
      checks++;
    }
  }

  // --- C. thế cờ lạ không có trong book -> 0 ---
  {
    BlocadePos pos;
    bc_new_game(&pos);
    bc_make_move(&pos, bc_parse_move("e2"));
    bc_make_move(&pos, bc_parse_move("a9"));   // Xanh đi a9 — không nằm trong book
    int got = bc_book_move(&pos);
    if (got != 0) {
      char g[8];
      bc_move_to_text(got, g);
      printf("FAIL unbooked: %s(%d)\n", g, got);
      fails++;
    } else {
      printf("OK unbooked position -> 0\n");
    }
    checks++;
  }

  printf("book test: %d checks, %d FAIL\n", checks, fails);
  return fails ? 1 : 0;
}
