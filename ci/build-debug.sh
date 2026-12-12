#!/bin/bash
# Tracksy — local debug build runner with status reporting
# Used by ci/status-server.mjs to build the Android debug APK on this server.
set -o pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT" || exit 1

# Build environment (non-interactive shells don't source .bashrc)
export JAVA_HOME=/usr/lib/jvm/jdk-17.0.21.1+2
export ANDROID_HOME="$HOME/Android/Sdk"
export GRADLE_USER_HOME=/opt/gradle-home
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"

LOG_DIR="$ROOT/ci/logs"
mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/build.log"
STATUS="$LOG_DIR/status.json"

STARTED=$(date +%s)

set_status() {
  # $1 = state, $2 = phase, $3 = apk path ('' if none), $4 = error message ('' if none)
  local finished=""
  [ "$1" = "success" ] || [ "$1" = "failed" ] && finished=$(date +%s)
  printf '{"state":"%s","phase":"%s","startedAt":%s,"finishedAt":%s,"apk":"%s","error":"%s"}\n' \
    "$1" "$2" "$STARTED" "${finished:-0}" "$3" "$4" > "$STATUS"
}

step() {
  echo ""
  echo "============================================================"
  echo ">>> [$1] $2"
  echo "============================================================"
}

step "1/4" "Installing npm dependencies"
set_status running "Installing npm dependencies" "" ""
if ! npm install >> "$LOG" 2>&1; then
  set_status failed "npm install failed" "" "npm install failed — see log"
  exit 1
fi

step "2/4" "Expo prebuild (generating android/ project)"
set_status running "Expo prebuild (generating android/ project)" "" ""
if ! npx expo prebuild --platform android --no-install >> "$LOG" 2>&1; then
  set_status failed "Expo prebuild failed" "" "expo prebuild failed — see log"
  exit 1
fi

# prebuild regenerates android/ — point Gradle at the SDK explicitly
printf 'sdk.dir=%s\n' "$ANDROID_HOME" > android/local.properties

step "3/4" "Gradle assembleDebug"
set_status running "Gradle assembleDebug" "" ""
# arm64-only: 4-ABI native builds exploded node_modules to 12G and filled /data
if ! (cd android && ./gradlew assembleDebug --no-daemon \
      -PreactNativeArchitectures=arm64-v8a \
      -Porg.gradle.jvmargs="-Xmx3g -XX:MaxMetaspaceSize=512m") >> "$LOG" 2>&1; then
  set_status failed "Gradle assembleDebug failed" "" "gradle build failed — see log"
  exit 1
fi

step "4/4" "Build complete"
APK=$(ls -t android/app/build/outputs/apk/debug/*.apk 2>/dev/null | head -1)
if [ -z "$APK" ]; then
  set_status failed "APK not found" "" "build finished but no APK produced"
  exit 1
fi
cp "$APK" "$LOG_DIR/tracksy-debug.apk"
set_status success "Debug APK ready" "ci/logs/tracksy-debug.apk" ""
echo "APK: $APK"
