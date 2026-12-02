#!/usr/bin/env bash
# Arch observer: records official Arch packages in the Kazashi log as observed (Level 1) entries.
# For each package file it verifies the packager's detached signature (<file>.sig, which pacman keeps in its cache)
# against the Arch Linux keyring, then posts `kazashi observe` signed with this observer's ML-DSA-87 key.
# A package whose signature does not verify is skipped, never posted.
# usage: integrations/pacman/arch-observer.sh --key obs-a /var/cache/pacman/pkg/<name>-<ver>-<arch>.pkg.tar.zst...
set -uo pipefail
REPO=$(cd "$(dirname "$0")/../.." && pwd)
K=${KAZASHI_BIN:-$REPO/target/release/kazashi}
[[ "${1:-}" == --key && -n "${2:-}" && -n "${3:-}" ]] || { echo "usage: $0 --key <observer> <package file>..." >&2; exit 2; }
key=$2; shift 2
ring=$(mktemp); trap 'rm -f "$ring"' EXIT
gpg --dearmor < /usr/share/pacman/keyrings/archlinux.gpg > "$ring"   # the archlinux-keyring package's public keys
for f in "$@"; do
  read -r name ver < <(pacman -Qp "$f") || { echo "skipped $f: not a package"; continue; }
  if ! gpgv --keyring "$ring" "$f.sig" "$f" >/dev/null 2>&1; then echo "skipped $name $ver: packager signature does not verify"; continue; fi
  echo "$name $ver: Arch packager signature verified; sha256 $(sha256sum "$f" | cut -d' ' -f1)"
  KAZASHI_REPO=$REPO "$K" observe --key "$key" --source arch "arch:$name" "$ver" "$f" --classical-sig "$(od -An -v -tx1 "$f.sig" | tr -d ' \n')"
done
