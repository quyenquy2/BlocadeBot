// ============================================================================
//  tools/gen-book.c — Sinh ios/engine_book_data.c (book khai cuộc nhúng vào dylib)
//
//  Book = các DÒNG khai cuộc viết tay (ký hiệu engine: "e2,e8,e3h,..."). Với mỗi
//  thế cờ dọc theo dòng (cả 2 màu), ghi: nước đi tiếp theo của dòng.
//  FEN lấy từ CHÍNH bc_pos_to_fen sau bc_make_move — nên khớp 100% với thế cờ
//  mà bc_sync dựng khi chơi thật (cùng chuỗi nước đi qua cùng engine).
//
//  Cách chạy (Linux):
//    Z=/tmp/zig-linux-x86_64-0.13.0/zig
//    $Z cc -O2 -std=gnu99 -I ios tools/gen-book.c ios/engine_c.c -o /tmp/gen-book
//    /tmp/gen-book            # ghi ios/engine_book_data.c
// ============================================================================
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "../ios/engine_c.h"

// Mỗi dòng = khai cuộc xen kẽ 2 màu (màu đi trước mở đầu). Chỉ nước đi HỢP LỆ
// một bước / tường hợp lệ; generator tự kiểm tra luật, dòng lỗi bị bỏ + cảnh báo.
// Ghi chú tường (đã đo bằng engine): d3h/e3h chặn cột e trung tâm, c3h/f3h/g3h không.
static const char *const LINES[] = {
  "e2,e8,e3,e7,e4,e6,e5,e4",      // race thuần đẩy e (nước cuối = jump qua quân)
  "e2,e8,e3h,e8h,d2,e7,d3,e6,d4,e5", // tường e3/e8 + Đỏ pivot d
  "e2,e8,c3h,g8h,e3,e7,e4,e6",    // tường c3/g8 (không chặn e)
  "e2,e8,f3h,d8h,e3,e7,e4,e6",    // tường f3/d8
  "e2,e8,g3h,c8h,e3,e7,e4,e6",    // tường g3/c8
  "e2,d9,e3,d8,e4,d7,e5,d7h",     // Xanh đi d sớm, Đỏ đẩy e
  "d1,e8,d2,e7,d3h,d8h,c2,e6,c3,e5", // Đỏ đi d + tường d3 + pivot c
  "e2,e8,e3,e8h,e4,e7,e5,e6",     // Xanh tường e8 (không chặn mình)
  "e3h,e8h,e2,d9,d2,d8,d3,d7,d4,d6", // mở bằng tường e3/e8, cả 2 pivot d
  "e2,e8,f3h,f8h,e3,e7,e4,e6",    // tường f3/f8
  "e2,f9,e3,f8,e4,f7,e5,f7h",     // Xanh đi f sớm, Đỏ đẩy e
  "e2,e8,d3h,d8h,e3,e7,f3,e6,f4,e5", // Đỏ tường d3 + pivot f
};

static int in_list(const int *lms, int n, int mv) {
  for (int i = 0; i < n; i++) if (lms[i] == mv) return 1;
  return 0;
}

int main(void) {
  int nLines = (int)(sizeof(LINES) / sizeof(LINES[0]));
  int linesOk = 0, entries = 0, conflicts = 0, skipped = 0;
  char fen[128], mt[8];

  // nạp các thế cờ đã ghi để dedup + cảnh báo xung đột
  // (dùng cấu trúc đơn giản: so sánh chuỗi — book nhỏ nên O(n²) không sao)
  char **fens = NULL;
  int *moves = NULL;
  int nF = 0, capF = 0;
  const char *outPath = "ios/engine_book_data.c";

  FILE *f = fopen(outPath, "w");
  if (!f) { fprintf(stderr, "khong mo duoc %s\n", outPath); return 1; }

  fprintf(f, "// ============================================================================\n");
  fprintf(f, "//  engine_book_data.c — TỰ SINH bởi tools/gen-book.c — KHÔNG sửa tay\n");
  fprintf(f, "//  Định dạng mỗi dòng: <moveText>|<FEN chuẩn engine>  (book khai cuộc)\n");
  fprintf(f, "// ============================================================================\n");
  fprintf(f, "const char bc_book_data[] =\n");

  for (int li = 0; li < nLines; li++) {
    BlocadePos pos;
    bc_new_game(&pos);
    char buf[512];
    snprintf(buf, sizeof(buf), "%s", LINES[li]);
    char *tok = strtok(buf, ",");
    int ntok = 0;
    while (tok) {
      int mv = bc_parse_move(tok);
      if (mv < 0) { fprintf(stderr, "L%d: nước lạ '%s'\n", li + 1, tok); skipped = 1; break; }
      // kiểm tra hợp lệ trước khi ghi entry
      int lms[512];
      int nl = bc_legal_moves(&pos, lms);
      if (!in_list(lms, nl, mv)) {
        fprintf(stderr, "L%d: nước BẤT HỢP LỆ '%s' (fen=%s)\n", li + 1, tok, fen);
        skipped = 1;
        break;
      }
      // ghi entry: thế cờ HIỆN TẠI -> nước này
      bc_pos_to_fen(&pos, fen);
      bc_move_to_text(mv, mt);
      // dedup: đã có fen này chưa?
      int dup = -1;
      for (int i = 0; i < nF; i++) {
        if (strcmp(fens[i], fen) == 0) { dup = i; break; }
      }
      if (dup >= 0) {
        if (moves[dup] != mv) { conflicts++; fprintf(stderr, "L%d: xung đột tại %s (book=%d, moi=%d)\n", li + 1, fen, moves[dup], mv); }
        // giữ entry cũ; vẫn chơi tiếp dòng
      } else {
        if (nF >= capF) {
          capF = capF ? capF * 2 : 512;
          fens = realloc(fens, capF * sizeof(char *));
          moves = realloc(moves, capF * sizeof(int));
        }
        fens[nF] = strdup(fen);
        moves[nF] = mv;
        nF++;
        entries++;
        fprintf(f, "  \"%s|%s\\n\"\n", mt, fen);
      }
      // chơi tiếp
      bc_make_move(&pos, mv);
      ntok++;
      tok = strtok(NULL, ",");
    }
    if (!skipped) linesOk++;
    skipped = 0;
  }
  fprintf(f, "  ;\n");
  fclose(f);
  printf("book: %d/%d dòng hợp lệ, %d vị trí ghi vào %s, %d xung đột (giữ entry cũ)\n",
         linesOk, nLines, entries, outPath, conflicts);
  return entries > 0 ? 0 : 1;
}
