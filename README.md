# prompt — a cross-harness prompt improver

Turn raw instructions into the smallest prompt that reliably communicates the intended outcome — the same skill on Claude Code and on Codex/GPT.

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![Harness: Claude Code + Codex/GPT](https://img.shields.io/badge/harness-Claude%20Code%20%2B%20Codex%2FGPT-black)
![Dependencies: Node (optional)](https://img.shields.io/badge/deps-Node%20(optional)-brightgreen)

---

## What it is

`prompt` is a skill that rewrites a rough request into the smallest prompt that still communicates the intended outcome — preserving intent, scope, voice, authority, and task scale. It routes each request (literal follow-up, ambiguous, or substantive rewrite), grounds the rewrite in the current repo and harness, names the completion evidence the work needs, and guards against silent truncation.

It exists because more words rarely make a prompt more reliable. The failure modes are the opposite: distraction, conflicting rules, buried constraints, and unverifiable "done." This skill removes the noise and keeps the parts that change correctness, authorization, or how you'll know the work is finished. It returns the improved prompt — it never runs it unless you separately ask.

One skill, two harnesses — not a fork. The routing, adapter, evidence, and delivery rules are harness-neutral prose; only the orchestration controls differ, and those are split into per-harness references.

## Features

- **Route before rewriting** — three routes (literal/grounded, missing/ambiguous, substantive) so a one-word approval isn't over-expanded and an ambiguous ask isn't answered with a guess. → [`prompt/SKILL.md`](prompt/SKILL.md)
- **Task adapters** — one primary adapter per task (coding, infra, research, UI, agentic, evaluation, …) instead of one generic template. → [`prompt/references/task-adapters.md`](prompt/references/task-adapters.md)
- **Evidence standard** — a primary-source stance on what actually makes prompts reliable, used as decision guidance. → [`prompt/references/evidence-standard.md`](prompt/references/evidence-standard.md)
- **Harness-portable orchestration** — autonomous-run defaults expressed as neutral concepts, bound to Claude Code, Codex/GPT, or OpenClaw controls. → [`prompt/references/harness-orchestration.md`](prompt/references/harness-orchestration.md), [`prompt/references/codex-adapter.md`](prompt/references/codex-adapter.md), [`prompt/references/openclaw-adapter.md`](prompt/references/openclaw-adapter.md)
- **Parallel by default**: an emitted prompt with two or more independent steps tells the executor to run them at once. Width is the smallest of independent slices, the harness limit, the spend cap, and, for slices that run local jobs, the machine budget. See [`prompt/SKILL.md`](prompt/SKILL.md)
- **Oversight and in run checks**: first, any oversight or required review system the target repo declares is the acceptance path, with its owner only steps as stop lines. Then every Focused or Broad prompt carries one block of in run checks (goal gate, fresh critic per phase, loop breakers, progress file). See [`prompt/SKILL.md`](prompt/SKILL.md). Rationale and sources: [`prompt/references/long-horizon-autonomy.md`](prompt/references/long-horizon-autonomy.md)
- **Docs kept current**: every prompt that acts (fix, build, execute) has a docs step inside its Done: find the guidance and doc files the change makes stale, update them in the same run, verify by read back. See [`prompt/SKILL.md`](prompt/SKILL.md)
- **Goal line plus linked mission file**: for a Focused or Broad rewrite with writes authorized, the full mission goes to a `.md` file, verified by read back, and the reply gives one goal line to send plus a link to the file. A prompt is never silently cut. See [`prompt/SKILL.md`](prompt/SKILL.md)
- **Machine and context awareness**: the executor sizes local jobs from the machine it runs on with [`prompt/scripts/machine-budget.js`](prompt/scripts/machine-budget.js) and hands off before the harness compacts with [`prompt/scripts/context-usage.js`](prompt/scripts/context-usage.js), both read at run time. An optional hook the user installs: [`prompt/hooks/context-guard.js`](prompt/hooks/context-guard.js). Rules: [`prompt/references/resource-awareness.md`](prompt/references/resource-awareness.md)
- **Go-to prompt library** — named base prompts you invoke by slug; the skill expands and re-grounds them so you never re-paste a wall of text. → [`prompt/PROMPTS.md`](prompt/PROMPTS.md)
- **Semantic + lexical case retriever** — ollama (`nomic-embed-text`) embeddings when a local server is reachable, automatic BM25 fallback otherwise; still dependency-free (built-in `fetch`). → [`prompt/scripts/retrieve-cases.js`](prompt/scripts/retrieve-cases.js)

## Install / Setup

No build, and nothing to compile. The skill is Markdown plus a few Node scripts with no dependencies. **Node** is needed for the optional case retriever (Node 18+ for the semantic path, with a lexical fallback on older Node) and for the machine budget and context usage scripts that orchestrated prompts name. Semantic retrieval also needs a local **ollama** server with `nomic-embed-text` pulled. That part is optional, and the retriever works lexically without it.

**Claude Code** — symlink the skill into your skills directory (run from the repo root), then it loads as `/prompt`:

```bash
ln -sfn "$(pwd)/prompt" ~/.claude/skills/prompt
```

**Codex**: symlink the skill into Codex's skills directory (run from the repo root), then it loads as `$prompt`. A copied folder does not update, so always link:

```bash
ln -sfn "$(pwd)/prompt" ~/.codex/skills/prompt
```

**Other GPT agents**: work inside the tree. [`prompt/AGENTS.md`](prompt/AGENTS.md) is auto-discovered (nearest `AGENTS.md` wins); point the agent at [`prompt/SKILL.md`](prompt/SKILL.md) and pass your raw text as the `[raw prompt]`.

## Usage

Invoke with your raw request:

```
/prompt [raw prompt]
```

Optional controls (all inferred when unstated):

| Control | Values |
|---|---|
| `target` | `user` · `system` · `developer` · `agent` · `skill` · `tool` · `evaluation` · `repository` |
| `model` | exact model/version, or portable |
| `mode` | `rewrite` (default) · `critique` · `variants` |
| `depth` | `concise` · `standard` (default) · `thorough` |
| `operation` | `explain` · `rewrite` · `diagnose` · `fix` · `execute` · `review` |
| `constraints` | hard requirements to preserve |
| `delivery` | `auto` (default: inline for Off, a mission file plus one launch line for Focused and Broad when writes are authorized) · `inline` · `file` |
| `orchestrate` | `auto` (default: sized to the task, off for questions and one step edits, Focused for one area, Broad for several areas or long runs) · `on` · `off`: force or suppress the autonomous run rewrite and Launch block |

Examples:

```
/prompt make this cron job idempotent and safe to retry
/prompt mode: critique depth: thorough <paste a long agent prompt>
/prompt verify-work                 # expand a go-to prompt against this repo
```

### Go-to library

Named base prompts in [`prompt/PROMPTS.md`](prompt/PROMPTS.md). Invoke by slug or intent; the skill expands the entry and rewrites it grounded to the current repo and harness.

| Slug | What it does |
|---|---|
| `verify-work` | Double-check completed work across the repo against its stated goal; report each issue with location, cause, and fix. |
| `code-review` | Thorough, project-type-adaptive code and methodology review (correctness, reproducibility, leakage, performance). |
| `research` | Web search for credible, high-quality sources; assess, synthesize, and separate evidence from convention. |
| `logs-audit` | Scan available logs for errors, failures, and silent risks; root cause, impact, and corrective action per issue. |
| `readme-sync` | Reconcile git history against the README; flag drift and generate precise doc updates. |

## How it works

The skill picks exactly one route before expanding anything:

1. **Literal / grounded follow-up** — preserve the exact output or approval; add nothing.
2. **Missing / ambiguous information** — return a bounded prompt with placeholders and safe read-only discovery instead of guessing.
3. **Substantive rewrite** — the full path: pick a task adapter, ground in current files, strip noise, add only what changes correctness or authorization, and name the completion-evidence layer.

References load only when the route needs them:

| Reference | Loads when |
|---|---|
| [`references/evidence-standard.md`](prompt/references/evidence-standard.md) | the target is reusable or production, a system, skill, tool, or evaluation prompt, security sensitive, model specific, or `mode: critique` or `variants` |
| [`references/task-adapters.md`](prompt/references/task-adapters.md) | selecting the task adapter |
| [`references/harness-orchestration.md`](prompt/references/harness-orchestration.md) | orchestration resolves Focused or Broad on Claude Code, or a Claude Code control is named |
| [`references/codex-adapter.md`](prompt/references/codex-adapter.md) | the executing/target harness is Codex/GPT |
| [`references/openclaw-adapter.md`](prompt/references/openclaw-adapter.md) | the executing/target harness is OpenClaw |
| [`references/resource-awareness.md`](prompt/references/resource-awareness.md) | orchestration resolves Focused or Broad: the machine budget and context count scripts and their rules |
| [`references/long-horizon-autonomy.md`](prompt/references/long-horizon-autonomy.md) | rarely: it holds only the rationale and sources for the in run checks (the survival block), which live in `SKILL.md` |
| [`references/context-graph-loop.md`](prompt/references/context-graph-loop.md) | an orchestrated mission is code work: per task execution loop |
| [`references/rpi-adapter.md`](prompt/references/rpi-adapter.md) | primary adapter is RPI delivery — multi-file work where an unproven premise is the main risk |
| [`references/claude-code-commands.md`](prompt/references/claude-code-commands.md) | a Claude Code command or flag not covered by the orchestration reference must be named exactly |
| [`references/evaluation-protocol.md`](prompt/references/evaluation-protocol.md) | reusable/production prompts, or `mode: variants` |

**Orchestration is split by harness.** The neutral defaults (run everything independent at once, one completion condition for the whole mission, never pause, review gates) bind to each harness's own controls. On Claude Code the default Launch at every tier is one `/goal` line that names the mission file by absolute path and carries the real `Done =` text and round cap. Fan out under it uses subagents, and `ultracode` or a workflow is used only when the raw prompt asks for it. Codex and OpenClaw keep their own launch forms: on Codex the sandbox and approval modes plus the native goal, subagent, and mid run question tools when the build declares them, with the degradations stated honestly when it does not (no goal gate, no in session subagents, no cloud review). When delivery was inline, the Launch line runs the mission already in the conversation, because users reply "execute" rather than paste the mission again.

## Repository structure

```
.
├── README.md                            This file.
├── LICENSE                              MIT.
└── prompt/                              The skill.
    ├── SKILL.md                         Routing and rules (harness-neutral).
    ├── AGENTS.md                        Codex/GPT entry point + verify command.
    ├── PROMPTS.md                       Go-to prompt library (named base prompts).
    ├── references/
    │   ├── evidence-standard.md         What makes prompts reliable (decision guidance).
    │   ├── task-adapters.md             Per-task-type adapters.
    │   ├── evaluation-protocol.md       Held-out, model-pinned evaluation for reusable prompts.
    │   ├── harness-orchestration.md     Claude Code autonomous-run controls.
    │   ├── codex-adapter.md             Codex/GPT orchestration equivalents + degradations.
    │   ├── openclaw-adapter.md          OpenClaw orchestration equivalents + degradations.
    │   ├── long-horizon-autonomy.md     Surviving compaction over long runs: durable state, self-verify, self-heal.
    │   ├── context-graph-loop.md        Per task execution loop for code work.
    │   ├── rpi-adapter.md               RPI delivery: gated spec→research→plan→implement→review on current-state proof.
    │   ├── resource-awareness.md        Machine budget and context count rules for Focused and Broad runs.
    │   ├── claude-code-commands.md      Claude Code command/flag/setting catalog.
    │   └── session-cases.csv            Case corpus for the retriever.
    ├── scripts/
    │   ├── retrieve-cases.js            Case retriever: semantic (ollama) with BM25 fallback.
    │   ├── machine-budget.js            Machine facts and a budget for local jobs, as JSON.
    │   └── context-usage.js             Tokens in context now and whether to hand off.
    └── hooks/
        └── context-guard.js             Optional context hook, installed by the user.
```

## Extending

- **Add a go-to prompt** — add a `## slug` heading and its body to [`prompt/PROMPTS.md`](prompt/PROMPTS.md). Add the slug to the library list in [`prompt/SKILL.md`](prompt/SKILL.md) so it matches without opening the library.
- **Add a reference** — drop a file in `prompt/references/` and add a one-line "loads when" pointer in [`prompt/SKILL.md`](prompt/SKILL.md).
- **Change routing** — edit the routes or step list in [`prompt/SKILL.md`](prompt/SKILL.md); the reference files stay conditional.

## Verify

The skill has no build. Confirm its scripts work, starting with the case retriever:

```bash
node prompt/scripts/retrieve-cases.js "test" --top 3
```

A JSON array of scored cases means it's working. It prints the method it used (`semantic` or `bm25`) to stderr, and self-resolves its data path so it runs from any working directory. The first semantic run embeds the corpus and caches it under `prompt/scripts/.cache/` (git-ignored); force a mode with `--semantic` or `--bm25`.

The machine budget script, the context usage script, and the hook each have a self check:

```bash
node prompt/scripts/machine-budget.js --self-check
```

```bash
node prompt/scripts/context-usage.js --self-check
```

```bash
node prompt/hooks/context-guard.js --self-check
```

The hook is optional. It is installed by the user in their own settings, never by an agent run.

## Design principles

Drawn from [`prompt/references/evidence-standard.md`](prompt/references/evidence-standard.md):

- **No universal optimal prompt length or structure.** Raw token count is not the optimization target — relevance, conflicts, and position are.
- **Acceptance artifacts over prose.** Tests, schemas, rubrics, and authoritative references often beat more instructions.
- **Security lives in the harness, not prompt words.** Least privilege, sandboxing, approval gates, and secret isolation are enforced outside the model.
- **Portable core + thin adapters.** Keep a model-neutral core; add model- or harness-specific detail only where it's actually needed.

## License

[MIT](LICENSE) © 2026 J. T. Bell.
