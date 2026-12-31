// ============================================================================
//  engine_book.c — Book khai cuộc: tra cứu nước đi theo thế cờ (FEN chuẩn engine)
//
//  Dữ liệu nhúng trong engine_book_data.c (sinh bởi tools/gen-book.c), mỗi dòng:
//      <moveText>|<FEN>
//  Load vào mảng SẮP XẾP theo FEN -> tra cứu bằng binary search (O(log n)).
//  Nước đi trong book là nước của BÊN ĐƯỢC ĐI tại thế cờ đó (FEN chứa turn).
// ============================================================================
#include "engine_c.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
  char fen[96];
  int move;
} BookEntry;

static BookEntry *g_book = 0;
static int g_bookN = 0;
static int g_bookCap = 0;
static int g_loaded = 0;

extern const char bc_book_data[];   // engine_book_data.c

static void book_add(const char *fen, int move) {
  if (g_bookN >= g_bookCap) {
    g_bookCap = g_bookCap ? g_bookCap * 2 : 256;
    BookEntry *nb = realloc(g_book, (size_t)g_bookCap * sizeof(BookEntry));
    if (!nb) return;
    g_book = nb;
  }
  snprintf(g_book[g_bookN].fen, sizeof(g_book[g_bookN].fen), "%s", fen);
  g_book[g_bookN].move = move;
  g_bookN++;
}

static int entry_cmp(const void *a, const void *b) {
  return strcmp(((const BookEntry *)a)->fen, ((const BookEntry *)b)->fen);
}

// Nạp book từ dữ liệu nhúng; trả về số vị trí đã nạp (gọi 1 lần).
int bc_book_load(void) {
  if (g_loaded) return g_bookN;
  g_loaded = 1;
  const char *p = bc_book_data;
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
      int move = bc_parse_move(mvText);
      char fen[96];
      size_t fLen = (size_t)(eol - (bar + 1));
      if (fLen >= sizeof(fen)) fLen = sizeof(fen) - 1;
      memcpy(fen, bar + 1, fLen);
      fen[fLen] = 0;
      if (move >= 0) book_add(fen, move);
    }
    p = *eol ? eol + 1 : eol;
  }
  if (g_bookN > 1) qsort(g_book, (size_t)g_bookN, sizeof(BookEntry), entry_cmp);
  return g_bookN;
}

int bc_book_count(void) { return g_bookN; }

// Nước đi từ book cho thế cờ p; 0 nếu không có trong book.
int bc_book_move(const BlocadePos *p) {
  if (!g_bookN) return 0;
  char fen[96];
  bc_pos_to_fen(p, fen);
  BookEntry key;
  snprintf(key.fen, sizeof(key.fen), "%s", fen);
  key.move = 0;
  const BookEntry *hit = bsearch(&key, g_book, (size_t)g_bookN, sizeof(BookEntry), entry_cmp);
  return hit ? hit->move : 0;
}
