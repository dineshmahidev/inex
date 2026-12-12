#!/usr/bin/env node
/**
 * Tracksy Build Dashboard — zero-dependency Node server.
 * Shows live Android debug build progress, log tail, APK download,
 * and server status (disk, memory, uptime).
 *
 * Run:  node ci/status-server.mjs   (default port 3210)
 * Public URL via: instabox-port publish 3210
 */
import { createServer } from "node:http";
import { readFile, stat, readdir } from "node:fs/promises";
import { spawn, exec } from "node:child_process";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOG_DIR = join(ROOT, "ci", "logs");
const LOG = join(LOG_DIR, "build.log");
const STATUS = join(LOG_DIR, "status.json");
const APK = join(LOG_DIR, "tracksy-debug.apk");
const PORT = Number(process.env.PORT || 3210);

const BOOT = Date.now();
let buildProc = null;

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

async function tailLog(lines = 60) {
  try {
    const text = await readFile(LOG, "utf8");
    return text.split("\n").slice(-lines).join("\n");
  } catch {
    return "(no build log yet)";
  }
}

async function systemInfo() {
  const run = (cmd) =>
    new Promise((res) => exec(cmd, (e, out) => res(e ? "" : out.trim())));
  const [disk, diskData, mem, up] = await Promise.all([
    run("df -h / | tail -1"),
    run("df -h /data | tail -1"),
    run("free -h | awk '/^Mem:/{print $3\" used / \"$2\" total\"}'"),
    run("uptime -p"),
  ]);
  const freeOf = (line) => (line.split(/\s+/)[3] || "?") + " free";
  return { disk: `/ ${freeOf(disk)} · /data ${freeOf(diskData)}`, mem, up };
}

async function apkInfo() {
  try {
    const s = await stat(APK);
    return { exists: true, size: s.size, mtime: s.mtimeMs };
  } catch {
    return { exists: false, size: 0, mtime: 0 };
  }
}

async function statusPayload() {
  const [st, apk, sys] = await Promise.all([
    readJson(STATUS),
    apkInfo(),
    systemInfo(),
  ]);
  const now = Date.now();
  const st2 = st; // status.json written by build script (authoritative across restarts)
  const running = buildProc !== null || st2?.state === "running";
  // build-debug.sh writes epoch SECONDS
  const startedMs = st?.startedAt ? st.startedAt * 1000 : 0;
  const finishedMs = st?.finishedAt ? st.finishedAt * 1000 : now;
  const elapsed = startedMs ? Math.round((finishedMs - startedMs) / 1000) : 0;
  return {
    running,
    state: st?.state || (running ? "running" : "idle"),
    phase: st?.phase || (running ? "Starting..." : "No build yet"),
    startedAt: startedMs,
    elapsed,
    error: st?.error || "",
    apk,
    log: await tailLog(running ? 40 : 60),
    sys,
    serverUptimeSec: Math.round((now - BOOT) / 1000),
  };
}

async function startBuild(res, force = false) {
  const prev = await readJson(STATUS);
  if (buildProc || (prev?.state === "running" && !force)) {
    res.writeHead(409).end(JSON.stringify({ ok: false, msg: "Build already running" }));
    return;
  }
  // reset previous status
  spawn("bash", ["-c", `mkdir -p "${LOG_DIR}" && : > "${LOG}" && rm -f "${STATUS}" "${APK}"`]);
  const child = spawn("bash", [join(ROOT, "ci", "build-debug.sh")], {
    cwd: ROOT,
    detached: true,
    stdio: "ignore",
  });
  child.unref();
  buildProc = child;
  child.on("exit", () => {
    buildProc = null;
  });
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ ok: true, msg: "Build started" }));
}

const HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Tracksy — Android Build Dashboard</title>
<style>
  :root { --bg:#0b1020; --card:#141b34; --line:#24304f; --txt:#e7ecff; --dim:#8b97c0;
          --ok:#2ee6a8; --run:#5aa9ff; --bad:#ff6b81; --idle:#f5c451; }
  * { box-sizing:border-box; }
  body { margin:0; background:radial-gradient(1200px 600px at 20% -10%,#1a2550,var(--bg));
         color:var(--txt); font-family:ui-sans-serif,system-ui,"Segoe UI",Roboto,sans-serif; }
  .wrap { max-width:960px; margin:0 auto; padding:28px 18px 60px; }
  h1 { font-size:26px; margin:0 0 4px; letter-spacing:.3px; }
  .sub { color:var(--dim); margin-bottom:22px; font-size:14px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(260px,1fr)); gap:14px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:16px 18px; }
  .card h2 { font-size:13px; text-transform:uppercase; letter-spacing:1.2px; color:var(--dim); margin:0 0 10px; }
  .badge { display:inline-block; padding:5px 12px; border-radius:999px; font-weight:700; font-size:13px; }
  .badge.running { background:rgba(90,169,255,.15); color:var(--run); border:1px solid var(--run); }
  .badge.success { background:rgba(46,230,168,.15); color:var(--ok); border:1px solid var(--ok); }
  .badge.failed  { background:rgba(255,107,129,.15); color:var(--bad); border:1px solid var(--bad); }
  .badge.idle    { background:rgba(245,196,81,.12); color:var(--idle); border:1px solid var(--idle); }
  .phase { margin-top:10px; font-size:15px; }
  .muted { color:var(--dim); font-size:13px; }
  .bar { height:8px; background:#0e1430; border-radius:99px; overflow:hidden; margin-top:12px; border:1px solid var(--line); }
  .bar > i { display:block; height:100%; width:35%; border-radius:99px;
             background:linear-gradient(90deg,transparent,var(--run),transparent);
             animation:slide 1.2s linear infinite; }
  @keyframes slide { from{transform:translateX(-100%)} to{transform:translateX(300%)} }
  pre { background:#0a0f22; border:1px solid var(--line); border-radius:10px; padding:12px;
        font-size:12px; line-height:1.5; max-height:340px; overflow:auto; white-space:pre-wrap;
        word-break:break-all; margin:0; color:#b9c6f2; }
  button { background:linear-gradient(180deg,#3d7dff,#2f62e6); color:#fff; border:0; padding:11px 20px;
           border-radius:10px; font-weight:700; font-size:15px; cursor:pointer; }
  button:disabled { opacity:.5; cursor:not-allowed; }
  .btns { display:flex; gap:10px; flex-wrap:wrap; margin-top:6px; }
  a.dl { display:inline-block; margin-top:10px; background:rgba(46,230,168,.14); color:var(--ok);
         border:1px solid var(--ok); padding:9px 16px; border-radius:10px; text-decoration:none; font-weight:700; }
  .kv { display:flex; justify-content:space-between; padding:5px 0; font-size:14px; border-bottom:1px dashed var(--line); }
  .kv:last-child { border-bottom:0; }
  .kv b { font-weight:600; color:var(--dim); }
  footer { margin-top:26px; color:var(--dim); font-size:12.5px; text-align:center; line-height:1.7; }
</style>
</head>
<body>
<div class="wrap">
  <h1>Tracksy <span style="color:var(--run)">/</span> Android Build Dashboard</h1>
  <div class="sub">Live debug-build progress on this cloud server &middot; auto-refreshes every 2s</div>

  <div class="grid">
    <div class="card">
      <h2>Build status</h2>
      <span id="badge" class="badge idle">IDLE</span>
      <div class="phase" id="phase">Loading…</div>
      <div class="bar" id="bar" style="display:none"><i></i></div>
      <div class="muted" id="elapsed" style="margin-top:8px"></div>
      <div class="btns">
        <button id="startBtn" onclick="startBuild()">▶ Start Debug Build</button>
        <a id="dlLink" class="dl" style="display:none" href="/apk">⬇ Download APK</a>
      </div>
      <div id="err" class="muted" style="color:var(--bad);margin-top:8px"></div>
    </div>

    <div class="card">
      <h2>Server</h2>
      <div class="kv"><b>Disk (/)</b><span id="disk">…</span></div>
      <div class="kv"><b>Memory</b><span id="mem">…</span></div>
      <div class="kv"><b>Uptime</b><span id="up">…</span></div>
      <div class="kv"><b>Dashboard uptime</b><span id="srvUp">…</span></div>
      <div class="muted" style="margin-top:10px">
        ⚠ Auto-pauses after <b>30 min idle</b>. Max run per wake: <b>2h → grows to 8h</b> with use.
        Open this page or SSH in to wake it.
      </div>
    </div>
  </div>

  <div class="card" style="margin-top:14px">
    <h2>Build log (live)</h2>
    <pre id="log">…</pre>
  </div>

  <footer>
    Trigger builds from this page — the APK is produced on this server by
    <code>ci/build-debug.sh</code> (npm install → expo prebuild → gradle assembleDebug).
    Codemagic CI/CD (<code>codemagic.yaml</code>) still builds in the cloud when the GitHub repo is connected.
  </footer>
</div>
<script>
async function refresh() {
  try {
    const s = await (await fetch('/api/status')).json();
    const badge = document.getElementById('badge');
    const label = { running:'BUILDING', success:'SUCCESS', failed:'FAILED', idle:'IDLE' }[s.state] || s.state.toUpperCase();
    badge.textContent = label;
    badge.className = 'badge ' + (s.state || 'idle');
    document.getElementById('phase').textContent = s.phase;
    document.getElementById('bar').style.display = s.running ? 'block' : 'none';
    document.getElementById('log').textContent = s.log;
    document.getElementById('disk').textContent = s.sys.disk;
    document.getElementById('mem').textContent = s.sys.mem;
    document.getElementById('up').textContent = s.sys.up;
    const h = Math.floor(s.serverUptimeSec/3600), m = Math.floor((s.serverUptimeSec%3600)/60);
    document.getElementById('srvUp').textContent = h + 'h ' + m + 'm';
    const el = document.getElementById('elapsed');
    el.textContent = s.elapsed ? 'Elapsed: ' + fmt(s.elapsed) : '';
    document.getElementById('err').textContent = s.error || '';
    document.getElementById('startBtn').disabled = s.running;
    document.getElementById('startBtn').textContent = s.running ? '⏳ Building…' : '▶ Start Debug Build';
    document.getElementById('dlLink').style.display = s.apk.exists && !s.running ? 'inline-block' : 'none';
    if (s.apk.exists) document.getElementById('dlLink').textContent =
      '⬇ Download APK (' + (s.apk.size/1048576).toFixed(1) + ' MB)';
  } catch (e) {
    document.getElementById('badge').textContent = 'SERVER OFFLINE';
    document.getElementById('badge').className = 'badge failed';
  }
}
function fmt(sec) { const m = Math.floor(sec/60), s = sec%60; return m + 'm ' + s + 's'; }
async function startBuild() {
  await fetch('/api/build', { method:'POST' });
  refresh();
}
refresh(); setInterval(refresh, 2000);
</script>
</body>
</html>`;

const MIME = { ".html": "text/html; charset=utf-8", ".mjs": "text/javascript", ".apk": "application/vnd.android.package-archive" };

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === "POST" && url.pathname === "/api/build")
    return startBuild(res, url.searchParams.has("force"));
  if (url.pathname === "/api/status") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(await statusPayload()));
  }
  if (url.pathname === "/apk") {
    try {
      const buf = await readFile(APK);
      res.writeHead(200, {
        "content-type": MIME[".apk"],
        "content-disposition": 'attachment; filename="tracksy-debug.apk"',
        "content-length": buf.length,
      });
      return res.end(buf);
    } catch {
      res.writeHead(404).end("APK not built yet");
      return;
    }
  }
  if (url.pathname === "/favicon.ico") return res.writeHead(204).end();
  res.writeHead(200, { "content-type": MIME[".html"] });
  res.end(HTML);
}).listen(PORT, () => console.log(`Tracksy build dashboard → http://localhost:${PORT}`));
