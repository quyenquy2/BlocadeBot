// Test log mất phần đầu (truncation) + persistence
#include "engine_c.h"
#include <stdio.h>
#include <stdlib.h>

int main(void) {
  bc_sync_set_path("/tmp/bc_state.dat");
  remove("/tmp/bc_state.dat");

  const char *full = "e2,e8,e3,e7,e4,e6,e5h,d6,c5h,f4v,e3,f2v,e2";
  bc_sync_reset();
  printf("A1 sync(13 nuoc)=%s\n", bc_sync(full));
  printf("A2 best=%s\n", bc_best(300, 8));

  // mô phỏng restart: đọc lại state từ file (load)
  printf("A3 load=%d\n", bc_sync_load());

  // log MẤT PHẦN ĐẦU: chỉ còn 5 nước cuối
  printf("B1 sync(suffix 5 nuoc)=%s\n", bc_sync("c5h,f4v,e3,f2v,e2"));
  printf("B2 best=%s\n", bc_best(300, 8));

  // tiếp tục ván bình thường (CSV dài ra lại đầy đủ)
  printf("C1 sync(full lai)=%s\n", bc_sync(full));
  printf("C2 best=%s\n", bc_best(300, 8));
  return 0;
}
