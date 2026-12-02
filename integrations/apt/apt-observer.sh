#!/usr/bin/env bash
# Debian/Ubuntu observer: records .deb packages in the Kazashi log as observed (Level 1) entries.
# Debian signs the archive, not each package: the signed InRelease file lists the SHA-256 of every Packages index,
# and each index lists the SHA-256 of every .deb. This script follows that chain for each .deb (InRelease signature
# checked against the distro's archive keyring with gpgv, index hash, package hash) and posts only if it holds.
# The recorded classical signature is the InRelease signature that anchors the chain.
# usage: integrations/apt/apt-observer.sh --key obs-a [--mirror URL] [--suite noble-updates]... <file.deb>...
#   defaults: mirror http://archive.ubuntu.com/ubuntu (Debian: --mirror http://deb.debian.org/debian),
#   suites <codename> <codename>-updates <codename>-security, keyring /usr/share/keyrings/<distro>-archive-keyring.gpg
set -uo pipefail
REPO=$(cd "$(dirname "$0")/../.." && pwd)
K=${KAZASHI_BIN:-$REPO/target/release/kazashi}
usage() { echo "usage: $0 --key <observer> [--mirror URL] [--suite S]... [--keyring F] <file.deb>..." >&2; exit 2; }
key=""; mirror=http://archive.ubuntu.com/ubuntu; suites=""; keyring=""
while [[ $# -gt 0 && $1 == --* ]]; do
  case $1 in --key) key=$2 ;; --mirror) mirror=$2 ;; --suite) suites="$suites $2" ;; --keyring) keyring=$2 ;; *) usage ;; esac
  shift 2
done
[[ -n $key && $# -gt 0 ]] || usage
. /etc/os-release
suites=${suites:-"$VERSION_CODENAME $VERSION_CODENAME-updates $VERSION_CODENAME-security"}
keyring=${keyring:-/usr/share/keyrings/$ID-archive-keyring.gpg}
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT

for f in "$@"; do
  name=$(dpkg-deb -f "$f" Package) ver=$(dpkg-deb -f "$f" Version) arch=$(dpkg-deb -f "$f" Architecture)
  [[ $arch == all ]] && arch=$(dpkg --print-architecture)   # arch-independent packages are listed in every binary index
  sha=$(sha256sum "$f" | cut -d' ' -f1); found=""
  for s in $suites; do
    rel=$tmp/$s.InRelease
    if [[ ! -f $rel ]]; then
      curl -fsSL "$mirror/dists/$s/InRelease" -o "$rel" || { rm -f "$rel"; continue; }
      gpgv --keyring "$keyring" "$rel" >/dev/null 2>&1 || { echo "$s: InRelease signature does not verify; suite skipped"; rm -f "$rel"; continue; }
    fi
    for comp in main restricted universe multiverse contrib non-free non-free-firmware; do
      idx="$comp/binary-$arch/Packages.xz"
      want=$(awk -v f="$idx" '/^SHA256:/{s=1; next} /^[^ ]/{s=0} s && $3 == f {print $1}' "$rel")
      [[ -n $want ]] || continue
      pk=$tmp/$s.$comp.$arch.Packages.xz
      [[ -f $pk ]] || curl -fsSL "$mirror/dists/$s/$idx" -o "$pk" || continue
      [[ $(sha256sum "$pk" | cut -d' ' -f1) == "$want" ]] || { echo "$s/$idx: index does not match its signed hash"; continue; }
      if xz -dc "$pk" | awk -v p="$name" -v v="$ver" -v h="$sha" 'BEGIN{RS=""}
           index($0, "Package: " p "\n") == 1 && index($0, "\nVersion: " v "\n") && index($0, "\nSHA256: " h) {ok=1} END{exit !ok}'; then
        found="$s/$comp"; break 2
      fi
    done
  done
  if [[ -z $found ]]; then echo "skipped $name $ver: not found in a signed index of $mirror ($suites)"; continue; fi
  echo "$name $ver ($arch): in the signed $found index; sha256 $sha"
  sig=$(sed -n '/-----BEGIN PGP SIGNATURE-----/,/-----END PGP SIGNATURE-----/p' "$tmp/${found%%/*}.InRelease" | gpg --dearmor 2>/dev/null | od -An -v -tx1 | tr -d ' \n')
  KAZASHI_REPO=$REPO "$K" observe --key "$key" --source apt "deb:$name" "$ver" "$f" --classical-sig "$sig"
done
