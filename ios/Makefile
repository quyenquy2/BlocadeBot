# ============================================================================
#  Makefile — Build BlocadeBot.dylib cho arm64 iOS
#
#  Yêu cầu: macOS có Xcode (hoặc GitHub Actions runner macOS).
#  Cách dùng:
#     node ios/tools/bundle-engine.mjs   # sinh engine.cjs
#     make -C ios                        # ra ios/BlocadeBot.dylib
#
#  engine.cjs được nhúng thẳng vào dylib (section __TEXT,__engine) nên ESign
#  chỉ cần inject 1 file .dylib, không cần thêm resource vào IPA.
# ============================================================================

SDK ?= $(shell xcrun --sdk iphoneos --show-sdk-path 2>/dev/null)
ifeq ($(strip $(SDK)),)
$(error Khong tim thay iOS SDK — chay tren macOS co Xcode, hoac dat SDK=duong-dan)
endif

TARGET := arm64-apple-ios15.1
CC := $(shell xcrun --sdk iphoneos --find clang 2>/dev/null || echo clang)
CFLAGS := -fobjc-arc -Os -isysroot $(SDK) -target $(TARGET) -I. -Wno-deprecated-declarations
LDFLAGS := -dynamiclib \
           -framework Foundation -framework UIKit -framework CoreGraphics \
           -framework QuartzCore -framework JavaScriptCore \
           -Wl,-sectcreate,__TEXT,__engine,engine.cjs \
           -install_name @executable_path/BlocadeBot.dylib

OBJS := BlocadeBotEntry.o BlocadeEngineBridge.o BoardReader.o TapInjector.o HintOverlay.o BlocadeControl.o GameLogReader.o BlocadeConfig.o

all: BlocadeBot.dylib

%.o: %.m
	$(CC) $(CFLAGS) -c $< -o $@

BlocadeBot.dylib: $(OBJS) engine.cjs
	$(CC) -o $@ $(OBJS) $(LDFLAGS)

engine.cjs: tools/bundle-engine.mjs ../src/rules.mjs ../src/race.mjs ../src/eval.mjs ../src/search.mjs
	node tools/bundle-engine.mjs

clean:
	rm -f *.o BlocadeBot.dylib
