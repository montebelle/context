#!/usr/bin/env node
// Read this machine now and print what a new wave of local jobs may take.
// One JSON object: cores, memory, load, disk, heavy processes, and a budget.
//   node scripts/machine-budget.js [--share all|room|light] [--self-check]
// Shares: all = every logical core, keep 10% of memory free (default).
// room = fast cores minus 2, keep 25% free. light = half the fast cores, keep 40% free.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const GB = 1024 ** 3;
const r1 = n => Math.round(n * 10) / 10;
const ints = s => (s.match(/\d+/g) || []).map(Number);
const run = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { encoding: "utf8", timeout: 20000, stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, LC_ALL: "C" } });
  } catch { return ""; }
};

function cores() {
  const c = { logical: Math.max(1, os.availableParallelism ? os.availableParallelism() : os.cpus().length), physical: null };
  if (process.platform === "darwin") {
    c.physical = ints(run("sysctl", ["-n", "hw.physicalcpu"]))[0] || null;
    // Fast and slow cores exist only on chips that report two performance levels.
    const [fast, slow] = ints(run("sysctl", ["-n", "hw.perflevel0.physicalcpu", "hw.perflevel1.physicalcpu"]));
    if (fast && slow !== undefined) Object.assign(c, { fast, slow });
  } else if (process.platform === "linux") {
    try {
      const field = (block, name) => (block.match(new RegExp(name + "\\s*:\\s*(\\d+)")) || [])[1];
      const ids = new Set(fs.readFileSync("/proc/cpuinfo", "utf8").split("\n\n")
        .filter(b => field(b, "core id") !== undefined).map(b => field(b, "physical id") + ":" + field(b, "core id")));
      c.physical = ids.size || null;
    } catch {}
  }
  return c;
}

function memory() {
  const total = os.totalmem();
  let available = os.freemem(), method = "os.freemem", systemFree = null;
  if (process.platform === "darwin") {
    // os.freemem counts only free pages here, far below what a new job can get.
    // available_gb is what a new job can take without pushing running apps into swap:
    // free pages, file backed pages (the system can drop them), and purgeable pages.
    // It is the closest macOS match to Linux MemAvailable.
    // The figure the system prints (memory_pressure, kern.memorystatus_level) is larger:
    // it also counts the memory that running apps hold. So it is an upper bound and not
    // a budget. system_free_gb reports that larger figure (free, active, inactive, and
    // speculative pages). The self check tests both: system_free_gb must agree with
    // memory_pressure, and available_gb must stay under it.
    const out = run("vm_stat", []);
    const page = Number((out.match(/page size of (\d+) bytes/) || [])[1]);
    const pages = (...kinds) => kinds.reduce((n, k) => n + Number((out.match(new RegExp(`${k}:\\s+(\\d+)`)) || [])[1]), 0);
    const sum = pages("Pages free", "File-backed pages", "Pages purgeable");
    if (page) systemFree = Math.min(total, pages("Pages free", "Pages active", "Pages inactive", "Pages speculative") * page);
    if (page && sum) {
      available = Math.min(total, sum * page);
      method = "vm_stat: free + file backed + purgeable pages";
    } else method = "os.freemem (vm_stat could not be read, so this undercounts)";
  } else if (process.platform === "linux") {
    try {
      available = Number(fs.readFileSync("/proc/meminfo", "utf8").match(/MemAvailable:\s+(\d+) kB/)[1]) * 1024;
      method = "/proc/meminfo MemAvailable";
    } catch { method = "os.freemem (MemAvailable not found)"; }
  }
  const m = { total_gb: r1(total / GB), available_gb: r1(available / GB), method };
  if (systemFree) m.system_free_gb = r1(systemFree / GB);
  return m;
}

function disk() {
  const p = process.cwd();
  try { const s = fs.statfsSync(p); return { free_gb: r1(s.bavail * s.bsize / GB), path: p }; }
  catch { return { free_gb: null, path: p }; }
}

// Up to 10 running processes that hold at least 0.5 GB or use at least 50% of a core.
function heavy() {
  return run("ps", ["-Ao", "pid=,rss=,pcpu=,comm="]).split("\n")
    .map(l => l.match(/^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(.+)$/)).filter(Boolean)
    .map(m => ({ pid: Number(m[1]), name: path.basename(m[4].trim()), rss: m[2] * 1024 / GB, cpu_pct: Number(m[3]) }))
    .filter(p => p.rss >= 0.5 || p.cpu_pct >= 50)
    .sort((a, b) => b.rss - a.rss || b.cpu_pct - a.cpu_pct).slice(0, 10)
    .map(p => ({ pid: p.pid, name: p.name, rss_gb: r1(p.rss), cpu_pct: p.cpu_pct }));
}

const SHARES = {
  all: { keep: 0.10, jobs: c => c.logical },
  room: { keep: 0.25, jobs: c => (c.fast || c.logical) - 2 },
  light: { keep: 0.40, jobs: c => Math.floor((c.fast || c.logical) / 2) },
};

function budget(m, share) {
  const s = SHARES[share];
  const memory_gb = r1(Math.max(0, m.memory.available_gb - s.keep * m.memory.total_gb));
  // A job that needs more than half the memory budget runs alone.
  return { cpu_jobs: Math.max(1, s.jobs(m.cores)), memory_gb, run_alone_above_gb: r1(memory_gb / 2) };
}

function read(share) {
  const [avg1, avg5, avg15] = os.loadavg().map(n => Math.round(n * 100) / 100);
  const m = { platform: process.platform, cores: cores(), memory: memory(), load: { avg1, avg5, avg15 }, disk: disk(), heavy: heavy(), share };
  m.budget = budget(m, share);
  m.read_at = new Date().toISOString();
  return m;
}

function selfCheck() {
  const m = read("all"), c = m.cores, mem = m.memory, fails = [];
  const ok = (cond, msg) => { if (!cond) fails.push(msg); };
  ok(Number.isInteger(c.logical) && c.logical >= 1, "logical cores must be at least 1");
  if (c.fast !== undefined && c.physical) ok(c.fast + c.slow === c.physical, `fast ${c.fast} plus slow ${c.slow} must equal physical ${c.physical}`);
  ok(mem.available_gb > 0 && mem.available_gb <= mem.total_gb, `available ${mem.available_gb} must be above 0 and at most total ${mem.total_gb}`);
  ok(m.load.avg1 >= 0 && Array.isArray(m.heavy) && m.heavy.length <= 10 && m.heavy.every(p => p.pid && p.name), "load and heavy must have the stated shape");
  ok(m.budget.run_alone_above_gb <= m.budget.memory_gb && typeof m.read_at === "string", "budget must have the stated shape");
  const [a, r, l] = ["all", "room", "light"].map(s => budget(m, s));
  ok(a.cpu_jobs >= r.cpu_jobs && r.cpu_jobs >= l.cpu_jobs && l.cpu_jobs >= 1, `cpu_jobs must order all >= room >= light, got ${a.cpu_jobs}, ${r.cpu_jobs}, ${l.cpu_jobs}`);
  ok(a.memory_gb >= r.memory_gb && r.memory_gb >= l.memory_gb && l.memory_gb >= 0, `memory_gb must order all >= room >= light, got ${a.memory_gb}, ${r.memory_gb}, ${l.memory_gb}`);
  if (process.platform === "darwin") {
    const pct = Number((run("memory_pressure", []).match(/System-wide memory free percentage:\s*(\d+)%/) || [])[1]);
    const mine = Math.round(mem.available_gb / mem.total_gb * 1000) / 10;
    if (Number.isFinite(pct)) {
      // memory_pressure counts what running apps hold, so it is a ceiling for the budget figure.
      const sys = Math.round((mem.system_free_gb || 0) / mem.total_gb * 1000) / 10;
      console.log(`system free share ${sys}% of total, available share ${mine}%, memory_pressure free ${pct}%`);
      ok(Math.abs(sys - pct) <= 15, `system free share ${sys}% must be within 15 points of memory_pressure ${pct}%`);
      ok(mine > 0 && mine <= pct + 5, `available share ${mine}% must be above 0 and at most memory_pressure ${pct}% plus 5 points`);
      ok(mem.available_gb <= mem.system_free_gb, `available ${mem.available_gb} must not be above system free ${mem.system_free_gb}`);
    } else console.log("memory_pressure not readable, comparison skipped");
  }
  if (fails.length) { console.log("self check: FAIL\n" + fails.join("\n")); process.exit(1); }
  console.log("self check: PASS");
}

const argv = process.argv.slice(2);
if (argv.includes("--self-check")) selfCheck();
else {
  const i = argv.indexOf("--share");
  const share = i >= 0 ? argv[i + 1] : "all";
  if (!SHARES[share]) { console.error("Usage: node scripts/machine-budget.js [--share all|room|light] [--self-check]"); process.exit(2); }
  console.log(JSON.stringify(read(share), null, 2));
}
