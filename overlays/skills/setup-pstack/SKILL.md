---
name: setup-pstack
description: Configure Pi + pi-subagents models and reasoning budgets for each pstack role. Detects the live Pi model and agent inventory, then writes project-local pstack role configuration and pi-subagents overrides. Use for /setup-pstack, "configure pstack models", "pstack budget", or changing pstack's model choices.
---

# Setup pstack on Pi

> **Pi runtime:** Read [pstack-pi](../pstack-pi/SKILL.md) before following this workflow. <!-- pstack-pi-adapter -->

Configure pstack roles for Pi. Persistent defaults belong to the project: write
`$PSTACK_CONFIG` when set, otherwise `.pstack/config.md`, and merge Pi's
`subagents.agentOverrides` into the project's `.pi/settings.json`.
Never write to a vendor-specific home directory.

## Prerequisites

1. Confirm Pi is 1.2.0 or newer and the `pi-subagents` extension is installed.
   With the default `toolActivation: "auto"`, a fresh session may initially
   expose only the `subagents_enable` loader. If `subagent` is absent but
   `subagents_enable` exists, call `subagents_enable({})` and continue when the
   full `subagent` tool appears on the next model request. If neither exists,
   stop after reporting:
   `Skipped on Pi: role model setup. pi-subagents is not installed.`
   Tell the user to run `pi install npm:pi-subagents`, restart Pi, and run
   `/subagents-doctor`.
2. Once the tool exists, call `subagent({ action: "list" })` (use
   `options: { search }` when filtering) and confirm the agents used below are
   visible. Use `subagent({ action: "get", agent })` for one agent and
   `subagent({ action: "doctor" })` or `/subagents-doctor` when setup looks
   wrong.
3. Detect models with `pi --list-models` in the project shell and
   `subagent({ action: "models" })` for the live agent/model resolution. Use
   concrete `provider/model-id` values only from that live inventory plus the
   live `subagent` schema. Never copy a Cursor slug from pstack prose or guess a
   model id.
4. The extension supplies delegation; this setup only chooses pstack's model
   and thinking policy. It does not create models, permissions, or agents.

If the host has models but no `subagent` tool, report that no pstack role can
receive a different model in this session. Do not present inherited defaults as
an assignment.

## Steps

### 1. Load current state

Read `$PSTACK_CONFIG` or `.pstack/config.md` when it exists. Also read the
project's `.pi/settings.json` when it exists and preserve all unrelated keys.
Treat valid existing role lines and `# budget` as current choices. Drop roles
that are not in step 4, since retired roles do not apply to current pstack.
Ignore inactive role aliases that no live agent can resolve.

### 2. Ask for a reasoning budget

Offer these exact labels and explain that `large` matches upstream defaults:

- `large — xhigh reasoning`
- `medium — high reasoning`
- `small — medium reasoning`

Use a structured user-interaction tool when exposed; otherwise ask one focused
question in normal conversation. Name the current recorded budget when one
exists.

Convert the budget to these Pi thinking levels for the main code, review, and
judgment roles:

| Budget | pstack thinking target |
| --- | --- |
| `large` | `xhigh` |
| `medium` | `high` |
| `small` | `medium` |

Keep `scout` at `low` unless the user asks otherwise, and `researcher` at
`medium` or lower. Never request a thinking level absent from the live model or
`subagent` schema; use the highest supported level at or below the target.

### 3. Map, confirm, and validate

Build the role table from the current upstream pstack roles below. For each
role, offer only detected `provider/model-id` values, `inherit` (the parent
session model), and list length for panel roles. `inherit` means omit a
concrete model override so the child follows the parent model.

- `feature, refactoring` — implementation model and budget thinking level.
- `bug-fix` — debugging and verification model and budget thinking level.
- `perf-issue` — performance investigation and fix model and budget thinking level.
- `hillclimb` — sustained metric improvement model and budget thinking level.
- `judgment and prose` — prose, review, and judgment model and budget thinking level.
- `arena runners` — ordered list, one child per entry; order controls launch order.
- `arena cross-judge pool` — ordered candidate list for a cross-vendor judge seat.
- `swarm workers` — default worker model and budget thinking level.
- `interrogate reviewers` — ordered panel list, one child per entry.

For list roles, keep multiple choices when the live inventory supports them;
prefer model diversity for judgment panels. A role with one `inherit` entry is
valid. Show every role with its resolved choice and mark any option not in the
live inventory as needing replacement. Ask the user to accept or change the
table. Never write an unconfirmed model.

Validation rules:

- Every concrete model is present in `pi --list-models` and resolvable by
  `subagent` for its agent.
- Every thinking level is supported by that model according to the live schema;
  do not pass Cursor effort suffixes such as `-fast` or `-xhigh-fast`.
- `inherit` is valid because Pi children inherit the parent model when no agent
  override is set.
- If a chosen model is unavailable, stop and ask for a replacement instead of
  silently falling back.

### 4. Write project configuration

Overwrite the selected pstack config idempotently with concrete choices. Use
the upstream role labels exactly:

```md
# pstack role and model configuration
# defaults: 3
# budget: large (xhigh)
feature, refactoring: anthropic/claude-opus-4-8
bug-fix: anthropic/claude-opus-4-8
perf-issue: anthropic/claude-opus-4-8
hillclimb: anthropic/claude-opus-4-8
judgment and prose: anthropic/claude-opus-4-8
arena runners: anthropic/claude-opus-4-8, openai/gpt-5.4, inherit
arena cross-judge pool: openai/gpt-5.4, anthropic/claude-opus-4-8
swarm workers: anthropic/claude-opus-4-8
interrogate reviewers: anthropic/claude-opus-4-8, openai/gpt-5.4, inherit
```

Replace every example value with a model confirmed in the live inventory, or
write `inherit`. The comment lines are examples; the concrete values must match
what the user approved.

Then merge Pi agent defaults into the project's `.pi/settings.json`, preserving
every unrelated key. Set the model and thinking for the built-in and package
agents that actually exist in `subagent({ action: "list" })`. Use this default
mapping unless the user chose different agents:

| pstack role | Pi agent override |
| --- | --- |
| `feature, refactoring`, `hillclimb`, `swarm workers` | `worker` |
| `bug-fix`, `perf-issue`, `judgment and prose` | `reviewer` |
| `arena runners`, `arena cross-judge pool`, `interrogate reviewers` | `oracle` (default only; per-role panel choices are passed per launch) |
| pstack `poteto-agent` delegates | `poteto-agent` |
| `no-comments` reviewer | `comment-sicko` |
| read-only exploration | `scout` |
| external research | `researcher` |
| long-lived owner | `delegate` |

Write flat model values and thinking levels:

```json
{
  "subagents": {
    "agentOverrides": {
      "scout": { "model": "inherit", "thinking": "low" },
      "researcher": { "model": "inherit", "thinking": "medium" },
      "worker": { "model": "anthropic/claude-opus-4-8", "thinking": "xhigh" },
      "reviewer": { "model": "anthropic/claude-opus-4-8", "thinking": "xhigh" },
      "oracle": { "model": "anthropic/claude-opus-4-8", "thinking": "xhigh" },
      "delegate": { "model": "inherit", "thinking": "high" },
      "poteto-agent": { "model": "anthropic/claude-opus-4-8", "thinking": "xhigh" },
      "comment-sicko": { "model": "anthropic/claude-opus-4-8", "thinking": "xhigh" }
    }
  }
}
```

Omit an override for an agent that is not present in the live inventory. For a
role whose model is `inherit`, use `model: "inherit"` for that agent when the
live schema supports it; otherwise clear that agent's model override so Pi's
normal inheritance applies. When multiple pstack roles share one agent with
different models, the agent override is only that agent's default: the adapter
passes the selected role's `provider/model-id:thinking` per launch from
`.pstack/config.md`.

Do not create `.pi/settings.json` keys for hosts other than Pi, and do not write
Pi settings from OpenCode or another host session.

### 5. Confirm live mapping

Run `/subagents-models` or `subagent({ action: "models" })` and inspect the
reported agents and models. If the mapping does not match the files just
written, fix the config before finishing. Tell the user:

- the exact config path written (`$PSTACK_CONFIG` or `.pstack/config.md`);
- the project settings path `.pi/settings.json`;
- the selected budget and each role's model/thinking choice;
- that `per-role panel choices` are applied per launch from pstack config;
- that configuration does not create models, agents, permissions, or
  delegation facilities.

Also tell the user to run `/subagents-doctor` if any expected agent or model is
missing.

### 6. Offer verification skills (optional)

Check whether the project already has a way to drive the real app for proof
(a `verify-*` skill or existing harness). If not, offer once to generate one
with `create-verification-skill`; on no, move on.

If the project has no formal verification skill, offer once to generate one
with `create-formal-verification-skill`; on no, move on. Never create either
unasked.
