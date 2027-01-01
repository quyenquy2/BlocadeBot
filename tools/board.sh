#!/bin/bash
# board.sh — Khởi động BÀN CỜ LOCAL đầy đủ:
#   [1] engine C (port 8787) — web board gọi qua chế độ "Engine C local (12s)"
#   [2] web board    (port 8123) — chơi với bot, ô nhập nước, nạp FEN
# Dùng: ./tools/board.sh
cd "$(dirname "$0")/.."
Z=/tmp/zig-linux-x86_64-0.13.0/zig
echo "[1/3] Build engine CLI..."
$Z cc -O2 -std=gnu99 -I ios -pthread tools/engine_cli.c ios/engine_c.c ios/engine_book.c ios/engine_book_data.c -o /tmp/engine-cli
echo "[2/3] Start engine C server (8787)..."
(nohup node tools/board-server.cjs 8787 > /tmp/opencode/blocade/board-server.log 2>&1 &)
echo "[3/3] Start web board (8123)..."
(nohup node web/server.mjs > /tmp/opencode/blocade/web.log 2>&1 &)
sleep 1
echo "Xong. Mở:  http://localhost:8123   (hoặc từ máy/điện thoại khác: http://192.168.65.100:8123)"
echo "       Trên web board chọn preset: Engine C local (12s)"
