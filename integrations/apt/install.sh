#!/usr/bin/env bash
# Install the apt hook system-wide on Debian/Ubuntu (needs sudo). The device state lives in /var/lib/kazashi,
# seeded from a log synced from QoreChain: run `KAZASHI_HOME=~/.kazashi-device kazashi init` first.
set -euo pipefail
REPO=$(cd "$(dirname "$0")/../.." && pwd)
SRC=${KAZASHI_HOME:-$HOME/.kazashi-device}
[[ -f "$SRC/log.json" && -f "$SRC/policy.json" ]] || { echo "run: KAZASHI_HOME=$SRC kazashi init   first" >&2; exit 1; }
sudo install -Dm755 "$REPO/target/release/kazashi" /usr/local/bin/kazashi
sudo install -Dm755 "$REPO/integrations/apt/kazashi-apt-check" /usr/local/bin/kazashi-apt-check
sudo install -Dm644 "$REPO/integrations/apt/99kazashi" /etc/apt/apt.conf.d/99kazashi
sudo install -d /var/lib/kazashi
sudo install -m644 "$SRC/log.json" "$SRC/policy.json" /var/lib/kazashi/
echo "installed: /etc/apt/apt.conf.d/99kazashi (report-only). Refresh the log later with:"
echo "  KAZASHI_HOME=$SRC kazashi sync && sudo install -m644 $SRC/log.json /var/lib/kazashi/"
