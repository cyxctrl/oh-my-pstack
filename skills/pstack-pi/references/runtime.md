# Pi and multi-host runtime contract

This file is the host-neutral contract for imported pstack skills. For Pi with
`pi-subagents`, the authoritative tool and field mapping lives in
[`../SKILL.md`](../SKILL.md). Read that file before translating Cursor names.

## Host selection

Use capabilities exposed by the current agent host. Preserve every pstack
workflow gate, and use the nearest truthful local equivalent when a capability
is absent. Never claim that a child, review, transcript, or live check happened
unless the host reported it.

Canonical roles are `explorer`, `watcher`, `planner`, `designer`, `reviewer`,
`researcher`, `synthesizer`, `implementer`, `owner`, and `mechanical`. Map them
to the live host's agents; the live inventory is authoritative. Every child
brief must stand alone and name its goal, role, writable scope, acceptance
criteria, verification command, forbidden scope, and report format.

## Pi

- Delegation comes from the maintained `pi-subagents` extension, not Pi's base
  install. Install it with `pi install npm:pi-subagents`, restart Pi, and check
  `/subagents-doctor` or `subagent({ action: "doctor" })`.
- With dynamic tool activation, call `subagents_enable({})` when a fresh
  session exposes only the loader; the `subagent` tool becomes available on the
  following model request. `bg_wait` and `subagent_supervisor` remain available.
- The extension's management actions live on `subagent`: `list`, `get`,
  `models`, `status` (including transcript view), `steer`, `resume`, `stop`,
  `interrupt`, `doctor`. Answers to child `contact_supervisor` questions use
  `subagent_supervisor({ action: "pending" | "reply" })`. Pressing waits use
  the `bg_wait` tool, which config may rename.
- Built-in agents are `scout`, `researcher`, `evidence-auditor`, `worker`,
  `reviewer`, `oracle`, and `delegate`. This package adds `poteto-agent` and
  `comment-sicko` through its Pi manifest.
- Model defaults live in `.pi/settings.json` under
  `subagents.agentOverrides`; per-role pstack choices live in
  `$PSTACK_CONFIG` or `.pstack/config.md`. Confirm the live mapping with
  `/subagents-models` or `subagent({ action: "models" })`.
- `subagent({ action: "status", id, options: { view: "transcript" } })` reads
  child transcripts. Current-workspace transcript work uses a host history
  resource, an explicit directory, or `$PSTACK_TRANSCRIPTS_DIR`; never scan a
  global vendor tree.

## Other hosts

Claude Code, Codex, OpenCode, and other Agent Skills hosts use their own
primary and subagent surfaces. Invoke skills by the host-supported skill name
or read `skills/<name>/SKILL.md` directly. Map canonical roles to agents that
the live host actually exposes and keep model choices in that host's own
configuration. Do not install or write Pi-specific settings when the active
host is not Pi. When no child delegation exists, report the capability gap and
run the workflow on the active model where the skill gates allow it.

## Questions and interaction

Use the host's structured user-interaction tool when it exists. Otherwise ask
one focused question in normal conversation. An observable fact belongs to a
probe or verification run, not a user question.

## Long-running work and verification

Use the host's durable goal, watcher, or loop facility when available.
Otherwise keep the predicate and checkpoint in a project-local decision trail.
Re-arm a watcher after every state-changing wave. The root coordinator owns
user interaction, approvals, integration, and final verification. A worker
report is evidence, not proof: inspect the artifact and run the promised checks
on the integrated result.
