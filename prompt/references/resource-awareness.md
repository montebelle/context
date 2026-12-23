# Resource awareness

Read when orchestration resolves Focused or Broad. The executor reads its machine and its context at run time and sizes the work from that. Emit both rules in the static block, each script named by the absolute path resolved from this skill's own folder at rewrite time (`[skill]` below). Never write a measured core count, memory size, or token count into the prompt. The handoff mark and the handoff size below are fixed rules, not readings: emit them with their numbers.

## Emit this: machine

- Before each wave of local jobs, run `node [skill]/scripts/machine-budget.js` and size the wave from `budget`. Add `--share room` or `--share light` only when the raw asks to leave the machine usable.
- Fallback line, emitted in every prompt even when the executor is this machine: where that path cannot be read, read the same facts with that machine's own tools.
- Model calls and agents that only read or edit: bounded by the harness limit and the spend cap, not by cores.
- CPU bound local jobs (tests, builds, linters, renders) and agents that run them: within `budget.cpu_jobs`.
- Memory bound jobs (local models, simulators, browsers, installs): summed peak memory within `budget.memory_gb`; a job above `budget.run_alone_above_gb` runs alone.
- Fan out width = the smallest of independent slices, harness limit, spend cap, and the machine budget for the heaviest local command the slices run.

`budget.memory_gb` comes from `memory.available_gb`: what a new job can take without pushing running apps into swap. On macOS that is free plus file backed plus purgeable pages, on Linux `MemAvailable`. The free percentage macOS prints (`memory_pressure`) is higher, because it also counts the memory running apps hold (measured Dec 23, 2026). It is an upper bound, never the budget. The script prints that larger figure as `memory.system_free_gb`, and its self check tests both: the system figure must agree with `memory_pressure` within 15 points, and `available_gb` must stay under it.

## Emit this: context

- The handoff mark is about 150k tokens or 70% of the window, whichever comes first, and below the harness's compaction threshold.
- The lead runs `node [skill]/scripts/context-usage.js` at every checkpoint and before any large read or fan in. It prints `handoff` against the mark: 150k tokens, lowered to 70% of the window and to below the compaction threshold when it is given them (`--window`, `--compact-at`).
- Only the lead runs it as is. A subagent is sized by the handoff it was given: it keeps to its slice, returns its summary, and reports its own token use to the lead. It runs the script only on its own transcript, with `--transcript`, when it has one.
- On `yes`: finish the current item, write the progress file and a handoff summary of 1k to 2k tokens, then continue in a fresh context, by the transition the notes below give for the target harness (name that one only).
- On `unknown`: count turns and the sizes of files read, and hand off early.
- Bulky output goes to files. The lead keeps only the progress file and summaries and, where the harness reports a subagent's token use, logs it in the progress file and sizes the next handoff by it.

## Optional hook

`hooks/context-guard.js` backs the context rule on Claude Code. The user installs it by pasting the JSON below into their settings; a run never does. Put it in the mission repo's `.claude/settings.json` to scope it: in user settings it speaks in every session past the mark. `~` expands only if the hook command runs through a shell (not confirmed, Dec 23, 2026): if the hook stays silent, use the absolute path. `PROMPT_PROGRESS_FILE` names the progress file for the hook. Without it the hook takes the `progress.md` the session wrote, else the newest one under the working folder. Channels confirmed in the hooks docs (read Dec 23, 2026):

- `UserPromptSubmit` (plain stdout) and `PostToolUse` (JSON `hookSpecificOutput.additionalContext`): past the mark, state the count and the handoff steps, again after each 25,000 more tokens.
- `PreCompact` (stdout steers the summary): write a handoff note beside the progress file, and ask the summary to keep both paths, the completion condition, and the exact next action.
- `SessionStart`, matcher `compact` (plain stdout): print both paths, the reground rule, and the progress file.

`PostCompact` and `Stop` are not wired: their stdout is not confirmed to reach the model.

```json
{
  "hooks": {
    "UserPromptSubmit": [
      { "hooks": [{ "type": "command", "command": "node ~/.claude/skills/prompt/hooks/context-guard.js" }] }
    ],
    "PostToolUse": [
      { "hooks": [{ "type": "command", "command": "node ~/.claude/skills/prompt/hooks/context-guard.js" }] }
    ],
    "PreCompact": [
      { "matcher": "manual", "hooks": [{ "type": "command", "command": "node ~/.claude/skills/prompt/hooks/context-guard.js" }] },
      { "matcher": "auto", "hooks": [{ "type": "command", "command": "node ~/.claude/skills/prompt/hooks/context-guard.js" }] }
    ],
    "SessionStart": [
      { "matcher": "compact", "hooks": [{ "type": "command", "command": "node ~/.claude/skills/prompt/hooks/context-guard.js" }] }
    ]
  }
}
```

## Per harness notes and limits

- Claude Code: `CLAUDE_CODE_SESSION_ID` in the Bash tool names the transcript, and in a subagent it names the lead's session, so there the script reads the lead's count unless `--transcript` is given. Subagent completion notices carry the subagent's token use. All three observed Dec 23, 2026, not in the docs. A subagent's own transcript is `~/.claude/projects/<project>/<session id>/subagents/agent-<agent id>.jsonl` (sub-agents docs, read Dec 23, 2026). The transcript holds neither the window nor the compaction point (observed Dec 23, 2026), so without `--window` and `--compact-at`, or `PROMPT_CONTEXT_WINDOW` and `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, the script's mark is 150k. Fresh context: the one a run can open itself is a subagent, since the docs show no way for the model to run `/compact` or `/clear`.
- Auto compact window (docs read Dec 23, 2026): tuned per model, 400K on current native 1M models with compaction near 367K. On `auto` only the user can read it (`/autocompact`); a set value is in `CLAUDE_CODE_AUTO_COMPACT_WINDOW` or the `autoCompactWindow` setting. `CLAUDE_CODE_AUTO_COMPACT_WINDOW` or `--compact-at` lowers the mark to 85% of it.
- Codex: `--transcript` takes a rollout file from `~/.codex/sessions` and reads its `token_count` records (observed Dec 23, 2026). No variable naming the live rollout was confirmed. Fresh context: a `spawn_agent` child when declared, else a fresh `codex exec` run (`references/codex-adapter.md`).
- OpenClaw: no token record found (checked Dec 23, 2026), so `handoff` is `unknown`. Fresh context: an isolated `sessions_spawn` child (`references/openclaw-adapter.md`).
