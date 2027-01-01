#!/bin/bash
# board.sh — khởi động bàn cờ local (web UI) cho đấu với bot barricade.gg
# Dùng: ./tools/board.sh [port]
PORT="${1:-8787}"
cd "$(dirname "$0")/.."
Z=/tmp/zig-linux-x86_64-0.13.0/zig
echo "[1/2] Build engine CLI..."
$Z cc -O2 -std=gnu99 -I ios -pthread tools/engine_cli.c ios/engine_c.c ios/engine_book.c ios/engine_book_data.c -o /tmp/engine-cli
echo "[2/2] Start server..."
node tools/board-server.cjs "$PORT"
