// ============================================================================
//  tools/merge-book.c — Gộp nhiều file samples (fen|move|score) thành book
//  engine_book_data.c: giữ nước có ĐIỂM CAO NHẤT cho mỗi thế cờ.
//
//  Cách chạy:
//    Z=/tmp/zig-linux-x86_64-0.13.0/zig
//    $Z cc -O2 -std=gnu99 -I ios tools/merge-book.c ios/engine_c.c \
//         ios/engine_book.c ios/engine_book_data.c -o /tmp/merge-book
//    /tmp/merge-book out.c book1.samples book2.samples ...
// ============================================================================
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "../ios/engine_c.h"

typedef struct { char fen[96]; int move; int score; } Rec;
static Rec *g_rec = NULL;
static int g_n = 0, g_cap = 0;

static void rec_add(const char *fen, int move, int score) {
  if (g_n >= g_cap) {
    g_cap = g_cap ? g_cap * 2 : 1 << 16;
    g_rec = (Rec *)realloc(g_rec, (size_t)g_cap * sizeof(Rec));
    if (!g_rec) { fprintf(stderr, "hết bộ nhớ\n"); exit(1); }
  }
  snprintf(g_rec[g_n].fen, sizeof(g_rec[g_n].fen), "%s", fen);
  g_rec[g_n].move = move;
  g_rec[g_n].score = score;
  g_n++;
}

static int rec_cmp(const void *a, const void *b) {
  int c = strcmp(((const Rec *)a)->fen, ((const Rec *)b)->fen);
  if (c) return c;
  return ((const Rec *)b)->score - ((const Rec *)a)->score;
}

int main(int argc, char **argv) {
  if (argc < 3) { fprintf(stderr, "dùng: %s <out.c> <samples...>\n", argv[0]); return 1; }
  const char *outPath = argv[1];
  for (int ai = 2; ai < argc; ai++) {
    FILE *f = fopen(argv[ai], "r");
    if (!f) { fprintf(stderr, "không mở được %s\n", argv[ai]); continue; }
    char line[512];
    while (fgets(line, sizeof(line), f)) {
      char *p = line;
      char *bar1 = strchr(p, '\t');
      if (!bar1) continue;
      char *bar2 = strchr(bar1 + 1, '\t');
      if (!bar2) continue;
      *bar1 = 0;   // cắt tại tab THỨ 1: fen = p (bar2 vẫn còn để lấy score)
      rec_add(p, atoi(bar1 + 1), atoi(bar2 + 1));
    }
    fclose(f);
    printf("đọc %s\n", argv[ai]);
  }
  qsort(g_rec, (size_t)g_n, sizeof(Rec), rec_cmp);
  FILE *f = fopen(outPath, "w");
  if (!f) { fprintf(stderr, "không mở được %s\n", outPath); return 1; }
  fprintf(f, "// ============================================================================\n");
  fprintf(f, "//  engine_book_data.c — TỰ SINH bởi tools/gen-book-self.c + tools/merge-book.c\n");
  fprintf(f, "//  KHÔNG sửa tay. Giữ nước có điểm cao nhất cho mỗi thế cờ.\n");
  fprintf(f, "//  Định dạng mỗi dòng: <moveText>|<FEN chuẩn engine>\n");
  fprintf(f, "// ============================================================================\n");
  fprintf(f, "const char bc_book_data[] =\n");
  int outN = 0;
  for (int i = 0; i < g_n; ) {
    int j = i;
    while (j < g_n && strcmp(g_rec[j].fen, g_rec[i].fen) == 0) j++;
    char mt[8];
    bc_move_to_text(g_rec[i].move, mt);
    fprintf(f, "  \"%s|%s\\n\"\n", mt, g_rec[i].fen);
    outN++;
    i = j;
  }
  fprintf(f, "  ;\n");
  fclose(f);
  printf("book: %d/%d thế cờ -> %s\n", outN, g_n, outPath);
  return outN > 0 ? 0 : 1;
}
