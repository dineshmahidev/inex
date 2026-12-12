# Build Manager — Product Documentation

**Version:** 1.1
**Updated:** 2026-12-12
**Owner:** dineshmahidev (dinesh.mahi.dev@gmail.com)
**Repo:** https://github.com/dineshmahidev/inex
**Live dashboard:** https://3210-agq3fcz5wnqt2wxkgdit6ey6gy.instabox.tech

> This document is written so a developer — or an **AI agent** — can configure the
> product from scratch and take a build **without prior context**.
> Follow sections in order (§8 = "take a build" playbook).

---

## 1. Product summary

Build Manager is a desktop-style web app for building Android apps
(Expo / React Native) inside a cloud sandbox (InstaBox), with live monitoring.

**Capabilities**

| # | Feature | Where |
|---|---------|-------|
| 1 | Connect up to **3 GitHub repos** (paste URL → clone → selectable chip) | UI → Repos card |
| 2 | **3 build workflows**: Debug / Release / Clean | UI → Workflow cards |
| 3 | **Live monitoring**: progress bar, stage, log tail (1.2 s polling) | UI → Progress + Live log |
| 4 | **Downloads**: Debug APK, Release APK, **Play Store AAB** + fast mirrors | UI → Run card |
| 5 | Builds run on **server (local Gradle)** and **GitHub Actions (cloud)** | RUN BUILD / ⚡ GitHub Actions |
| 6 | **Cache-aware** — npm / Expo prebuild / Gradle caches reused → ~2 min rebuilds | `ci/run-build.sh` |
| 7 | **Login protected** (HTTP Basic Auth) | `ci/auth.json` |
| 8 | **Secrets encrypted at rest** (keystore, google-services.json, AES-256) | `ci/*.enc` + `ci/.skey` |

**Current limits**

- Single login (no multi-user accounts) — credentials in `ci/auth.json`.
- InstaBox HTTPS route throttles downloads to ~5.7 KB/s → every build is also
  uploaded to **filebin.net** (~490 KB/s, 7-day validity) as the fast path.
- Server sleeps after 30 min idle; a keepalive loop keeps it awake.

---

## 2. Architecture

```
Browser (Edge --app window / PWA "Install this site as app")
   │  HTTPS + HTTP Basic Auth
   ▼
instabox.tech public tunnel  ──publish──►  port 3210 (localhost)
   ▼
ci/build-manager.mjs        Node.js, ZERO npm dependencies
   ├─ serves ci/ui.html, /manifest.json, /icon-*.png
   ├─ GET  /api/state                → full snapshot (repos, build, log, stats)
   ├─ POST /api/repos {url}          → clone/connect repo (max 3)
   ├─ DELETE /api/repos?id=          → disconnect (files stay on server)
   ├─ POST /api/build {repoId,workflow} → spawns ci/run-build.sh
   ├─ POST /api/ghbuild {repoId,type}   → GitHub Actions workflow_dispatch (PAT)
   ├─ POST /api/token {token}        → save GitHub PAT
   ├─ GET  /apk?repo=&type=          → debug|release APK download
   ├─ GET  /aab?repo=                → AAB (Play Store bundle) download
   └─ auth gate: 401 unless Basic Auth matches ci/auth.json
   ▼
ci/run-build.sh <repo-dir> <workflow>
   disk guards → npm (hash-stamped cache) → expo prebuild (dir-cached)
   → decrypt secrets → gradle (arm64-v8a only) → verify artifacts
   → filebin upload → status.json + build.log (live tail)
```

**Build artifacts flow:** Gradle outputs → `ci/logs/status.json` records paths →
UI download buttons (slow tunnel) **and** filebin fast links (auto-upload).

---

## 3. Repository layout

| Path | Purpose | Tracked in git? |
|------|---------|-----------------|
| `ci/build-manager.mjs` | Dashboard server (port 3210, zero deps) | ✅ |
| `ci/ui.html` | Single-file dark UI (repo chips, workflow cards, log) | ✅ |
| `ci/run-build.sh` | Build pipeline: debug / release / clean | ✅ |
| `ci/gen-icons.mjs` | Generates icon-192/512.png + build-manager.ico | ✅ |
| `ci/status-server.mjs` | Legacy single-repo server (superseded) | ✅ |
| `ci/build-debug.sh` | Legacy single debug runner (superseded) | ✅ |
| `.github/workflows/android-build.yml` | GitHub Actions: debug/release/clean dispatch | ✅ |
| `codemagic.yaml` | Codemagic workflows (android-debug / android-release) | ✅ |
| `PRODUCT.md` | This document | ✅ |
| `ci/auth.json` | Login credentials (JSON) | ❌ gitignored |
| `ci/repos.json` | Connected-repo registry (auto-managed, max 3) | ❌ gitignored |
| `ci/github.token` | GitHub PAT for cloud builds | ❌ gitignored |
| `ci/.skey` | AES key file for secrets at rest (chmod 600) | ❌ gitignored |
| `ci/keystore.env.enc` | Encrypted release keystore + passwords | ❌ gitignored |
| `ci/google-services.json.enc` | Encrypted Google services config | ❌ gitignored |
| `ci/release.keystore` | Generated release keystore (binary) | ❌ gitignored |
| `ci/logs/` | `build.log`, `status.json`, `manager.log`, old APKs | ❌ gitignored |

---

## 4. Configuration reference

### 4.1 Login — `ci/auth.json` (required)

HTTP Basic Auth for the whole dashboard (UI, API, APK downloads).

```json
{"user":"dinesh.mahi.dev@gmail.com","pass":"Dinesh@245"}
```

- File mode must be `600`.
- Change password: edit the file → restart the manager (§8.6).
- Verify locally:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3210/api/state          # expect 401
curl -s -u "USER:PASS" -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3210/api/state  # expect 200
```

The browser shows a native login prompt on first visit; credentials are then
attached to all same-origin requests (including `fetch` polling).

### 4.2 Repos — `ci/repos.json` (max 3)

Auto-managed by the UI. Manual format:

```json
[
  {
    "id": "inex",
    "name": "inex",
    "url": "git@github.com:dineshmahidev/inex.git",
    "dir": "/data/home/inex",
    "addedAt": "2026-12-12T12:28:00.000Z"
  }
]
```

- HTTPS GitHub URLs are converted to SSH (`git@github.com:owner/repo.git`)
  automatically — the server authenticates with its deployed SSH key
  (`instabox-dearapp`, added to the GitHub account).
- Extra checkouts live in `~/build-repos/<name>`; re-connecting adopts an
  existing checkout instead of re-cloning.
- Limit `MAX_REPOS = 3` is enforced in `build-manager.mjs`.

### 4.3 GitHub PAT — `ci/github.token` (optional)

Enables the ⚡ **GitHub Actions** button (cloud builds).

- Create: GitHub → Settings → Developer settings → Personal access tokens →
  **Fine-grained** (or classic with `repo` + `actions` scope).
- Paste in the UI (token row appears when no token is saved) or:

```bash
curl -X POST http://127.0.0.1:3210/api/token -H 'Content-Type: application/json' \
  -d '{"token":"ghp_..."}'
```

- Used to `workflow_dispatch` `.github/workflows/android-build.yml` and poll
  run status (badge shown in the log header).

### 4.4 Secrets encrypted at rest (AES-256-CBC)

| File | Content | During build |
|------|---------|--------------|
| `ci/.skey` | 64-hex AES key (`chmod 600`, **never commit**) | `-pass file:` input |
| `ci/keystore.env.enc` | base64 keystore + store/key passwords + alias | decrypted to temp → sourced → shredded |
| `ci/google-services.json.enc` | Google services config | decrypted to `android/app/google-services.json` → deleted after build |

Format of decrypted `keystore.env`:

```bash
ANDROID_KEYSTORE_BASE64=<base64 of .keystore>
ANDROID_KEYSTORE_PASSWORD=<password>
ANDROID_KEY_ALIAS=release
ANDROID_KEY_PASSWORD=<password>
```

Encrypt / decrypt commands (identical params both ways):

```bash
# encrypt
openssl enc -aes-256-cbc -salt -pbkdf2 -iter 100000 \
  -in ci/keystore.env -out ci/keystore.env.enc -pass file:ci/.skey
# decrypt (only needed for manual inspection)
openssl enc -aes-256-cbc -d -pbkdf2 -iter 100000 \
  -in ci/keystore.env.enc -out /tmp/ks.env -pass file:ci/.skey
```

**To add `google-services.json`:** place it at `ci/google-services.json`,
run the deploy script (§8) — it is encrypted and the plaintext removed; the
build pipeline re-hydrates it only for the build duration.

### 4.5 Server build environment (set by `run-build.sh`)

```bash
JAVA_HOME=/usr/lib/jvm/jdk-17.0.21.1+2      # Temurin JDK 17 (Debian 13 has no openjdk-17 pkg)
ANDROID_HOME=$HOME/Android/Sdk
GRADLE_USER_HOME=/opt/gradle-home            # outside repo → survives clean
REACT_NATIVE_ARCHITECTURES=arm64-v8a         # 4-ABI builds fill /data
```

Disk guards abort the build if `/data` < 2 GB or `/` < 1 GB free.

---

## 5. Build workflows

| Workflow | Gradle tasks | Outputs | Typical time (warm cache) |
|----------|--------------|---------|---------------------------|
| **debug** | `assembleDebug` | `app-debug.apk` | ~1 min 45 s |
| **release** | `assembleRelease bundleRelease assembleDebug` | signed `app-release.apk` + `app-release.aab` + debug apk | ~3–5 min + upload |
| **clean** | wipes `android/`, `.cxx`, `.kotlin`, Gradle caches → full rebuild | as debug | first build slower, then cached |

**Cache strategy (why rebuilds are fast):**

1. `npm install` skipped while `package.json` md5 matches `node_modules/.pkg-hash`
   (any dependency change → automatic reinstall).
2. `expo prebuild` skipped while `android/` exists.
3. Gradle caches in `/opt/gradle-home` survive — `clean` is the only thing
   that wipes them (778/830 tasks up-to-date on warm debug builds).
4. `arm64-v8a` only → far fewer native tasks.

**Signing:** release builds read `ci/keystore.env.enc` (decrypted in-memory);
without a keystore the APK/AAB is **unsigned** (`jarsigner -verify` reported
in the log). GitHub Actions release needs repo secrets
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`,
`ANDROID_KEY_PASSWORD` (absent → unsigned fallback).

**`status.json` schema** (written by `run-build.sh`, read by server + UI):

```json
{
  "repo": "inex", "workflow": "release",
  "state": "running|success|failed", "stage": "Gradle: ...", "percent": 45,
  "apks": { "debug": "/path/app-debug.apk", "release": "/path/app-release.apk" },
  "fast":   { "type": "release", "url": "https://filebin.net/<id>/app-release.bin" },
  "aab": "/path/app-release.aab",
  "fastAab": { "url": "https://filebin.net/<id>/app-release.bin" },
  "startedAt": "...", "finishedAt": "...", "durationSec": 107
}
```

---

## 6. API reference

All routes require Basic Auth. JSON in/out, `Cache-Control: no-cache`.

| Method | Route | Body / params | Success | Errors |
|--------|-------|---------------|---------|--------|
| GET | `/` | — | dashboard HTML | 401 |
| GET | `/api/state` | — | snapshot (see below) | 401 |
| POST | `/api/repos` | `{"url":"https://github.com/o/r"}` | `{"ok":true,"name":"r"}` | 400 invalid, 409-ish error text (max 3 / cloning) |
| DELETE | `/api/repos?id=r` | — | `{"ok":true}` | building now, not found |
| POST | `/api/build` | `{"repoId":"inex","workflow":"debug"}` | `{"ok":true}` | busy, low disk, no package.json |
| POST | `/api/ghbuild` | `{"repoId":"inex","type":"release"}` | `{"ok":true}` | no PAT, not GitHub repo, GitHub 4xx |
| POST | `/api/token` | `{"token":"ghp_..."}` | `{"ok":true}` | empty |
| GET | `/apk` | `?repo=inex&type=debug\|release` | APK bytes (`Content-Disposition`) | 404 no build / no such apk |
| GET | `/aab` | `?repo=inex` | AAB bytes | 404 run Release workflow first |
| GET | `/manifest.json`, `/icon-192.png`, `/icon-512.png` | — | PWA assets | — |

**`/api/state` snapshot:**

```json
{
  "repos": [ {"id","name","url","dir","addedAt"} ],
  "cloning": null, "cloneError": null,
  "building": {"repoId","workflow","startedAt"} | null,
  "status": { ...status.json... } | null,
  "logTail": "last 150 lines of build.log",
  "stats": {"data":{df},"root":{df},"load","memFree","memTotal","upH"},
  "githubBuild": {"repo","type","status","conclusion","htmlUrl"} | null,
  "hasToken": true, "maxRepos": 3, "workflows": ["debug","release","clean"]
}
```

**GitHub dispatch** posts to
`/repos/{owner}/{repo}/actions/workflows/android-build.yml/dispatches`
with `{"ref":"main","inputs":{"build_type":"debug|release|clean"}}`, then polls
`/actions/runs` every 5 s and mirrors status into `githubBuild`.

---

## 7. Using the UI

1. **Login** — browser prompt → `dinesh.mahi.dev@gmail.com` / `Dinesh@245`.
2. **Repos** — paste GitHub URL → **Connect** → chip appears → click to select
   (active chip is blue). **✕** disconnects (files stay on server). Max 3.
3. **Workflow** — click **Debug / Release / Clean** card (selected = blue).
4. **Run** — **RUN BUILD** (server) or **⚡ GitHub Actions** (cloud; first
   click asks for PAT if none saved).
5. **Monitor** — Progress bar + stage + auto-scrolling live log (1.2 s refresh).
6. **Download** — enabled once built:
   - `⬇ Debug APK` / `⬇ Release APK` / `📦 AAB (Play Store)` — via `/apk`, `/aab`
   - `⚡ Fast download` / `⚡ Fast AAB` — filebin mirrors (~490 KB/s)
   - filebin gives a `.bin` URL (filebin blocks `.apk`): download → rename
     `*.bin` → `*.apk` → install. Valid 7 days.
7. **Desktop install** — shortcut on Windows desktop opens Edge `--app`
   window (no browser chrome); or ⋮ → **Apps → Install this site as app**.

Header stats: free space on `/data` and `/`, load, memory, uptime.

---

## 8. Take a build — agent playbook

Step-by-step for a fresh machine or an AI agent. **All SSH interaction uses
the script-file pattern** (PowerShell strips `$` and inner quotes — never
inline complex commands):

```powershell
# 1) write a .sh file locally, then:
scp -o StrictHostKeyChecking=no -o UserKnownHostsFile=NUL -P 2222 `
  C:\local\script.sh ibssh_7lliuowt4hjbhugspymiqpt4jq@ssh.instabox.sh:/tmp/script.sh
ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=NUL -p 2222 `
  ibssh_7lliuowt4hjbhugspymiqpt4jq@ssh.instabox.sh 'bash /tmp/script.sh'
```

**SSH endpoint:** `ssh -p 2222 ibssh_7lliuowt4hjbhugspymiqpt4jq@ssh.instabox.sh`
(Debian 13 sandbox, user `user`, repo at `~/inex` = `/data/home/inex`).

### 8.1 Verify server environment

```bash
node -v                       # v22.x
/usr/lib/jvm/jdk-17.0.21.1+2/bin/java -version   # Temurin 17
ls $HOME/Android/Sdk          # platforms 34/35, NDK 27.1, cmake 3.22.1
df -h / /data                 # keep ≥2 GB free on /data before builds
```

### 8.2 Code + credentials

```bash
cd ~/inex && git pull --rebase origin main   # SSH key already deployed
# git identity for commits: dineshmahidev <dinesh.mahi.dev@gmail.com>
```

### 8.3 Deploy files (from repo checkout this is a no-op)

Place `ci/build-manager.mjs`, `ci/ui.html`, `ci/run-build.sh`,
`.github/workflows/android-build.yml`, `PRODUCT.md` → `chmod +x ci/run-build.sh`.

### 8.4 Create login + encrypt secrets (once)

```bash
printf '{"user":"dinesh.mahi.dev@gmail.com","pass":"Dinesh@245"}' > ci/auth.json && chmod 600 ci/auth.json
# keystore: generate once if missing (keytool), write ci/keystore.env, then:
openssl rand -hex 32 > ci/.skey && chmod 600 ci/.skey
openssl enc -aes-256-cbc -salt -pbkdf2 -iter 100000 -in ci/keystore.env -out ci/keystore.env.enc -pass file:ci/.skey
shred -u ci/keystore.env    # plaintext never stays on disk
```

Ensure `.gitignore` contains: `ci/auth.json`, `ci/.skey`,
`ci/keystore.env.enc`, `ci/google-services.json.enc`, `ci/release.keystore`,
`ci/github.token`, `ci/repos.json`, `ci/logs/`.

### 8.5 (Once) publish the port

```bash
instabox-port publish 3210
# → https://3210-agq3fcz5wnqt2wxkgdit6ey6gy.instabox.tech
# unpublish: instabox-port unpublish 3210
```

### 8.6 Start / restart the server

```bash
pkill -f "build-manager[.]mjs" ; sleep 1        # bracket trick: avoid self-match
cd ~/inex && nohup node ci/build-manager.mjs > ci/logs/manager.log 2>&1 &
sleep 2 && cat ci/logs/manager.log             # expect: listening on 3210
```

### 8.7 Trigger a build

```bash
curl -s -u "dinesh.mahi.dev@gmail.com:Dinesh@245" -X POST http://127.0.0.1:3210/api/build \
  -H 'Content-Type: application/json' -d '{"repoId":"inex","workflow":"release"}'
```

Workflows: `debug` | `release` (APK + AAB) | `clean`.

### 8.8 Watch until terminal state

```bash
# poll until status.json shows success/failed (write as a script file, run in background)
for i in $(seq 1 240); do
  ST=$(cat ~/inex/ci/logs/status.json)
  echo "$ST" | grep -qE '"state":"(success|failed)"' && { echo "$ST"; break; }
  sleep 6
done
tail -30 ~/inex/ci/logs/build.log
```

Live UI: dashboard Progress card + log tail; or `curl -u ... /api/state`.

### 8.9 Collect artifacts

```bash
# via API (tunnel is slow, ~5.7 KB/s):
curl -u "USER:PASS" -o out.apk "http://127.0.0.1:3210/api/..." # use public URL for device
# fast path: status.json "fast"/"fastAab" filebin URLs (~490 KB/s)
#   download → rename .bin → .apk → install / upload to Play Console
```

### 8.10 Ship changes

```bash
cd ~/inex
git add <files> && git -c user.name=dineshmahidev -c user.email=dinesh.mahi.dev@gmail.com \
  commit -m "..." && git push origin main
```

---

## 9. Artifact delivery (speed reality)

| Route | Speed | Notes |
|-------|-------|-------|
| InstaBox HTTPS (dashboard buttons, `/apk`, `/aab`) | **~5.7 KB/s** | provider-side throttle (user link: 780 KB/s, server link: fast) |
| **filebin.net** auto-upload (⚡ buttons) | **~490 KB/s** | `.apk`/`.aab` blocked by filebin → uploaded as `.bin`, rename after download; valid **7 days** |

`run-build.sh` uploads the primary APK (and AAB on release) automatically and
records the URLs in `status.json`. Upload failure is non-fatal (warning only).

---

## 10. Server operations

- **Sleep:** 30 min idle → paused; max runtime 2 h → 8 h; ~10 min cooldown.
  Keepalive: loop appending to `/tmp/keepalive.log` every 20 min.
- **Logs:** `ci/logs/manager.log` (server), `ci/logs/build.log` (build, truncated
  each run), `ci/logs/status.json` (machine-readable state).
- **Disk hygiene** (if `/data` fills during builds):

```bash
find ~/inex/node_modules -type d \( -path "*/android/build" -o -path "*/android/.cxx" -o -name ".kotlin" \) -prune -exec rm -rf {} +
rm -rf /opt/gradle-home/caches /opt/gradle-home/daemon   # also done by "clean" workflow
```

- **Port:** `instabox-port publish 3210` / `unpublish 3210`.
- **Process check:** `ps aux | grep build-manager | grep -v grep`.

---

## 11. CI integrations

| CI | Config | Trigger |
|----|--------|---------|
| **This product (server)** | `ci/run-build.sh` | UI RUN BUILD → `/api/build` |
| **GitHub Actions** | `.github/workflows/android-build.yml` | UI ⚡ button (`workflow_dispatch`, input `build_type`) or repo tab |
| **Codemagic** | `codemagic.yaml` (`android-debug`, `android-release`) | push / Codemagic UI; keystore via env group `ANDROID_KEYSTORE_*` |

GitHub release signing secrets: `ANDROID_KEYSTORE_BASE64`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.

---

## 12. Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| 401 on dashboard | wrong/missing login | check `ci/auth.json`, restart server (§8.6) |
| Dashboard blank / tunnel dead | server slept or port unpublished | `instabox-port publish 3210`; restart manager; check keepalive |
| `Low disk on /data` build abort | caches filled disk | run **Clean** workflow or disk-hygiene command (§10) |
| `npm install` runs every build | `node_modules/.pkg-hash` missing/mismatched | let it finish once — stamp is rewritten |
| `expo prebuild failed` | corrupted `android/` | run **Clean** workflow |
| Release APK/AAB **unsigned** | `keystore.env.enc` missing or `.skey` mismatch | §4.4 — verify decrypt manually |
| `google-services.json decrypt failed` | wrong `.skey` | re-encrypt with current key |
| filebin upload warning | host down/blocked | use dashboard `/apk` `/aab` (slow) or retry build |
| `PowerShell ... syntax error near '('` | inline SSH quoting | always: write `.sh` → `scp` → `bash /tmp/x.sh` |
| Clone fails on Connect | repo URL wrong or SSH key missing for that org | verify `ssh -T git@github.com`; use HTTPS→SSH conversion rules (§4.2) |
| ⚡ GitHub button errors | no PAT or workflow file missing | save PAT (§4.3); ensure `.github/workflows/android-build.yml` pushed |
| Old status shown after deploy | status.json from previous build | normal — new run overwrites within ~1 s |

---

## 13. Security notes

- Dashboard is **Basic Auth over HTTPS** (tunnel). Password lives in
  `ci/auth.json` (mode 600) — **change it** if the repo/doc is shared.
- `ci/.skey` is the only key for secrets at rest: **never commit, never log**;
  deleting it makes `*.enc` unreadable (re-create keystore if lost).
- Keystore passwords are random (`openssl rand -hex 12`), stored only inside
  the encrypted env file; plaintext is shredded after encryption.
- Git-ignored runtime files are listed in §3; keep it that way.

---

## 14. Change log

| Version | Date | Change |
|---------|------|--------|
| 1.0 | 2026-12-12 | Multi-repo build manager: 3 repos, 3 workflows, live log, cache-aware builds, filebin fast download, GitHub Actions trigger |
| 1.1 | 2026-12-12 | Login (Basic Auth), AAB (Play Store) build + download + fast mirror, secrets encrypted at rest (keystore / google-services), app icons + PWA, **this document** |
