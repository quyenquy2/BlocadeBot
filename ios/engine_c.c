// ============================================================================
//  engine_c.c — Engine Blocade viết lại bằng C thuần (port 1:1 từ src/*.mjs)
//
//  Mục tiêu: chạy native trong dylib, nhanh hơn JavaScriptCore 10-50x.
//  Mọi quy ước (move int, slot tường, bitmask, zobrist, eval, search) giữ
//  NGUYÊN như bản JS để kết quả tương đương (dễ kiểm chứng chéo).
// ============================================================================
#include "engine_c.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <setjmp.h>
#include <time.h>
#include <pthread.h>

#ifndef CLOCK_MONOTONIC
#define CLOCK_MONOTONIC 1
#endif

// ---------------------------------------------------------------------------
// Hằng số + bảng chung (giống rules.mjs)
// ---------------------------------------------------------------------------
#define N 9
#define CELLS 81
#define WALLS_PER_PLAYER 10
#define GOAL_ROW0 0
#define GOAL_ROW1 8
#define START_P0 76   // (8,4) = e1 — Xanh
#define START_P1 4    // (0,4) = e9 — Đỏ
#define M27 0x7ffffffu
#define NC0 (M27 & ~((1u<<0)|(1u<<9)|(1u<<18)))
#define NC8 (M27 & ~((1u<<8)|(1u<<17)|(1u<<26)))

#define MATE 100000
#define MATE_BOUND 90000
#define INF 1000000000
#define MAX_PLY 72
#define MAX_MOVES 160   // số nước gốc tối đa: quân ≤12 + tường hợp lệ ≤~140 (vị trí c1/e8 đo được 129)
#define POOL_SIZE (MAX_PLY * MAX_MOVES)
#define TT_BITS 20

static const char FILES[10] = "abcdefghi";

static double now_ms(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return (double)ts.tv_sec * 1000.0 + (double)ts.tv_nsec / 1e6;
}

// ---- profiling (chỉ bật khi -DBC_PROFILE; không ảnh hưởng build thường) ----
#ifdef BC_PROFILE
#include <stdint.h>
static inline uint64_t bc_rdtsc(void) {
  unsigned lo, hi;
  __asm__ __volatile__("rdtsc" : "=a"(lo), "=d"(hi));
  return ((uint64_t)hi << 32) | lo;
}
static uint64_t g_cyc_bfs = 0, g_cyc_gw = 0, g_cyc_pawn = 0, g_cyc_eval = 0;
static uint64_t g_cnt_bfs = 0, g_cnt_gw = 0, g_cnt_pawn = 0, g_cnt_eval = 0;
#define PROFILE_ENTER(field) uint64_t _t_ = bc_rdtsc(); g_cnt_##field++;
#define PROFILE_EXIT(field)  g_cyc_##field += bc_rdtsc() - _t_;
void bc_profile_dump(void) {
  fprintf(stderr,
    "[profile] bfs: %lld calls %llu cyc | genWalls: %lld %llu | pawn: %lld %llu | eval: %lld %llu\n",
    (long long)g_cnt_bfs, (unsigned long long)g_cyc_bfs,
    (long long)g_cnt_gw, (unsigned long long)g_cyc_gw,
    (long long)g_cnt_pawn, (unsigned long long)g_cyc_pawn,
    (long long)g_cnt_eval, (unsigned long long)g_cyc_eval);
}
#endif

// --- bảng bitmask tường (64 slot × 3 word) ---
static uint32_t HU0[64], HU1[64], HU2[64];
static uint32_t HD0[64], HD1[64], HD2[64];
static uint32_t VL0[64], VL1[64], VL2[64];
static uint32_t VR0[64], VR1[64], VR2[64];
// xung đột tường (lo/hi 32-bit)
static uint32_t HCONF_LO[64], HCONF_HI[64];
static uint32_t VCONF_LO[64], VCONF_HI[64];
static uint32_t CROSS_LO[64], CROSS_HI[64];

// --- zobrist (cùng seed để hash trùng JS) ---
static uint32_t ZH_L[64], ZH_H[64];
static uint32_t ZV_L[64], ZV_H[64];
static uint32_t ZP0_L[81], ZP0_H[81];
static uint32_t ZP1_L[81], ZP1_H[81];
static uint32_t ZW0_L[11], ZW0_H[11];
static uint32_t ZW1_L[11], ZW1_H[11];
static uint32_t ZT_L, ZT_H;

static uint32_t rng_s = 0x9e3779b9u;
static uint32_t rng_next(void) {
  rng_s ^= rng_s << 13;
  rng_s ^= rng_s >> 17;
  rng_s ^= rng_s << 5;
  return rng_s;
}

static void setCellBit(uint32_t *a0, uint32_t *a1, uint32_t *a2, int i, int cell) {
  int w = cell / 27;
  uint32_t bit = 1u << (cell - 27 * w);
  if (w == 0) a0[i] |= bit;
  else if (w == 1) a1[i] |= bit;
  else a2[i] |= bit;
}

static void addConf(uint32_t *lo, uint32_t *hi, int i, int j) {
  if (j < 32) lo[i] |= (1u << j);
  else hi[i] |= (1u << (j - 32));
}

static void initTablesOnce(void);
static void initTables(void) {
  static pthread_once_t once = PTHREAD_ONCE_INIT;
  pthread_once(&once, initTablesOnce);
}
static void initTablesOnce(void) {
  for (int r = 0; r < 8; r++)
    for (int c = 0; c < 8; c++) {
      int i = r * 8 + c;
      setCellBit(HU0, HU1, HU2, i, (r + 1) * 9 + c);
      setCellBit(HU0, HU1, HU2, i, (r + 1) * 9 + c + 1);
      setCellBit(HD0, HD1, HD2, i, r * 9 + c);
      setCellBit(HD0, HD1, HD2, i, r * 9 + c + 1);
      setCellBit(VL0, VL1, VL2, i, r * 9 + c + 1);
      setCellBit(VL0, VL1, VL2, i, (r + 1) * 9 + c + 1);
      setCellBit(VR0, VR1, VR2, i, r * 9 + c);
      setCellBit(VR0, VR1, VR2, i, (r + 1) * 9 + c);
    }
  for (int r = 0; r < 8; r++)
    for (int c = 0; c < 8; c++) {
      int i = r * 8 + c;
      for (int dc = -1; dc <= 1; dc++) { int cc = c + dc; if (cc >= 0 && cc < 8) addConf(HCONF_LO, HCONF_HI, i, r * 8 + cc); }
      for (int dr = -1; dr <= 1; dr++) { int rr = r + dr; if (rr >= 0 && rr < 8) addConf(VCONF_LO, VCONF_HI, i, rr * 8 + c); }
      addConf(CROSS_LO, CROSS_HI, i, i);
    }
  for (int i = 0; i < 64; i++) { ZH_L[i] = rng_next(); ZH_H[i] = rng_next(); ZV_L[i] = rng_next(); ZV_H[i] = rng_next(); }
  for (int i = 0; i < 81; i++) { ZP0_L[i] = rng_next(); ZP0_H[i] = rng_next(); ZP1_L[i] = rng_next(); ZP1_H[i] = rng_next(); }
  for (int i = 0; i < 11; i++) { ZW0_L[i] = rng_next(); ZW0_H[i] = rng_next(); ZW1_L[i] = rng_next(); ZW1_H[i] = rng_next(); }
  ZT_L = rng_next(); ZT_H = rng_next();
}

// ---------------------------------------------------------------------------
// Position
// ---------------------------------------------------------------------------
static void resetHash(BlocadePos *p) {
  uint32_t lo = 0, hi = 0;
  lo ^= ZP0_L[p->p0]; hi ^= ZP0_H[p->p0];
  lo ^= ZP1_L[p->p1]; hi ^= ZP1_H[p->p1];
  lo ^= ZW0_L[p->w0]; hi ^= ZW0_H[p->w0];
  lo ^= ZW1_L[p->w1]; hi ^= ZW1_H[p->w1];
  for (int i = 0; i < 64; i++) {
    uint32_t loBit = i < 32 ? (1u << i) : 0;
    uint32_t hiBit = i >= 32 ? (1u << (i - 32)) : 0;
    if ((p->hLo & loBit) || (p->hHi & hiBit)) { lo ^= ZH_L[i]; hi ^= ZH_H[i]; }
    if ((p->vLo & loBit) || (p->vHi & hiBit)) { lo ^= ZV_L[i]; hi ^= ZV_H[i]; }
  }
  if (p->turn) { lo ^= ZT_L; hi ^= ZT_H; }
  p->hashLo = lo;
  p->hashHi = hi;
}

void bc_new_game(BlocadePos *p) {
  initTables();
  memset(p, 0, sizeof(*p));
  p->p0 = START_P0;
  p->p1 = START_P1;
  p->w0 = WALLS_PER_PLAYER;
  p->w1 = WALLS_PER_PLAYER;
  p->turn = 0;
  p->moveCount = 0;
  resetHash(p);
}

static void clonePos(BlocadePos *dst, const BlocadePos *src) {
  *dst = *src;
}

// ---------------------------------------------------------------------------
// Tường: truy cập + xung đột
// ---------------------------------------------------------------------------
static inline int fitsH(const BlocadePos *p, int slot) {
  return ((p->hLo & HCONF_LO[slot]) | (p->hHi & HCONF_HI[slot]) |
          (p->vLo & CROSS_LO[slot]) | (p->vHi & CROSS_HI[slot])) == 0;
}
static inline int fitsV(const BlocadePos *p, int slot) {
  return ((p->vLo & VCONF_LO[slot]) | (p->vHi & VCONF_HI[slot]) |
          (p->hLo & CROSS_LO[slot]) | (p->hHi & CROSS_HI[slot])) == 0;
}
static inline int hasH(const BlocadePos *p, int slot) {
  return slot < 32 ? (p->hLo & (1u << slot)) != 0 : (p->hHi & (1u << (slot - 32))) != 0;
}
static inline int hasV(const BlocadePos *p, int slot) {
  return slot < 32 ? (p->vLo & (1u << slot)) != 0 : (p->vHi & (1u << (slot - 32))) != 0;
}
static void toggleH(BlocadePos *p, int slot) {
  if (slot < 32) p->hLo ^= (1u << slot); else p->hHi ^= (1u << (slot - 32));
  p->bu[0] ^= HU0[slot]; p->bu[1] ^= HU1[slot]; p->bu[2] ^= HU2[slot];
  p->bd[0] ^= HD0[slot]; p->bd[1] ^= HD1[slot]; p->bd[2] ^= HD2[slot];
}
static void toggleV(BlocadePos *p, int slot) {
  if (slot < 32) p->vLo ^= (1u << slot); else p->vHi ^= (1u << (slot - 32));
  p->bl[0] ^= VL0[slot]; p->bl[1] ^= VL1[slot]; p->bl[2] ^= VL2[slot];
  p->br[0] ^= VR0[slot]; p->br[1] ^= VR1[slot]; p->br[2] ^= VR2[slot];
}

// ---------------------------------------------------------------------------
// BFS bitmask (hàm nóng nhất — port 1:1 từ rules.mjs)
// ---------------------------------------------------------------------------
static inline int stepBlocked(const BlocadePos *p, int cell, int dir) {
  int w = cell / 27;
  uint32_t bit = 1u << (cell - 27 * w);
  if (dir == 0) return (p->bu[w] & bit) != 0;
  if (dir == 1) return (p->bd[w] & bit) != 0;
  if (dir == 2) return (p->bl[w] & bit) != 0;
  return (p->br[w] & bit) != 0;
}

static inline int bfsDistImpl(const BlocadePos *p, int cell, int goalRow) {  const uint32_t *bu = p->bu, *bd = p->bd, *bl = p->bl, *br = p->br;
  int w = cell / 27;
  int off = cell - 27 * w;
  uint32_t f0 = 0, f1 = 0, f2 = 0;
  if (w == 0) f0 = 1u << off; else if (w == 1) f1 = 1u << off; else f2 = 1u << off;

  uint32_t goalMask = goalRow == 0 ? 0x1ffu : (0x1ffu << 18);
  uint32_t v0 = f0, v1 = f1, v2 = f2;
  int d = 0;

  if (goalRow == 0) {
    for (;;) {
      if (f0 & goalMask) return d;
      d++;
      uint32_t u0 = ((f0 & ~bu[0]) >> 9) | (((f1 & ~bu[1]) & 0x1ffu) << 18);
      uint32_t u1 = ((f1 & ~bu[1]) >> 9) | (((f2 & ~bu[2]) & 0x1ffu) << 18);
      uint32_t u2 = (f2 & ~bu[2]) >> 9;
      uint32_t dn0 = ((f0 & ~bd[0]) << 9) & M27;
      uint32_t dn1 = (((f1 & ~bd[1]) << 9) & M27) | ((f0 & ~bd[0]) >> 18);
      uint32_t dn2 = (((f2 & ~bd[2]) << 9) & M27) | ((f1 & ~bd[1]) >> 18);
      uint32_t l0 = ((f0 & ~bl[0]) >> 1) & NC8;
      uint32_t l1 = ((f1 & ~bl[1]) >> 1) & NC8;
      uint32_t l2 = ((f2 & ~bl[2]) >> 1) & NC8;
      uint32_t r0 = ((f0 & ~br[0]) << 1) & NC0;
      uint32_t r1 = ((f1 & ~br[1]) << 1) & NC0;
      uint32_t r2 = ((f2 & ~br[2]) << 1) & NC0;
      f0 = (u0 | dn0 | l0 | r0) & ~v0;
      f1 = (u1 | dn1 | l1 | r1) & ~v1;
      f2 = (u2 | dn2 | l2 | r2) & ~v2;
      if ((f0 | f1 | f2) == 0) return -1;
      v0 |= f0; v1 |= f1; v2 |= f2;
    }
  } else {
    for (;;) {
      if (f2 & goalMask) return d;
      d++;
      uint32_t u0 = ((f0 & ~bu[0]) >> 9) | (((f1 & ~bu[1]) & 0x1ffu) << 18);
      uint32_t u1 = ((f1 & ~bu[1]) >> 9) | (((f2 & ~bu[2]) & 0x1ffu) << 18);
      uint32_t u2 = (f2 & ~bu[2]) >> 9;
      uint32_t dn0 = ((f0 & ~bd[0]) << 9) & M27;
      uint32_t dn1 = (((f1 & ~bd[1]) << 9) & M27) | ((f0 & ~bd[0]) >> 18);
      uint32_t dn2 = (((f2 & ~bd[2]) << 9) & M27) | ((f1 & ~bd[1]) >> 18);
      uint32_t l0 = ((f0 & ~bl[0]) >> 1) & NC8;
      uint32_t l1 = ((f1 & ~bl[1]) >> 1) & NC8;
      uint32_t l2 = ((f2 & ~bl[2]) >> 1) & NC8;
      uint32_t r0 = ((f0 & ~br[0]) << 1) & NC0;
      uint32_t r1 = ((f1 & ~br[1]) << 1) & NC0;
      uint32_t r2 = ((f2 & ~br[2]) << 1) & NC0;
      f0 = (u0 | dn0 | l0 | r0) & ~v0;
      f1 = (u1 | dn1 | l1 | r1) & ~v1;
      f2 = (u2 | dn2 | l2 | r2) & ~v2;
      if ((f0 | f1 | f2) == 0) return -1;
      v0 |= f0; v1 |= f1; v2 |= f2;
    }
  }
}

// ---------------------------------------------------------------------------
// Nước đi quân (genPawnMoves)
// ---------------------------------------------------------------------------
static inline int genPawnMovesImpl(const BlocadePos *p, int side, int *out) {
  int from = side == 0 ? p->p0 : p->p1;
  int opp = side == 0 ? p->p1 : p->p0;
  int fr = from / 9, fc = from - fr * 9;
  int n = 0;
  static const int DR[4] = {-1, 1, 0, 0};
  static const int DC[4] = {0, 0, -1, 1};
  for (int d = 0; d < 4; d++) {
    int nr = fr + DR[d], nc = fc + DC[d];
    if (nr < 0 || nr > 8 || nc < 0 || nc > 8) continue;
    int ncell = nr * 9 + nc;
    if (ncell == opp) {
      if (!stepBlocked(p, from, d)) {
        int br = nr + DR[d], bc = nc + DC[d];
        if (br >= 0 && br <= 8 && bc >= 0 && bc <= 8 && !stepBlocked(p, opp, d)) {
          out[n++] = br * 9 + bc + 1;
          continue;
        }
        if (d < 2) {
          for (int sd = 2; sd <= 3; sd++) {
            int sr = nr + DR[sd], sc = nc + DC[sd];
            if (sr < 0 || sr > 8 || sc < 0 || sc > 8) continue;
            int s = sr * 9 + sc;
            if (s == from) continue;
            if (!stepBlocked(p, opp, sd)) out[n++] = s + 1;
          }
        } else {
          for (int sd = 0; sd <= 1; sd++) {
            int sr = nr + DR[sd], sc = nc + DC[sd];
            if (sr < 0 || sr > 8 || sc < 0 || sc > 8) continue;
            int s = sr * 9 + sc;
            if (s == from) continue;
            if (!stepBlocked(p, opp, sd)) out[n++] = s + 1;
          }
        }
      }
      continue;
    }
    if (!stepBlocked(p, from, d)) out[n++] = ncell + 1;
  }
  return n;
}

// wrapper đo (chỉ khi BC_PROFILE)
#ifdef BC_PROFILE
static int bfsDist(const BlocadePos *p, int cell, int goalRow) {
  PROFILE_ENTER(bfs);
  int r = bfsDistImpl(p, cell, goalRow);
  PROFILE_EXIT(bfs);
  return r;
}
static int genPawnMoves(const BlocadePos *p, int side, int *out) {
  PROFILE_ENTER(pawn);
  int r = genPawnMovesImpl(p, side, out);
  PROFILE_EXIT(pawn);
  return r;
}
#else
#define bfsDist bfsDistImpl
#define genPawnMoves genPawnMovesImpl
#endif

// ---------------------------------------------------------------------------
// bfsPath (path tường) + blockingSlots
// ---------------------------------------------------------------------------
// scratch _Thread_local: mỗi luồng search một bản riêng (an toàn khi chạy song song)
static _Thread_local int _pSeen[81];
static _Thread_local int _pSeenGen = 0;
static _Thread_local int16_t _pParent[81];
static _Thread_local int32_t _pQ[81];

static inline int bfsPath(const BlocadePos *p, int cell, int goalRow, int16_t *out) {
  if (cell / 9 == goalRow) { out[0] = cell; return 1; }
  _pSeenGen++;
  int *seen = _pSeen;
  int16_t *parent = _pParent;
  int32_t *q = _pQ;
  int qh = 0, qt = 0;
  q[qt++] = cell; seen[cell] = _pSeenGen; parent[cell] = -1;
  int goalCell = -1;
  while (qh < qt) {
    int cur = q[qh++];
    int r = cur / 9, c = cur - r * 9;
    if (r == goalRow) { goalCell = cur; break; }
    if (r > 0) { int n = cur - 9; if (seen[n] != _pSeenGen && !stepBlocked(p, cur, 0)) { seen[n] = _pSeenGen; parent[n] = cur; q[qt++] = n; } }
    if (r < 8) { int n = cur + 9; if (seen[n] != _pSeenGen && !stepBlocked(p, cur, 1)) { seen[n] = _pSeenGen; parent[n] = cur; q[qt++] = n; } }
    if (c > 0) { int n = cur - 1; if (seen[n] != _pSeenGen && !stepBlocked(p, cur, 2)) { seen[n] = _pSeenGen; parent[n] = cur; q[qt++] = n; } }
    if (c < 8) { int n = cur + 1; if (seen[n] != _pSeenGen && !stepBlocked(p, cur, 3)) { seen[n] = _pSeenGen; parent[n] = cur; q[qt++] = n; } }
  }
  if (goalCell < 0) return 0;
  int len = 0;
  for (int x = goalCell; x != -1; x = parent[x]) len++;
  int x = goalCell;
  for (int i = len - 1; i >= 0; i--) { out[i] = x; x = parent[x]; }
  return len;
}

static inline int blockingSlots(int a, int b, int *outSlots) {
  int ar = a / 9, ac = a - ar * 9;
  int n = 0;
  if (b == a - 9) {
    int r = ar - 1;
    if (ac <= 7) outSlots[n++] = r * 8 + ac;
    if (ac >= 1) outSlots[n++] = r * 8 + ac - 1;
  } else if (b == a + 9) {
    int r = ar;
    if (ac <= 7) outSlots[n++] = r * 8 + ac;
    if (ac >= 1) outSlots[n++] = r * 8 + ac - 1;
  } else if (b == a - 1) {
    int c = ac - 1;
    if (ar <= 7) outSlots[n++] = 64 + ar * 8 + c;
    if (ar >= 1) outSlots[n++] = 64 + (ar - 1) * 8 + c;
  } else {
    int c = ac;
    if (ar <= 7) outSlots[n++] = 64 + ar * 8 + c;
    if (ar >= 1) outSlots[n++] = 64 + (ar - 1) * 8 + c;
  }
  return n;
}

// ---------------------------------------------------------------------------
// makeMove / unmakeMove
// ---------------------------------------------------------------------------
int bc_make_move(BlocadePos *p, int move) {
  int side = p->turn;
  if (move < 128) {
    int to = move - 1;
    int from = side == 0 ? p->p0 : p->p1;
    if (side == 0) {
      p->p0 = to;
      p->hashLo ^= ZP0_L[from] ^ ZP0_L[to];
      p->hashHi ^= ZP0_H[from] ^ ZP0_H[to];
    } else {
      p->p1 = to;
      p->hashLo ^= ZP1_L[from] ^ ZP1_L[to];
      p->hashHi ^= ZP1_H[from] ^ ZP1_H[to];
    }
    p->turn = 1 - side;
    p->hashLo ^= ZT_L; p->hashHi ^= ZT_H;
    p->moveCount++;
    return from;
  } else {
    int w = move - 128;
    int orient = w >> 6;
    int slot = w & 63;
    if (orient == 0) { toggleH(p, slot); p->hashLo ^= ZH_L[slot]; p->hashHi ^= ZH_H[slot]; }
    else { toggleV(p, slot); p->hashLo ^= ZV_L[slot]; p->hashHi ^= ZV_H[slot]; }
    if (side == 0) {
      p->w0--;
      p->hashLo ^= ZW0_L[p->w0 + 1] ^ ZW0_L[p->w0];
      p->hashHi ^= ZW0_H[p->w0 + 1] ^ ZW0_H[p->w0];
    } else {
      p->w1--;
      p->hashLo ^= ZW1_L[p->w1 + 1] ^ ZW1_L[p->w1];
      p->hashHi ^= ZW1_H[p->w1 + 1] ^ ZW1_H[p->w1];
    }
    p->turn = 1 - side;
    p->hashLo ^= ZT_L; p->hashHi ^= ZT_H;
    p->moveCount++;
    return 0;
  }
}

void bc_unmake_move(BlocadePos *p, int move, int undo) {
  int side = 1 - p->turn;
  p->turn = side;
  p->hashLo ^= ZT_L; p->hashHi ^= ZT_H;
  p->moveCount--;
  if (move < 128) {
    int to = move - 1;
    int from = undo;
    if (side == 0) {
      p->p0 = from;
      p->hashLo ^= ZP0_L[from] ^ ZP0_L[to];
      p->hashHi ^= ZP0_H[from] ^ ZP0_H[to];
    } else {
      p->p1 = from;
      p->hashLo ^= ZP1_L[from] ^ ZP1_L[to];
      p->hashHi ^= ZP1_H[from] ^ ZP1_H[to];
    }
  } else {
    int w = move - 128;
    int orient = w >> 6;
    int slot = w & 63;
    if (orient == 0) { toggleH(p, slot); p->hashLo ^= ZH_L[slot]; p->hashHi ^= ZH_H[slot]; }
    else { toggleV(p, slot); p->hashLo ^= ZV_L[slot]; p->hashHi ^= ZV_H[slot]; }
    if (side == 0) {
      p->w0++;
      p->hashLo ^= ZW0_L[p->w0 - 1] ^ ZW0_L[p->w0];
      p->hashHi ^= ZW0_H[p->w0 - 1] ^ ZW0_H[p->w0];
    } else {
      p->w1++;
      p->hashLo ^= ZW1_L[p->w1 - 1] ^ ZW1_L[p->w1];
      p->hashHi ^= ZW1_H[p->w1 - 1] ^ ZW1_H[p->w1];
    }
  }
}

// ---------------------------------------------------------------------------
// Ký hiệu nước đi / ô / FEN
// ---------------------------------------------------------------------------
static void cellName(int cell, char *out) {
  int r = cell / 9, c = cell - r * 9;
  out[0] = FILES[c];
  out[1] = (char)('1' + (8 - r));  // rank = 9 - r
  out[2] = 0;
}

int bc_parse_square(const char *s) {
  if (!s || !s[0] || !s[1]) return -1;
  char c0 = s[0], c1 = s[1];
  if (c0 < 'a' || c0 > 'i' || c1 < '1' || c1 > '9') return -1;
  int c = c0 - 'a';
  int rank = c1 - '0';
  return (9 - rank) * 9 + c;
}

int bc_parse_move(const char *text) {
  if (!text) return -1;
  int len = (int)strlen(text);
  if (len == 2) {
    int sq = bc_parse_square(text);
    if (sq < 0) return -1;
    return sq + 1;
  }
  if (len == 3) {
    char a = text[0], b = text[1], o = text[2];
    if (a < 'a' || a > 'i' || b < '1' || b > '9') return -1;
    if (o != 'h' && o != 'v') return -1;
    int c = a - 'a';
    int rank = b - '0';
    int r = (9 - rank) - 1;
    if (r < 0 || r > 7) return -1;
    int orient = o == 'h' ? 0 : 1;
    return 128 + orient * 64 + r * 8 + c;
  }
  return -1;
}

void bc_move_to_text(int move, char *out) {
  if (move < 128) { cellName(move - 1, out); return; }
  int w = move - 128;
  int orient = w >> 6;
  int slot = w & 63;
  int anchor = (slot >> 3) + 1;
  int c = slot & 7;
  cellName(anchor * 9 + c, out);
  out[2] = orient == 0 ? 'h' : 'v';
  out[3] = 0;
}

void bc_pos_to_fen(const BlocadePos *p, char *out) {
  char *q = out;
  cellName(p->p0, q); q += strlen(q); *q++ = ' ';
  cellName(p->p1, q); q += strlen(q);
  q += sprintf(q, " %d %d %d |", p->w0, p->w1, p->turn);
  int first = 1;
  for (int i = 0; i < 64; i++) {
    if (hasH(p, i)) { if (!first) *q++ = ','; first = 0; bc_move_to_text(128 + i, q); q += strlen(q); }
    if (hasV(p, i)) { if (!first) *q++ = ','; first = 0; bc_move_to_text(192 + i, q); q += strlen(q); }
  }
  *q = 0;
}

int bc_fen_to_pos(const char *fen, BlocadePos *p) {
  char buf[256];
  strncpy(buf, fen, sizeof(buf) - 1);
  buf[sizeof(buf) - 1] = 0;
  char *bar = strchr(buf, '|');
  if (bar) *bar = 0;
  char *parts[5];
  int np = 0;
  char *tok = strtok(buf, " \t");
  while (tok && np < 5) { parts[np++] = tok; tok = strtok(NULL, " \t"); }
  if (np < 5) return 0;
  bc_new_game(p);
  p->p0 = bc_parse_square(parts[0]);
  p->p1 = bc_parse_square(parts[1]);
  p->w0 = atoi(parts[2]);
  p->w1 = atoi(parts[3]);
  p->turn = atoi(parts[4]);
  if (p->p0 < 0 || p->p1 < 0) return 0;
  p->hLo = p->hHi = p->vLo = p->vHi = 0;
  memset(p->bu, 0, sizeof(p->bu)); memset(p->bd, 0, sizeof(p->bd));
  memset(p->bl, 0, sizeof(p->bl)); memset(p->br, 0, sizeof(p->br));
  if (bar) {
    char *w = strtok(bar + 1, ",");
    while (w) {
      char t[8]; strncpy(t, w, 7); t[7] = 0;
      // bỏ khoảng trắng đầu/cuối
      char *s = t, *e = t + strlen(t) - 1;
      while (*s == ' ' || *s == '\t') s++;
      while (e > s && (*e == ' ' || *e == '\t' || *e == '\r' || *e == '\n')) *e-- = 0;
      int mv = bc_parse_move(s);
      if (mv < 128) return 0;
      if (mv < 192) toggleH(p, mv - 128); else toggleV(p, mv - 192);
      w = strtok(NULL, ",");
    }
  }
  p->moveCount = (p->hLo || p->hHi || p->vLo || p->vHi) ? 2 : 0;
  resetHash(p);
  return 1;
}

// ---------------------------------------------------------------------------
// legalMoves đầy đủ (test)
// ---------------------------------------------------------------------------
int bc_legal_moves(const BlocadePos *p, int *out) {
  int n = 0;
  int side = p->turn;
  n += genPawnMoves(p, side, out);
  if ((side == 0 ? p->w0 : p->w1) > 0) {
    for (int slot = 0; slot < 64; slot++) {
      if (fitsH(p, slot)) {
        toggleH((BlocadePos *)p, slot);
        int ok = bfsDist(p, p->p0, 0) >= 0 && bfsDist(p, p->p1, 8) >= 0;
        toggleH((BlocadePos *)p, slot);
        if (ok) out[n++] = 128 + slot;
      }
      if (fitsV(p, slot)) {
        toggleV((BlocadePos *)p, slot);
        int ok = bfsDist(p, p->p0, 0) >= 0 && bfsDist(p, p->p1, 8) >= 0;
        toggleV((BlocadePos *)p, slot);
        if (ok) out[n++] = 192 + slot;
      }
    }
  }
  return n;
}

#include "engine_c_search.inc"
