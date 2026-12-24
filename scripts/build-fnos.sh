#!/usr/bin/env bash
# Builds native fnOS .fpk packages for Bowel (no Docker) using official fnpack.
# Usage:
#   ./scripts/build-fnos.sh --arch amd64
#   ./scripts/build-fnos.sh --arch arm64
#   ./scripts/build-fnos.sh --arch all
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ARCH_ARG="all"
SKIP_WEB=0
SKIP_FETCH=0
VERSION_OVERRIDE="${FNOS_VERSION:-}"
FNPACK_VERSION="${FNPACK_VERSION:-1.2.3}"

while [ $# -gt 0 ]; do
  case "$1" in
    --arch)
      ARCH_ARG="${2:?missing value for --arch}"
      shift 2
      ;;
    --version)
      VERSION_OVERRIDE="${2:?missing value for --version}"
      shift 2
      ;;
    --skip-web)
      SKIP_WEB=1
      shift
      ;;
    --skip-fetch)
      SKIP_FETCH=1
      shift
      ;;
    -h|--help)
      echo "Usage: $0 [--arch amd64|arm64|all] [--version X.Y.Z] [--skip-web] [--skip-fetch]"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

case "$ARCH_ARG" in
  amd64|x86)   TARGETS=("amd64") ;;
  arm64|arm)   TARGETS=("arm64") ;;
  all)         TARGETS=("amd64" "arm64") ;;
  *)
    echo "Unsupported --arch: $ARCH_ARG (expected amd64, arm64, or all)" >&2
    exit 1
    ;;
esac

if [ -n "$VERSION_OVERRIDE" ]; then
  VERSION="${VERSION_OVERRIDE#v}"
else
  VERSION="$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' "$ROOT/mygo.json" | head -n1)"
fi
VERSION="${VERSION:-0.0.0}"
OUT_DIR="$ROOT/build/fnos"
mkdir -p "$OUT_DIR"

ensure_fnpack() {
  if command -v fnpack >/dev/null 2>&1; then
    command -v fnpack
    return 0
  fi
  local local_bin="$ROOT/build/tools/fnpack"
  if [ -x "$local_bin" ]; then
    echo "$local_bin"
    return 0
  fi
  local host_os host_arch
  host_os="$(go env GOOS)"
  host_arch="$(go env GOARCH)"
  mkdir -p "$ROOT/build/tools"
  local url="https://static2.fnnas.com/fnpack/fnpack-${FNPACK_VERSION}-${host_os}-${host_arch}"
  echo "--> Downloading official fnpack ${FNPACK_VERSION} (${host_os}-${host_arch})" >&2
  if curl -fsSL --retry 3 -o "$local_bin" "$url"; then
    chmod +x "$local_bin"
    echo "$local_bin"
    return 0
  fi
  rm -f "$local_bin"
  return 1
}

md5_of() {
  if command -v md5sum >/dev/null 2>&1; then
    md5sum "$1" | awk '{print $1}'
  else
    md5 -q "$1"
  fi
}

if [ "$SKIP_WEB" -eq 0 ]; then
  echo "==> Building embedded Web UI (web/dist)"
  if [ ! -d "$ROOT/web/node_modules" ]; then
    npm --prefix "$ROOT/web" ci || npm --prefix "$ROOT/web" install
  fi
  npm --prefix "$ROOT/web" run build
fi

FNPACK_BIN="$(ensure_fnpack || true)"

build_one() {
  local goarch="$1"
  local platform
  local mihomo_variant=""
  if [ "$goarch" = "amd64" ]; then
    platform="x86"
    mihomo_variant="v1"
  else
    platform="arm"
  fi

  echo "==> Building Bowel fnOS package for linux/$goarch (platform=$platform)"

  local core_bin="$ROOT/resources/linux-$goarch/bin/mihomo"
  if [ "$SKIP_FETCH" -eq 0 ] || [ ! -s "$core_bin" ]; then
    echo "--> Fetching mihomo core & geo data for linux/$goarch"
    GOOS=linux GOARCH="$goarch" MIHOMO_VARIANT="$mihomo_variant" "$ROOT/scripts/fetch-core.sh"
  fi
  if [ ! -s "$core_bin" ]; then
    echo "ERROR: mihomo binary missing at $core_bin" >&2
    exit 1
  fi

  local stage="$OUT_DIR/stage-$platform"
  rm -rf "$stage"
  mkdir -p "$stage"
  cp -R "$ROOT/fnos/template/." "$stage/"
  mkdir -p "$stage/wizard"

  # Render manifest with version & platform.
  sed -e "s/__VERSION__/$VERSION/g" -e "s/__PLATFORM__/$platform/g" \
    "$ROOT/fnos/template/manifest" > "$stage/manifest"

  # Cross-compile Bowel (CGO_ENABLED=0) with embedded web/dist.
  mkdir -p "$stage/app/bin" "$stage/app/geo" "$stage/app/licenses/bowel"
  local m="github.com/egoist/mygo"
  echo "--> Cross-compiling bowel (GOOS=linux GOARCH=$goarch CGO_ENABLED=0)"
  (
    cd "$ROOT"
    CGO_ENABLED=0 GOOS=linux GOARCH="$goarch" \
      go build -trimpath -o "$stage/app/bin/bowel" \
      -ldflags "-s -w -X $m.production=1 -X $m.packageName=bowel -X $m.packageVersion=$VERSION -X $m.packageIdentifier=dev.moho.app" \
      .
  )
  chmod +x "$stage/app/bin/bowel"

  # Also archive the standalone bowel binary for in-panel self-update.
  local bin_tgz="$OUT_DIR/bowel-linux-$goarch.tar.gz"
  COPYFILE_DISABLE=1 tar -czf "$bin_tgz" -C "$stage/app/bin" bowel

  # Bundle mihomo core, geo data, and mandatory licenses.
  cp "$core_bin" "$stage/app/bin/mihomo"
  chmod +x "$stage/app/bin/mihomo"
  chmod +x "$stage/cmd/"*

  if [ -d "$ROOT/resources/geo" ]; then
    cp -R "$ROOT/resources/geo/." "$stage/app/geo/"
  fi
  cp "$ROOT/LICENSE" "$ROOT/PACKAGING-EXCEPTION.md" "$stage/app/licenses/bowel/"
  if [ -d "$ROOT/resources/licenses/mihomo" ]; then
    mkdir -p "$stage/app/licenses/mihomo"
    cp -R "$ROOT/resources/licenses/mihomo/." "$stage/app/licenses/mihomo/"
  fi

  # Remove macOS metadata files if any.
  find "$stage" -name '.DS_Store' -delete

  local fpk="$OUT_DIR/bowel-$VERSION-$platform.fpk"
  rm -f "$fpk"

  if [ -n "$FNPACK_BIN" ]; then
    echo "--> Packaging with official fnpack ($FNPACK_BIN)"
    local build_tmp="$OUT_DIR/fnpack-out-$platform"
    rm -rf "$build_tmp"
    mkdir -p "$build_tmp"
    (cd "$build_tmp" && "$FNPACK_BIN" build -d "$stage")
    mv "$build_tmp/bowel.fpk" "$fpk"
    rm -rf "$build_tmp"
  else
    echo "--> fnpack unavailable; assembling .fpk tar.gz with MD5 checksum"
    local pkg_tmp="$OUT_DIR/pkg-$platform"
    rm -rf "$pkg_tmp"
    mkdir -p "$pkg_tmp"
    COPYFILE_DISABLE=1 tar -czf "$pkg_tmp/app.tgz" -C "$stage/app" .
    local sum
    sum="$(md5_of "$pkg_tmp/app.tgz")"
    cp "$stage/manifest" "$pkg_tmp/manifest"
    printf 'checksum              = %s\n' "$sum" >> "$pkg_tmp/manifest"
    cp "$stage/ICON.PNG" "$stage/ICON_256.PNG" "$pkg_tmp/"
    cp -R "$stage/config" "$stage/cmd" "$stage/wizard" "$pkg_tmp/"
    (cd "$pkg_tmp" && COPYFILE_DISABLE=1 tar -czf "$fpk" app.tgz cmd config ICON.PNG ICON_256.PNG manifest wizard)
    rm -rf "$pkg_tmp"
  fi

  echo "==> Built: $fpk ($(du -h "$fpk" | awk '{print $1}'))"
}

for arch in "${TARGETS[@]}"; do
  build_one "$arch"
done
