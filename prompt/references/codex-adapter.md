# Harness adapter — Codex CLI & GPT-based agents

Sibling to `references/harness-orchestration.md` (Claude Code). Load this when the executing or target harness is OpenAI Codex CLI, a GPT-based coding agent, or any agent without Claude Code's slash-command and subagent machinery. It maps the skill's harness-neutral orchestration concepts to their Codex/GPT bindings and states honestly where a capability degrades.

The prompt-improving logic in `SKILL.md` (routing, task adapters, evidence, delivery guards) is already harness-neutral prose and needs no adapter. Only the orchestration controls named for Claude Code (`/goal`, `ultracode`, subagents, `/code-review`, auto mode) are Claude-specific; substitute the rows below.

Caveat: Codex CLI syntax moves fast; verify against the installed build (`codex --version`) and current docs before pasting exact flags. Native tools named below (`spawn_agent`, `wait_agent`, `create_goal`, `update_goal`, `request_user_input_async`) were declared in Codex rollouts from September to November 2026 (subagents from September, goals from November); use them only when the run's tool list declares them, otherwise fall back to the degraded binding.

## Concept → binding

| Neutral concept | Claude Code | Codex CLI / GPT agent |
|---|---|---|
| Load the skill | Skill tool, `/prompt [raw prompt]` | `$prompt [raw prompt]` loads `~/.codex/skills/prompt/SKILL.md`; symlink that path to the repo or Codex keeps a stale copy. Without a loader, read `SKILL.md` through `AGENTS.md` and treat the user's raw text as `[raw prompt]`. |
| Never pause / run unattended | auto mode (`--permission-mode auto`) | Approval + sandbox: interactive `--ask-for-approval on-request --sandbox workspace-write`; headless `codex exec --sandbox workspace-write`. Add `--ask-for-approval never` for fully unattended. `--dangerously-bypass-approvals-and-sandbox` (some builds also accept the `--yolo` alias — verify with `codex --help`) only inside a disposable sandbox. `codex exec --full-auto` is a deprecated compatibility path (prints a warning) — prefer the explicit `--sandbox` form. |
| Persist until a completion condition | one standing `/goal <condition>` (Stop-hook, model-judged, cross-window) | When declared: `create_goal` with the whole mission condition and round cap, `update_goal` as phases close. Otherwise no native goal-gate. Express the completion condition in the prompt body as a loop-until instruction the model self-checks each turn; bound it with an explicit attempt/turn cap. No built-in cross-session persistence; save progress to a file and continue with `codex resume` or a re-run. |
| Fan out / parallelism | subagents (Agent tool) by default; workflows or `ultracode` only on request | When declared: one fresh `spawn_agent` per independent slice, everything independent at once, `wait_agent` to collect summaries. Width is the smallest of independent slices, the harness limit, the spend cap, and, for slices that run local jobs, the machine budget. Otherwise no in conversation subagents: sequential passes in one session, or the operator runs several `codex exec` processes. MCP servers add tools, not subagents. |
| Fresh context per phase | a fresh subagent per phase, handing off through the progress file | a fresh `codex exec` run per phase that reads the progress file and a short handoff, instead of one session compacting repeatedly |
| Questions while running | interactive `/goal` launch in the live session | When declared: `request_user_input_async`, posting the question without pausing; otherwise log it in the progress file and continue on the default. |
| Review / verify gate | `/code-review`, `/security-review`, a critic subagent | No built in review command. A fresh critic per phase, bound under In run checks below, plus linters and tests run via shell inside the sandbox. |
| Repository guidance file | `CLAUDE.md` | `AGENTS.md` — nearest file in the tree wins, merges up to the repo root and global `~/.codex/AGENTS.md`; an explicit chat prompt overrides it. |
| Add tools | `/mcp`, settings | `~/.codex/config.toml` `[mcp_servers]`. |
| Hard boundary at the irreversible edge | stated in prompt + auto-mode classifier | stated in prompt + sandbox mode: `read-only` / `workspace-write` / `danger-full-access`. `workspace-write` blocks writes outside the workspace and network egress by default; keep `danger-full-access` off unless the task needs it. |
| Machine and context | `references/resource-awareness.md` | Machine budget: emit `node [skill]/scripts/machine-budget.js` with the absolute path resolved at rewrite time, plus the fallback line: where that path cannot be read, read the same facts with the machine's own tools. Context count: `node [skill]/scripts/context-usage.js --transcript <rollout path>` on the newest rollout for the working folder under `~/.codex/sessions/`. Its `token_count` records carry the context size and the window (observed Dec 23, 2026; no variable for the session's own rollout is confirmed). Where it reports no source, count turns and the sizes of files read, and hand off early. |

## Launch (human sent)

The mission is delivered as a `.md` file. Codex users usually launch by replying "execute" in the live thread, rarely through `codex exec`. So the default Launch is one short reply in the same thread that names the file by absolute path: `execute the mission in <absolute path>; Done = <the real text with its round cap>` (`the mission above` when delivery was inline), with the mission opening by creating its goal when `create_goal` is declared. `codex exec` with the sandbox flags above, pointed at the same file, is the headless fallback only. Verify the executor can read the path: a remote or unsynced executor never gets a local only file, it gets the mission inline.

## In run checks and degradations (Codex/GPT binding)

Neutral model: the in run checks block in `SKILL.md` (rationale in `references/long-horizon-autonomy.md`). A Codex/GPT run cannot silently inherit Claude Code assumptions: where a native tool is absent, emit that part's degradation, stated once here.

- **Goal gate:** `create_goal` when declared. Otherwise the "keep working until the condition holds" loop is prompt expressed and operator bounded (attempt cap), not enforced by the harness. It can stop early, and the completion check is the model's own.
- **Fresh critic per phase:** when declared, a `spawn_agent` critic per phase, given only that phase's diff or output and its acceptance check. Otherwise each verification is a separate clean `codex exec` invocation or a sequential clean pass, with no in session fan out or cross agent verification. `/code-review ultra` has no equivalent.
- **Loop breakers:** prompt rules. Idempotent steps and failures logged in the progress file matter more here, because without a goal gate nothing catches an early stop.
- **Progress file:** the mutable source of truth, and it survives compaction. `AGENTS.md` carries the durable guidance, and Codex reads it again on each run, so the docs step writes conventions and commands learned in the run there, updates the other doc files the change makes stale, and verifies by read back.

Where the target repo declares an oversight or required review system, that system accepts changes. A self review or same model critic never stands in for it.

## Sources

- Codex CLI approval & sandbox modes, `codex exec`: OpenAI Codex docs — https://developers.openai.com/codex/agent-approvals-security (redirects to https://learn.chatgpt.com/docs/agent-approvals-security).
- AGENTS.md open format (nearest-wins merge; chat prompt overrides; cross-vendor, donated to the Linux Foundation Agentic AI Foundation, Dec 2025): https://agents.md/ and https://github.com/openai/codex/blob/main/docs/agents_md.md.
