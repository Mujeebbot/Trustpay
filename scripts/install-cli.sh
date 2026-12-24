#!/usr/bin/env bash
# Linux x86_64 CI helper: Stellar CLI 27.1.0, checksum pinned.
set -euo pipefail
d=$(mktemp -d)
curl -sSfL -o "$d/c.tgz" https://github.com/stellar/stellar-cli/releases/download/v27.1.0/stellar-cli-27.1.0-x86_64-unknown-linux-gnu.tar.gz
echo "9915fe63753d7154c26bb9e6410cf1d1ff9727a9b378e663c2790ab7a266af94  $d/c.tgz" | sha256sum -c
tar xzf "$d/c.tgz" -C "$d"
echo "$d" >> "${GITHUB_PATH:-/dev/stdout}"
