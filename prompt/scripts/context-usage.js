#!/usr/bin/env node
// Print how full the session's context is now and whether to hand off before the
// harness compacts. One JSON object on stdout.
//   node scripts/context-usage.js [--transcript <path>] [--session <id>] [--window <tokens>]
//        [--compact-at <tokens>] [--mark <tokens>] [--self-check]
// Claude Code: reads message.usage of the newest assistant entry in the session transcript.
// Codex: pass a rollout file with --transcript, its token_count records are read.
// A subagent passes its own transcript with --transcript: with no flag it reads the lead's.
// Both record shapes, and CLAUDE_CODE_SESSION_ID in the Bash tool, were observed Dec 23, 2026.
// Env: CLAUDE_CODE_SESSION_ID, PROMPT_CONTEXT_WINDOW, CLAUDE_CODE_AUTO_COMPACT_WINDOW.
const fs = require("fs");
const os = require("os");
const path = require("path");
const readline = require("readline");
const zlib = require("zlib");

const num = v => { const n = Number(v); return v !== undefined && v !== null && v !== "" && Number.isFinite(n) && n > 0 ? n : null; };

// Order: the given path, the session id, then the newest transcript of the current folder.
function findTranscript(o, env) {
  if (o.transcript) return o.transcript;
  const root = path.join(os.homedir(), ".claude", "projects");
  const id = o.session || env.CLAUDE_CODE_SESSION_ID;
  try {
    if (id) for (const d of fs.readdirSync(root)) {
      const p = path.join(root, d, id + ".jsonl");
      if (fs.existsSync(p)) return p;
    }
    const dir = path.join(root, (o.cwd || process.cwd()).replace(/[^A-Za-z0-9]/g, "-"));
    const newest = fs.readdirSync(dir).filter(f => f.endsWith(".jsonl"))
      .map(f => ({ p: path.join(dir, f), t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t)[0];
    return newest ? newest.p : null;
  } catch { return null; }
}

// Stream a transcript line by line. A .zst file needs a Node build with zstd support.
async function scan(file, each) {
  fs.accessSync(file, fs.constants.R_OK);
  const src = fs.createReadStream(file);
  const input = file.endsWith(".zst") ? src.pipe(zlib.createZstdDecompress()) : src;
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  for (const s of [src, input]) s.on("error", () => rl.close());
  for await (const line of rl) each(line);
}

async function readUsage(file) {
  const r = { context_tokens: null, last_output_tokens: null, session_output_tokens: null, window: null };
  const out = new Map(); // message id to output tokens, so a repeated id counts once
  let codexOut = null, side = null;
  await scan(file, line => {
    if (!line.includes('"usage"') && !line.includes('"token_count"')) return;
    let e; try { e = JSON.parse(line); } catch { return; }
    const u = e.type === "assistant" && e.message && e.message.usage;
    if (u) {
      out.set(e.message.id || "n" + out.size, u.output_tokens || 0);
      const sum = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
      if (!sum) return; // an empty placeholder
      const now = { context_tokens: sum, last_output_tokens: u.output_tokens || 0 };
      // In a lead's transcript a sidechain entry belongs to a subagent, not to the lead.
      if (e.isSidechain) side = now; else Object.assign(r, now);
    }
    const info = e.type === "event_msg" && e.payload && e.payload.type === "token_count" && e.payload.info;
    if (info && info.last_token_usage) { // Codex: cached input is already inside input_tokens
      r.context_tokens = info.last_token_usage.input_tokens || 0;
      r.last_output_tokens = info.last_token_usage.output_tokens || 0;
      codexOut = (info.total_token_usage || {}).output_tokens ?? null;
      r.window = num(info.model_context_window);
    }
  });
  // A subagent's own transcript holds only sidechain entries, so there they are the count.
  if (r.context_tokens === null && side) Object.assign(r, side);
  r.session_output_tokens = codexOut ?? (out.size ? [...out.values()].reduce((a, b) => a + b, 0) : null);
  return r;
}

// The reading function. Options: transcript, session, window, compactAt, mark, cwd, env.
async function usage(o = {}) {
  const env = o.env || process.env;
  const transcript = findTranscript(o, env);
  let r = { context_tokens: null, last_output_tokens: null, session_output_tokens: null, window: null };
  try { if (transcript) r = await readUsage(transcript); } catch {}
  const window = num(o.window) || num(env.PROMPT_CONTEXT_WINDOW) || r.window;
  const compact_at = num(o.compactAt) || num(env.CLAUDE_CODE_AUTO_COMPACT_WINDOW);
  // The mark: 150,000 tokens, lowered to 70% of the window and to 85% of the compaction point when known.
  const mark = Math.floor(Math.min(num(o.mark) || 150000, window ? window * 0.7 : Infinity, compact_at ? compact_at * 0.85 : Infinity));
  const t = r.context_tokens;
  return {
    transcript, context_tokens: t, last_output_tokens: r.last_output_tokens, session_output_tokens: r.session_output_tokens,
    window, percent: t !== null && window ? Math.round(t / window * 1000) / 10 : null, compact_at, mark,
    handoff: t === null ? "unknown" : t >= mark ? "yes" : "no", read_at: new Date().toISOString(),
  };
}

async function selfCheck() {
  const assert = require("assert");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "context-usage-check-"));
  const entry = (id, output, extra = {}, input = [100, 1000, 10]) => JSON.stringify({ type: "assistant", ...extra,
    message: { id, usage: { input_tokens: input[0], cache_read_input_tokens: input[1], cache_creation_input_tokens: input[2], output_tokens: output } } });
  try {
    const claude = path.join(dir, "session.jsonl");
    fs.writeFileSync(claude, [
      JSON.stringify({ type: "user", message: { content: "the word usage in a typed message" } }), "not json",
      entry("m1", 5), entry("m1", 50), // one message written twice: counts once, last value wins
      entry("m2", 7, { isSidechain: true }, [9, 9, 9]), // newest, but a sidechain entry
    ].join("\n") + "\n");
    const env = {};
    const at = await usage({ transcript: claude, mark: 1110, env });
    assert.deepStrictEqual([at.context_tokens, at.last_output_tokens, at.session_output_tokens, at.window, at.percent, at.handoff],
      [1110, 50, 57, null, null, "yes"], "fixture numbers, handoff at the mark");
    assert.strictEqual((await usage({ transcript: claude, mark: 1111, env })).handoff, "no", "handoff below the mark");
    const win = await usage({ transcript: claude, window: 2000, env });
    assert.deepStrictEqual([win.percent, win.mark, win.handoff], [55.5, 1400, "no"], "mark lowered to 70% of the window");
    const cmp = await usage({ transcript: claude, env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: "1000", PROMPT_CONTEXT_WINDOW: "2000" } });
    assert.deepStrictEqual([cmp.compact_at, cmp.mark, cmp.handoff], [1000, 850, "yes"], "mark lowered to 85% of compact_at");
    const codex = path.join(dir, "rollout.jsonl");
    fs.writeFileSync(codex, JSON.stringify({ type: "event_msg", payload: { type: "token_count", info: {
      last_token_usage: { input_tokens: 600, cached_input_tokens: 500, output_tokens: 20 }, total_token_usage: { output_tokens: 90 }, model_context_window: 1000 } } }) + "\n");
    const cx = await usage({ transcript: codex, env });
    assert.deepStrictEqual([cx.context_tokens, cx.last_output_tokens, cx.session_output_tokens, cx.window, cx.percent, cx.mark, cx.handoff],
      [600, 20, 90, 1000, 60, 700, "no"], "Codex token_count record");
    const sub = path.join(dir, "agent.jsonl");
    fs.writeFileSync(sub, entry("s1", 3, { isSidechain: true }, [9, 9, 9]) + "\n");
    assert.strictEqual((await usage({ transcript: sub, env })).context_tokens, 27, "a subagent's own transcript is read");
    assert.strictEqual((await usage({ transcript: path.join(dir, "missing.jsonl"), env })).handoff, "unknown", "no source gives unknown");
    console.log("self check: PASS");
  } catch (e) {
    console.log("self check: FAIL\n" + e.message);
    process.exitCode = 1;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

module.exports = { usage, scan };

if (require.main === module) {
  const argv = process.argv.slice(2);
  if (argv.includes("--self-check")) selfCheck();
  else {
    const o = {};
    for (const [flag, key] of [["--transcript", "transcript"], ["--session", "session"], ["--window", "window"], ["--compact-at", "compactAt"], ["--mark", "mark"]]) {
      const i = argv.indexOf(flag);
      if (i >= 0) o[key] = argv[i + 1];
    }
    usage(o).then(r => console.log(JSON.stringify(r, null, 2)));
  }
}
