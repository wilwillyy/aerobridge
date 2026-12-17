#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
RUNTIME_DIR="${ROOT_DIR}/.srs-runtime"
SRS_DIR="${RUNTIME_DIR}/srs"
SRS_TRUNK="${SRS_DIR}/trunk"
SRS_BIN="${SRS_TRUNK}/objs/srs"
REBUILD="false"

if [[ "${1:-}" == "--rebuild" ]]; then
  REBUILD="true"
fi

mkdir -p "${RUNTIME_DIR}"

if [[ ! -d "${SRS_DIR}/.git" ]]; then
  echo "Cloning ossrs/srs v6.0-r3 into ${SRS_DIR}..."
  git clone --depth 1 --branch v6.0-r3 https://github.com/ossrs/srs.git "${SRS_DIR}"
fi

if [[ -x "${SRS_BIN}" && "${REBUILD}" != "true" ]]; then
  echo "Native SRS binary already exists at ${SRS_BIN}"
  "${SRS_BIN}" -v
  exit 0
fi

cd "${SRS_TRUNK}"

if ! command -v automake >/dev/null 2>&1 || ! command -v autoconf >/dev/null 2>&1; then
  echo "Missing automake/autoconf. Install via: brew install automake autoconf libtool" >&2
  exit 1
fi

JOBS="$(sysctl -n hw.ncpu 2>/dev/null || echo 4)"
echo "Configuring SRS for macOS $(uname -m) (production low-overhead flags)..."
./configure --srt=off --utest=off --sanitizer=off --rtc=on --h265=on

echo "Compiling SRS using ${JOBS} jobs..."
make -j"${JOBS}"

if [[ ! -x "${SRS_BIN}" ]]; then
  echo "SRS build finished without binary at ${SRS_BIN}" >&2
  exit 1
fi

echo "SRS built successfully:"
"${SRS_BIN}" -v
