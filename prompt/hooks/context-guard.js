#!/usr/bin/env node
// Optional Claude Code hook. The user installs it, a run never does (see
// references/resource-awareness.md). One script for four events. It reads the hook
// JSON on stdin, never blocks, and always exits 0.
//   UserPromptSubmit, PostToolUse: past the handoff mark, tell the agent its token count.
//   PreCompact: write a handoff note beside the progress file and steer the summary.
//   SessionStart with source compact: put the progress file back in front of the agent.
//   node hooks/context-guard.js --self-check
const SELF = process.argv.includes("--self-check");
if (require.main === module && !SELF) for (const ev of ["uncaughtException", "unhandledRejection"]) process.on(ev, () => process.exit(0));
const fs = require("fs");
const os = require("os");
const path = require("path");
const { usage, scan } = require("../scripts/context-usage.js");

const STEP = 25000; // warn again only after the context has grown this many tokens
const sid = i => String(i.session_id || "nosession").replace(/[^A-Za-z0-9_-]/g, "");
const noteName = i => `handoff-${sid(i).slice(0, 8)}.md`;
// One small state file per session: the last warning, the progress file, and the note.
const statePath = i => path.join(os.tmpdir(), `context-guard-${sid(i)}.json`);
const loadState = i => { try { return JSON.parse(fs.readFileSync(statePath(i), "utf8")) || {}; } catch { return {}; } };
const saveState = (i, patch) => { try { fs.writeFileSync(statePath(i), JSON.stringify({ ...loadState(i), ...patch })); } catch {} };

// The last resort: the newest progress.md (any letter case) within 4 folders of cwd.
// PROMPT_PROGRESS_FILE and the progress.md this session wrote both come before it.
function progressFile(cwd) {
  let best = null;
  const walk = (dir, depth) => {
    let items; try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of items) {
      const p = path.join(dir, d.name);
      if (d.isDirectory()) { if (depth < 4 && d.name !== ".git" && d.name !== "node_modules") walk(p, depth + 1); }
      else if (d.name.toLowerCase() === "progress.md") try { const t = fs.statSync(p).mtimeMs; if (!best || t > best.t) best = { p, t }; } catch {}
    }
  };
  if (cwd && path.resolve(cwd) !== os.homedir()) walk(cwd, 0); // never walk the home folder
  return best && best.p;
}

// ponytail: reads the whole transcript on every call. If PostToolUse feels slow on a
// very long session, read only the tail of the file, or drop the PostToolUse entry.
async function warn(i, env) {
  // Inside a subagent it is not confirmed whose transcript the path names, so stay silent.
  if (!i.transcript_path || i.agent_id) return "";
  const u = await usage({ transcript: i.transcript_path, env });
  if (u.handoff !== "yes") return "";
  const last = loadState(i).warned_at || 0;
  // A count below the last warning means the context was compacted, so warn afresh.
  if (last && u.context_tokens >= last && u.context_tokens - last < STEP) return "";
  saveState(i, { warned_at: u.context_tokens });
  const msg = `Context is at ${u.context_tokens} tokens, past the handoff mark of ${u.mark}. If this session runs a mission with a progress file: finish the current item, write the progress file and a handoff summary of 1k to 2k tokens, then give the remaining work to a fresh subagent.`;
  return i.hook_event_name === "PostToolUse"
    ? JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: msg } }) : msg;
}

async function preCompact(i, env) {
  const typed = [], files = new Set();
  let tokens = "unknown";
  if (i.transcript_path) {
    tokens = (await usage({ transcript: i.transcript_path, env })).context_tokens ?? "unknown";
    await scan(i.transcript_path, line => { // transcript shape observed Dec 23, 2026
      if (!line.includes('"user"') && !line.includes('"tool_use"')) return;
      let e; try { e = JSON.parse(line); } catch { return; }
      if (e.isSidechain || !e.message) return;
      const c = e.message.content;
      if (e.type === "assistant" && Array.isArray(c)) {
        for (const b of c) if (b && b.type === "tool_use" && (b.name === "Write" || b.name === "Edit") && b.input && b.input.file_path) {
          files.delete(b.input.file_path); files.add(b.input.file_path); // newest last
        }
      } else if (e.type === "user" && !e.isMeta) {
        const blocks = Array.isArray(c) ? c : [{ type: "text", text: c }];
        if (blocks.some(b => !b || b.type !== "text")) return; // tool results are not typed
        const text = blocks.map(b => b.text || "").join("\n").replace(/<\/?command-[a-z]+>/g, " ").replace(/\s+/g, " ").trim();
        if (!text || /^<(local-command|task-notification|system-reminder)/.test(text)) return;
        typed.push(text.slice(0, 500));
        if (typed.length > 3) typed.shift();
      }
    }).catch(() => {}); // a transcript that cannot be read still gets a note
  }
  const progress = env.PROMPT_PROGRESS_FILE || [...files].reverse().find(f => /(^|[\\/])progress\.md$/i.test(f)) || progressFile(i.cwd);
  let mins = null; try { mins = Math.round((Date.now() - fs.statSync(progress).mtimeMs) / 60000); } catch {}
  const note = [
    "# Handoff note", `Time: ${new Date().toISOString()}`, `Compaction trigger: ${i.trigger || "unknown"}`, `Context tokens: ${tokens}`,
    `Progress file: ${progress || "none found"}`,
    `Progress file last modified: ${mins === null ? "unknown" : `${mins} minutes ago${mins > 30 ? " (STALE)" : ""}`}`,
    "## Last typed user messages", ...typed.map((t, n) => `${n + 1}. ${t}`),
    "## Files written or edited this session", ...[...files].slice(-40).map(f => `* ${f}`),
  ].join("\n") + "\n";
  let file = path.join(progress ? path.dirname(progress) : os.tmpdir(), noteName(i));
  try { fs.writeFileSync(file, note); } catch { file = path.join(os.tmpdir(), noteName(i)); fs.writeFileSync(file, note); }
  saveState(i, { progress, note: file }); // so the SessionStart handler reads these first
  return `Keep these in the summary, word for word: the progress file path (${progress || "none found"}), the handoff note path (${file}), the completion condition, and the exact next action.`;
}

function afterCompact(i, env) {
  if (i.source !== "compact") return "";
  const st = loadState(i);
  const progress = env.PROMPT_PROGRESS_FILE || st.progress || progressFile(i.cwd);
  const note = [st.note, ...[progress && path.dirname(progress), os.tmpdir()].filter(Boolean).map(d => path.join(d, noteName(i)))].find(p => p && fs.existsSync(p));
  let body = ""; try { body = fs.readFileSync(progress, "utf8").slice(0, 6000); } catch {}
  return [
    "The context was compacted.", `Progress file: ${progress || "none found"}`, `Handoff note: ${note || "none found"}`,
    "Reread both and check live state before acting, then continue from the first unchecked item.",
    body && `Progress file content (cut to 6,000 characters):\n${body}`,
  ].filter(Boolean).join("\n");
}

// Returns the text to print on stdout, or "" to stay silent.
async function handle(i, env = process.env) {
  try {
    const ev = i && i.hook_event_name;
    if (ev === "UserPromptSubmit" || ev === "PostToolUse") return await warn(i, env);
    if (ev === "PreCompact") return await preCompact(i, env);
    if (ev === "SessionStart") return afterCompact(i, env);
  } catch {}
  return "";
}

// Recorded inputs for each wired event, run against fixtures in the OS temp folder.
async function selfCheck() {
  const assert = require("assert");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "context-guard-check-"));
  const work = path.join(dir, "work"), transcript = path.join(dir, "session.jsonl"), progress = path.join(work, "notes", "Progress.md");
  const base = { session_id: `selfcheck${process.pid}x${Date.now()}`, transcript_path: transcript, cwd: work };
  const ids = [base.session_id, `lost${process.pid}`, `mine${process.pid}`];
  const asst = (id, tokens, content = []) => JSON.stringify({ type: "assistant", message: { id, content, usage: { input_tokens: 10, cache_read_input_tokens: tokens - 10, cache_creation_input_tokens: 0, output_tokens: 5 } } });
  const user = content => JSON.stringify({ type: "user", message: { role: "user", content } });
  const tool = (name, file_path) => ({ type: "tool_use", name, input: { file_path } });
  try {
    fs.mkdirSync(path.join(work, "notes"), { recursive: true });
    fs.mkdirSync(path.join(work, "node_modules"));
    fs.writeFileSync(path.join(work, "node_modules", "progress.md"), "a newer file that must be skipped");
    fs.writeFileSync(progress, "- [ ] next item: run the tests\n");
    const old = new Date(Date.now() - 45 * 60000); fs.utimesSync(progress, old, old);
    fs.writeFileSync(transcript, [
      user("first ask"), user("second ask"), user([{ type: "tool_result", content: "tool output" }]),
      asst("m1", 1000, [tool("Write", "/x/a.js"), tool("Edit", "/x/b.js"), tool("Read", "/x/c.js")]),
      user("<command-name>/goal</command-name><command-args>third ask</command-args>"), user("y".repeat(600)),
    ].join("\n") + "\n");
    const env = {};
    assert.strictEqual(await handle({ ...base, hook_event_name: "UserPromptSubmit", prompt: "go" }, env), "", "silent below the mark");
    fs.appendFileSync(transcript, asst("m2", 160000, [tool("Edit", "/x/a.js")]) + "\n");
    const first = await handle({ ...base, hook_event_name: "UserPromptSubmit", prompt: "go" }, env);
    assert(first.includes("160000") && first.includes("150000") && first.includes("fresh subagent"), "UserPromptSubmit warns past the mark");
    assert.strictEqual(await handle({ ...base, hook_event_name: "PostToolUse", tool_name: "Bash" }, env), "", "no second warning before 25,000 more tokens");
    fs.appendFileSync(transcript, asst("m3", 190000) + "\n");
    const post = JSON.parse(await handle({ ...base, hook_event_name: "PostToolUse", tool_name: "Bash" }, env)).hookSpecificOutput;
    assert(post.hookEventName === "PostToolUse" && post.additionalContext.includes("190000"), "PostToolUse warns as JSON additionalContext");
    const pre = await handle({ ...base, hook_event_name: "PreCompact", trigger: "auto", custom_instructions: null }, env);
    const note = path.join(work, "notes", `handoff-${base.session_id.slice(0, 8)}.md`);
    const text = fs.readFileSync(note, "utf8");
    assert(pre.includes(progress) && pre.includes(note) && pre.includes("exact next action"), "PreCompact names both paths");
    assert(text.includes("trigger: auto") && text.includes("190000") && text.includes("(STALE)"), "note holds trigger, tokens, and STALE");
    assert(!text.includes("first ask") && text.includes("second ask") && text.includes("/goal third ask") && !text.includes("tool output"), "note holds the last 3 typed messages");
    assert(text.includes("y".repeat(500)) && !text.includes("y".repeat(501)), "typed messages are cut to 500 characters");
    assert(text.includes("* /x/b.js\n* /x/a.js") && !text.includes("/x/c.js"), "note lists written and edited paths once each");
    const after = await handle({ ...base, hook_event_name: "SessionStart", source: "compact" }, env);
    assert(after.includes("compacted") && after.includes(progress) && after.includes(note) && after.includes("next item: run the tests"), "SessionStart compact restores the progress file");
    assert.strictEqual(await handle({ ...base, hook_event_name: "SessionStart", source: "startup" }, env), "", "other SessionStart sources stay silent");
    assert.strictEqual(await handle({ ...base, hook_event_name: "Stop" }, env), "", "unknown events stay silent");
    const lost = { ...base, session_id: ids[1], transcript_path: path.join(dir, "missing.jsonl"), hook_event_name: "PreCompact" };
    assert((await handle(lost, env)).includes(progress), "PreCompact still writes its note when the transcript cannot be read");
    const own = path.join(dir, "mine", "progress.md"), second = path.join(dir, "second.jsonl");
    fs.mkdirSync(path.dirname(own)); fs.writeFileSync(own, "- [ ] mine\n");
    fs.writeFileSync(second, asst("n1", 1000, [tool("Write", own)]) + "\n");
    const mine = { ...base, session_id: ids[2], transcript_path: second };
    assert((await handle({ ...mine, hook_event_name: "PreCompact" }, env)).includes(own), "PreCompact picks the progress file this session wrote");
    assert((await handle({ ...mine, hook_event_name: "SessionStart", source: "compact" }, env)).includes("- [ ] mine"), "SessionStart reads the saved path first");
    // The real entry point: stdin in, exit 0 out, also on input that is not JSON.
    const { spawnSync } = require("child_process");
    const { PROMPT_PROGRESS_FILE, ...clean } = process.env;
    const go = input => spawnSync(process.execPath, [__filename], { input, encoding: "utf8", env: clean });
    const real = go(JSON.stringify({ ...base, hook_event_name: "SessionStart", source: "compact" }));
    assert(real.status === 0 && real.stdout.includes("The context was compacted."), "stdin run prints and exits 0");
    const bad = go("not json");
    assert(bad.status === 0 && bad.stdout === "", "bad input exits 0 silently");
    console.log("self check: PASS");
  } catch (e) {
    console.log("self check: FAIL\n" + e.message);
    process.exitCode = 1;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); for (const session_id of ids) fs.rmSync(statePath({ session_id }), { force: true }); }
}

if (require.main === module) {
  if (SELF) selfCheck();
  else {
    let raw = "";
    process.stdin.on("data", d => { raw += d; }).on("end", async () => {
      let out = ""; try { out = await handle(JSON.parse(raw)); } catch {}
      if (out) process.stdout.write(out + "\n");
    });
  }
}
