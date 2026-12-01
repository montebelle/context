# Harness adapter — Codex CLI & GPT-based agents

Sibling to `references/harness-orchestration.md` (Claude Code). Load this when the executing or target harness is OpenAI Codex CLI, a GPT-based coding agent, or any agent without Claude Code's slash-command and subagent machinery. It maps the skill's harness-neutral orchestration concepts to their Codex/GPT bindings and states honestly where a capability degrades.

The prompt-improving logic in `SKILL.md` (routing, task adapters, evidence, delivery guards) is already harness-neutral prose and needs no adapter. Only the orchestration controls named for Claude Code (`/goal`, `ultracode`, subagents, `/code-review`, auto mode) are Claude-specific; substitute the rows below.

Caveat: Codex CLI syntax moves fast; verify against the installed build (`codex --version`) and current docs before pasting exact flags. Native tools named below (`spawn_agent`, `wait_agent`, `create_goal`, `update_goal`, `request_user_input_async`) were declared in Codex rollouts from September to November 2026 (subagents from September, goals from November); use them only when the run's tool list declares them, otherwise fall back to the degraded binding.

## Concept → binding

| Neutral concept | Claude Code | Codex CLI / GPT agent |
|---|---|---|
| Load the skill | Skill tool, `/prompt [raw prompt]` | `$prompt [raw prompt]` loads `~/.codex/skills/prompt/SKILL.md`; symlink that path to the repo or Codex keeps a stale copy. Without a loader, read `SKILL.md` through `AGENTS.md` and treat the user's raw text as `[raw prompt]`. |
| Never pause / run unattended | auto mode (`--permission-mode auto`) | Approval + sandbox: interactive `--ask-for-approval on-request --sandbox workspace-write`; headless `codex exec --sandbox workspace-write`. Add `--ask-for-approval never` for fully unattended. `--dangerously-bypass-approvals-and-sandbox` (some builds also accept the `--yolo` alias — verify with `codex --help`) only inside a disposable sandbox. `codex exec --full-auto` is a deprecated compatibility path (prints a warning) — prefer the explicit `--sandbox` form. |
| Persist until a completion condition | one standing `/goal <condition>` (Stop-hook, model-judged, cross-window) | When declared: `create_goal` with the whole mission condition and round cap, `update_goal` as phases close. Otherwise no native goal-gate. Express the completion condition in the prompt body as a loop-until instruction the model self-checks each turn; bound it with an explicit attempt/turn cap. No built-in cross-session persistence — save progress to a file and continue with `codex resume` or a re-run. |
| Fan-out / parallelism | subagents (Agent tool), workflows, `ultracode` | When declared: `spawn_agent` per independent slice, `wait_agent` to collect summaries. Otherwise no in-conversation subagents. Degrade to sequential passes in one session, or the operator runs several `codex exec` processes. MCP servers add tools, not sub-agents. |
| Fresh context per phase (Broad) | a fresh workflow agent or subagent per phase, handing off through the progress file | a fresh `codex exec` run per phase that reads the progress file and a short handoff, instead of one session compacting repeatedly |
| Questions while running | interactive `/goal` launch in the live session | When declared: `request_user_input_async`, posting the question without pausing; otherwise log it in the progress file and continue on the default. |
| Review / verify gate | `/code-review`, `/security-review`, a critic subagent | No built-in review command. Express review as an explicit self-review pass in the prompt (re-read the diff and try to refute it), and/or run a linter/test/reviewer via shell inside the sandbox. |
| Repository guidance file | `CLAUDE.md` | `AGENTS.md` — nearest file in the tree wins, merges up to the repo root and global `~/.codex/AGENTS.md`; an explicit chat prompt overrides it. |
| Add tools | `/mcp`, settings | `~/.codex/config.toml` `[mcp_servers]`. |
| Hard boundary at the irreversible edge | stated in prompt + auto-mode classifier | stated in prompt + sandbox mode: `read-only` / `workspace-write` / `danger-full-access`. `workspace-write` blocks writes outside the workspace and network egress by default; keep `danger-full-access` off unless the task needs it. |

## Launch (human sent)

Codex users launch by replying "execute" in the live thread or by pasting the prompt back; nobody used `codex exec` in the mined sessions. So the default Launch is one short reply in the same thread: `execute the mission above; Done = <the real text with its round cap>`, with the mission opening by creating its goal when `create_goal` is declared. `codex exec` with the sandbox flags above is the headless fallback only.

## Degradations to state, not paper over

A Codex/GPT run cannot silently inherit Claude Code assumptions. When the native tools above are absent, name these explicitly:

- **No goal-gate:** the "keep working until the condition holds" loop is prompt-expressed and operator-bounded (attempt cap), not enforced by the harness. It can stop early; the completion check is the model's own.
- **No subagents:** independent subtasks run sequentially or as separate operator-launched processes; there is no in-session fan-out or cross-agent verification.
- **No billed cloud review:** `/code-review ultra` has no equivalent; substitute self-review plus shell-run tests/linters.

## Long-horizon runs (Codex/GPT binding)

Neutral model: the survival block in `SKILL.md` (rationale in `references/long-horizon-autonomy.md`). Bind it here, and state the degradations:

- **Durable state:** a progress file is the mutable source of truth; `AGENTS.md` carries the durable, auto-re-read guidance. Codex re-reads `AGENTS.md` on each run, so the run's contract survives a restart; the progress file survives compaction.
- **Continuity:** no cross-window goal-gate — express the persist-until-done loop in the prompt and resume with `codex resume` or a re-run. There is no Stop-hook to enforce it, so the operator bound (attempt/turn cap) matters more.
- **Re-grounding:** same requirement as everywhere — after any restart, re-read goal + progress + repo state before acting; never continue from a summary alone.
- **Verification:** no in-session sub-agents — run each verification as a separate clean `codex exec` invocation or a sequential clean pass, not a spawned critic.
- **Self-heal / checkpoints:** identical; idempotent steps and progress-logged failures matter more here precisely because no goal-gate catches an early stop.

## Sources

- Codex CLI approval & sandbox modes, `codex exec`: OpenAI Codex docs — https://developers.openai.com/codex/agent-approvals-security (redirects to https://learn.chatgpt.com/docs/agent-approvals-security).
- AGENTS.md open format (nearest-wins merge; chat prompt overrides; cross-vendor, donated to the Linux Foundation Agentic AI Foundation, Dec 2025): https://agents.md/ and https://github.com/openai/codex/blob/main/docs/agents_md.md.
