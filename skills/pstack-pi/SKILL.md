---
name: pstack-pi
description: "Pi + pi-subagents runtime adapter for pstack workflows. Translates Cursor task, role, model, transcript, question, and long-running conventions to the installed pi-subagents 0.91 tool schema."
---

# pstack on Pi

Use this adapter whenever a pstack skill mentions `Task`, `subagent_type`, `AskQuestion`, Cursor model slugs, Cursor paths, or Cursor-only features. Upstream pstack keeps Cursor names in its prose; this file defines their Pi meaning. The live tool declarations and `subagent_agents({})` inventory always win when they differ from this reference.

## Pi delegation prerequisite

Delegation comes from the maintained `pi-subagents` extension, not Pi's base install. Install it, restart Pi, and run `/subagents-doctor`:

```bash
pi install npm:pi-subagents
```

Pi must be 1.2.0 or newer. pi-subagents 0.91 declares nine small tools for subagent work — `subagent`, `subagent_agents`, `subagent_status`, `subagent_steer`, `subagent_resume`, `subagent_stop`, `subagent_wait`, `subagent_reply`, and `subagent_workflow` — plus `contact_supervisor`; the old activation loader and `toolActivation` setting no longer exist. A session that starts with codemode on declares only `subagent` and `subagent_wait` directly; its scripts call the other seven, and `subagent_workflow` is absent when `disabledFeatures` lists `workflow-scripts`. If no subagent tool exists, report the missing extension instead of pretending children ran.

## Core translation

| Cursor concept | Pi + pi-subagents |
| --- | --- |
| `Task` tool or Task subagent | `subagent` tool from `pi-subagents` |
| `subagent_type: generalPurpose` | Pick the purpose-built agent from the role table below. Never pass `subagent_type`. |
| `subagent_type: "poteto-agent"` | `agent: "poteto-agent"` from this package |
| `subagent_type: "comment-sicko"` | `agent: "comment-sicko"` from this package |
| `readonly: true` | Use a read-only agent (`scout`, `researcher`, `evidence-auditor`, `reviewer`, `oracle`) and say in the brief not to edit files. |
| `readonly: false` or agent mode | Use the normal purpose agent. If the child is only reviewing, still forbid edits in its brief. |
| `run_in_background: true` | Omit `async`; pi-subagents runs in the background by default. |
| `run_in_background: false` | Use `async: false` only when the current call cannot proceed without the result. |
| `environment: "cloud"` | `worktree: true` with `options: { baseRef: "<named ref>" }`. Do not require a Cursor cloud agent. |
| `environment: "local"` | Omit. Children inherit the project cwd unless `cwd` is set. |
| `resume` | `subagent_resume({ id, message })`; track the new run id returned. |
| `file_attachments` | Put explicit paths in the standalone `task` brief. |
| `model: "<cursor-slug>"` | Resolve the pstack role to a confirmed Pi `provider/id[:thinking]`; never pass a Cursor slug. |
| `model: auto` or `inherit-parent` | Use `model: "inherit"` in agent overrides/frontmatter, or omit per-run `model` when the agent already inherits. |
| `AskQuestion` | Use a structured question tool only when one is exposed; otherwise ask one focused question in normal chat. |
| Open a todolist | Use Pi's planning/todo mechanism when available; otherwise keep a compact checklist in the reply or project decision trail. |
| `~/.cursor/plugins/` skill lookup | Resolve skills inside this package's `skills/` directory. Never scan Cursor plugin paths. |
| `~/.cursor/rules/pstack-models.mdc` | `.pstack/config.md` (or `$PSTACK_CONFIG`) plus `.pi/settings.json`; see Models. |
| Current-workspace transcript directory | Use the host's history resource, an explicit transcript directory, or `$PSTACK_TRANSCRIPTS_DIR`. Never scan a vendor-global tree. |
| Child transcript | `subagent_status({ id, view: "transcript", index?, lines })`. |

## Roles and agents

Use an agent name that `subagent_agents({})` reports in the live session. Built-in pi-subagents agents map to canonical pstack roles as follows:

| Canonical pstack role | Default pi-subagents agent |
| --- | --- |
| `explorer`, `watcher` | `scout` |
| `researcher` | `researcher` (use `evidence-auditor` to audit existing research claims) |
| `implementer` | `worker`, or `poteto-agent` when a pstack playbook step explicitly asks for it |
| `mechanical` | `worker` |
| `reviewer` | `reviewer` |
| `planner`, `designer`, `synthesizer` | `oracle` |
| `owner` | `delegate` |

Package agents are part of the Pi integration:

- **`poteto-agent`** is the implementation delegate for playbook steps that upstream pstack addresses as `poteto-agent`. It must read the complete `poteto-mode` skill, playbook, and principles before working. Replacing it with generic `worker` drops that imposed reading contract.
- **`comment-sicko`** is the read-only reviewer used by `no-comments`. Its keep list, deletion contract, and `MUST KILL` report are part of that workflow, so it is not interchangeable with generic `reviewer`.

Both load through the package's `pi.subagents.agents` manifest entry. Inspect them with `subagent_agents({ agent: "poteto-agent" })` or `subagent_agents({ search: "comment" })`. Their model comes from `subagents.agentOverrides`; do not pass a Cursor model from agent prose.

For work not named by a routed skill, choose the narrowest suitable built-in agent instead of defaulting to one general-purpose role. A child starts without the parent conversation unless top-level `context: "fork"` is explicitly justified; make every brief standalone. Children inherit repository instructions such as `AGENTS.md` by default, but they do not automatically receive Pi's discovered skill catalog (`inheritSkills` defaults to false). Pass absolute `SKILL.md` paths in the brief, or configure `skills` / `inheritSkills` on the agent when a child needs more.

## Launching work

Single child:

```json
{
  "agent": "worker",
  "task": "GOAL\n...\n\nSCOPE\n...\n\nACCEPTANCE\n...\n\nVERIFY\n...\n\nFORBIDDEN\n...\n\nREPORT\n...",
  "label": "parser-fix",
  "context": "fresh",
  "worktree": true,
  "options": { "baseRef": "HEAD" }
}
```

Parallel panel without a script:

```json
{
  "tasks": [
    {
      "agent": "reviewer",
      "task": "Standalone correctness review brief with frozen diff and base SHA.",
      "label": "correctness-review",
      "model": "provider/model-id:high"
    },
    {
      "agent": "reviewer",
      "task": "Standalone test-coverage review brief over the same frozen diff.",
      "label": "tests-review"
    }
  ],
  "context": "fresh"
}
```

`subagent({ tasks: [...] })` runs the children in parallel; each item accepts `agent`, `task`, `cwd`, `model`, and `label`, and the top-level `model`, `context`, `worktree`, and `options` fields act as defaults. For parallel writers needing different worktrees or for conditional fanout, use `subagent_workflow` with a script that calls `runs.all` and `worktree: true` per child:

````markdown
```js workflow
return runs.all([
  { key: "api", agent: "worker", task: "Implement the API brief", worktree: true },
  { key: "ui", agent: "worker", task: "Implement the UI brief", worktree: true }
]);
```
````

Then call `subagent_workflow({ async: true })` in the same reply. To check a script before launching, pass exactly one source — `subagent_workflow({ script, validate: true })`, `{ file, validate: true }`, or `{ name, validate: true }` — or pair `subagent_workflow({ validate: true })` with the reply's `js workflow` block (the same source rules apply when launching). `options.chain` is for ordered steps only when workflow scripts are disabled.

Useful fields:

- `label`: short 2-4 word name for status rows and completion notices.
- `cwd`: explicit project directory when the child should not inherit the session cwd.
- `context`: `fresh` or `fork` (top-level `subagent` field, not in `options`). Use `fresh` for reviewers and normally for workers; use `fork` only when the skill requires inherited conversation.
- `worktree`: one isolated clean checkout for a writer; specify the starting ref with `options.baseRef`. A top-level workflow `worktree: true` gives each child a worktree unless the child sets `worktree: false`.
- `model`: a confirmed `provider/id` with an optional `:off|minimal|low|medium|high|xhigh|max` thinking suffix for a one-off role or race arm. An agent's own thinking level stays in agent frontmatter/overrides.
- `async`: omit for background work; `false` blocks the call.
- Skills select at agent configuration (`skills`, `inheritSkills`), per-run `options.skill` (a skill name or list, `false` to disable), or by pointing the task brief at absolute `SKILL.md` paths.
- Workflow named resources: `review` and `run-ci`, or any workflow another extension registered; `file` takes a script path, `script` takes inline source, and a call with none of them runs the reply's `js workflow` block.

Do not invent fields such as `subagent_type`, `readonly`, `environment`, `run_in_background`, `file_attachments`, `action`, `workflow` on `subagent`, or Cursor model aliases. Pi rejects undeclared fields.

## Discovery, status, and control tools

Lifecycle management uses the dedicated `subagent_*` tools; `subagent` only starts children. Prefer these exact shapes:

- **Discover**: `subagent_agents({})` lists launchable agents (at most 30, then a `+N more` pointer), optional `{ search, agentScope, cwd }`; `subagent_agents({ agent })` describes one agent. `/subagents-doctor`, `/subagents-models` and `/subagents-guide` are slash commands for checks, the resolved model mapping, and the extension guide.
- **Track**: background results arrive as completion notices and wake the parent. Record returned run ids and labels. `subagent_status({})` lists runs and waiting child questions; `subagent_status({ view: "fleet" })` shows active runs; `subagent_status({ id })` inspects one run (including context pressure and tokens); `subagent_status({ view: "children" })` lists retained workflow children; `subagent_status({ id, view: "debug" })` shows debug details.
- **Inspect transcript**: `subagent_status({ id, view: "transcript", index?, lines })` tails a child's live output or saved transcript (`lines` capped at 500, default 80). Use it when a report is incomplete or suspicious.
- **Wait**: `subagent_wait({ id })` blocks until that run finishes; `subagent_wait({ all: true })` waits for all work active at call start; `{ id, nonBlocking: true }` returns a subscription token at once and wakes the session later; use `stopOnAttention: false` to wait through attention marks. Scripts cannot call `subagent_wait`. Prefer native completion notices; ordinary async children do not need a wait call.
- **Steer**: `subagent_steer({ id, message, mode: "steer" | "follow_up" | "auto", index? })` redirects a running run. A finished run takes `subagent_resume`. The receipt means delivery/acceptance, not model compliance.
- **Resume**: `subagent_resume({ id, message, index?, options })` continues a paused, completed, or failed run from its saved session and returns a new run id; use the new id from then on. Stopped runs cannot be resumed. A live async run must use `subagent_steer`. Without `message`, it relaunches a stopped workflow.
- **Interrupt or stop**: `subagent_stop({ ids: [...] })` ends runs permanently (it accepts a list; each id gets its own reply line); `subagent_stop({ ids: [...], interrupt: true })` pauses them so they can be resumed. Add `childId` to stop one child of a multi-child run, or `drain: true` (one id only) to stop a live workflow from starting more children. Stop works on current-session top-level background runs; foreground and nested targets use interrupt/status rules from the live schema.
- **Supervisor replies**: children ask through `contact_supervisor`; questions arrive in the session notice and `subagent_status`. List waiting questions with `subagent_status({})` and answer with `subagent_reply({ replyTo, message })`, using the id from the notice/status.
- **Workflow**: `subagent_workflow({ script | file | name, args?, cwd?, worktree?, async?, options?, validate? })` runs a JavaScript workflow; `validate: true` checks the script and returns `{ ok, errors }` without launching.

Never claim a child, completion, or transcript result exists unless the tool returned it. A child result is evidence; inspect the artifact and run verification at the root.

## Protocols in Pi terms

- **Bounded session**: launch one child, record its label and run id, let background completion wake the parent, inspect status/transcript if needed, send at most an in-scope `subagent_steer` while running or a `subagent_resume` follow-up after pause/completion, then verify the artifact at the root.
- **Panel**: for independent participants without isolation differences, use one `subagent({ tasks: [...] })` call (or `subagent_workflow` with `runs.all`) with a `label` per item and frozen shared context. For worktree-isolated writers, use one workflow script with `runs.all` and per-child `worktree: true`. Track by labels and run ids, not arrival order. Wait for required children through completion notices or `subagent_wait` and inspect any missing/stale runs. Freeze candidate artifacts before starting fresh reviewers; keep implementers, reviewers, and synthesizers in separate runs.
- **Long-lived owner**: launch one background `delegate` or named owner agent, record the run id, and continue that same child with `subagent_steer` while it runs or `subagent_resume` after it pauses/completes (update the stored id to the resumed id). Do not start a sibling owner for the same unit.
- **One-shot watcher**: launch one background `scout` with exact branch, head SHA, generation, watched predicate, stop predicate, and timebox. Let it report one meaningful event and terminate; discard reports from stale generations and `subagent_stop` superseded watchers.

Children do not normally spawn grandchildren. pi-subagents applies its own recursion guard and strips parent-only orchestration instructions; keep the brief's `FORBIDDEN` clause explicit: do not call `subagent` or start children.

## Models and configuration

Model choice and agent choice are separate:

- `pi --list-models` lists models available to this Pi session. `/subagents-models` reports the live agent/model resolution. The `subagent` dispatch `model` field accepts a concrete `provider/id` (with optional `:thinking` suffix) only when the registry can resolve it; an unknown or ambiguous model fails with closest matches.
- Persistent defaults live in the project's `.pi/settings.json` under `subagents.agentOverrides.<agent>.model` and optional `.thinking`. Preserve unrelated JSON keys. `/subagents-models` reports the live mapping.
- Per-role pstack choices live in `$PSTACK_CONFIG` when set, otherwise `.pstack/config.md`. The file records one line per upstream pstack role and includes a `# budget` line. Resolve the role to its recorded model and thinking level for that launch; do not apply a role line to an unrelated agent.
- When multiple pstack roles share one agent, put the role's choice in the per-run `model` field (`provider/id:thinking`) and use `agentOverrides` only for the shared default.
- Exact upstream role labels currently include `feature, refactoring`, `bug-fix`, `perf-issue`, `hillclimb`, `judgment and prose`, `arena runners`, `arena cross-judge pool`, `swarm workers`, and `interrogate reviewers`. Retired roles from old configs are ignored.
- Never pass Cursor slugs such as `claude-opus-5-5-*`, `claude-fable-*`, `gemini-*`, or `grok-*` to `subagent.model`. Replace with detected Pi model ids or omit the field.
- `inherit-parent` / `auto` means the child runs on the parent model: write `model: "inherit"` in agent frontmatter or `agentOverrides.<name>.model`, or omit a per-run model when the agent already inherits. `thinking` is an agent setting (`agentOverrides.<name>.thinking`); encode per-run thinking as a `:level` suffix on the `model` field or in the agent's thinking setting.
- Custom package agents have no frontmatter model. Configure them through `agentOverrides.poteto-agent` and `agentOverrides.comment-sicko`.

If `pi-subagents` is unavailable, stop delegation and report the capability gap. pstack workflows still work on the single active Pi model, but panels, children, and per-role model selection are unavailable. Do not write role assignments that look active when no child runtime exists.

## Cursor-only features on Pi

Pi has no Cursor Automations, routines, webhook sender keys, `update_state`, `SendToUser`, `secret-request`, Cursor Bugbot service, or Cursor cloud-agent dashboard. The external `cursor-team-kit` plugin (`/deslop`, `control-ui`, `control-cli`) is not shipped by pstack or guaranteed on Pi.

When an upstream step needs one of these:

1. Do not invent a tool call or pretend the capability exists.
2. Emit one line: `Skipped on Pi: <step>. <reason>.`
3. Use the nearest pstack-local equivalent when the workflow can continue: `unslop` for prose cleanup before commit, `no-comments` before review, a project verification skill or direct terminal/browser verification for UI/CLI proof, and the `authoring-a-skill` playbook for skill authoring.
4. If a later step depends on an unavailable output, leave a named placeholder and continue only with work that does not require it.

A skill whose entire purpose is Cursor-only (for example `make-bot-ui`) must stop after the skip line and explain that the workflow is unavailable on Pi.

## Paths and skills

- Invoke a pstack skill by the name Pi exposes, usually `/skill:<name>` or `$name`, or point the agent at the package's `skills/<name>/SKILL.md`.
- Relative links in this package resolve inside `skills/`. When a brief points a child at a skill, pass the absolute path so it does not guess a plugin root; child agents are narrow and do not auto-load a skill catalog unless `inheritSkills` or `skills` is configured.
- Do not assume `~/.cursor/...` exists or write to vendor-specific home directories.
- The optional pstack config path is `$PSTACK_CONFIG`; otherwise `.pstack/config.md` in the current project.
- Follow Pi's own project trust and permissions. Never bypass them to make a child write outside its assigned scope.

## Writing

Apply `unslop` to replies, briefs, reports, reviews, task dispatches, commit messages, and agent-facing edits.
