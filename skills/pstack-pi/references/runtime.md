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
  `/subagents-doctor`.
- pi-subagents 0.91 declares nine small tools — `subagent`, `subagent_agents`,
  `subagent_status`, `subagent_steer`, `subagent_resume`, `subagent_stop`,
  `subagent_wait`, `subagent_reply`, and `subagent_workflow` — plus
  `contact_supervisor`. A session that starts with codemode on declares only
  `subagent` and `subagent_wait` directly; its scripts call the other seven,
  and `subagent_workflow` is absent when `disabledFeatures` lists
  `workflow-scripts`.
- `subagent` only starts children. Use `subagent_agents` to discover agents,
  `subagent_status` for runs, child questions and transcripts,
  `subagent_steer` to redirect a running run, `subagent_resume` to continue a
  paused or finished one, `subagent_stop` to end or interrupt runs,
  `subagent_wait` when the current turn needs the result, `subagent_reply` to
  answer child `contact_supervisor` questions, and `subagent_workflow` for
  JavaScript workflows.
- Built-in agents are `scout`, `researcher`, `evidence-auditor`, `worker`,
  `reviewer`, `oracle`, and `delegate`. This package adds `poteto-agent` and
  `comment-sicko` through its Pi manifest.
- Model defaults live in `.pi/settings.json` under
  `subagents.agentOverrides`; per-role pstack choices live in
  `$PSTACK_CONFIG` or `.pstack/config.md`. Confirm the live mapping with
  `/subagents-models` and `pi --list-models`.
- `subagent_status({ id, view: "transcript" })` reads child transcripts.
  Current-workspace transcript work uses a host history resource, an explicit
  directory, or `$PSTACK_TRANSCRIPTS_DIR`; never scan a global vendor tree.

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
