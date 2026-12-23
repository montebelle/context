# Harness orchestration (Claude Code)

Read when orchestration resolves Focused or Broad on Claude Code (tiers and budget rules: `SKILL.md`, Orchestration sizing), or when the request names a Claude Code control (`/loop`, `/goal`, `ultracode`, workflow, subagents, plan or auto mode). Read `references/claude-code-commands.md` only when a command, flag, or setting not named here must be named exactly. Syntax moves fast across the v2.1.x line; the version notes are at the end.

## Launch (human sent)

`/goal`, the permission mode, and the `ultracode` keyword are human only switches: `/goal` is a built in the model cannot run, the mode changes only with Shift+Tab or a launch flag, and `ultracode` fires only from human typed input. The skill runs inside a live session (desktop app or running CLI) where auto mode is already on, so the default Launch is in session.

The default Launch at every tier (Focused, Broad, interactive) is ONE `/goal` line. Setting a goal starts a turn at once, with the condition as the directive, so nothing else needs to be sent.

- **Mission delivered as a file** (the default for Focused and Broad): the line names the mission file by absolute path and carries the real `Done =` text and round cap, within 4,000 characters: `/goal Read <absolute path to mission .md> and run that mission exactly as written. Done = <real text>, or stop after N rounds.`
- **Mission delivered inline**: `/goal <the real Done = text with its round cap>` alone runs the mission above.
- Fallback, a second ready message: `Run the mission in <absolute path>`. For an executor that cannot read the file (another machine): `/goal <condition>` as its own message, then the mission pasted once.
- Add one line: replying a bare "execute" runs the mission with no goal gate, so the run stalls at turn ends.
- Fan out under `/goal` uses in conversation subagents (the Agent tool).
- **Interactive missions**, at any tier, when the raw wants questions answered while the run keeps going: the same `/goal` line in the live session; replies arrive as ordinary messages between turns.
- **On request only**: emit `ultracode` or a workflow only when the raw prompt itself says ultracode or asks for a workflow. Form: ONE message beginning with the word `ultracode` that names the mission file (or pastes the mission once) with its `Done =` text and round cap. The workflow runs in the background and returns only at the end, so it takes no mid run answers, and the keyword is inert under `-p`. If no workflow starts (disabled in settings, a plan without the opt in), use the `/goal` line.
- Optional one time hardening: `/permissions` deny `Bash(git push *)` (prose is intent; the deny rule is enforcement). Send `/effort <level>` only when the user wants a non default level.
- **New shell session, headless, or CI only**: `claude --permission-mode auto --effort high --fallback-model sonnet,haiku --max-budget-usd <n> --allowedTools "<tools this mission needs, only commands verified in the repo, e.g. Edit,Write,Bash(git *)>" --disallowedTools "<the irreversible edge, e.g. Bash(git push *),Bash(gh pr *)>" "/goal Read <absolute path to mission .md> and run that mission exactly as written. Done = <real text>, or stop after N rounds."`. Use `--effort max` only when the user asks. The mode is not set from chat, so state the headless switch under `Harness controls`, and never write the word `ultracode` in any reply section unless the raw did.
- Never emit `--max-turns` or `--effort ultracode`: neither is a CLI flag (the effort flag takes low, medium, high, xhigh, max). Bound with `--max-budget-usd` plus the goal condition's round cap.
- Put the irreversible edge in `--disallowedTools` (or `permissions.deny`) as well: a `Bash(git *)` allow rule otherwise permits the push the prose forbids.
- A `/goal` buried mid prompt is inert text: slash commands fire only at the start of a message.
- Crash recovery is one command, `claude -c` (or `/resume`); the standing `/goal` and hooks persist with the session, and the prompt already says to reread the progress file and continue from the first unchecked item. After resuming, `/recap`, then reground.
- Zero ritual option: write `.claude/settings.json` in the target repo once (`permissionMode`, `effort`, `fallbackModel`, `permissions.allow`, plus a `Stop` hook that exits 2 until the progress file carries the completion marker); then one message naming the mission file is the launch. Verify the hook and settings keys on the user's build; a script Stop hook is overridden after 8 blocks, so keep the `/goal` form for multi day runs.

## Inside the mission (model invocable)

Match the command to the job: `/goal`, not `/loop`, for "until it passes" (`/loop` is interval polling); in conversation subagents for fan out and parallel reads. Weave these inline; the assistant runs them itself:

- `/code-review [level]` on the diff, once at the end of a Focused or Broad run that produced one; add `--fix` only when the mission authorizes edits.
- `/verify` or `/run` to build, run, and observe the change working whenever the deliverable is runnable (the rendered or end to end evidence layer).
- `/security-review` only when the change is security relevant (auth, secrets, input handling, external calls, permissions).
- `/simplify` (four parallel agents) only as a final cleanup when the diff is large.
- A fresh critic subagent per phase, given only that phase's diff or output and its acceptance check, tries to refute it. Where the target repo declares an oversight or required review system, that system accepts changes, and a same model critic or `/code-review` never stands in for it.
- `/code-review ultra` is cloud, billed, and user invoked; leave it out of an autonomous prompt.
- Harsh critic loop, when the user asks for one (there is no built in self looping critic): build, then a fresh critic subagent reviews only the diff or render and tries to refute it, feed back, repeat until the critic raises no blocking issue. The goal condition ("critic reports zero blocking gaps") makes it terminate. Give the critic an objective bar and concrete evidence (blind side by side, an empty gap list), not the word "perfect". Agent teams `TaskCompleted` and `TeammateIdle` exit 2 hooks are the enforced variant.

## Fan out shape (subagents under `/goal`)

The lead keeps the plan and the progress file and gives the work to subagents; the mission tells it how to keep that cheap:

- One fresh agent per phase or independent slice, the independent ones started together; each reads the progress file plus a short handoff and returns a summary of 1k to 2k tokens, with bulky output written to files and passed by path.
- Every agent prompt is the shared static prefix first and that agent's item last.
- Width is the smallest of the independent slices, the harness limit, the spend cap, and, for slices that run local jobs, the machine budget (`references/resource-awareness.md`).
- Model and effort per stage follow the budget rules in `SKILL.md`. Dedupe, filtering, counting, and other mechanical steps run in plain script code, not agents. Subagent `isolation: worktree` only when parallel agents mutate the same files.
- On request variant (a workflow the raw asks for): the run authors its own workflow script in the same shape. `agent()` takes per call `model` and `effort` (omitted, both inherit the session; for example `effort: 'low'` for mechanical stages, `model: 'sonnet'` for read only review) and `isolation: 'worktree'`. Prefer a pipeline over barriers unless a stage needs all prior results. A turn token budget the user gave (a "+500k" style directive) is the script's `budget`, a hard ceiling.

## Long horizon binding

The neutral model is `references/long-horizon-autonomy.md`. On Claude Code: one standing completion condition spans the whole mission (`/goal`, or an on request workflow's `Done =`) so the run survives compaction and returns only when everything holds; a progress file (for example `progress.md`) is rewritten each cycle and reread after any compaction; reground (goal, progress, repo state) before acting, never from the summary alone; each verification runs in a fresh subagent so a polluted window cannot approve itself; checkpoint per phase. Add "do not delete tests or weaken checks to satisfy the goal".

Compaction, per the docs:

- Hook events: `PreCompact` and `PostCompact` (matchers `manual`, `auto`), and `SessionStart` with matcher `compact`, whose output joins the compacted context.
- Auto compact is on by default, so assume it fires mid run. `/autocompact` with no value shows the window: the default `auto` is a 400K window on current native 1M models, compacting near 367K, and a model without a native 1M window compacts at its context limit. Keep the handoff mark below it.
- The docs show no way for the model to run `/compact` or `/clear` itself, so the fresh context a run can open itself is a subagent: at the handoff mark the lead writes the progress file and handoff summary and gives the remaining phases to fresh subagents.
- Scripts for the context count and machine budget: `references/resource-awareness.md`. `hooks/context-guard.js` is an optional hook the user installs, never a run.

## Harness controls to name (out of prompt)

- Permissions: pass the mission allowlist on the launch line (`--allowedTools "Edit,Write,Bash(git *)"` plus only commands verified in the repo, space before `*`); `/fewer-permission-prompts` can build it from past transcripts and `/permissions` persists it.
- Outage self heal: `--fallback-model sonnet,haiku`.
- Isolation: `claude --worktree`, or subagent `isolation: worktree`, when parallel agents mutate files.
- Detached running: `/background [prompt]` (`/bg`); `/tasks` to watch, `/stop` to kill.
- Recovery: `/rewind` (`/checkpoint`, `/undo`) is the operator's return to a known good point; the run's own recovery is bounded retry plus git.
- Durable memory: `/memory` and auto memory (`autoMemoryEnabled`) hold facts that outlive the mission; volatile run state stays in the progress file.
- Hooks enabled: `/goal` requires them; `/hooks` or `.claude/settings.json` `hooks` also installs the deterministic Stop hook gate.

## Primitive catalog

- **`/goal <condition>`**: installs a session Stop hook; after every turn a small fast model (Haiku) judges the condition from the transcript only, with no commands or file reads, so the condition must be something the run visibly demonstrates (`make test` matches baseline, files moved, `git status` clean). Fold in the whole mission's acceptance and bound it (`or stop after N turns`) or it never returns. One goal per session; at most 4,000 characters; needs hooks; pairs with auto mode. Add "do not delete tests" or the agent may delete failing tests to satisfy it.
- **Stop hook (script)**: a `Stop` hook that exits 2 blocks the turn from ending until a script passes (Claude overrides after 8 blocks).
- **`/loop [interval] [prompt]`**: interval repetition while the session is open (poll a deploy, babysit a PR); not a completion gate.
- **Cloud routines (`/schedule`)**: durable unattended scheduling beyond a session (at least hourly, API fire, GitHub PR or Release); the outer trigger, with a workflow, team, or subagents as the inner engine.
- **Fan out**, by who holds the plan: in conversation subagents (the Agent tool; the default meaning of "fan out"; parallel, isolated, return summaries; custom roles in `.claude/agents/<name>.md`, invoked by name or `@agent-<name>`), then agent view (`claude agents`), then agent teams (experimental, `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`; lead plus peers on a shared task list; only when parallel workers must challenge each other), then dynamic workflows (a script spawns agents through `agent()`, `pipeline()`, `parallel()`; runs in the background and returns only the final answer; about 16 concurrent and 1,000 per run; trigger with `ultracode` or "use a workflow" from human typed input; resume reruns every agent started after the first unfinished one).
- **ultracode, two forms**: the keyword in the prompt starts one workflow for that task; `/effort ultracode` is a standing session mode (xhigh plus a workflow per task, only on xhigh capable models). Both cost more tokens; emit them only when the raw asks for them.
- **Auto mode** (`--permission-mode auto`): a classifier blocks escalations while routine work proceeds unprompted; this is what lets a run go unattended.
- **Composition**: `/goal` plus auto mode is the canonical unattended run, with subagents for fan out and a fresh critic subagent per phase; a workflow is the on request alternative; one `.claude/agents/<role>.md` reused as subagent, workflow stage, and teammate defines a role once.

## Worked example (Broad)

Raw: "build a AAA game, fan out subagents on each system, /loop until each is perfect, a harsh critic compares blind side-by-side vs the real game and keeps going, ultracode." Becomes one self driving mission with no plan mode, approval pause, or operator note:

- Launch: the raw itself says ultracode, so this is the on request case: one message beginning with `ultracode`; auto mode is already on.
- Without that word, the default Launch is one line: `/goal Read <absolute path to mission .md> and run that mission exactly as written. Done = <the text below>.`
- Static block first: local branch only, nothing published; in run checks; budget rules; each subsystem built by a fresh worktree isolated agent at default effort, the critic stage at higher effort.
- Engine: a builder agent per subsystem; a fresh critic compares each render blind against reference frames and names every gap; the builder fixes and resubmits until the critic list is empty; `/code-review` the final diff.
- Last: `Done =` every subsystem passes its blind side by side critic with zero AAA blocking gaps, progress saved to `progress.md`, or stop after N rounds per subsystem. The raw `/loop` becomes this condition, since `/loop` only polls.

## Version and recency notes (verify against `claude --version`)

- Renames: `Task` tool became `Agent`; workflow keyword `workflow` became `ultracode` (v2.1.160); `/ultrareview` became `/code-review ultra`, `/review` became `/code-review`; `/ultraplan` removed; `TeamCreate` and `TeamDelete` removed (teammates spawn through the Agent tool).
- Version gated: workflows from 2.1.154 (Pro needs the `/config` opt in), `/effort ultracode` from 2.1.203, cross session messaging from 2.1.224 (macOS and Linux only), `/subtask` fork from 2.1.212. No `--max-turns` as of 2.1.221.
- Platform gated: auto mode is the Pro, Max, and Team default since 2026-08-14, but not on Bedrock, Vertex, or Foundry; `/code-review ultra` needs claude.ai auth.
- Experimental or preview: agent teams, cloud routines, `/loop`.
- Confirmed in the Claude Code docs (code.claude.com/docs) on Dec 23, 2026: a goal starts a turn at once and holds up to 4,000 characters; the three compaction hook events; the `/autocompact` window and its defaults; `/compact`, `/clear`, `/context`, and `/autocompact` are user typed, with no model route found.
- Not in the docs, observed Dec 23, 2026: a `/goal` line that only named a mission file started a run by itself in a live session.
