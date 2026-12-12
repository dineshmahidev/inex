#!/usr/bin/env node
// Build Manager - multi-repo build dashboard server (zero deps)
// Usage: node ci/build-manager.mjs   (port 3210)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';

const PORT = 3210;
const HOME = os.homedir();
const MANAGER_CI = path.join(HOME, 'inex', 'ci');
const REPOS_FILE = path.join(MANAGER_CI, 'repos.json');
const EXTRA_REPOS_DIR = path.join(HOME, 'build-repos');
const MAX_REPOS = 3;
const UI_FILE = path.join(MANAGER_CI, 'ui.html');
const TOKEN_FILE = path.join(MANAGER_CI, 'github.token');
const AUTH_FILE = path.join(MANAGER_CI, 'auth.json');
const RUN_BUILD = path.join(MANAGER_CI, 'run-build.sh');
const WORKFLOWS = ['debug', 'release', 'clean'];

let repos;
try { repos = JSON.parse(fs.readFileSync(REPOS_FILE, 'utf8')); }
catch { repos = null; }
if (!Array.isArray(repos)) {
  repos = [{
    id: 'inex',
    name: 'inex',
    url: 'git@github.com:dineshmahidev/inex.git',
    dir: path.join(HOME, 'inex'),
    addedAt: new Date().toISOString(),
  }];
}

function saveRepos() {
  fs.mkdirSync(MANAGER_CI, { recursive: true });
  fs.writeFileSync(REPOS_FILE, JSON.stringify(repos, null, 2));
}
saveRepos();

let building = null;          // {repoId, workflow, pid, startedAt}
let cloning = null;           // {url, name}
let cloneError = null;
let lastRepoId = null;        // whose status/log to show when idle
let githubBuild = null;       // {repo, type, status, conclusion, htmlUrl, updatedAt}
let ghTimer = null;
let statusCache = null;

// ---------- helpers ----------
function toSshUrl(u) {
  let m = u.match(/^https?:\/\/github\.com\/([^/]+)\/([^/?#]+?)(?:\.git)?\/?$/);
  if (m) return `git@github.com:${m[1]}/${m[2]}.git`;
  m = u.match(/^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?$/);
  if (m) return `git@github.com:${m[1]}/${m[2]}.git`;
  return u;
}
function ownerRepo(url) {
  const m = url.match(/github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?$/);
  return m ? { owner: m[1], repo: m[2] } : null;
}
function repoNameFromUrl(url) {
  const m = url.match(/github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?$/);
  return m ? m[2] : null;
}
function dfH(p) {
  try {
    const out = execFileSync('df', ['-h', p], { encoding: 'utf8' });
    const parts = (out.trim().split('\n')[1] || '').split(/\s+/);
    return { size: parts[1], used: parts[2], avail: parts[3], pct: parts[4] };
  } catch { return null; }
}
function getStats() {
  return {
    data: dfH('/data'),
    root: dfH('/'),
    load: os.loadavg()[0].toFixed(2),
    memFree: Math.round(os.freemem() / 1024 ** 3),
    memTotal: Math.round(os.totalmem() / 1024 ** 3),
    upH: (os.uptime() / 3600).toFixed(1),
  };
}
function statusFileFor(repoId) {
  const r = repos.find(x => x.id === repoId);
  if (!r) return null;
  return path.join(r.dir, 'ci', 'logs', 'status.json');
}
function readStatus() {
  const id = building?.repoId || lastRepoId;
  const f = statusFileFor(id);
  if (!f) return null;
  try {
    const s = JSON.parse(fs.readFileSync(f, 'utf8'));
    statusCache = s;
    return s;
  } catch { return statusCache; }
}
function readLogTail() {
  const id = building?.repoId || lastRepoId;
  const r = repos.find(x => x.id === id);
  if (!r) return '';
  try {
    const f = path.join(r.dir, 'ci', 'logs', 'build.log');
    const st = fs.statSync(f);
    if (st.size > 20 * 1024 * 1024) return '(log too large)';
    const buf = fs.readFileSync(f, 'utf8');
    const lines = buf.split('\n');
    return lines.slice(-150).join('\n');
  } catch { return ''; }
}
function snapshot() {
  return {
    repos,
    cloning,
    cloneError,
    building: building ? { repoId: building.repoId, workflow: building.workflow, startedAt: building.startedAt } : null,
    status: readStatus(),
    logTail: readLogTail(),
    stats: getStats(),
    githubBuild,
    hasToken: fs.existsSync(TOKEN_FILE),
    maxRepos: MAX_REPOS,
    workflows: WORKFLOWS,
  };
}

// ---------- repo connect ----------
function connectRepo(rawUrl) {
  if (repos.length >= MAX_REPOS) return { error: `Max ${MAX_REPOS} repos allowed` };
  if (cloning) return { error: 'A repo is connecting right now' };
  const url = toSshUrl(String(rawUrl || '').trim());
  const name = repoNameFromUrl(url);
  if (!name) return { error: 'Invalid GitHub URL (expected github.com/owner/repo)' };
  if (repos.some(r => r.id === name)) return { error: `Repo "${name}" already connected` };

  let dir = path.join(EXTRA_REPOS_DIR, name);
  if (fs.existsSync(dir)) {
    // adopt existing checkout
    repos.push({ id: name, name, url, dir, addedAt: new Date().toISOString() });
    saveRepos();
    spawn('git', ['-C', dir, 'pull', '--ff-only'], { stdio: 'ignore' });
    return { ok: true, name, adopted: true };
  }

  cloning = { url, name };
  cloneError = null;
  const child = spawn('git', ['clone', '--depth', '1', url, dir], { stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  child.stderr.on('data', d => { err += d.toString(); });
  const killTimer = setTimeout(() => { try { child.kill('kill'); } catch {} }, 5 * 60 * 1000);
  child.on('close', code => {
    clearTimeout(killTimer);
    cloning = null;
    if (code === 0) {
      repos.push({ id: name, name, url, dir, addedAt: new Date().toISOString() });
      saveRepos();
    } else {
      cloneError = 'Clone failed: ' + err.split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 300);
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    }
  });
  return { ok: true, name, cloning: true };
}

function disconnectRepo(id) {
  if (building?.repoId === id) return { error: 'That repo is building right now' };
  const i = repos.findIndex(r => r.id === id);
  if (i < 0) return { error: 'Repo not found' };
  repos.splice(i, 1);
  saveRepos();
  if (lastRepoId === id) lastRepoId = repos[0]?.id || null;
  return { ok: true };
}

// ---------- build ----------
function startBuild(repoId, workflow) {
  if (building) return { error: 'A build is already running' };
  if (cloning) return { error: 'A repo is connecting right now' };
  if (!WORKFLOWS.includes(workflow)) return { error: 'Bad workflow' };
  const repo = repos.find(r => r.id === repoId);
  if (!repo) return { error: 'Repo not found' };
  if (!fs.existsSync(path.join(repo.dir, 'package.json'))) return { error: 'Repo dir missing package.json' };

  try {
    const out = execFileSync('df', ['-Pk', '/data'], { encoding: 'utf8' });
    const kb = parseInt((out.trim().split('\n')[1] || '').split(/\s+/)[3] || '0', 10);
    if (kb < 2 * 1024 * 1024) return { error: `Low disk: ${Math.round(kb / 1024)}MB free on /data` };
  } catch {}

  fs.mkdirSync(path.join(repo.dir, 'ci', 'logs'), { recursive: true });
  const child = spawn('bash', [RUN_BUILD, repo.dir, workflow], { stdio: 'ignore' });
  building = { repoId, workflow, pid: child.pid, startedAt: Date.now() };
  lastRepoId = repoId;
  statusCache = null;
  child.on('close', () => { building = null; });
  return { ok: true };
}

// ---------- github actions ----------
async function ghDispatch(repoId, type) {
  const repo = repos.find(r => r.id === repoId);
  if (!repo) return { error: 'Repo not found' };
  if (!WORKFLOWS.includes(type)) return { error: 'Bad build type' };
  if (!fs.existsSync(TOKEN_FILE)) return { error: 'Set GitHub token first' };
  const or = ownerRepo(repo.url);
  if (!or) return { error: 'Not a GitHub repo' };
  const token = fs.readFileSync(TOKEN_FILE, 'utf8').trim();

  const r = await fetch(
    `https://api.github.com/repos/${or.owner}/${or.repo}/actions/workflows/android-build.yml/dispatches`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ref: 'main', inputs: { build_type: type } }),
    }
  );
  if (!r.ok) {
    const t = await r.text();
    return { error: `GitHub ${r.status}: ${t.slice(0, 200)}` };
  }
  githubBuild = {
    repo: repoId, type, status: 'queued', conclusion: null,
    htmlUrl: `https://github.com/${or.owner}/${or.repo}/actions`,
    updatedAt: Date.now(),
  };
  startGhPoll(or, token);
  return { ok: true };
}

function startGhPoll(or, token) {
  if (ghTimer) clearInterval(ghTimer);
  let tries = 0;
  ghTimer = setInterval(async () => {
    tries++;
    try {
      const r = await fetch(
        `https://api.github.com/repos/${or.owner}/${or.repo}/actions/runs?per_page=10`,
        { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' } }
      );
      const j = await r.json();
      const cutoff = Date.now() - 60 * 60 * 1000;
      const run = (j.workflow_runs || []).find(x =>
        x.event === 'workflow_dispatch' && Date.parse(x.created_at) > cutoff);
      if (run && githubBuild) {
        githubBuild = {
          ...githubBuild,
          status: run.status,
          conclusion: run.conclusion,
          htmlUrl: run.html_url,
          updatedAt: Date.now(),
        };
      }
      if ((run && run.status === 'completed') || tries > 720) clearInterval(ghTimer);
    } catch {}
  }, 5000);
}

// ---------- login (HTTP Basic Auth) ----------
function loadAuth() {
  try { return JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8')); }
  catch { return null; }
}
function safeEq(a, b) {
  try {
    const ba = Buffer.from(String(a)), bb = Buffer.from(String(b));
    return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
  } catch { return false; }
}
function checkAuth(req) {
  const A = loadAuth();
  if (!A || !A.user || !A.pass) return false;
  const h = req.headers.authorization || '';
  if (!h.startsWith('Basic ')) return false;
  try {
    const raw = Buffer.from(h.slice(6), 'base64').toString('utf8');
    const i = raw.indexOf(':');
    if (i < 0) return false;
    return safeEq(raw.slice(0, i), A.user) && safeEq(raw.slice(i + 1), A.pass);
  } catch { return false; }
}

// ---------- http ----------
function json(res, obj, code = 200) {
  const b = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
  res.end(b);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
function serveApk(res, url) {
  const repoId = url.searchParams.get('repo');
  const type = url.searchParams.get('type') === 'release' ? 'release' : 'debug';
  const repo = repos.find(r => r.id === repoId);
  if (!repo) return json(res, { error: 'repo not found' }, 404);
  let st;
  try { st = JSON.parse(fs.readFileSync(statusFileFor(repo.id), 'utf8')); }
  catch { return json(res, { error: 'no build yet' }, 404); }
  const f = st.apks?.[type];
  if (!f || !fs.existsSync(f)) return json(res, { error: `${type} APK not built yet` }, 404);
  const fname = `${repo.id}-${type}.apk`;
  res.writeHead(200, {
    'Content-Type': 'application/vnd.android.package-archive',
    'Content-Disposition': `attachment; filename="${fname}"`,
    'Content-Length': fs.statSync(f).size,
  });
  fs.createReadStream(f).pipe(res);
}
function serveAab(res, url) {
  const repoId = url.searchParams.get('repo');
  const repo = repos.find(r => r.id === repoId);
  if (!repo) return json(res, { error: 'repo not found' }, 404);
  let st;
  try { st = JSON.parse(fs.readFileSync(statusFileFor(repo.id), 'utf8')); }
  catch { return json(res, { error: 'no build yet' }, 404); }
  const f = st.aab;
  if (!f || !fs.existsSync(f)) return json(res, { error: 'AAB not built yet - run the Release workflow' }, 404);
  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${repo.id}-release.aab"`,
    'Content-Length': fs.statSync(f).size,
  });
  fs.createReadStream(f).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (!checkAuth(req)) {
    res.writeHead(401, {
      'WWW-Authenticate': 'Basic realm="Build Manager", charset="UTF-8"',
      'Cache-Control': 'no-cache',
    });
    return res.end('Login required');
  }
  try {
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return fs.createReadStream(UI_FILE).pipe(res);
    }
    if (url.pathname === '/manifest.json') {
      return json(res, {
        name: 'Build Manager', short_name: 'Builds', start_url: '/',
        display: 'standalone', background_color: '#0d1117', theme_color: '#0d1117',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        ],
      });
    }
    const icons = { '/icon-192.png': 'icon-192.png', '/icon-512.png': 'icon-512.png' };
    if (icons[url.pathname]) {
      const f = path.join(MANAGER_CI, icons[url.pathname]);
      if (fs.existsSync(f)) {
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
        return fs.createReadStream(f).pipe(res);
      }
    }
    if (url.pathname === '/api/state') return json(res, snapshot());
    if (url.pathname === '/apk' && req.method === 'GET') return serveApk(res, url);
    if (url.pathname === '/aab' && req.method === 'GET') return serveAab(res, url);

    if (req.method === 'POST' && url.pathname === '/api/repos') {
      const b = await readBody(req);
      return json(res, connectRepo(b.url));
    }
    if (req.method === 'DELETE' && url.pathname === '/api/repos') {
      return json(res, disconnectRepo(url.searchParams.get('id')));
    }
    if (req.method === 'POST' && url.pathname === '/api/build') {
      const b = await readBody(req);
      return json(res, startBuild(b.repoId, b.workflow));
    }
    if (req.method === 'POST' && url.pathname === '/api/token') {
      const b = await readBody(req);
      const t = String(b.token || '').trim();
      if (!t) return json(res, { error: 'empty token' }, 400);
      fs.writeFileSync(TOKEN_FILE, t, { mode: 0o600 });
      return json(res, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/ghbuild') {
      const b = await readBody(req);
      return json(res, await ghDispatch(b.repoId, b.type));
    }
    json(res, { error: 'not found' }, 404);
  } catch (e) {
    json(res, { error: String(e?.message || e) }, 500);
  }
});

server.listen(PORT, () => {
  console.log(`[build-manager] listening on http://127.0.0.1:${PORT}`);
  console.log(`[build-manager] repos: ${repos.map(r => r.id).join(', ') || '(none)'}`);
});
