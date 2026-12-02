#!/usr/bin/env bash
# Install the pacman hook system-wide (needs sudo). The device state lives in /var/lib/kazashi, seeded from
# a log you have synced from QoreChain (`kazashi init`, default ~/.kazashi-watcher or $KAZASHI_HOME).
set -euo pipefail
REPO=$(cd "$(dirname "$0")/../.." && pwd)
SRC=${KAZASHI_HOME:-$HOME/.kazashi-watcher}
[[ -f "$SRC/log.json" && -f "$SRC/policy.json" ]] || { echo "run: KAZASHI_HOME=$SRC kazashi init   first" >&2; exit 1; }
sudo install -Dm755 "$REPO/target/release/kazashi" /usr/local/bin/kazashi
sudo install -Dm755 "$REPO/integrations/pacman/kazashi-pacman-check" /usr/local/bin/kazashi-pacman-check
sudo install -Dm644 "$REPO/integrations/pacman/kazashi.hook" /etc/pacman.d/hooks/kazashi.hook
sudo install -d /var/lib/kazashi
sudo install -m644 "$SRC/log.json" "$SRC/policy.json" /var/lib/kazashi/
echo "installed: /etc/pacman.d/hooks/kazashi.hook (report-only). Refresh the log later with:"
echo "  KAZASHI_HOME=$SRC kazashi sync && sudo install -m644 $SRC/log.json /var/lib/kazashi/"
