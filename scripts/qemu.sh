#!/usr/bin/env bash
# Run the Kazashi install checker on an emulated Cortex-M3 (QEMU mps2-an385).
# Toolchain is user-local in ~/.local/share/kazashi-mcu (no sudo); QEMU comes from PATH.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
D="${KAZASHI_MCU_HOME:-$HOME/.local/share/kazashi-mcu}"
export RUSTUP_HOME="$D/rustup" CARGO_HOME="$D/cargo" PATH="$D/cargo/bin:$PATH"

if ! command -v rustup >/dev/null; then
  echo "==> installing rustup into $D (user-local, no PATH/profile changes)"
  mkdir -p "$D"
  curl -sSf https://sh.rustup.rs | sh -s -- -y --no-modify-path --profile minimal \
    --default-toolchain stable -t thumbv7m-none-eabi -c llvm-tools
fi
if ! command -v qemu-system-arm >/dev/null; then
  echo "qemu-system-arm not found. Install it, then re-run:" >&2
  echo "  Arch: sudo pacman -S qemu-system-arm    Debian/Ubuntu: sudo apt install qemu-system-arm" >&2
  exit 1
fi

M="$ROOT/crates/kazashi-mcu"
echo "==> generating test vectors on the host (real ML-DSA-87 keys, 2-of-3 witnesses)"
(cd "$M/gen" && cargo run --release -q -- ../vectors.bin)
echo "==> building firmware (thumbv7m-none-eabi, release)"
(cd "$M" && cargo build --release -q)
ELF="$M/target/thumbv7m-none-eabi/release/kazashi-mcu"
SIZE="$(find "$RUSTUP_HOME/toolchains" -name llvm-size -path '*x86_64*' | head -1)"
[ -n "$SIZE" ] && "$SIZE" "$ELF"
echo "==> running in QEMU: $(qemu-system-arm --version | head -1)"
start=$(date +%s%N)
qemu-system-arm -cpu cortex-m3 -machine mps2-an385 -icount shift=0 -nographic \
  -semihosting-config enable=on,target=native -kernel "$ELF"
echo "==> QEMU exited 0 after $(( ($(date +%s%N) - start) / 1000000 )) ms host wall time"
