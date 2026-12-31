#!/usr/bin/env bash
# ============================================================================
#  build-linux.sh — Build BlocadeBot.dylib (arm64, iOS 15.1+) trên Linux
#  KHÔNG cần macOS / Xcode.
#
#  Thành phần:
#    - clang + ld64.lld: lấy từ Android NDK (cài Android Studio là có sẵn)
#      hoặc gói clang + lld của distro (sudo apt install clang lld).
#    - iOS SDK (headers + .tbd stubs): tự tải iPhoneOS16.5.sdk từ theos/sdks
#      về ~/.cache/ios-sdk (hoặc đặt IOS_SDK=/duong/dan/iPhoneOSXX.sdk).
#
#  Dùng:
#    ./ios/build-linux.sh
#    IOS_SDK=/path/iPhoneOS16.5.sdk ./ios/build-linux.sh
#    CLEAN=1 ./ios/build-linux.sh
#
#  Kết quả: ios/BlocadeBot.dylib (Mach-O arm64, đã ký ad-hoc — ESign/Sideloadly
#  sẽ ký lại bằng p12 của bạn khi inject). Engine C (engine_c.c) biên dịch
#  thẳng vào dylib, không cần JavaScriptCore.
# ============================================================================
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="${OUT:-$HERE/BlocadeBot.dylib}"
BUILD_DIR="${BUILD_DIR:-$HERE/.build-linux}"
SDK_VERSION="${SDK_VERSION:-16.5}"
SDK_TAG="${SDK_TAG:-master-146e41f}"
CACHE_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/ios-sdk"
TARGET="${TARGET:-arm64-apple-ios15.1}"

log() { printf '[build-linux] %s\n' "$*"; }
die() { printf '[build-linux] LỖI: %s\n' "$*" >&2; exit 1; }

# --- 1. Toolchain: clang + ld64.lld -----------------------------------------
find_toolchain() {
  if [[ -n "${IOS_CC:-}" ]]; then
    [[ -x "$IOS_CC" ]] || return 1
    dirname "$IOS_CC"
    return 0
  fi
  local cand bin
  for cand in "${ANDROID_NDK_HOME:-}" "${ANDROID_NDK_ROOT:-}" \
              "$HOME"/Android/Sdk/ndk/* "$HOME"/Library/Android/sdk/ndk/* \
              /opt/android-sdk/ndk/* /usr/local/lib/android/sdk/ndk/*; do
    [[ -n "$cand" && -d "$cand" ]] || continue
    for bin in "$cand"/toolchains/llvm/prebuilt/*/bin; do
      if [[ -x "$bin/clang" && -x "$bin/ld64.lld" ]]; then
        echo "$bin"
        return 0
      fi
    done
  done
  if command -v clang >/dev/null 2>&1 && command -v ld64.lld >/dev/null 2>&1; then
    dirname "$(command -v clang)"
    return 0
  fi
  return 1
}

TOOLCHAIN="$(find_toolchain || true)"
[[ -n "$TOOLCHAIN" ]] || die "Không tìm thấy clang + ld64.lld. Cài Android NDK (r26+) hoặc 'sudo apt install clang lld', hoặc đặt IOS_CC=/duong/dan/clang"
CLANG="$TOOLCHAIN/clang"
[[ -x "$CLANG" ]] || CLANG="$(command -v clang)"
log "clang: $CLANG"
"$CLANG" --version | head -1

# --- 2. iOS SDK -------------------------------------------------------------
SDK="${IOS_SDK:-$CACHE_DIR/iPhoneOS$SDK_VERSION.sdk}"
if [[ ! -d "$SDK" ]]; then
  mkdir -p "$CACHE_DIR"
  TARBALL="$CACHE_DIR/iPhoneOS$SDK_VERSION.sdk.tar.xz"
  URL="https://github.com/theos/sdks/releases/download/$SDK_TAG/iPhoneOS$SDK_VERSION.sdk.tar.xz"
  log "Chưa có iOS SDK -> tải $URL"
  curl -L --fail --retry 3 -o "$TARBALL" "$URL"
  tar -xf "$TARBALL" -C "$CACHE_DIR"
  rm -f "$TARBALL"
fi
[[ -d "$SDK/System/Library/Frameworks" ]] || die "IOS_SDK không hợp lệ: $SDK"
log "SDK: $SDK"

# --- 3. Compile -------------------------------------------------------------
if [[ "${CLEAN:-0}" == "1" ]]; then rm -rf "$BUILD_DIR"; fi
mkdir -p "$BUILD_DIR"

CFLAGS=(-fobjc-arc -Os -isysroot "$SDK" -target "$TARGET" -I"$HERE" -Wno-deprecated-declarations)
CFLAGS_C=(-Os -isysroot "$SDK" -target "$TARGET" -I"$HERE" -std=gnu99)
OBJS=()
for src in "$HERE"/*.m; do
  name="$(basename "${src%.m}")"
  obj="$BUILD_DIR/$name.o"
  log "CC  $name.m"
  "$CLANG" "${CFLAGS[@]}" -c "$src" -o "$obj"
  OBJS+=("$obj")
done
for src in "$HERE"/*.c; do
  [[ "$(basename "$src")" == "test_"* ]] && continue
  name="$(basename "${src%.c}")"
  obj="$BUILD_DIR/$name.o"
  log "CC  $name.c"
  "$CLANG" "${CFLAGS_C[@]}" -c "$src" -o "$obj"
  OBJS+=("$obj")
done

# --- 4. Link -----------------------------------------------------------------
log "LD  $(basename "$OUT")"
"$CLANG" -fuse-ld=lld -target "$TARGET" -isysroot "$SDK" -dynamiclib \
  -o "$OUT" "${OBJS[@]}" \
  -framework Foundation -framework UIKit -framework CoreGraphics \
  -framework QuartzCore \
  -Wl,-install_name,@executable_path/BlocadeBot.dylib \
  -Wl,-adhoc_codesign

log "Xong: $OUT ($(wc -c < "$OUT" | tr -d ' ') bytes)"
if command -v file >/dev/null 2>&1; then file "$OUT"; fi
