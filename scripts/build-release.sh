#!/usr/bin/env bash
# 一条命令出 release 包（Gradle 路线，唯一推荐路线）。
# 前置：JDK17 + Android SDK + Gradle 8.9，见 README「构建环境」。
# 用法：bash scripts/build-release.sh [输出目录]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="${1:-$ROOT/dist}"

export JAVA_HOME="${JAVA_HOME:-/home/user/android-sdk/jdk-17.0.20.1+1}"
export ANDROID_HOME="${ANDROID_HOME:-/home/user/android-sdk}"
export PATH="$JAVA_HOME/bin:$PATH"
GRADLE_BIN="${GRADLE_BIN:-/home/user/android-sdk/gradle-8.9/bin/gradle}"
# 环境证书链在系统信任库之外，JDK 需要显式指向合并后的 JKS，否则 AGP 下载依赖报 PKIX
if [ -f "$ROOT/../certs/system-truststore.jks" ]; then
  export GRADLE_OPTS="-Djavax.net.ssl.trustStore=$ROOT/../certs/system-truststore.jks -Djavax.net.ssl.trustStorePassword=changeit"
fi

# 三处版本号一致才许出包（#12）
bash "$ROOT/scripts/check-version.sh"

# 网页源 → 打包 assets（唯一源是 jwxt-webapp/）
bash "$ROOT/scripts/sync-web-assets.sh"

cd "$ROOT/cicp-jwxt-android"
"$GRADLE_BIN" assembleRelease --no-daemon

APK="$ROOT/cicp-jwxt-android/app/build/outputs/apk/release/app-release.apk"
mkdir -p "$OUT_DIR"
VER="$(grep -oP 'versionName "\K[^"]+' "$ROOT/cicp-jwxt-android/app/build.gradle")"
CODE="$(grep -oP 'versionCode \K[0-9]+' "$ROOT/cicp-jwxt-android/app/build.gradle")"
VSEQ="$(grep -oP 'appVNum">\KV[0-9]+' "$ROOT/jwxt-webapp/index.html" | head -1)"
TARGET="$OUT_DIR/cicp-jwxt-v$VER-$VSEQ.apk"
cp "$APK" "$TARGET"

echo "已完成：$TARGET"
echo "versionCode=$CODE versionName=$VER 页内标识=$VSEQ"
"$ANDROID_HOME/build-tools/35.0.0/apksigner" verify --print-certs "$TARGET" | grep -E "SHA-256" || true
md5sum "$TARGET"