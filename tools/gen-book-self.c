// ============================================================================
//  tools/gen-book-self.c — Sinh book khai cuộc SÂU bằng TỰ ĐẤU (engine C)
//
//  Mỗi ván: từ bàn trống, mỗi lượt chạy bc_root_scores (search mạnh, ~150ms)
//  -> ghi top-K nước có điểm vào book (thế cờ -> nước + điểm), rồi CHƠI một
//  nước theo xác suất theo hạng (best thường xuyên nhất) để ván phân nhánh.
//  Cuối cùng: gom theo thế cờ, giữ nước có ĐIỂM CAO NHẤT -> book mạnh nhất
//  đã khám phá được cho mỗi thế cờ (cả 2 màu).
//
//  Cách chạy (Linux):
//    Z=/tmp/zig-linux-x86_64-0.13.0/zig
//    $Z cc -O2 -std=gnu99 -I ios -pthread tools/gen-book-self.c \
//         ios/engine_c.c ios/engine_book.c ios/engine_book_data.c -o /tmp/gen-book-self
//    /tmp/gen-book-self [số ván] [ms/nước] [số nước/ván] [output]
// ============================================================================
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "../ios/engine_c.h"

static uint32_t g_rng = 0x9e3779b9u;
static uint32_t rnd(void) { g_rng ^= g_rng << 13; g_rng ^= g_rng >> 17; g_rng ^= g_rng << 5; return g_rng; }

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
  return ((const Rec *)b)->score - ((const Rec *)a)->score;   // score giảm dần
}

int main(int argc, char **argv) {
  int games   = argc > 1 ? atoi(argv[1]) : 1200;
  int timeMs  = argc > 2 ? atoi(argv[2]) : 150;
  int maxPlies = argc > 3 ? atoi(argv[3]) : 22;
  const char *outPath = argc > 4 ? argv[4] : "ios/engine_book_data.c";

  bc_set_threads(4);
  const char *thEnv = getenv("BLOCADE_THREADS");
  if (thEnv) bc_set_threads(atoi(thEnv));
  const char *seedEnv = getenv("BLOCADE_SEED");
  if (seedEnv) g_rng = (uint32_t)strtoul(seedEnv, NULL, 0);
  printf("tự đấu: %d ván, %dms/nước, tối đa %d nước/ván, %d luồng\n", games, timeMs, maxPlies, atoi(thEnv ? thEnv : "4"));

  int totalPos = 0, gamesDone = 0;
  for (int gi = 0; gi < games; gi++) {
    BlocadePos pos;
    bc_new_game(&pos);
    int plies = 0;
    while (plies < maxPlies) {
      char fen[128];
      bc_pos_to_fen(&pos, fen);
      int moves[512], scores[512];
      int nm = bc_root_scores(&pos, timeMs, 18, moves, scores);
      if (nm <= 0) break;                       // có nước thắng ngay / hết nước
      int k = nm < 8 ? nm : 8;                  // ghi top-8 nước tốt nhất
      for (int i = 0; i < k; i++) rec_add(fen, moves[i], scores[i]);
      totalPos++;
      // CHÍNH SÁCH CHƠI RỘNG (để book phủ được nhiều nhánh người chơi hay đi):
      // 35% nước best, 25% hạng 2-3, 40% nước NGẪU NHIÊN trong mọi nước hợp lệ —
      // vẫn GHI nước mạnh nhất mỗi thế cờ (rec_add ở trên), chỉ CHƠI đa dạng cho
      // quét được nhiều vị trí hơn.
      int r = (int)(rnd() % 100);
      int pick;
      if (r < 35) pick = 0;
      else if (r < 60) pick = (int)(rnd() % (uint32_t)(nm > 3 ? 3 : nm));
      else             pick = (int)(rnd() % (uint32_t)nm);
      bc_make_move(&pos, moves[pick]);
      plies++;
    }
    gamesDone++;
    if (gamesDone % 50 == 0) { printf("  ...%d ván, %d thế cờ\n", gamesDone, totalPos); fflush(stdout); }
  }
  printf("xong tự đấu: %d ván, %d mẫu (thế cờ x nước)\n", gamesDone, totalPos);
  fflush(stdout);

  // sidecar thô (fen|move|score) để gộp nhiều lần chạy song song (tools/merge-book.c)
  {
    char sp[1024];
    snprintf(sp, sizeof(sp), "%s.samples", outPath);
    FILE *sf = fopen(sp, "w");
    if (sf) {
      // Tab-separated: FEN chứa '|' (dấu tách tường) nên KHÔNG dùng '|' làm phân cách
      for (int i = 0; i < g_n; i++) fprintf(sf, "%s\t%d\t%d\n", g_rec[i].fen, g_rec[i].move, g_rec[i].score);
      fclose(sf);
      printf("samples: %d dòng -> %s\n", g_n, sp);
    }
  }

  // gom theo thế cờ: sort, giữ nước có điểm cao nhất
  qsort(g_rec, (size_t)g_n, sizeof(Rec), rec_cmp);
  int outN = 0;
  FILE *f = fopen(outPath, "w");
  if (!f) { fprintf(stderr, "không mở được %s\n", outPath); return 1; }
  fprintf(f, "// ============================================================================\n");
  fprintf(f, "//  engine_book_data.c — TỰ SINH bởi tools/gen-book-self.c — KHÔNG sửa tay\n");
  fprintf(f, "//  Book khai cuộc tự đấu (engine C): giữ nước có điểm cao nhất cho mỗi thế cờ.\n");
  fprintf(f, "//  Định dạng mỗi dòng: <moveText>|<FEN chuẩn engine>\n");
  fprintf(f, "// ============================================================================\n");
  fprintf(f, "const char bc_book_data[] =\n");
  for (int i = 0; i < g_n; ) {
    int j = i;
    // các mẫu cùng fen: chọn nước điểm cao nhất (đã sort score giảm dần)
    while (j < g_n && strcmp(g_rec[j].fen, g_rec[i].fen) == 0) j++;
    char mt[8];
    bc_move_to_text(g_rec[i].move, mt);
    fprintf(f, "  \"%s|%s\\n\"\n", mt, g_rec[i].fen);
    outN++;
    i = j;
  }
  fprintf(f, "  ;\n");
  fclose(f);
  printf("book: %d thế cờ -> %s\n", outN, outPath);
  return outN > 0 ? 0 : 1;
}
