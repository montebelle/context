# Harness adapter — OpenClaw

Sibling to `harness-orchestration.md` (Claude Code) and `codex-adapter.md` (Codex/GPT). Load when the executing or target harness is OpenClaw — the open-source autonomous-agent framework (docs.openclaw.ai; formerly Clawdbot → Moltbot → OpenClaw). It maps the skill's harness-neutral orchestration concepts to OpenClaw's control surface and notes where a capability degrades.

OpenClaw is closer to Claude Code than Codex is: it loads `SKILL.md` files natively, has real in-session sub-agents, a Docker/Podman sandbox, and native compaction with an automatic save-to-memory reminder. The prompt-improving logic in `SKILL.md` needs no adapter; only the orchestration controls below do.

Caveat: OpenClaw moves fast (three renames in ~3 months) — verify flags and config keys against the installed build (`openclaw --version`) and docs.openclaw.ai.

## Concept → binding

| Neutral concept | Claude Code | OpenClaw |
|---|---|---|
| Load the skill | Skill tool, `/prompt [raw prompt]` | Native — the Plug-ins & Skills System loads `SKILL.md` into context at session start, from the clawhub.ai registry or a local plugin directory. No re-hosting needed. |
| Never pause / run unattended | auto mode (`--permission-mode auto`) | Exec-policy: `openclaw exec-policy preset yolo` (security `full`, ask `off`, askFallback `full`), or `openclaw config set tools.exec.mode full` + `tools.exec.ask off`. Prompting modes are `off` / `on-miss` / `always`; security modes `deny` / `allowlist` / `full`. Keep `full`/`yolo` only inside a disposable sandbox. |
| Persist until a completion condition | one standing `/goal <condition>` (Stop-hook, model-judged) | The Agent Runtime runs a recursive ReAct loop that schedules and completes the task (tracked on a task/Kanban board). There is no external transcript-judged goal-gate — express the completion condition in the prompt and bound it; the loop, not a Stop-hook, decides done. |
| Fan out / parallelism | subagents (Agent tool) by default; workflows or `ultracode` only on request | Native subagents: one fresh `sessions_spawn` child per independent slice, everything independent at once (non blocking, returns a run id; params `task`, `agentId`, `model`, `context`). Isolated child transcript by default, or `context: "fork"` to branch the parent's. Parent waits with `sessions_yield`; children announce results back. Width is the smallest of independent slices, the harness limits (`maxConcurrent` (8), `maxChildrenPerAgent` (5), `maxSpawnDepth`), the spend cap, and, for slices that run local jobs, the machine budget. |
| Fresh context per phase | a fresh subagent per phase, handing off through the progress file | an isolated `sessions_spawn` child per phase that reads the memory file and a short handoff |
| Review / verify gate | `/code-review`, `/security-review`, a critic subagent | No built-in review command. Spawn an isolated critic via `sessions_spawn` (clean context) on the diff, and/or run tests/linters via exec inside the sandbox. |
| Repository guidance / durable memory | `CLAUDE.md` | Loaded `SKILL.md` files plus the Memory & Knowledge System — memory files, RAG via the memorySearch provider (LM Studio native), and a "Shared Knowledge" skill for cross-agent memory. No single repo-root guidance file is documented. |
| Add tools | `/mcp`, settings | Plug-ins & Skills System — install skills/plugins from clawhub.ai or a local plugin directory. |
| Hard boundary at the irreversible edge | stated in prompt + auto-mode classifier | stated in prompt + sandbox (`agents.defaults.sandbox`: Docker/Podman container, SSH target, or OpenShell cloud backend; network controls + env sanitization) + exec-policy (`deny`/`allowlist`/`full`). Config in `~/.openclaw/openclaw.json`; state in `$OPENCLAW_STATE_DIR/state/openclaw.sqlite`. |
| Machine and context | `resource-awareness.md` | Machine budget: emit `node [skill]/scripts/machine-budget.js` with the absolute path resolved at rewrite time, plus the fallback line: where that path cannot be read, read the same facts with the machine's own tools. Context count: no OpenClaw token record was found (checked Dec 23, 2026), so count turns and the sizes of files read, and hand off early. |

## Launch (human sent)

The mission is delivered as a `.md` file. With no goal gate to install, the Launch is one short message to the agent that names the file by absolute path: `run the mission in <absolute path>; Done = <the real text with its round cap>`. A remote or unsynced executor, or a sandbox that cannot read the path, never gets a local only file: it gets the mission inline.

## In run checks and degradations (OpenClaw binding)

Neutral model: the in run checks block in `SKILL.md` (rationale in `long-horizon-autonomy.md`). Each degradation is stated once, here.

- **Goal gate:** none. Completion is the ReAct loop's own judgment plus the prompt's condition, not a harness enforced Stop hook. State "do not stop early" and "do not delete tests" as prompt rules, and bound the loop with a round cap and the task board.
- **Fresh critic per phase:** native. Use an isolated `sessions_spawn` child per phase, given only that phase's diff or output and its acceptance check.
- **Loop breakers:** prompt rules. Before compacting, OpenClaw automatically reminds the agent to save important notes to memory files. Hand off at the mark, before that point.
- **Progress file:** a memory file. The Memory & Knowledge System (memory files + RAG) is the source of truth, not the transcript, so progress written there survives compaction. Reground from memory and the task board after any compaction. The docs step writes conventions and commands learned in the run to a separate memory file or the repo's own guidance file, updates the other doc files the change makes stale, and verifies by read back.
- **Model provider:** LM Studio is the native provider (chat + embeddings); pin the model in config and keep the prompt portable unless a specific local model is named.

Where the target repo declares an oversight or required review system, that system accepts changes. A self review or same model critic never stands in for it.

## Sources

- OpenClaw docs — exec approvals & unattended (`exec-policy preset yolo`, `tools.exec.*`): https://docs.openclaw.ai/cli/approvals
- Sub-agents (`sessions_spawn`, `sessions_yield`, isolation, limits): https://docs.openclaw.ai/tools/subagents
- Session management & compaction (append-only tree, save-to-memory before compaction): https://docs.openclaw.ai/concepts/compaction and https://docs.openclaw.ai/reference/session-management-compaction
- Agent loop (recursive ReAct): https://docs.openclaw.ai/concepts/agent-loop
- Source & registry: https://github.com/openclaw/openclaw , https://clawhub.ai
