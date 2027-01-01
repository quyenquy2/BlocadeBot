// ============================================================================
//  engine_c_search.inc — eval + race tablebase + search (port từ eval.mjs,
//  race.mjs, search.mjs). Được include vào engine_c.c.
// ============================================================================

// ---------------------------------------------------------------------------
// EVAL
// ---------------------------------------------------------------------------
#define P_RACE 100
#define P_WALL_UNIT 90
#define P_WALL_NEAR 6
#define P_PROX_START 6
#define P_WALL_UNIT_MIN 40
#define P_WALL_UNIT_MAX 160
#define P_GATES_W 6
#define P_GATES_CAP 5
#define P_GATES_MIN 0
#define P_RACE_WIN 9000

static uint8_t POP16[1 << 16];

static void initPop16Once(void) {
  for (int i = 1; i < (1 << 16); i++) POP16[i] = POP16[i >> 1] + (i & 1);
}
static void initPop16(void) {
  static pthread_once_t once = PTHREAD_ONCE_INIT;
  pthread_once(&once, initPop16Once);
}

static uint32_t rowBits(uint32_t hLo, uint32_t hHi, int rr) {
  int sh = rr * 8;
  if (sh == 0) return hLo & 0xff;
  if (sh < 32) return ((hLo >> sh) | (sh > 24 ? (hHi << (32 - sh)) : 0)) & 0xff;
  return (hHi >> (sh - 32)) & 0xff;
}

static int gatesFor(const BlocadePos *p, int cell, int goalRow) {
  int r0 = cell / 9;
  uint32_t hLo = p->hLo, hHi = p->hHi;
  int minG = 9;
  if (goalRow == 0) {
    for (int rr = r0 - 1; rr >= 0; rr--) {
      uint32_t bits = rowBits(hLo, hHi, rr);
      uint32_t covered = (bits | (bits << 1)) & 0x1ff;
      int open = 9 - POP16[covered];
      if (open < minG) { minG = open; if (minG == 0) break; }
    }
  } else {
    for (int rr = r0; rr <= 7; rr++) {
      uint32_t bits = rowBits(hLo, hHi, rr);
      uint32_t covered = (bits | (bits << 1)) & 0x1ff;
      int open = 9 - POP16[covered];
      if (open < minG) { minG = open; if (minG == 0) break; }
    }
  }
  return minG;
}

// race tablebase (port race.mjs)
#define RACE_NS (81 * 81 * 2)

typedef struct {
  int win;
  int d2w;
} RaceResult;

static uint8_t *makeBlockedC(uint32_t hLo, uint32_t hHi, uint32_t vLo, uint32_t vHi) {
  uint32_t bu[3] = {0, 0, 0}, bd[3] = {0, 0, 0}, bl[3] = {0, 0, 0}, br[3] = {0, 0, 0};
  uint8_t *blocked = (uint8_t *)malloc(81 * 4);
  for (int i = 0; i < 64; i++) {
    int r = i >> 3, c = i & 7;
    int hBit = i < 32 ? ((hLo >> i) & 1) : ((hHi >> (i - 32)) & 1);
    int vBit = i < 32 ? ((vLo >> i) & 1) : ((vHi >> (i - 32)) & 1);
    if (hBit) {
      int w = ((r + 1) * 9 + c) / 27; bu[w] |= 1u << ((r + 1) * 9 + c - w * 27);
      w = ((r + 1) * 9 + c + 1) / 27; bu[w] |= 1u << ((r + 1) * 9 + c + 1 - w * 27);
      w = (r * 9 + c) / 27; bd[w] |= 1u << (r * 9 + c - w * 27);
      w = (r * 9 + c + 1) / 27; bd[w] |= 1u << (r * 9 + c + 1 - w * 27);
    }
    if (vBit) {
      int w = (r * 9 + c + 1) / 27; bl[w] |= 1u << (r * 9 + c + 1 - w * 27);
      w = ((r + 1) * 9 + c + 1) / 27; bl[w] |= 1u << ((r + 1) * 9 + c + 1 - w * 27);
      w = (r * 9 + c) / 27; br[w] |= 1u << (r * 9 + c - w * 27);
      w = ((r + 1) * 9 + c) / 27; br[w] |= 1u << ((r + 1) * 9 + c - w * 27);
    }
  }
  for (int cell = 0; cell < 81; cell++) {
    int w = cell / 27;
    uint32_t bit = 1u << (cell - w * 27);
    blocked[cell * 4 + 0] = (bu[w] & bit) ? 1 : 0;
    blocked[cell * 4 + 1] = (bd[w] & bit) ? 1 : 0;
    blocked[cell * 4 + 2] = (bl[w] & bit) ? 1 : 0;
    blocked[cell * 4 + 3] = (br[w] & bit) ? 1 : 0;
  }
  return blocked;
}

static int pawnTargetsC(int my, int opp, const uint8_t *blocked, int *out) {
  int n = 0;
  static const int DIRS[4][2] = {{-1, 0}, {1, 0}, {0, -1}, {0, 1}};
  int r = my / 9, c = my - r * 9;
  for (int d = 0; d < 4; d++) {
    int nr = r + DIRS[d][0], nc = c + DIRS[d][1];
    if (nr < 0 || nr > 8 || nc < 0 || nc > 8) continue;
    int cell = nr * 9 + nc;
    if (cell == opp) {
      if (!blocked[my * 4 + d]) {
        int br = nr + DIRS[d][0], bc = nc + DIRS[d][1];
        if (br >= 0 && br <= 8 && bc >= 0 && bc <= 8 && !blocked[opp * 4 + d]) {
          out[n++] = br * 9 + bc;
          continue;
        }
        if (d < 2) {
          for (int sd = 2; sd <= 3; sd++) {
            int sr = nr + DIRS[sd][0], sc = nc + DIRS[sd][1];
            if (sr < 0 || sr > 8 || sc < 0 || sc > 8) continue;
            int s = sr * 9 + sc;
            if (s == my) continue;
            int sideDir = DIRS[sd][0] != 0 ? (DIRS[sd][0] == -1 ? 0 : 1) : (DIRS[sd][1] == -1 ? 2 : 3);
            if (!blocked[opp * 4 + sideDir]) out[n++] = s;
          }
        } else {
          for (int sd = 0; sd <= 1; sd++) {
            int sr = nr + DIRS[sd][0], sc = nc + DIRS[sd][1];
            if (sr < 0 || sr > 8 || sc < 0 || sc > 8) continue;
            int s = sr * 9 + sc;
            if (s == my) continue;
            int sideDir = DIRS[sd][0] != 0 ? (DIRS[sd][0] == -1 ? 0 : 1) : (DIRS[sd][1] == -1 ? 2 : 3);
            if (!blocked[opp * 4 + sideDir]) out[n++] = s;
          }
        }
      }
      continue;
    }
    if (!blocked[my * 4 + d]) out[n++] = cell;
  }
  return n;
}

static int reverseCandidatesC(int x, int y, const uint8_t *blocked, int *out) {
  int n = 0;
  static const int DIRS[4][2] = {{-1, 0}, {1, 0}, {0, -1}, {0, 1}};
  int xr = x / 9, xc = x - xr * 9;
  for (int d = 0; d < 4; d++) {
    int nr = xr + DIRS[d][0], nc = xc + DIRS[d][1];
    if (nr < 0 || nr > 8 || nc < 0 || nc > 8) continue;
    int p = nr * 9 + nc;
    if (p == y) continue;
    int rev = d ^ 1;
    if (!blocked[p * 4 + rev]) out[n++] = p;
  }
  if (abs(xr - (y / 9)) + abs(xc - (y % 9)) == 1) {
    int yr = y / 9, yc = y % 9;
    int p = (2 * yr - xr) * 9 + (2 * yc - xc);
    if (p >= 0 && p < 81 && p != y && p != x) {
      int dirPY = (p % 9) == (y % 9) ? (p < y ? 1 : 0) : (p < y ? 3 : 2);
      int dirYX = (x % 9) == (y % 9) ? (x < y ? 0 : 1) : (x < y ? 2 : 3);
      if (!blocked[p * 4 + dirPY] && !blocked[y * 4 + dirYX]) out[n++] = p;
    }
  }
  {
    int yr = y / 9, yc = y % 9;
    for (int d = 0; d < 4; d++) {
      int pr = yr - DIRS[d][0], pc = yc - DIRS[d][1];
      if (pr < 0 || pr > 8 || pc < 0 || pc > 8) continue;
      int p = pr * 9 + pc;
      if (p == y) continue;
      if (blocked[p * 4 + d]) continue;
      for (int sgn = -1; sgn <= 1; sgn += 2) {
        int sr, sc;
        if (d < 2) { sr = yr; sc = yc + sgn; }
        else { sr = yr + sgn; sc = yc; }
        if (sr < 0 || sr > 8 || sc < 0 || sc > 8) continue;
        int xcand = sr * 9 + sc;
        if (xcand != x || xcand == p) continue;
        int sideDir = d < 2 ? (sgn == -1 ? 2 : 3) : (sgn == -1 ? 0 : 1);
        if (!blocked[y * 4 + sideDir]) out[n++] = p;
      }
    }
  }
  return n;
}

typedef struct {
  int8_t *res;
  int16_t *d2w;
} RaceTbl;

typedef struct RaceCacheEnt {
  uint32_t hLo, hHi, vLo, vHi;
  RaceTbl tbl;
} RaceCacheEnt;

static RaceCacheEnt raceCache[16];
static int raceCacheSize = 0;
static pthread_mutex_t raceMutex = PTHREAD_MUTEX_INITIALIZER;

static RaceTbl solveRaceC(uint32_t hLo, uint32_t hHi, uint32_t vLo, uint32_t vHi) {
  const uint8_t *blocked = makeBlockedC(hLo, hHi, vLo, vHi);
  int8_t *res = (int8_t *)malloc(RACE_NS);
  int16_t *d2w = (int16_t *)malloc(RACE_NS * 2);
  uint8_t *outdeg = (uint8_t *)malloc(RACE_NS);
  int16_t *maxWin = (int16_t *)malloc(RACE_NS * 2);
  int32_t *queue = (int32_t *)malloc(RACE_NS * 4);
  int *tmp = (int *)malloc(128 * 4);
  int *revTmp = (int *)malloc(128 * 4);
  int *verTmp = (int *)malloc(128 * 4);
  memset(res, 0, RACE_NS);
  memset(d2w, 0, RACE_NS * 2);
  memset(outdeg, 0, RACE_NS);
  memset(maxWin, 0, RACE_NS * 2);
  int qh = 0, qt = 0;

  for (int g = 0; g < 81; g++) {
    int gr = g / 9;
    if (gr == 0) continue;
    for (int r = 0; r < 81; r++) {
      int rr = r / 9;
      if (rr == 8 || g == r) continue;
      for (int t = 0; t < 2; t++) {
        int id = (g * 81 + r) * 2 + t;
        int my = t == 0 ? g : r;
        int opp = t == 0 ? r : g;
        int k = pawnTargetsC(my, opp, blocked, tmp);
        int winNow = 0;
        for (int i = 0; i < k; i++) if ((tmp[i] / 9) == (t == 0 ? 0 : 8)) { winNow = 1; break; }
        if (winNow) { res[id] = 1; d2w[id] = 1; queue[qt++] = id; continue; }
        outdeg[id] = (uint8_t)k;
        if (k == 0) { res[id] = -1; d2w[id] = 1; queue[qt++] = id; continue; }
      }
    }
  }

  while (qh < qt) {
    int cur = queue[qh++];
    int v = res[cur];
    int t = cur & 1;
    int rest = cur >> 1;
    int r = rest % 81, g = rest / 81;
    if (t == 1) {
      int n = reverseCandidatesC(g, r, blocked, revTmp);
      for (int i = 0; i < n; i++) {
        int p = revTmp[i];
        if (p == r || (p / 9) == 0) continue;
        int pid = (p * 81 + r) * 2;
        if (res[pid] != 0) continue;
        int k = pawnTargetsC(p, r, blocked, verTmp);
        int ok = 0;
        for (int j = 0; j < k; j++) if (verTmp[j] == g) { ok = 1; break; }
        if (!ok) continue;
        if (v < 0) { res[pid] = 1; d2w[pid] = d2w[cur] + 1; queue[qt++] = pid; }
        else if (v > 0) {
          if (d2w[cur] > maxWin[pid]) maxWin[pid] = d2w[cur];
          if (--outdeg[pid] == 0) { res[pid] = -1; d2w[pid] = maxWin[pid] + 1; queue[qt++] = pid; }
        }
      }
    } else {
      int n = reverseCandidatesC(r, g, blocked, revTmp);
      for (int i = 0; i < n; i++) {
        int p = revTmp[i];
        if (p == g || (p / 9) == 8) continue;
        int pid = (g * 81 + p) * 2 + 1;
        if (res[pid] != 0) continue;
        int k = pawnTargetsC(p, g, blocked, verTmp);
        int ok = 0;
        for (int j = 0; j < k; j++) if (verTmp[j] == r) { ok = 1; break; }
        if (!ok) continue;
        if (v < 0) { res[pid] = 1; d2w[pid] = d2w[cur] + 1; queue[qt++] = pid; }
        else if (v > 0) {
          if (d2w[cur] > maxWin[pid]) maxWin[pid] = d2w[cur];
          if (--outdeg[pid] == 0) { res[pid] = -1; d2w[pid] = maxWin[pid] + 1; queue[qt++] = pid; }
        }
      }
    }
  }
  free((void *)blocked); free(outdeg); free(maxWin); free(queue); free(tmp); free(revTmp); free(verTmp);
  RaceTbl tb = { res, d2w };
  return tb;
}

// Bảng race cho cấu hình tường — PHẢI gọi TRONG KHI GIỮ raceMutex (caller tự lock).
// Trả con trỏ ổn định tới entry trong cache: vì cả tra lẫn dùng đều trong lock,
// thread khác không thể evict + free khi mình đang dùng (fix use-after-free).
static RaceTbl *raceForCLocked(uint32_t hLo, uint32_t hHi, uint32_t vLo, uint32_t vHi) {
  for (int i = 0; i < raceCacheSize; i++)
    if (raceCache[i].hLo == hLo && raceCache[i].hHi == hHi && raceCache[i].vLo == vLo && raceCache[i].vHi == vHi)
      return &raceCache[i].tbl;
  RaceTbl tb = solveRaceC(hLo, hHi, vLo, vHi);
  if (raceCacheSize < 16) {
    raceCache[raceCacheSize].hLo = hLo; raceCache[raceCacheSize].hHi = hHi;
    raceCache[raceCacheSize].vLo = vLo; raceCache[raceCacheSize].vHi = vHi;
    raceCache[raceCacheSize].tbl = tb;
    return &raceCache[raceCacheSize++].tbl;
  }
  free(raceCache[0].tbl.res); free(raceCache[0].tbl.d2w);
  memmove(&raceCache[0], &raceCache[1], sizeof(RaceCacheEnt) * 15);
  raceCache[15].hLo = hLo; raceCache[15].hHi = hHi;
  raceCache[15].vLo = vLo; raceCache[15].vHi = vHi;
  raceCache[15].tbl = tb;
  return &raceCache[15].tbl;
}

static RaceResult raceResultC(const BlocadePos *p) {
  pthread_mutex_lock(&raceMutex);
  RaceTbl *tbl = raceForCLocked(p->hLo, p->hHi, p->vLo, p->vHi);
  int id = (p->p0 * 81 + p->p1) * 2 + p->turn;
  int v = tbl->res[id];
  RaceResult rr = { v, v == 0 ? 0 : tbl->d2w[id] };
  pthread_mutex_unlock(&raceMutex);
  return rr;
}

// evaluate(pos, d0, d1)
static int evaluateCImpl(const BlocadePos *p, int d0, int d1) {
  int me = p->turn;
  int dm = me == 0 ? d0 : d1;
  int dO = me == 0 ? d1 : d0;
  int wm = me == 0 ? p->w0 : p->w1;
  int wO = me == 0 ? p->w1 : p->w0;

  if (wm == 0 && wO == 0) {
    RaceResult rr = raceResultC(p);
    if (rr.win == 0) return 0;
    int k = rr.d2w > 1 ? rr.d2w : 1;
    return rr.win > 0 ? (P_RACE_WIN - k) : -(P_RACE_WIN - k);
  }

  int score = P_RACE * (dO - dm);
  int near = dm < dO ? dm : dO;
  int unit = P_WALL_UNIT + P_WALL_NEAR * (P_PROX_START - near > 0 ? P_PROX_START - near : 0);
  if (unit < P_WALL_UNIT_MIN) unit = P_WALL_UNIT_MIN;
  if (unit > P_WALL_UNIT_MAX) unit = P_WALL_UNIT_MAX;
  score += unit * (wm - wO);

  int myCell = me == 0 ? p->p0 : p->p1;
  int oppCell = me == 0 ? p->p1 : p->p0;
  int gm = gatesFor(p, myCell, me == 0 ? 0 : 8);
  int go = gatesFor(p, oppCell, me == 0 ? 8 : 0);
  if (gm > P_GATES_CAP) gm = P_GATES_CAP;
  if (go > P_GATES_CAP) go = P_GATES_CAP;
  if (gm < P_GATES_MIN) gm = P_GATES_MIN;
  if (go < P_GATES_MIN) go = P_GATES_MIN;
  score += P_GATES_W * (gm - go);

  return score;
}

#ifdef BC_PROFILE
static int evaluateC(const BlocadePos *p, int d0, int d1) {
  PROFILE_ENTER(eval);
  int r = evaluateCImpl(p, d0, d1);
  PROFILE_EXIT(eval);
  return r;
}
#else
#define evaluateC evaluateCImpl
#endif

// ---------------------------------------------------------------------------
// SEARCH
// ---------------------------------------------------------------------------
// Transposition table DÙNG CHUNG giữa các luồng Lazy SMP.
// An toàn "benign race": ghi các field trước, ghi KEY CUỐI (release); đọc thì
// đọc key đầu (acquire) rồi validate — race chỉ gây mất entry, không bao giờ
// dùng sai (key không khớp -> bỏ qua). move/score/depth/flag có thể đọc torn
// nhưng chỉ dùng khi key khớp — vì key ghi sau cùng nên thấy key mới nghĩa là
// các field đã ghi xong (release/acquire pair).
typedef struct {
  uint32_t *keyLo, *keyHi;
  int32_t *move, *score;
  int8_t *depth;
  uint8_t *flag, *gen;
  uint16_t *seq;   // seqlock: writer CAS lẻ khi đang ghi, reader kiểm tra chẵn + không đổi
  uint32_t mask;
} SharedTT;

typedef struct {
  int maxDepth;
  int timeMs;
  int nodeLimit;
  int extDist;
  int maxExt;
  int tierBDeep, tierBMid, tierBShallow;
  int lmrStart, lmrLate;
  // tt dùng chung (các luồng)
  SharedTT *tt;
  uint8_t gen;
  uint32_t seed;   // != 0 -> làm lệch thứ tự nước gốc (Lazy SMP)
  // pool
  int32_t poolMoves[POOL_SIZE], poolScores[POOL_SIZE];
  int16_t poolOwn[POOL_SIZE], poolOpp[POOL_SIZE];
  int8_t poolKind[POOL_SIZE];
  int32_t pathLo[MAX_PLY + 2], pathHi[MAX_PLY + 2];
  int32_t hist[2 * 256];
  int32_t killer[MAX_PLY * 2 * 2];
  int histScale;
  // scratch
  int32_t pawnTmp[128]; int pawnTmpLen;
  int32_t slotTmp[4];
  int16_t pathTmpA[81], pathTmpB[81];
  uint32_t seen[128]; uint32_t seenGen;
  int32_t tierAList[128];
  int32_t tierBList[128], tierBScore[128];
  uint8_t nearArr[81]; uint32_t nearGen;
  // root arrays
  int32_t rootMoves[MAX_MOVES], rootStatic[MAX_MOVES], rootScore[MAX_MOVES];
  int16_t rootOwn[MAX_MOVES], rootOpp[MAX_MOVES];
  int8_t rootKind[MAX_MOVES];
  uint8_t rootSearched[MAX_MOVES];
  int32_t order[MAX_MOVES];
  // control
  int64_t nodes;
  double startTime, deadline;
  int stopped;
  jmp_buf jmp;
} Searcher;

static SharedTT *sharedTtNew(uint32_t bits) {
  SharedTT *tt = (SharedTT *)calloc(1, sizeof(SharedTT));
  size_t n = (size_t)1 << bits;
  tt->keyLo = (uint32_t *)calloc(n, 4);
  tt->keyHi = (uint32_t *)calloc(n, 4);
  tt->move = (int32_t *)calloc(n, 4);
  tt->score = (int32_t *)calloc(n, 4);
  tt->depth = (int8_t *)calloc(n, 1);
  tt->flag = (uint8_t *)calloc(n, 1);
  tt->gen = (uint8_t *)calloc(n, 1);
  tt->seq = (uint16_t *)calloc(n, 2);
  tt->mask = (uint32_t)((1u << bits) - 1);
  return tt;
}

static void sharedTtFree(SharedTT *tt) {
  if (!tt) return;
  free(tt->keyLo); free(tt->keyHi); free(tt->move); free(tt->score);
  free(tt->depth); free(tt->flag); free(tt->gen); free(tt->seq);
  free(tt);
}

static void searcherInit(Searcher *s, SharedTT *tt, uint32_t seed) {
  memset(s, 0, sizeof(*s));
  s->tt = tt;
  s->seed = seed;
  s->maxDepth = 20;
  s->timeMs = 1500;
  s->extDist = 2;
  s->maxExt = 6;
  s->tierBDeep = 14;
  s->tierBMid = 10;
  s->tierBShallow = 5;
  s->lmrStart = 4;
  s->lmrLate = 12;
  s->histScale = 10;
  s->gen = 1;
}

static void checkTime(Searcher *s) {
  if ((s->nodes & 511) == 0) {
    if (s->nodeLimit > 0 && s->nodes >= s->nodeLimit) { s->stopped = 1; longjmp(s->jmp, 1); }
    if (now_ms() > s->deadline) { s->stopped = 1; longjmp(s->jmp, 1); }
  }
}

// ---------- genWalls (port search.mjs genWalls) ----------
static inline void sortPool(Searcher *s, int off, int cnt) {
  int32_t *mv = s->poolMoves, *sc = s->poolScores;
  int16_t *own = s->poolOwn, *opp = s->poolOpp;
  int8_t *kind = s->poolKind;
  for (int i = 1; i < cnt; i++) {
    int m = mv[off + i], scv = sc[off + i], o = own[off + i], p = opp[off + i], k = kind[off + i];
    int j = i - 1;
    while (j >= 0 && sc[off + j] < scv) {
      mv[off + j + 1] = mv[off + j]; sc[off + j + 1] = sc[off + j];
      own[off + j + 1] = own[off + j]; opp[off + j + 1] = opp[off + j];
      kind[off + j + 1] = kind[off + j];
      j--;
    }
    mv[off + j + 1] = m; sc[off + j + 1] = scv; own[off + j + 1] = o; opp[off + j + 1] = p; kind[off + j + 1] = (int8_t)k;
  }
}

static int nearOk(const Searcher *s, int r, int c) {
  uint32_t g = s->nearGen & 0xff;
  return s->nearArr[r * 9 + c] == g || s->nearArr[r * 9 + c + 1] == g ||
         s->nearArr[(r + 1) * 9 + c] == g || s->nearArr[(r + 1) * 9 + c + 1] == g;
}

static int genWallsImpl(Searcher *s, BlocadePos *pos, int side, int dm, int dO, int off, int cnt, int kb, int depth, int ply) {
  int wLeft = side == 0 ? pos->w0 : pos->w1;
  if (wLeft <= 0) return cnt;
  int opp = 1 - side;
  int ownPawn = side == 0 ? pos->p0 : pos->p1;
  int oppPawn = side == 0 ? pos->p1 : pos->p0;
  int oppGoalRow = opp == 0 ? 0 : 8;
  int ownGoalRow = side == 0 ? 0 : 8;
  int histBase = side * 256;
  int kBase = (ply * 2 + side) * 2;
  int k0 = s->killer[kBase], k1 = s->killer[kBase + 1];

  int oppLen = bfsPath(pos, oppPawn, oppGoalRow, s->pathTmpA);
  uint32_t gen = ++s->seenGen;
  int nA = 0;
  for (int i = 1; i < oppLen; i++) {
    int k = blockingSlots(s->pathTmpA[i - 1], s->pathTmpA[i], s->slotTmp);
    for (int j = 0; j < k; j++) {
      int w = s->slotTmp[j];
      if (s->seen[w] != gen) { s->seen[w] = gen; s->tierAList[nA++] = w; }
    }
  }

  uint32_t ownHLo = 0, ownHHi = 0, ownVLo = 0, ownVHi = 0;
  int ownLen = bfsPath(pos, ownPawn, ownGoalRow, s->pathTmpB);
  for (int i = 1; i < ownLen; i++) {
    int k = blockingSlots(s->pathTmpB[i - 1], s->pathTmpB[i], s->slotTmp);
    for (int j = 0; j < k; j++) {
      int w = s->slotTmp[j];
      if (w < 64) { if (w < 32) ownHLo |= (1u << w); else ownHHi |= (1u << (w - 32)); }
      else { int sl = w - 64; if (sl < 32) ownVLo |= (1u << sl); else ownVHi |= (1u << (sl - 32)); }
    }
  }

  for (int i = 0; i < nA; i++) {
    int w = s->tierAList[i];
    int nd = -1, nod = dm, fits = 0;
    if (w < 64) {
      fits = fitsH(pos, w);
      if (!fits) continue;
      toggleH(pos, w);
      nd = bfsDist(pos, oppPawn, oppGoalRow);
      if (nd < 0) { toggleH(pos, w); continue; }
      if ((w < 32 ? (ownHLo & (1u << w)) : (ownHHi & (1u << (w - 32)))) != 0) {
        nod = bfsDist(pos, ownPawn, ownGoalRow);
        if (nod < 0) { toggleH(pos, w); continue; }
      }
      toggleH(pos, w);
    } else {
      int sl = w - 64;
      fits = fitsV(pos, sl);
      if (!fits) continue;
      toggleV(pos, sl);
      nd = bfsDist(pos, oppPawn, oppGoalRow);
      if (nd < 0) { toggleV(pos, sl); continue; }
      if ((sl < 32 ? (ownVLo & (1u << sl)) : (ownVHi & (1u << (sl - 32)))) != 0) {
        nod = bfsDist(pos, ownPawn, ownGoalRow);
        if (nod < 0) { toggleV(pos, sl); continue; }
      }
      toggleV(pos, sl);
    }
    int mv = 128 + w;
    int dmg = nd - dO;
    s->poolMoves[off + cnt] = mv;
    s->poolOwn[off + cnt] = (int16_t)nod;
    s->poolOpp[off + cnt] = (int16_t)nd;
    s->poolKind[off + cnt] = 1;
    int hs = s->hist[histBase + mv] * s->histScale;
    if (hs > 6000) hs = 6000;
    s->poolScores[off + cnt] = 20000 * dmg + hs + (mv == k0 ? 15000 : mv == k1 ? 8000 : 0);
    cnt++;
  }

  if (kb == 0) return cnt;

  uint32_t nearGen = ++s->nearGen;
  for (int i = 0; i < oppLen; i++) {
    int c = s->pathTmpA[i];
    int r = c / 9, cc = c - r * 9;
    for (int dr = -1; dr <= 1; dr++) {
      int rr = r + dr;
      if (rr < 0 || rr > 8) continue;
      for (int dc = -1; dc <= 1; dc++) {
        int c2 = cc + dc;
        if (c2 < 0 || c2 > 8) continue;
        s->nearArr[rr * 9 + c2] = (uint8_t)(nearGen & 0xff);
      }
    }
  }

  int nB = 0;
  int oppR = oppPawn / 9, oppC = oppPawn - oppR * 9;
  int goalRowWall = oppGoalRow == 0 ? 0 : 7;
  int goalCellC = s->pathTmpA[oppLen - 1] % 9;
  for (int dc = -2; dc <= 1; dc++) { int c = goalCellC + dc; if (c >= 0 && c <= 7) { if (s->seen[goalRowWall * 8 + c] != gen) { s->seen[goalRowWall * 8 + c] = gen; s->tierBList[nB] = goalRowWall * 8 + c; s->tierBScore[nB] = 80 - abs(dc) * 5; nB++; } } }
  for (int dc = -1; dc <= 0; dc++) { int c = oppC + dc; if (c >= 0 && c <= 7) { if (s->seen[goalRowWall * 8 + c] != gen) { s->seen[goalRowWall * 8 + c] = gen; s->tierBList[nB] = goalRowWall * 8 + c; s->tierBScore[nB] = 70; nB++; } } }
  for (int dr = -1; dr <= 1; dr++)
    for (int dc = -1; dc <= 1; dc++) {
      if (dr == 0 && dc == 0) continue;
      int rr = oppR + dr, cc = oppC + dc;
      if (rr >= 0 && rr <= 7 && cc >= 0 && cc <= 7) {
        if (s->seen[rr * 8 + cc] != gen) { s->seen[rr * 8 + cc] = gen; s->tierBList[nB] = rr * 8 + cc; s->tierBScore[nB] = 60 - (abs(dr) + abs(dc)) * 5; nB++; }
      }
    }
  uint32_t bits;
  bits = pos->hLo;
  while (bits) {
    uint32_t lsb = bits & (uint32_t)-(int32_t)bits;
    int idx = __builtin_ctz(lsb);
    bits ^= lsb;
    int r = idx >> 3, c = idx & 7;
    if (c >= 2 && nearOk(s, r, c - 2)) { if (s->seen[r * 8 + c - 2] != gen) { s->seen[r * 8 + c - 2] = gen; s->tierBList[nB] = r * 8 + c - 2; s->tierBScore[nB] = 55; nB++; } }
    if (c <= 5 && nearOk(s, r, c + 2)) { if (s->seen[r * 8 + c + 2] != gen) { s->seen[r * 8 + c + 2] = gen; s->tierBList[nB] = r * 8 + c + 2; s->tierBScore[nB] = 55; nB++; } }
    for (int rr = r - 1; rr <= r; rr++) {
      if (rr < 0 || rr > 7) continue;
      for (int cc = c - 1; cc <= c + 1; cc++) {
        if (cc < 0 || cc > 7) continue;
        if (rr == r && cc == c) continue;
        if (nearOk(s, rr, cc)) { if (s->seen[64 + rr * 8 + cc] != gen) { s->seen[64 + rr * 8 + cc] = gen; s->tierBList[nB] = 64 + rr * 8 + cc; s->tierBScore[nB] = 65; nB++; } }
      }
    }
  }
  bits = pos->hHi;
  while (bits) {
    uint32_t lsb = bits & (uint32_t)-(int32_t)bits;
    int idx = 32 + __builtin_ctz(lsb);
    bits ^= lsb;
    int r = idx >> 3, c = idx & 7;
    if (c >= 2 && nearOk(s, r, c - 2)) { if (s->seen[r * 8 + c - 2] != gen) { s->seen[r * 8 + c - 2] = gen; s->tierBList[nB] = r * 8 + c - 2; s->tierBScore[nB] = 55; nB++; } }
    if (c <= 5 && nearOk(s, r, c + 2)) { if (s->seen[r * 8 + c + 2] != gen) { s->seen[r * 8 + c + 2] = gen; s->tierBList[nB] = r * 8 + c + 2; s->tierBScore[nB] = 55; nB++; } }
    for (int rr = r - 1; rr <= r; rr++) {
      if (rr < 0 || rr > 7) continue;
      for (int cc = c - 1; cc <= c + 1; cc++) {
        if (cc < 0 || cc > 7) continue;
        if (rr == r && cc == c) continue;
        if (nearOk(s, rr, cc)) { if (s->seen[64 + rr * 8 + cc] != gen) { s->seen[64 + rr * 8 + cc] = gen; s->tierBList[nB] = 64 + rr * 8 + cc; s->tierBScore[nB] = 65; nB++; } }
      }
    }
  }
  bits = pos->vLo;
  while (bits) {
    uint32_t lsb = bits & (uint32_t)-(int32_t)bits;
    int idx = __builtin_ctz(lsb);
    bits ^= lsb;
    int r = idx >> 3, c = idx & 7;
    if (r >= 2 && nearOk(s, r - 2, c)) { if (s->seen[64 + (r - 2) * 8 + c] != gen) { s->seen[64 + (r - 2) * 8 + c] = gen; s->tierBList[nB] = 64 + (r - 2) * 8 + c; s->tierBScore[nB] = 55; nB++; } }
    if (r <= 5 && nearOk(s, r + 2, c)) { if (s->seen[64 + (r + 2) * 8 + c] != gen) { s->seen[64 + (r + 2) * 8 + c] = gen; s->tierBList[nB] = 64 + (r + 2) * 8 + c; s->tierBScore[nB] = 55; nB++; } }
    for (int rr = r - 1; rr <= r + 1; rr++) {
      if (rr < 0 || rr > 7) continue;
      for (int cc = c - 1; cc <= c + 1; cc++) {
        if (cc < 0 || cc > 7) continue;
        if (rr == r && cc == c) continue;
        if (nearOk(s, rr, cc)) { if (s->seen[rr * 8 + cc] != gen) { s->seen[rr * 8 + cc] = gen; s->tierBList[nB] = rr * 8 + cc; s->tierBScore[nB] = 65; nB++; } }
      }
    }
  }
  bits = pos->vHi;
  while (bits) {
    uint32_t lsb = bits & (uint32_t)-(int32_t)bits;
    int idx = 32 + __builtin_ctz(lsb);
    bits ^= lsb;
    int r = idx >> 3, c = idx & 7;
    if (r >= 2 && nearOk(s, r - 2, c)) { if (s->seen[64 + (r - 2) * 8 + c] != gen) { s->seen[64 + (r - 2) * 8 + c] = gen; s->tierBList[nB] = 64 + (r - 2) * 8 + c; s->tierBScore[nB] = 55; nB++; } }
    if (r <= 5 && nearOk(s, r + 2, c)) { if (s->seen[64 + (r + 2) * 8 + c] != gen) { s->seen[64 + (r + 2) * 8 + c] = gen; s->tierBList[nB] = 64 + (r + 2) * 8 + c; s->tierBScore[nB] = 55; nB++; } }
    for (int rr = r - 1; rr <= r + 1; rr++) {
      if (rr < 0 || rr > 7) continue;
      for (int cc = c - 1; cc <= c + 1; cc++) {
        if (cc < 0 || cc > 7) continue;
        if (rr == r && cc == c) continue;
        if (nearOk(s, rr, cc)) { if (s->seen[rr * 8 + cc] != gen) { s->seen[rr * 8 + cc] = gen; s->tierBList[nB] = rr * 8 + cc; s->tierBScore[nB] = 65; nB++; } }
      }
    }
  }

  for (int i = 1; i < nB; i++) {
    int w = s->tierBList[i], scv = s->tierBScore[i];
    int j = i - 1;
    while (j >= 0 && s->tierBScore[j] < scv) { s->tierBList[j + 1] = s->tierBList[j]; s->tierBScore[j + 1] = s->tierBScore[j]; j--; }
    s->tierBList[j + 1] = w; s->tierBScore[j + 1] = scv;
  }

  int added = 0;
  for (int i = 0; i < nB && added < kb; i++) {
    int w = s->tierBList[i];
    int nod = dm, ok = 1;
    if (w < 64) {
      if (!fitsH(pos, w)) continue;
      if ((w < 32 ? (ownHLo & (1u << w)) : (ownHHi & (1u << (w - 32)))) != 0) {
        toggleH(pos, w);
        nod = bfsDist(pos, ownPawn, ownGoalRow);
        toggleH(pos, w);
        if (nod < 0) ok = 0;
      }
    } else {
      int sl = w - 64;
      if (!fitsV(pos, sl)) continue;
      if ((sl < 32 ? (ownVLo & (1u << sl)) : (ownVHi & (1u << (sl - 32)))) != 0) {
        toggleV(pos, sl);
        nod = bfsDist(pos, ownPawn, ownGoalRow);
        toggleV(pos, sl);
        if (nod < 0) ok = 0;
      }
    }
    if (!ok) continue;
    int mv = 128 + w;
    s->poolMoves[off + cnt] = mv;
    s->poolOwn[off + cnt] = (int16_t)nod;
    s->poolOpp[off + cnt] = (int16_t)dO;
    s->poolKind[off + cnt] = 2;
    int h = s->hist[histBase + mv] * s->histScale;
    if (h > 6000) h = 6000;
    s->poolScores[off + cnt] = 5000 + s->tierBScore[i] + h + (mv == k0 ? 15000 : mv == k1 ? 8000 : 0);
    cnt++;
    added++;
  }

  if (kb < 0) {
    for (int w = 0; w < 128; w++) {
      if (s->seen[w] == gen) continue;
      int nod = dm, ok = 1;
      if (w < 64) {
        if (!fitsH(pos, w)) continue;
        if ((w < 32 ? (ownHLo & (1u << w)) : (ownHHi & (1u << (w - 32)))) != 0) {
          toggleH(pos, w);
          nod = bfsDist(pos, ownPawn, ownGoalRow);
          toggleH(pos, w);
          if (nod < 0) ok = 0;
        }
      } else {
        int sl = w - 64;
        if (!fitsV(pos, sl)) continue;
        if ((sl < 32 ? (ownVLo & (1u << sl)) : (ownVHi & (1u << (sl - 32)))) != 0) {
          toggleV(pos, sl);
          nod = bfsDist(pos, ownPawn, ownGoalRow);
          toggleV(pos, sl);
          if (nod < 0) ok = 0;
        }
      }
      if (!ok) continue;
      int mv = 128 + w;
      s->poolMoves[off + cnt] = mv;
      s->poolOwn[off + cnt] = (int16_t)nod;
      s->poolOpp[off + cnt] = (int16_t)dO;
      s->poolKind[off + cnt] = 3;
      s->poolScores[off + cnt] = 1000;
      cnt++;
    }
  }
  return cnt;
}

#ifdef BC_PROFILE
static int genWalls(Searcher *s, BlocadePos *pos, int side, int dm, int dO, int off, int cnt, int kb, int depth, int ply) {
  PROFILE_ENTER(gw);
  int r = genWallsImpl(s, pos, side, dm, dO, off, cnt, kb, depth, ply);
  PROFILE_EXIT(gw);
  return r;
}
#else
#define genWalls genWallsImpl
#endif

// ---------- negamax ----------
static int negamax(Searcher *s, BlocadePos *pos, int depth, int alpha, int beta, int ply, int d0, int d1, int ext);

static int negamax(Searcher *s, BlocadePos *pos, int depth, int alpha, int beta, int ply, int d0, int d1, int ext) {
  s->nodes++;
  if ((s->nodes & 511) == 0) checkTime(s);
  int side = pos->turn;
  int dm = side == 0 ? d0 : d1;
  int dO = side == 0 ? d1 : d0;

  int pawnTmpLen = genPawnMoves(pos, side, s->pawnTmp);
  int goalRow = side == 0 ? 0 : 8;
  for (int i = 0; i < pawnTmpLen; i++) {
    int m = s->pawnTmp[i];
    if (((m - 1) / 9) == goalRow) return MATE - ply;
  }

  uint32_t hLo = pos->hashLo, hHi = pos->hashHi;
  for (int i = 0; i < ply; i++)
    if (s->pathLo[i] == (int32_t)hLo && s->pathHi[i] == (int32_t)hHi) return 0;
  s->pathLo[ply] = (int32_t)hLo; s->pathHi[ply] = (int32_t)hHi;

  uint32_t ttIdx = ((hLo ^ (uint32_t)((uint32_t)hHi * 0x85ebca6bu))) & s->tt->mask;
  int ttMove = 0;
  // Seqlock: đọc seq (chẵn) -> đọc data -> đọc seq lại; nếu không đổi và chẵn thì
  // data là snapshot ổn định (writer CAS seq thành LẺ khi đang ghi, thành chẵn sau
  // khi ghi xong). Khóa hole "move của thế cờ khác + key cũ" (bug dùng nước sai).
  uint16_t ttSeq1 = __atomic_load_n(&s->tt->seq[ttIdx], __ATOMIC_ACQUIRE);
  if ((ttSeq1 & 1) == 0) {
    int32_t tmv = __atomic_load_n(&s->tt->move[ttIdx], __ATOMIC_RELAXED);
    int32_t tsc = __atomic_load_n(&s->tt->score[ttIdx], __ATOMIC_RELAXED);
    int8_t tdp = __atomic_load_n(&s->tt->depth[ttIdx], __ATOMIC_RELAXED);
    uint8_t tfl = __atomic_load_n(&s->tt->flag[ttIdx], __ATOMIC_RELAXED);
    uint32_t kLo = __atomic_load_n(&s->tt->keyLo[ttIdx], __ATOMIC_RELAXED);
    uint32_t kHi = __atomic_load_n(&s->tt->keyHi[ttIdx], __ATOMIC_RELAXED);
    uint16_t ttSeq2 = __atomic_load_n(&s->tt->seq[ttIdx], __ATOMIC_ACQUIRE);
    if (ttSeq1 == ttSeq2 && tfl != 0 && kLo == hLo && kHi == hHi) {
      ttMove = tmv;
      if (ply > 0 && tdp >= depth) {
        int sc = tsc;
        if (sc > MATE_BOUND) sc -= ply; else if (sc < -MATE_BOUND) sc += ply;
        int f = tfl;
        if (f == 1) return sc;
        if (f == 2 && sc >= beta) return sc;
        if (f == 3 && sc <= alpha) return sc;
      }
    }
  }

  if (depth <= 0) {
    if (ext < s->maxExt && s->extDist > 0 && (d0 <= s->extDist || d1 <= s->extDist) && (pos->w0 + pos->w1) > 0) {
      depth = 1; ext++;
    } else {
      return evaluateC(pos, d0, d1);
    }
  }

  int off = ply * MAX_MOVES;
  int cnt = 0;
  int histBase = side * 256;
  for (int i = 0; i < pawnTmpLen; i++) {
    int m = s->pawnTmp[i];
    int nod = bfsDist(pos, m - 1, goalRow);
    s->poolMoves[off + cnt] = m;
    s->poolOwn[off + cnt] = (int16_t)nod;
    s->poolOpp[off + cnt] = (int16_t)dO;
    s->poolKind[off + cnt] = 0;
    s->poolScores[off + cnt] = 60000 + (dm - nod) * 3000 + s->hist[histBase + m] * 4;
    cnt++;
  }
  int kb;
  if (depth >= 5) kb = s->tierBDeep;
  else if (depth >= 3) kb = s->tierBMid;
  else kb = s->tierBShallow;
  cnt = genWalls(s, pos, side, dm, dO, off, cnt, kb, depth, ply);
  if (cnt > MAX_MOVES) cnt = MAX_MOVES;   // an toàn: pool mỗi ply không vượt budget
  sortPool(s, off, cnt);

  if (ttMove != 0) {
    int found = -1;
    for (int i = 0; i < cnt; i++) if (s->poolMoves[off + i] == ttMove) { found = i; break; }
    if (found < 0) {
      if (ttMove >= 128) {
        int w = ttMove - 128;
        int ownPawn = side == 0 ? pos->p0 : pos->p1;
        int okw = w < 64 ? fitsH(pos, w) : fitsV(pos, w - 64);
        if (okw) {
          if (w < 64) toggleH(pos, w); else toggleV(pos, w - 64);
          int nd = bfsDist(pos, side == 0 ? pos->p1 : pos->p0, side == 0 ? 8 : 0);
          int nod = bfsDist(pos, ownPawn, goalRow);
          if (w < 64) toggleH(pos, w); else toggleV(pos, w - 64);
          if (nd >= 0 && nod >= 0) {
            s->poolMoves[off + cnt] = ttMove; s->poolOwn[off + cnt] = (int16_t)nod; s->poolOpp[off + cnt] = (int16_t)nd;
            s->poolScores[off + cnt] = 30000 + 20000 * (nd - dO); s->poolKind[off + cnt] = 1;
            cnt++;
            found = cnt - 1;
          }
        }
      }
    }
    if (found > 0) {
      int m = s->poolMoves[off + found], scv = s->poolScores[off + found], o = s->poolOwn[off + found], p = s->poolOpp[off + found], k = s->poolKind[off + found];
      for (int i = found; i > 0; i--) {
        s->poolMoves[off + i] = s->poolMoves[off + i - 1]; s->poolScores[off + i] = s->poolScores[off + i - 1];
        s->poolOwn[off + i] = s->poolOwn[off + i - 1]; s->poolOpp[off + i] = s->poolOpp[off + i - 1]; s->poolKind[off + i] = s->poolKind[off + i - 1];
      }
      s->poolMoves[off] = m; s->poolScores[off] = scv; s->poolOwn[off] = (int16_t)o; s->poolOpp[off] = (int16_t)p; s->poolKind[off] = (int8_t)k;
    }
    if (found >= 0 && s->poolScores[off] < 100000) s->poolScores[off] = 100000;
  }

  if (cnt == 0) return evaluateC(pos, d0, d1);

  int best = -INF, bestMove = 0, flag = 3;
  int searched = 0;
  int lmrStart = s->lmrStart, lmrLate = s->lmrLate;

  for (int i = 0; i < cnt; i++) {
    int mv = s->poolMoves[off + i];
    int kind = s->poolKind[off + i];
    if (kind == 2 && searched >= 4 && depth <= 2) continue;
    if (kind == 2 && searched >= 9 && depth <= 4) continue;
    if (kind == 3 && searched >= 2) continue;

    int newDepth = depth - 1;
    int reduction = 0;
    if (depth >= 3 && searched >= lmrStart && kind != 0 && s->poolScores[off + i] < 100000) {
      reduction = searched >= lmrLate ? 2 : 1;
      if (kind == 2 && reduction < 2) reduction++;
      if (newDepth - reduction < 1) reduction = newDepth - 1;
    }

    int ownNew = s->poolOwn[off + i], oppNew = s->poolOpp[off + i];
    int undo = bc_make_move(pos, mv);
    int cD0 = side == 0 ? ownNew : oppNew;
    int cD1 = side == 0 ? oppNew : ownNew;
    int val;
    if (searched == 0) {
      val = -negamax(s, pos, newDepth, -beta, -alpha, ply + 1, cD0, cD1, ext);
    } else {
      int rd = newDepth - reduction;
      val = -negamax(s, pos, rd, -alpha - 1, -alpha, ply + 1, cD0, cD1, ext);
      if (val > alpha && rd < newDepth)
        val = -negamax(s, pos, newDepth, -alpha - 1, -alpha, ply + 1, cD0, cD1, ext);
      if (val > alpha && val < beta)
        val = -negamax(s, pos, newDepth, -beta, -alpha, ply + 1, cD0, cD1, ext);
    }
    bc_unmake_move(pos, mv, undo);
    searched++;

    if (val > best) {
      best = val; bestMove = mv;
      if (val > alpha) {
        alpha = val; flag = 1;
        if (alpha >= beta) {
          flag = 2;
          if (kind != 0 || mv >= 128) {
            int kidx = (ply * 2 + side) * 2;
            if (s->killer[kidx] != mv) { s->killer[kidx + 1] = s->killer[kidx]; s->killer[kidx] = mv; }
            int hv = s->hist[histBase + mv] + depth * depth;
            s->hist[histBase + mv] = hv > 30000 ? 30000 : hv;
          }
          break;
        }
      }
    }
  }

  if (searched == 0) return evaluateC(pos, d0, d1);

  if (!s->stopped) {
    int st = best;
    if (st > MATE_BOUND) st += ply; else if (st < -MATE_BOUND) st -= ply;
    uint8_t oldFl = __atomic_load_n(&s->tt->flag[ttIdx], __ATOMIC_RELAXED);
    uint8_t oldGen = __atomic_load_n(&s->tt->gen[ttIdx], __ATOMIC_RELAXED);
    int8_t oldDp = __atomic_load_n(&s->tt->depth[ttIdx], __ATOMIC_RELAXED);
    if (oldFl == 0 || oldGen != s->gen || depth >= oldDp) {
      // Seqlock ghi: CAS seq chẵn -> lẻ (chỉ 1 writer mỗi slot); ghi data + key;
      // rồi +1 (chẵn, release) — reader thấy chẵn là data ổn định.
      uint16_t cur = __atomic_load_n(&s->tt->seq[ttIdx], __ATOMIC_RELAXED);
      if ((cur & 1) == 0 &&
          __atomic_compare_exchange_n(&s->tt->seq[ttIdx], &cur, (uint16_t)(cur + 1),
                                      1, __ATOMIC_ACQ_REL, __ATOMIC_RELAXED)) {
        __atomic_store_n(&s->tt->move[ttIdx], bestMove, __ATOMIC_RELAXED);
        __atomic_store_n(&s->tt->score[ttIdx], st, __ATOMIC_RELAXED);
        __atomic_store_n(&s->tt->depth[ttIdx], (int8_t)depth, __ATOMIC_RELAXED);
        __atomic_store_n(&s->tt->flag[ttIdx], (uint8_t)flag, __ATOMIC_RELAXED);
        __atomic_store_n(&s->tt->gen[ttIdx], s->gen, __ATOMIC_RELAXED);
        __atomic_store_n(&s->tt->keyLo[ttIdx], hLo, __ATOMIC_RELAXED);
        __atomic_store_n(&s->tt->keyHi[ttIdx], hHi, __ATOMIC_RELAXED);
        uint16_t cur2 = __atomic_load_n(&s->tt->seq[ttIdx], __ATOMIC_RELAXED);
        __atomic_store_n(&s->tt->seq[ttIdx], (uint16_t)(cur2 + 1), __ATOMIC_RELEASE);
      }
    }
  }
  return best;
}

// ---------- search gốc (iterative deepening + PVS) ----------
typedef struct {
  int move;
  int score;
  int depth;
  int nodes;
  int timeMs;
} SearchResult;

static SearchResult searchRoot(Searcher *s, const BlocadePos *inputPos, int timeMs, int maxDepth) {
  BlocadePos pos;
  clonePos(&pos, inputPos);

  s->timeMs = timeMs;
  s->startTime = now_ms();
  s->deadline = timeMs > 0 ? s->startTime + timeMs : 1e18;
  s->nodeLimit = 0;
  s->nodes = 0;
  s->stopped = 0;
  s->gen = (uint8_t)((s->gen + 1) & 0xff);
  if (s->gen == 0) { memset(s->tt->gen, 0, (size_t)((uint64_t)s->tt->mask + 1)); s->gen = 1; }

  int side = pos.turn;
  int goalRow = side == 0 ? 0 : 8;
  int d0 = bfsDist(&pos, pos.p0, 0);
  int d1 = bfsDist(&pos, pos.p1, 8);
  int dm = side == 0 ? d0 : d1;
  int dO = side == 0 ? d1 : d0;

  int pawnTmpLen = genPawnMoves(&pos, side, s->pawnTmp);
  for (int i = 0; i < pawnTmpLen; i++) {
    int m = s->pawnTmp[i];
    if (((m - 1) / 9) == goalRow) {
      SearchResult r = { m, MATE, 1, 0, 0 };
      return r;
    }
  }

  int cnt = 0;
  int histBase = side * 256;
  for (int i = 0; i < pawnTmpLen; i++) {
    int m = s->pawnTmp[i];
    int nod = bfsDist(&pos, m - 1, goalRow);
    s->poolMoves[0 + cnt] = m; s->poolOwn[0 + cnt] = (int16_t)nod; s->poolOpp[0 + cnt] = (int16_t)dO; s->poolKind[0 + cnt] = 0;
    s->poolScores[0 + cnt] = 60000 + (dm - nod) * 3000;
    cnt++;
  }
  cnt = genWalls(s, &pos, side, dm, dO, 0, cnt, -1, 99, 0);
  sortPool(s, 0, cnt);

  int nRoot = cnt;
  if (nRoot > MAX_MOVES) nRoot = MAX_MOVES;   // an toàn: không bao giờ tràn rootMoves/order
  for (int i = 0; i < nRoot; i++) {
    s->rootMoves[i] = s->poolMoves[i]; s->rootOwn[i] = s->poolOwn[i]; s->rootOpp[i] = s->poolOpp[i];
    s->rootKind[i] = s->poolKind[i]; s->rootStatic[i] = s->poolScores[i]; s->rootScore[i] = -INF;
  }
  for (int i = 0; i < nRoot; i++) s->order[i] = i;
  // Lazy SMP: mỗi luồng xáo TRỘN TOÀN BỘ thứ tự nước gốc bằng seed riêng ->
  // nước "đầu tiên" (tìm sâu nhất) khác nhau giữa các luồng -> deep work phân
  // tán, shared TT giúp các luồng dùng kết quả của nhau.
  if (s->seed != 0) {
    uint32_t x = s->seed;
    for (int i = nRoot - 1; i > 0; i--) {
      x ^= x << 13; x ^= x >> 17; x ^= x << 5;
      int j = (int)(x % (uint32_t)(i + 1));
      int t = s->order[i]; s->order[i] = s->order[j]; s->order[j] = t;
    }
  }

  int bestMove = s->rootMoves[0], bestScore = -INF, completedDepth = 0;
  int64_t totalNodes = 0;
  int prevMove = -1, prevScore = -INF, stableIters = 0;
  int maxD = maxDepth > 0 ? maxDepth : s->maxDepth;

  for (int depth = 1; depth <= maxD; depth++) {
    int alpha = -INF;
    int iterBest = -1, iterScore = -INF;
    int aborted = 0;
    if (setjmp(s->jmp) == 0) {
      for (int oi = 0; oi < nRoot; oi++) {
        int ri = s->order[oi];
        int mv = s->rootMoves[ri];
        int newOwn = s->rootOwn[ri], newOpp = s->rootOpp[ri];
        int cD0 = side == 0 ? newOwn : newOpp;
        int cD1 = side == 0 ? newOpp : newOwn;
        int reduction = 0;
        if (depth >= 3 && oi >= 6) {
          if (oi >= 20) reduction = 2; else reduction = 1;
          if (s->rootKind[ri] == 2) reduction++;
          if (s->rootKind[ri] == 3) reduction++;
          int rMax = depth - 2;
          if (reduction > rMax) reduction = rMax;
          if (oi < 2) reduction = 0;
        }
        int undo = bc_make_move(&pos, mv);
        int val;
        if (oi == 0 && depth > 1)
          val = -negamax(s, &pos, depth - 1, -INF, INF, 1, cD0, cD1, 0);
        else if (oi == 0)
          val = -negamax(s, &pos, depth - 1, -INF, INF, 1, cD0, cD1, 0);
        else {
          int rd = depth - 1 - reduction;
          val = -negamax(s, &pos, rd, -alpha - 1, -alpha, 1, cD0, cD1, 0);
          if (val > alpha && rd < depth - 1)
            val = -negamax(s, &pos, depth - 1, -alpha - 1, -alpha, 1, cD0, cD1, 0);
          if (val > alpha)
            val = -negamax(s, &pos, depth - 1, -INF, -alpha, 1, cD0, cD1, 0);
        }
        bc_unmake_move(&pos, mv, undo);
        s->rootScore[ri] = val;
        s->rootSearched[ri] = 1;
        if (val > iterScore) { iterScore = val; iterBest = ri; }
        if (val > alpha) alpha = val;
      }
    } else {
      aborted = 1;
    }
    totalNodes = s->nodes;
    if (aborted) break;
    completedDepth = depth;
    bestMove = s->rootMoves[iterBest];
    bestScore = iterScore;
    if (depth >= 10 && bestScore < MATE - 200 && bestScore > -MATE + 200) {
      if (bestMove == prevMove && abs(bestScore - prevScore) <= 10) stableIters++;
      else stableIters = 0;
      if (stableIters >= 2) break;
    } else {
      stableIters = 0;
    }
    prevMove = bestMove; prevScore = bestScore;
    if (bestScore >= MATE - 100) { if (depth >= 2) break; }
    // sắp xếp lại order
    for (int i = 1; i < nRoot; i++) {
      int ri = s->order[i];
      int j = i - 1;
      while (j >= 0 && s->rootScore[s->order[j]] < s->rootScore[ri]) { s->order[j + 1] = s->order[j]; j--; }
      s->order[j + 1] = ri;
    }
    if (s->timeMs > 0 && now_ms() - s->startTime > s->timeMs * 0.9) break;
  }

  SearchResult r = { bestMove, bestScore, completedDepth, (int)totalNodes, (int)(now_ms() - s->startTime) };
  return r;
}

static int64_t g_last_nodes = 0;
static int g_threads = 1;

void bc_set_threads(int n) { g_threads = n < 1 ? 1 : (n > 4 ? 4 : n); }

int64_t bc_last_nodes(void) { return g_last_nodes; }

typedef struct {
  const BlocadePos *pos;
  int timeMs, maxDepth;
  Searcher *s;
  SearchResult r;
} WorkerArg;

static void *searchWorker(void *vp) {
  WorkerArg *w = (WorkerArg *)vp;
  w->r = searchRoot(w->s, w->pos, w->timeMs, w->maxDepth);
  return NULL;
}

int bc_find_best_move(const BlocadePos *p, int timeMs, int maxDepth, int *scoreOut, int *depthOut) {
  initTables();
  initPop16();
  int n = g_threads;
  SharedTT *tt = sharedTtNew(TT_BITS);
  Searcher *ss = (Searcher *)calloc(n, sizeof(Searcher));
  pthread_t *th = (pthread_t *)calloc(n, sizeof(pthread_t));
  WorkerArg *args = (WorkerArg *)calloc(n, sizeof(WorkerArg));
  for (int i = 0; i < n; i++) searcherInit(&ss[i], tt, (uint32_t)(i + 1) * 0x9e3779b9u);

  if (n == 1) {
    // đơn luồng: seed = 0 (không xáo trộn) -> hành vi như cũ
    ss[0].seed = 0;
    SearchResult r = searchRoot(&ss[0], p, timeMs, maxDepth);
    g_last_nodes = ss[0].nodes;
    free(ss); free(th); free(args);
    sharedTtFree(tt);
    if (scoreOut) *scoreOut = r.score;
    if (depthOut) *depthOut = r.depth;
    return r.move;
  }

  // Lazy SMP: N luồng chạy searchRoot độc lập (thứ tự nước gốc xáo trộn khác nhau),
  // chia sẻ TT; lấy kết quả sâu nhất (nếu cùng depth -> điểm cao hơn).
  for (int i = 0; i < n; i++) {
    args[i].pos = p; args[i].timeMs = timeMs; args[i].maxDepth = maxDepth; args[i].s = &ss[i];
    pthread_create(&th[i], NULL, searchWorker, &args[i]);
  }
  SearchResult best = { 0, -INF, 0, 0, 0 };
  for (int i = 0; i < n; i++) {
    pthread_join(th[i], NULL);
    if (args[i].r.depth > best.depth ||
        (args[i].r.depth == best.depth && args[i].r.score > best.score))
      best = args[i].r;
  }
  g_last_nodes = best.nodes;
  free(ss); free(th); free(args);
  sharedTtFree(tt);
  if (scoreOut) *scoreOut = best.score;
  if (depthOut) *depthOut = best.depth;
  return best.move;
}

// Điểm của TỪNG nước gốc sau 1 lần search (mạnh nhất) — dùng cho sinh book tự đấu.
// Chạy đa luồng như bc_find_best_move; lấy root scores của luồng tìm sâu nhất.
// moves/scores phải đủ MAX_MOVES; trả số nước (đã sắp giảm dần theo score).
int bc_root_scores(const BlocadePos *p, int timeMs, int maxDepth, int *moves, int *scores) {
  initTables();
  initPop16();
  int n = g_threads;
  SharedTT *tt = sharedTtNew(TT_BITS);
  Searcher *ss = (Searcher *)calloc(n, sizeof(Searcher));
  pthread_t *th = (pthread_t *)calloc(n, sizeof(pthread_t));
  WorkerArg *args = (WorkerArg *)calloc(n, sizeof(WorkerArg));
  for (int i = 0; i < n; i++) searcherInit(&ss[i], tt, (uint32_t)(i + 1) * 0x9e3779b9u);
  for (int i = 0; i < n; i++) {
    args[i].pos = p; args[i].timeMs = timeMs; args[i].maxDepth = maxDepth; args[i].s = &ss[i];
    pthread_create(&th[i], NULL, searchWorker, &args[i]);
  }
  SearchResult best = { 0, -INF, 0, 0, 0 };
  int bi = 0;
  for (int i = 0; i < n; i++) {
    pthread_join(th[i], NULL);
    if (args[i].r.depth > best.depth ||
        (args[i].r.depth == best.depth && args[i].r.score > best.score)) { best = args[i].r; bi = i; }
  }
  int cnt = 0;
  for (int i = 0; i < MAX_MOVES; i++) {
    if (!ss[bi].rootSearched[i]) continue;
    moves[cnt] = ss[bi].rootMoves[i];
    scores[cnt] = ss[bi].rootScore[i];
    cnt++;
  }
  // sắp xếp giảm dần theo score
  for (int i = 1; i < cnt; i++) {
    int m = moves[i], sc = scores[i];
    int j = i - 1;
    while (j >= 0 && scores[j] < sc) { moves[j + 1] = moves[j]; scores[j + 1] = scores[j]; j--; }
    moves[j + 1] = m; scores[j + 1] = sc;
  }
  free(ss); free(th); free(args);
  sharedTtFree(tt);
  return cnt;
}

// ---------------------------------------------------------------------------
// Trạng thái tăng dần (bcSync/bcBest) — port từ khối JS __bc
// ---------------------------------------------------------------------------
static char g_sync_csv[8192];
static BlocadePos g_sync_pos;
static int g_sync_has = 0;
static char g_sync_ret[128];
static char g_best_ret[256];
static char g_state_path[1024] = "";

void bc_sync_set_path(const char *p) {
  if (p) { strncpy(g_state_path, p, sizeof(g_state_path) - 1); g_state_path[sizeof(g_state_path) - 1] = 0; }
}

static void bc_sync_save(void) {
  if (!g_state_path[0] || !g_sync_has) return;
  char fen[128];
  bc_pos_to_fen(&g_sync_pos, fen);
  FILE *f = fopen(g_state_path, "w");
  if (!f) return;
  fprintf(f, "%s\n%s\n", fen, g_sync_csv);
  fclose(f);
}

int bc_sync_load(void) {
  if (!g_state_path[0]) return 0;
  FILE *f = fopen(g_state_path, "r");
  if (!f) return 0;
  char fen[160], csv[8192];
  int ok = 0;
  if (fgets(fen, sizeof(fen), f) && fgets(csv, sizeof(csv), f)) {
    fen[strcspn(fen, "\n")] = 0;
    csv[strcspn(csv, "\n")] = 0;
    BlocadePos p;
    if (bc_fen_to_pos(fen, &p)) {
      // validate: replay csv -> fen phải khớp
      char *moves[512];
      int n = 0;
      char b[8192];
      strncpy(b, csv, sizeof(b) - 1);
      b[sizeof(b) - 1] = 0;
      char *t = strtok(b, ",");
      while (t && n < 511) { moves[n++] = t; t = strtok(NULL, ","); }
      BlocadePos tmp;
      bc_new_game(&tmp);
      int valid = 1;
      for (int i = 0; i < n; i++) {
        int mv = bc_parse_move(moves[i]);
        int lms[512];
        int nl = bc_legal_moves(&tmp, lms);
        int found = 0;
        if (mv >= 0) for (int j = 0; j < nl; j++) if (lms[j] == mv) { found = 1; break; }
        if (!found) { valid = 0; break; }
        bc_make_move(&tmp, mv);
      }
      char fen2[128];
      bc_pos_to_fen(&tmp, fen2);
      if (valid && strcmp(fen, fen2) == 0) {
        g_sync_pos = p;
        g_sync_has = 1;
        strncpy(g_sync_csv, csv, sizeof(g_sync_csv) - 1);
        g_sync_csv[sizeof(g_sync_csv) - 1] = 0;
        ok = 1;
      }
    }
  }
  fclose(f);
  return ok;
}

static const char *applyAllC(BlocadePos *pos, const char **moves, int n) {
  for (int i = 0; i < n; i++) {
    int mv = bc_parse_move(moves[i]);
    if (mv < 0) { snprintf(g_sync_ret, sizeof(g_sync_ret), "ERR|%s", moves[i]); return g_sync_ret; }
    int lms[512];
    int nl = bc_legal_moves(pos, lms);
    int ok = 0;
    for (int j = 0; j < nl; j++) if (lms[j] == mv) { ok = 1; break; }
    if (!ok) {
      char fen[128];
      bc_pos_to_fen(pos, fen);
      snprintf(g_sync_ret, sizeof(g_sync_ret), "ILLEGAL|%s|%s", moves[i], fen);
      return g_sync_ret;
    }
    bc_make_move(pos, mv);
  }
  return "OK";
}

void bc_sync_reset(void) {
  // nút 🆕 = sẵn sàng VÁN MỚI: đặt bàn trống (bc_best tính được nước mở đầu)
  bc_new_game(&g_sync_pos);
  g_sync_has = 1;
  g_sync_csv[0] = 0;
  if (g_state_path[0]) remove(g_state_path);
}

// Tìm ranh giới ĐẦU TIÊN trong moves[0..n): trả về index cắt (moves[0..b-1] là
// ván cũ, moves[b..] là ván mới), hoặc n nếu không còn ranh giới. Ghi vị trí
// cuối vào outPos (nếu không lỗi giữa chừng).
static int findBoundaryC(const char **moves, int n, BlocadePos *outPos) {
  BlocadePos pos;
  bc_new_game(&pos);
  for (int i = 0; i < n; i++) {
    int mv = bc_parse_move(moves[i]);
    int lms[512];
    int nl = bc_legal_moves(&pos, lms);
    int ok = 0;
    if (mv >= 0) for (int j = 0; j < nl; j++) if (lms[j] == mv) { ok = 1; break; }
    if (!ok) return i;
    bc_make_move(&pos, mv);
    // có người thắng trước khi hết CSV -> ranh giới ngay sau nước thắng
    if (((pos.p0 / 9) == 0 || (pos.p1 / 9) == 8) && i + 1 < n) return i + 1;
  }
  if (outPos) *outPos = pos;
  return n;
}

const char *bc_sync(const char *csv) {
  initTables();
  if (!csv || !csv[0]) {
    // Ván mới mở đầu (log có mốc v=1, chưa có nước nào): LUÔN dựng bàn TRỐNG.
    // KHÔNG được giữ vị trí ván cũ khi g_sync_has=1 (ván cũ chưa phát hiện thắng —
    // thí dụ đối thủ đầu hàng / rematch): nếu giữ, book/search chạy trên thế cờ CŨ
    // -> gợi ý sai lượt rồi bị ẩn ("xoay xong không hiện gì, phải bấm lại").
    bc_new_game(&g_sync_pos);
    g_sync_has = 1;
    g_sync_csv[0] = 0;
    bc_sync_save();
    return "OK";
  }
  int newLen = 0;
  const char *newM[512];
  char buf[8192];
  strncpy(buf, csv, sizeof(buf) - 1);
  buf[sizeof(buf) - 1] = 0;
  char *t = strtok(buf, ",");
  while (t && newLen < 511) { newM[newLen++] = t; t = strtok(NULL, ","); }
  if (newLen == 1 && newM[0][0] == '\0') newLen = 0;
  if (newLen == 0) { bc_new_game(&g_sync_pos); g_sync_has = 1; g_sync_csv[0] = 0; return "OK"; }

  // ---- CẮT MỌI RANH GIỚI (lặp): CSV có thể chứa NHIỀU ván (app rematch không
  // ghi mốc v=1/v=0 giữa các ván cùng phòng). Cắt cho tới khi phần còn lại là
  // MỘT ván không còn ranh giới.
  int startIdx = 0;
  int boundaryFound = 0;
  BlocadePos finalPos;
  bc_new_game(&finalPos);
  while (startIdx < newLen) {
    int rem = newLen - startIdx;
    int b = findBoundaryC(newM + startIdx, rem, &finalPos);
    if (b == 0) break;                    // nước đầu vô lệ — không cắt được
    if (b < rem) { startIdx += b; boundaryFound = 1; }  // cắt tới ván mới, quét tiếp
    else break;                           // hết CSV, không còn ranh giới
  }
  if (boundaryFound) {
    // dựng lại từ ván hiện tại (startIdx..end)
    BlocadePos tmp;
    bc_new_game(&tmp);
    const char *r = applyAllC(&tmp, newM + startIdx, newLen - startIdx);
    if (r[0] == 'O') {
      g_sync_pos = tmp;
      g_sync_has = 1;
      char rest[8192];
      rest[0] = 0;
      for (int i = startIdx; i < newLen; i++) {
        if (i > startIdx) strncat(rest, ",", sizeof(rest) - strlen(rest) - 1);
        strncat(rest, newM[i], sizeof(rest) - strlen(rest) - 1);
      }
      strncpy(g_sync_csv, rest, sizeof(g_sync_csv) - 1);
      g_sync_csv[sizeof(g_sync_csv) - 1] = 0;
      bc_sync_save();
      return "RESET";
    }
  }
  // VÁN ĐÃ KẾT THÚC (có người thắng ở CUỐI CSV): đưa về bàn TRỐNG để bc_best
  // tính sẵn nước MỞ ĐẦU của ván kế — app rematch có thể 40s sau mới ghi state
  // ván mới, nên không thể tính trên bàn "game over" của ván cũ.
  if ((finalPos.p0 / 9) == 0 || (finalPos.p1 / 9) == 8) {
    bc_new_game(&g_sync_pos);
    g_sync_has = 1;
    g_sync_csv[0] = 0;
    bc_sync_save();
    return "RESET";
  }

  int baseLen = 0;
  const char *baseM[512];
  if (g_sync_has && g_sync_csv[0]) {
    char b[8192];
    strncpy(b, g_sync_csv, sizeof(b) - 1);
    b[sizeof(b) - 1] = 0;
    char *bt = strtok(b, ",");
    while (bt && baseLen < 511) { baseM[baseLen++] = bt; bt = strtok(NULL, ","); }
  }

  // LOG MẤT PHẦN ĐẦU (app restart/resync, state server v=N): newM là ĐUÔI của
  // base đã lưu -> state hiện tại vẫn đúng (ahead) -> giữ nguyên, chỉ báo TRUNC
  if (newLen > 0 && newLen < baseLen) {
    int off = baseLen - newLen;
    int sm = 1;
    for (int i = 0; i < newLen; i++)
      if (strcmp(newM[i], baseM[off + i]) != 0) { sm = 0; break; }
    if (sm) return "TRUNC";
  }

  int common = 0;
  while (common < newLen && common < baseLen && strcmp(newM[common], baseM[common]) == 0) common++;

  if (common == baseLen) {
    if (!g_sync_has) { bc_new_game(&g_sync_pos); g_sync_has = 1; }
    char fen0[128];
    bc_pos_to_fen(&g_sync_pos, fen0);
    const char *r = applyAllC(&g_sync_pos, newM + baseLen, newLen - baseLen);
    if (r[0] != 'O' && r[0] != 'R') {
      // rollback về fen0
      bc_fen_to_pos(fen0, &g_sync_pos);
      return r;
    }
    strncpy(g_sync_csv, csv, sizeof(g_sync_csv) - 1);
    g_sync_csv[sizeof(g_sync_csv) - 1] = 0;
    bc_sync_save();
    return "OK";
  }

  // không phải tiếp nối: dựng lại từ CSV
  BlocadePos tmp;
  bc_new_game(&tmp);
  const char *r2 = applyAllC(&tmp, newM, newLen);
  if (r2[0] != 'O' && r2[0] != 'R') return r2;
  g_sync_pos = tmp;
  g_sync_has = 1;
  strncpy(g_sync_csv, csv, sizeof(g_sync_csv) - 1);
  g_sync_csv[sizeof(g_sync_csv) - 1] = 0;
  bc_sync_save();
  return "RESET";
}

const char *bc_best(int timeMs, int maxDepth) {
  if (!g_sync_has) return "NOPOS";
  int score = 0, depth = 0;
  int move = bc_find_best_move(&g_sync_pos, timeMs, maxDepth, &score, &depth);
  int lms[512];
  int nl = bc_legal_moves(&g_sync_pos, lms);
  int ok = 0;
  for (int i = 0; i < nl; i++) if (lms[i] == move) { ok = 1; break; }
  int fromCell = -1;
  if (ok && move < 128) fromCell = g_sync_pos.turn == 0 ? g_sync_pos.p0 : g_sync_pos.p1;
  char mtext[8];
  bc_move_to_text(move, mtext);
  char fen[128];
  bc_pos_to_fen(&g_sync_pos, fen);
  snprintf(g_best_ret, sizeof(g_best_ret), "%s|%d|%d|%d|%d|%s|%d", mtext, score, depth, ok ? 1 : 0, g_sync_pos.turn, fen, fromCell);
  return g_best_ret;
}

// Nước đi từ book khai cuộc cho state bc_sync hiện tại (0 nếu không có / chưa có state)
int bc_sync_book_move(void) {
  if (!g_sync_has) return 0;
  return bc_book_move(&g_sync_pos);
}

// Nước text có hợp lệ cho state bc_sync hiện tại không (kiểm tra nước AI cloud)
int bc_sync_move_is_legal(const char *text) {
  if (!g_sync_has || !text) return 0;
  int m = bc_parse_move(text);
  if (m < 0) return 0;
  int lms[512];
  int n = bc_legal_moves(&g_sync_pos, lms);
  for (int i = 0; i < n; i++) if (lms[i] == m) return 1;
  return 0;
}
