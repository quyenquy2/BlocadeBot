// ============================================================================
//  engine_c.h — Engine Blocade (Quoridor-style) viết lại bằng C thuần
//
//  Port 1:1 từ src/*.mjs (rules + race + eval + search) để chạy NATIVE trong
//  dylib thay cho JavaScriptCore — nhanh hơn 10-50x.
//  Quy ước move int giống JS: 1..81 = đi quân, 128..255 = tường.
// ============================================================================
#ifndef BLOCADE_ENGINE_C_H
#define BLOCADE_ENGINE_C_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
  int p0, p1;            // quân 0 (Xanh, đích hàng 0) và quân 1 (Đỏ, đích hàng 8)
  int w0, w1;            // tường còn lại
  int turn;              // 0 = Xanh đi, 1 = Đỏ đi
  int moveCount;
  uint32_t hLo, hHi;     // tường ngang đã đặt (64-bit tách đôi)
  uint32_t vLo, vHi;     // tường dọc
  uint32_t bu[3], bd[3], bl[3], br[3];   // bitmask ô bị chặn 4 hướng (3 word 27-bit)
  uint32_t hashLo, hashHi;
} BlocadePos;

// --- luật / FEN / ký hiệu ---
void   bc_new_game(BlocadePos *p);
int    bc_parse_square(const char *s);          // ô (0..80), -1 nếu lỗi
int    bc_parse_move(const char *text);         // move int, -1 nếu lỗi
void   bc_move_to_text(int move, char *out);    // "e2" / "a6h" (out >= 4 ký tự)
void   bc_pos_to_fen(const BlocadePos *p, char *out);   // out >= 96
int    bc_fen_to_pos(const char *fen, BlocadePos *p);   // 1 ok, 0 lỗi
int    bc_make_move(BlocadePos *p, int move);   // trả undo token
void   bc_unmake_move(BlocadePos *p, int move, int undo);
int    bc_legal_moves(const BlocadePos *p, int *out);   // mọi nước hợp lệ (perft/test)

// --- search ---
// Tìm nước tốt nhất (mạnh nhất). Trả về move int, -1 nếu lỗi; ghi score/depth.
int    bc_find_best_move(const BlocadePos *p, int timeMs, int maxDepth,
                         int *scoreOut, int *depthOut);
// Điểm của TỪNG nước gốc sau 1 lần search (sinh book tự đấu). Trả số nước
// (đã sắp giảm dần theo score); moves/scores phải đủ MAX_MOVES.
int    bc_root_scores(const BlocadePos *p, int timeMs, int maxDepth,
                      int *moves, int *scores);
// nodes của lần bc_find_best_move gần nhất (đo tốc độ)
int64_t bc_last_nodes(void);
// số luồng search song song (Lazy SMP): 1..4, mặc định 3
void bc_set_threads(int n);

#ifdef BC_PROFILE
// in breakdown thời gian theo hàm nóng (chỉ bật khi -DBC_PROFILE)
void bc_profile_dump(void);
#endif

// --- trạng thái tăng dần (thay cho __bcSync/__bcBest của JS) ---
void   bc_sync_reset(void);
// csv: "e2,e8,e6h,..." ; trả về chuỗi tĩnh: OK / RESET / TRUNC / ERR|<move> / ILLEGAL|<move>|fen
const char *bc_sync(const char *csv);
// Trả về chuỗi tĩnh: "move|score|depth|ok|turn|fen|fromCell"
const char *bc_best(int timeMs, int maxDepth);
// lưu/khôi phục state qua app restart (log có thể mất phần đầu)
void   bc_sync_set_path(const char *path);
int    bc_sync_load(void);   // 1 nếu khôi phục được

// --- book khai cuộc (engine_book.c) ---
int    bc_book_load(void);                 // nạp book nhúng, trả số vị trí (gọi 1 lần)
int    bc_book_count(void);
int    bc_book_move(const BlocadePos *p);  // move int từ book, 0 nếu không có
int    bc_sync_book_move(void);            // move từ book cho state bc_sync hiện tại (0 nếu không có)
int    bc_sync_move_is_legal(const char *text);   // nước text hợp lệ cho state hiện tại (kiểm tra AI cloud)

#ifdef __cplusplus
}
#endif

#endif
