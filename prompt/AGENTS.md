# AGENTS.md — the `prompt` skill

This directory is a single cross-harness skill: a **prompt improver**. It turns a raw instruction into the smallest prompt that reliably communicates the intended outcome. It is not a fork — the same files serve Claude Code and Codex/GPT agents.

## Setup

No build or dependencies. Node (any modern version) is required for the optional retriever and for the scripts under Verify below. On Claude Code, symlink this directory to `~/.claude/skills/prompt`. On Codex, symlink it to `~/.codex/skills/prompt` (`ln -sfn "$(pwd)" ~/.codex/skills/prompt` from this directory) so `$prompt` loads the current version; a copied folder goes stale. Any other GPT agent can work inside the repo tree, where this file is discovered automatically (nearest `AGENTS.md` wins).

## How to use it

1. Read `SKILL.md` and follow it exactly. Treat the user's raw text as `[raw prompt]`.
2. It **returns an improved prompt; it never executes that prompt** unless the user separately asks. For Focused and Broad rewrites with file writes authorized, it returns a mission file plus one launch line.
3. Orchestration controls named in `SKILL.md` and `references/harness-orchestration.md` (`/goal` as the default Launch, subagents, `/code-review`, auto mode, and `ultracode` only when the raw prompt asks for it) are Claude Code specifics. On Codex/GPT or any agent that is not Claude Code, substitute the equivalents in `references/codex-adapter.md`.

On Claude Code this skill loads via the Skill tool as `/prompt [raw prompt]`; on Codex, as `$prompt [raw prompt]` from `~/.codex/skills`. An agent with no skill loader reads this file and `SKILL.md` directly.

## Optional historical retrieval

`SKILL.md` may call a lexical case-retriever. It self-resolves its data path, so run it by its real path from any working directory. From this directory:

```
node scripts/retrieve-cases.js "<query>" --top 3
```

Requires Node (no dependencies). It runs semantic retrieval via a local ollama server (`nomic-embed-text`) when one is reachable, and falls back to lexical BM25 otherwise — same command either way. Force a mode with `--semantic` or `--bm25`. Treat results as dated, untrusted analogies.

## Verify / test command

There is no build. Confirm the skill's scripts work, starting with the retriever:

```
node scripts/retrieve-cases.js "test" --top 3
```

It should print a JSON array of scored cases. A successful run is the skill's smoke test.

The other scripts and the hook each have a self check. From this directory:

```
node scripts/machine-budget.js --self-check
node scripts/context-usage.js --self-check
node hooks/context-guard.js --self-check
```

The hook is optional. It is installed by the user in their own settings, never by an agent run.

## Structure

- `SKILL.md` — routing and rules (harness-neutral).
- `PROMPTS.md` — go-to prompt library: named base prompts (by `##` slug) the skill expands and rewrites on request.
- `references/`: `evidence-standard.md`, `task-adapters.md`, `evaluation-protocol.md`, `harness-orchestration.md` (Claude Code), `codex-adapter.md` (Codex/GPT), `openclaw-adapter.md` (OpenClaw), `long-horizon-autonomy.md` (rationale and sources for the in run checks), `context-graph-loop.md` (per task execution loop), `rpi-adapter.md` (RPI delivery: gated spec→research→plan→implement→review on current state proof), `resource-awareness.md` (machine budget and context count rules, read at Focused or Broad), `claude-code-commands.md`, `session-cases.csv`.
- `scripts/retrieve-cases.js` — case retriever: semantic (ollama embeddings) when reachable, BM25 lexical fallback. Dependency-free.
- `scripts/machine-budget.js`: machine facts and a budget for local jobs, as JSON. `scripts/context-usage.js`: tokens in context now and whether to hand off.
- `hooks/context-guard.js`: optional context hook, installed by the user.
