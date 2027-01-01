// engine_cli.c — CLI cho bàn cờ local (KHÔNG đụng code bot, chỉ dùng API có sẵn)
//   engine-cli fen <csv>          -> in FEN vị trí (nhanh — đọc từ state.dat bc_sync tự lưu)
//   engine-cli move <csv> <ms>    -> in "move|score|depth|ok|turn|fen|fromCell" (bc_best)
// csv rỗng = "" (ván mới). Chuẩn hoá tường site "hd7"/"vd8" <=> engine "d7h"/"d8v".
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "engine_c.h"

static const char *STATE_PATH = "/tmp/opencode/blocade/state.dat";

static void normCsv(char *out, const char *csv, size_t cap) {
  out[0] = 0;
  char buf[8192];
  snprintf(buf, sizeof(buf), "%s", csv);
  char *tok = strtok(buf, ", \t");
  while (tok) {
    if (out[0]) strncat(out, ",", cap - strlen(out) - 1);
    char mv[16];
    snprintf(mv, sizeof(mv), "%s", tok);
    // Chuẩn hoá tường site "hd7"/"vd8" -> engine "d7h"/"d8v", NHƯNG chỉ khi token
    // KHÔNG phải ký hiệu engine hợp lệ sẵn (vd "h2h" = tường ngang tại file h là
    // engine hợp lệ, KHÔNG được đổi thành "2hh").
    if (bc_parse_move(mv) < 0) {
      size_t L = strlen(mv);
      if (L >= 3 && (mv[0] == 'h' || mv[0] == 'v')) {
        char nb[16];
        snprintf(nb, sizeof(nb), "%s%c", mv + 1, mv[0]);
        if (bc_parse_move(nb) >= 0) strncpy(mv, nb, sizeof(mv) - 1);
        mv[sizeof(mv) - 1] = 0;
      }
    }
    strncat(out, mv, cap - strlen(out) - 1);
    tok = strtok(NULL, ", \t");
  }
}

// đọc FEN từ state.dat (bc_sync_save ghi "fen\ncsv\n")
static int readFen(char *out, size_t cap) {
  FILE *f = fopen(STATE_PATH, "r");
  if (!f) return 0;
  int ok = fgets(out, (int)cap, f) != NULL;
  fclose(f);
  if (ok) { char *e = strchr(out, '\n'); if (e) *e = 0; }
  return ok;
}

int main(int argc, char **argv) {
  const char *mode = argc > 1 ? argv[1] : "move";
  const char *csv = argc > 2 ? argv[2] : "";
  int timeMs = argc > 3 ? atoi(argv[3]) : 12000;
  char n[8192];
  normCsv(n, csv, sizeof(n));
  bc_set_threads(2);
  bc_sync_reset();
  bc_sync_set_path(STATE_PATH);
  const char *r = bc_sync(n);
  if (r[0] == 'E' || r[0] == 'I') { printf("ERR %s\n", r); return 0; }
  if (strcmp(mode, "fen") == 0) {
    char f[160];
    if (!readFen(f, sizeof(f))) { printf("NOFEN\n"); return 0; }
    printf("%s\n", f);
    return 0;
  }
  const char *best = bc_best(timeMs, 20);
  printf("%s\n", best);
  return 0;
}
