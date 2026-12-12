#!/bin/bash
# Usage: run-build.sh <repo-dir> <workflow>
# workflow: debug | release | clean
set -u
REPO_DIR="$(cd "$1" 2>/dev/null && pwd)" || { echo "bad repo dir"; exit 1; }
WORKFLOW="${2:-debug}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

export ANDROID_HOME="$HOME/Android/Sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$ANDROID_HOME/platform-tools:$PATH"
export JAVA_HOME="/usr/lib/jvm/jdk-17.0.21.1+2"
export GRADLE_USER_HOME="/opt/gradle-home"
export CI=1
export EXPO_NO_TELEMETRY=1
export REACT_NATIVE_ARCHITECTURES=arm64-v8a

REPO_NAME="$(basename "$REPO_DIR")"
LOG_DIR="$REPO_DIR/ci/logs"
mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/build.log"
STATUS="$LOG_DIR/status.json"
STARTED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
START_TS=$(date +%s)
DEBUG_APK=""
RELEASE_APK=""
AAB=""
FAST_URL=""
FAST_TYPE=""
FAST_AAB=""
GS_PLACED=""
KS_TMP=""
KS_FILE=""

: > "$LOG"
exec >>"$LOG" 2>&1
echo "################################################################"
echo "# Build: repo=$REPO_NAME workflow=$WORKFLOW  $(date -u)"
echo "################################################################"

json_str() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g; s/^/"/; s/$/"/'; }

set_status() {
  local state="$1" stage="$2" pct="$3"
  local fin="null" dur=0
  case "$state" in
    success|failed)
      fin="\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\""
      dur=$(( $(date +%s) - START_TS )) ;;
  esac
  local dj="null" rj="null" fj="null" ftj="null" aj="null" faj="null"
  if [ -n "$DEBUG_APK" ]; then dj="\"$DEBUG_APK\""; fi
  if [ -n "$RELEASE_APK" ]; then rj="\"$RELEASE_APK\""; fi
  if [ -n "$FAST_URL" ]; then fj="\"$FAST_URL\""; fi
  if [ -n "$FAST_TYPE" ]; then ftj="\"$FAST_TYPE\""; fi
  if [ -n "$AAB" ]; then aj="\"$AAB\""; fi
  if [ -n "$FAST_AAB" ]; then faj="\"$FAST_AAB\""; fi
  cat > "$STATUS" <<EOF
{"repo":"$REPO_NAME","workflow":"$WORKFLOW","state":"$state","stage":$(json_str "$stage"),"percent":$pct,"apks":{"debug":$dj,"release":$rj},"fast":{"type":$ftj,"url":$fj},"aab":$aj,"fastAab":$faj,"startedAt":"$STARTED","finishedAt":$fin,"durationSec":$dur}
EOF
}

cleanup_secrets() {
  if [ -n "$GS_PLACED" ] && [ -f "$GS_PLACED" ]; then rm -f "$GS_PLACED"; fi
  if [ -n "$KS_TMP" ] && [ -f "$KS_TMP" ]; then rm -f "$KS_TMP"; fi
  if [ -n "$KS_FILE" ] && [ -f "$KS_FILE" ]; then rm -f "$KS_FILE"; fi
}

fail() {
  echo "ERROR: $1"
  cleanup_secrets
  set_status failed "$1" "${2:-50}"
  exit 1
}

avail_kb() { df -Pk "$1" 2>/dev/null | awk 'NR==2{print $4}'; }

# --- disk guards ---
DATA_KB=$(avail_kb /data); ROOT_KB=$(avail_kb /)
if [ "${DATA_KB:-0}" -lt 2097152 ]; then fail "Low disk on /data: $((DATA_KB/1024))MB free" 0; fi
if [ "${ROOT_KB:-0}" -lt 1048576 ]; then fail "Low disk on /: $((ROOT_KB/1024))MB free" 0; fi

[ -f "$REPO_DIR/package.json" ] || fail "No package.json - not a Node/Expo project" 5
rm -f /tmp/apkpart_* 2>/dev/null

set_status running "Preparing" 5
echo "--- node $(node -v 2>/dev/null) | workflow=$WORKFLOW | repo=$REPO_NAME"

# arm64-only flag (survives future prebuilds)
if [ -f "$REPO_DIR/android/gradle.properties" ] && ! grep -q "reactNativeArchitectures" "$REPO_DIR/android/gradle.properties"; then
  echo "reactNativeArchitectures=arm64-v8a" >> "$REPO_DIR/android/gradle.properties"
fi

# --- CLEAN: wipe native caches for a fresh build ---
if [ "$WORKFLOW" = "clean" ]; then
  set_status running "Clean - wiping native caches" 8
  echo "=== CLEAN: android/, .cxx, .kotlin, gradle caches ==="
  rm -rf "$REPO_DIR/android" "$REPO_DIR/node_modules/.gradle" 2>/dev/null
  find "$REPO_DIR/node_modules" -type d \( -path "*/android/build" -o -path "*/android/.cxx" -o -name .kotlin \) -prune -exec rm -rf {} + 2>/dev/null
  rm -rf "$GRADLE_USER_HOME/caches" "$GRADLE_USER_HOME/daemon" 2>/dev/null
  echo "clean done: $(date +%T)"
fi

# --- npm deps (cached fast path; re-install if package.json changed) ---
PKG_HASH="$(md5sum "$REPO_DIR/package.json" 2>/dev/null | cut -d' ' -f1)"
HASH_STAMP="$REPO_DIR/node_modules/.pkg-hash"
NEED_NPM=0
if [ ! -d "$REPO_DIR/node_modules/.bin" ]; then
  NEED_NPM=1
elif [ "$(cat "$HASH_STAMP" 2>/dev/null)" != "$PKG_HASH" ]; then
  NEED_NPM=1
fi
if [ "$NEED_NPM" = "1" ]; then
  set_status running "Installing npm dependencies" 12
  echo "=== npm install (missing or package.json changed) ==="
  cd "$REPO_DIR" || fail "cd to repo failed"
  npm install --no-audit --no-fund --loglevel=error || fail "npm install failed" 15
  echo "$PKG_HASH" > "$HASH_STAMP"
else
  echo "=== npm install: cache hit (package.json unchanged), skipped ==="
fi

# --- expo prebuild (cached fast path) ---
if [ ! -d "$REPO_DIR/android" ]; then
  if [ -f "$REPO_DIR/app.json" ] || [ -f "$REPO_DIR/app.config.js" ] || [ -f "$REPO_DIR/app.config.ts" ] || [ -f "$REPO_DIR/app.config.mjs" ]; then
    set_status running "Expo prebuild (generating android/)" 25
    echo "=== npx expo prebuild --platform android --no-install ==="
    cd "$REPO_DIR" || fail "cd to repo failed"
    npx expo prebuild --platform android --no-install || fail "expo prebuild failed" 30
  else
    fail "android/ missing and no Expo config - cannot build" 30
  fi
else
  echo "=== expo prebuild: android/ exists, skipped (cache) ==="
fi

cd "$REPO_DIR/android" || fail "no android dir" 35

# --- secrets: encrypted at rest (ci/*.enc decrypted with ci/.skey) ---
SKEY="$SCRIPT_DIR/.skey"
decrypt_file() {
  [ -f "$1" ] && [ -f "$SKEY" ] || return 1
  openssl enc -aes-256-cbc -d -pbkdf2 -iter 100000 -in "$1" -out "$2" -pass file:"$SKEY" 2>/dev/null
}
if [ -f "$SCRIPT_DIR/google-services.json.enc" ]; then
  GS_OUT="$REPO_DIR/android/app/google-services.json"
  if decrypt_file "$SCRIPT_DIR/google-services.json.enc" "$GS_OUT"; then
    GS_PLACED="$GS_OUT"
    echo "google-services.json decrypted for build (re-encrypted at rest after)"
  else
    echo "WARN: google-services.json decrypt failed"
  fi
fi

# --- keystore (optional, release signing; encrypted at rest preferred) ---
KS_ARGS=""
KS_NOTE="unsigned"
KS_ENV=""
if [ -f "$SCRIPT_DIR/keystore.env.enc" ]; then
  KS_TMP="$(mktemp /tmp/ksenv.XXXXXX)"
  if decrypt_file "$SCRIPT_DIR/keystore.env.enc" "$KS_TMP"; then
    KS_ENV="$KS_TMP"
  else
    rm -f "$KS_TMP"; KS_TMP=""
    echo "WARN: keystore.env.enc decrypt failed - building unsigned"
  fi
fi
if [ -z "$KS_ENV" ]; then
  for c in "$REPO_DIR/ci/keystore.env" "$SCRIPT_DIR/keystore.env"; do
    if [ -f "$c" ]; then KS_ENV="$c"; break; fi
  done
fi
if [ -n "$KS_ENV" ]; then
  # shellcheck disable=SC1090
  . "$KS_ENV"
  if [ -n "$KS_TMP" ]; then rm -f "$KS_TMP"; KS_TMP=""; fi
  if [ -n "${ANDROID_KEYSTORE_BASE64:-}" ]; then
    KS_FILE="/tmp/${REPO_NAME}.keystore"
    if echo "$ANDROID_KEYSTORE_BASE64" | base64 -d > "$KS_FILE" 2>/dev/null; then
      KS_ARGS="-Pandroid.injected.signing.store.file=$KS_FILE -Pandroid.injected.signing.store.password=${ANDROID_KEYSTORE_PASSWORD:-} -Pandroid.injected.signing.key.alias=${ANDROID_KEY_ALIAS:-} -Pandroid.injected.signing.key.password=${ANDROID_KEY_PASSWORD:-}"
      KS_NOTE="signed"
      echo "keystore loaded (was encrypted at rest)"
    else
      echo "WARN: keystore decode failed - building unsigned"
    fi
  fi
else
  echo "NOTE: no keystore - release APK/AAB will be UNSIGNED"
fi

# --- gradle build ---
if [ "$WORKFLOW" = "release" ]; then
  set_status running "Gradle: assembleRelease + bundleRelease (AAB) + assembleDebug ($KS_NOTE)" 45
  echo "=== ./gradlew assembleRelease bundleRelease assembleDebug (arm64-v8a, $KS_NOTE) ==="
  # shellcheck disable=SC2086
  ./gradlew assembleRelease bundleRelease assembleDebug -PreactNativeArchitectures=arm64-v8a $KS_ARGS || fail "Gradle build failed" 80
else
  set_status running "Gradle: assembleDebug" 45
  echo "=== ./gradlew assembleDebug (arm64-v8a) ==="
  ./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a || fail "Gradle build failed" 80
fi

# --- artifacts ---
set_status running "Verifying artifacts" 85
DEBUG_APK="$(ls -t "$REPO_DIR/android/app/build/outputs/apk/debug/"*.apk 2>/dev/null | head -n1)"
RELEASE_APK="$(ls -t "$REPO_DIR/android/app/build/outputs/apk/release/"*.apk 2>/dev/null | head -n1)"
AAB="$(ls -t "$REPO_DIR/android/app/build/outputs/bundle/release/"*.aab 2>/dev/null | head -n1)"
if [ -z "$DEBUG_APK" ] && [ -z "$RELEASE_APK" ]; then fail "No APK produced" 90; fi
echo "debug apk:   ${DEBUG_APK:-none}"
echo "release apk: ${RELEASE_APK:-none}"
echo "AAB bundle:  ${AAB:-none}"
if [ -n "$AAB" ]; then
  if jarsigner -verify "$AAB" >/dev/null 2>&1; then
    echo "AAB signature: verified OK"
  else
    echo "AAB signature: unsigned (add keystore for Play Store)"
  fi
fi

# --- fast download upload (filebin; instabox route is slow) ---
PRIMARY=""
if [ "$WORKFLOW" = "release" ] && [ -n "$RELEASE_APK" ]; then
  PRIMARY="$RELEASE_APK"; FAST_TYPE="release"
elif [ -n "$DEBUG_APK" ]; then
  PRIMARY="$DEBUG_APK"; FAST_TYPE="debug"
elif [ -n "$RELEASE_APK" ]; then
  PRIMARY="$RELEASE_APK"; FAST_TYPE="release"
fi
if [ -n "$PRIMARY" ]; then
  set_status running "Uploading APK for fast download (filebin)" 92
  BIN_ID="$(date +%s)$RANDOM"
  FNAME="$(basename "$PRIMARY" | sed 's/\.apk$/.bin/')"
  echo "=== upload: https://filebin.net/$BIN_ID/$FNAME ==="
  if curl -sS --max-time 300 -T "$PRIMARY" "https://filebin.net/$BIN_ID/$FNAME" >/dev/null 2>&1; then
    FAST_URL="https://filebin.net/$BIN_ID/$FNAME"
    echo "fast URL: $FAST_URL"
  else
    echo "WARN: filebin upload failed - use dashboard download (slow route)"
    FAST_URL=""; FAST_TYPE=""
  fi
fi

# --- AAB fast upload (release workflow only) ---
if [ "$WORKFLOW" = "release" ] && [ -n "$AAB" ]; then
  set_status running "Uploading AAB for fast download (filebin)" 96
  BIN_ID2="$(date +%s)$RANDOM"
  echo "=== upload AAB: https://filebin.net/$BIN_ID2/app-release.bin ==="
  if curl -sS --max-time 300 -T "$AAB" "https://filebin.net/$BIN_ID2/app-release.bin" >/dev/null 2>&1; then
    FAST_AAB="https://filebin.net/$BIN_ID2/app-release.bin"
    echo "fast AAB URL: $FAST_AAB"
  else
    echo "WARN: AAB upload failed - use dashboard /aab download"
  fi
fi

cleanup_secrets
set_status success "Build SUCCESS" 100
echo "=== BUILD SUCCESS in $(( $(date +%s) - START_TS ))s ==="
exit 0
