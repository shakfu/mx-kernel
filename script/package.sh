#!/bin/sh
#
# Assemble dist/mx-kernel-<version>-macos.zip from a built external, after
# checking that the external will load on another machine.
#
# Usage: package.sh <build-dir>

set -eu

BUILD="${1:?usage: package.sh <build-dir>}"
ROOT=$(cd "$(dirname "$0")/.." && pwd)
BUILD=$(cd "$BUILD" && pwd)
cd "$ROOT"

fail() { echo "package: $1" >&2; exit 1; }

VERSION=$(sed -n 's/^#define MX_KERNEL_VERSION "\(.*\)"/\1/p' source/projects/kernel/version.h)
[ -n "$VERSION" ] || fail "no version in version.h"
for f in package-info.json pyproject.toml; do
    grep -Eq "^ *\"?version\"? *[:=] *\"$VERSION\"" "$f" || fail "$f is not at version $VERSION"
done

BIN=externals/kernel.mxo/Contents/MacOS/kernel
[ -f "$BIN" ] || fail "no external at $BIN"
for arch in x86_64 arm64; do
    lipo "$BIN" -verify_arch "$arch" || fail "external lacks $arch"
done
# Only macOS and the frameworks inside Max may be linked.
OTHER=$(otool -L "$BIN" | grep '^	' | grep -vE '^	(/usr/lib/|/System/|@executable_path/\.\./Frameworks/(MaxAudioAPI|JitterAPI)\.framework/)' || true)
[ -z "$OTHER" ] || fail "external links to: $OTHER"
[ ! -d externals/kernel.mxo/Contents/Frameworks ] || fail "stale libraries in the external; run make clean"
codesign --verify --strict externals/kernel.mxo || fail "invalid signature"

STAGE="dist/mx-kernel"
ZIP="dist/mx-kernel-$VERSION-macos.zip"
rm -rf "$STAGE" "$ZIP"
mkdir -p "$STAGE/externals" "$STAGE/javascript" "$STAGE/licenses"

ditto externals/kernel.mxo "$STAGE/externals/kernel.mxo"
cp -R help patchers examples media "$STAGE/"
cp javascript/*.js "$STAGE/javascript/"
sed 's#source/projects/kernel/README.md#REFERENCE.md#g' README.md > "$STAGE/README.md"
cp package-info.json CHANGELOG.md LICENSE "$STAGE/"
cp source/projects/kernel/README.md "$STAGE/REFERENCE.md"

THIRDPARTY=source/projects/kernel/thirdparty
cp "$THIRDPARTY/xeus/LICENSE" "$STAGE/licenses/xeus.txt"
cp "$THIRDPARTY/xeus-zmq/LICENSE" "$STAGE/licenses/xeus-zmq.txt"
cp "$THIRDPARTY/json/LICENSE.MIT" "$STAGE/licenses/nlohmann-json.txt"
cp source/max-sdk-base/LICENSE.md "$STAGE/licenses/max-sdk-base.txt"
cp "$BUILD/_deps/cppzmq_source-src/LICENSE" "$STAGE/licenses/cppzmq.txt"
{
    echo "ZeroMQ 4.3.5, unmodified. Source:"
    echo "https://github.com/zeromq/libzmq/releases/download/v4.3.5/zeromq-4.3.5.tar.gz"
    echo
    cat "$BUILD/_deps/libzmq-src/LICENSE"
} > "$STAGE/licenses/libzmq.txt"

ditto -c -k --norsrc --noextattr --keepParent "$STAGE" "$ZIP"
echo "package: $ZIP"
