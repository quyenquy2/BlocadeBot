# ============================================================================
#  Makefile — Build BlocadeBot.dylib cho arm64 iOS
#
#  Yêu cầu: macOS có Xcode (hoặc GitHub Actions runner macOS).
#  Cách dùng:
#     make -C ios                        # ra ios/BlocadeBot.dylib
#
#  Engine viết bằng C thuần (engine_c.c) biên dịch thẳng vào dylib — không
#  cần JavaScriptCore nữa. engine.cjs (bản JS) vẫn sinh ra để test đối chiếu.
# ============================================================================

SDK ?= $(shell xcrun --sdk iphoneos --show-sdk-path 2>/dev/null)
ifeq ($(strip $(SDK)),)
$(error Khong tim thay iOS SDK — chay tren macOS co Xcode, hoac dat SDK=duong-dan)
endif

TARGET := arm64-apple-ios15.1
CC := $(shell xcrun --sdk iphoneos --find clang 2>/dev/null || echo clang)
CFLAGS := -fobjc-arc -Os -isysroot $(SDK) -target $(TARGET) -I. -Wno-deprecated-declarations
CFLAGS_C := -Os -isysroot $(SDK) -target $(TARGET) -I. -std=gnu99
LDFLAGS := -dynamiclib \
           -framework Foundation -framework UIKit -framework CoreGraphics \
           -framework QuartzCore \
           -install_name @executable_path/BlocadeBot.dylib

OBJS := BlocadeBotEntry.o BlocadeEngineBridge.o BoardReader.o TapInjector.o HintOverlay.o BlocadeControl.o GameLogReader.o BlocadeConfig.o BarricadeOracle.o engine_c.o engine_book.o engine_book_data.o

all: BlocadeBot.dylib

%.o: %.m
	$(CC) $(CFLAGS) -c $< -o $@

engine_c.o: engine_c.c engine_c.h engine_c_search.inc
	$(CC) $(CFLAGS_C) -c $< -o $@

BlocadeBot.dylib: $(OBJS)
	$(CC) -o $@ $(OBJS) $(LDFLAGS)

# engine.cjs vẫn sinh ra để test đối chiếu JS <-> C (không nhúng vào dylib)
engine.cjs: tools/bundle-engine.mjs ../src/rules.mjs ../src/race.mjs ../src/eval.mjs ../src/search.mjs
	node tools/bundle-engine.mjs

clean:
	rm -f *.o BlocadeBot.dylib
