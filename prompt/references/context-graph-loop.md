# Context and graph loop

Read when an orchestrated mission (Focused or Broad) is code work: implementation, debugging, or review. The emitted prompt carries a bounded per task execution loop; this makes self verification, self healing, and pacing from `long-horizon-autonomy.md` operational inside a single task. Harness neutral; the search and graph steps map to whatever code search and call graph tools the executor has.

## Emit this

Name the loop once and fold it into each phase; do not restate it per phase. Place it in the prompt's static block, next to the in run checks. In a read only mission (review, audit, verify), execute means record the finding and its proposed fix, not patch.

**Loop:** scope (one objective, success criteria, owned files, constraints) → retrieve (semantic search only when the identifier is unknown, otherwise exact search) → impact (inspect callers, callees, and affected flows before editing a symbol) → execute (the smallest coherent patch; do not graph wrap mechanical actions) → verify (focused tests and static checks with real output) → detect (audit affected symbols and flows once the patch is stable) → checkpoint (decisions, owned files, verification, risks, and the exact next action).

**Loop breakers**: the change approach rule, the replan rule, and the handoff mark are items (d) and (h) of the in run checks in `SKILL.md`, emitted for every mission; do not repeat them. A code mission adds one: if the harness compacts anyway, reground per (b), and after a second compaction in the same agent give the remaining work to a fresh agent.

Never treat a high cache ratio as sufficient optimization. Optimize for verified outcomes per uncached input token, and remember that cached rereads of a large window still cost on every request.
