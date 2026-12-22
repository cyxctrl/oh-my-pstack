# oh-my-pstack

Portable, rigorous engineering workflows for Pi with
[pi-subagents](https://pi.dev/packages/pi-subagents), plus Agent Skills hosts
such as Claude Code, Codex, and OpenCode.

`oh-my-pstack` is a portable port of the original
[Cursor pstack](https://github.com/cursor/plugins/tree/main/pstack). It tracks
the upstream pstack skill catalog, playbooks, principles, references,
verification scripts, and bundled agents while providing a Pi runtime adapter
and a repeatable upstream sync pipeline.

## What is included

- The pinned upstream pstack skill catalog and its supporting references.
- Benny's issue-triage, reproduction, and setup skills.
- `pstack-pi`, the Pi + pi-subagents runtime adapter that maps Cursor roles,
  tools, models, transcripts, questions, and unavailable features to the live
  Pi host.
- Package-level custom agents `poteto-agent` and `comment-sicko`, exposed to
  pi-subagents through the Pi package manifest.
- Native package metadata for Pi, Claude Code, and Codex, plus OpenCode setup
  guidance.
- Daily upstream synchronization that opens a verified pull request.

The original Cursor repository is the content authority. Local differences are
limited to Pi configuration, `skills/pstack-pi/`, the `setup-pstack` overlay,
and deterministic adaptation applied during sync.

## Install

### Pi

Install the public GitHub package:

```bash
pi install https://github.com/cyxctrl/oh-my-pstack
```

For per-role models and parallel child agents, install pi-subagents too:

```bash
pi install npm:pi-subagents
```

pi-subagents requires Pi 1.2.0 or newer. Restart Pi and run
`/subagents-doctor`. The extension provides the `subagent` and `subagent_*` tools and built-in
`scout`, `researcher`, `evidence-auditor`, `worker`, `reviewer`, `oracle`, and
`delegate` agents. This package adds `poteto-agent` and `comment-sicko` through
its Pi manifest. Native Pi alone does not include subagents.

Use `pi list` to confirm both packages. Use `pi update --extensions` to
reconcile installed Git packages, or
`pi remove https://github.com/cyxctrl/oh-my-pstack` to remove this package. Pi
packages run with full system access; review the source before installing and
keep packages pinned or update deliberately.

For local development, load the checkout's skills directly:

```bash
pi --skill /path/to/oh-my-pstack/skills
```

### Claude Code and Codex

Clone or download the repository, then add it through the host's local plugin
workflow. Claude Code reads `.claude-plugin/plugin.json`; Codex reads
`.codex-plugin/plugin.json`. If plugin installation is unavailable, point the
host's Agent Skills configuration at the repository's `skills/` directory.
These hosts use their own subagent surfaces; the Pi tool mapping in `pstack-pi`
is specific to Pi + pi-subagents.

### OpenCode

OpenCode natively loads Agent Skills from `.opencode/skills/` in a project or
`~/.config/opencode/skills/` globally. Copy the skills into one of those
discovery directories:

```bash
git clone https://github.com/cyxctrl/oh-my-pstack.git \
  ~/.local/share/oh-my-pstack
mkdir -p ~/.config/opencode/skills
cp -R ~/.local/share/oh-my-pstack/skills/. ~/.config/opencode/skills/
```

To update, pull the repository and repeat the copy:

```bash
git -C ~/.local/share/oh-my-pstack pull --ff-only
cp -R ~/.local/share/oh-my-pstack/skills/. ~/.config/opencode/skills/
```

For project-local installation, copy into `.opencode/skills/` instead.
OpenCode's native primary and subagent agents are the delegation surface; keep
model choices in its `opencode.json` or `opencode.jsonc`.

## Quick start

Start substantial work with `poteto-mode`. Use `pstack-pi` when a workflow needs
delegation, Pi lifecycle actions, model routing, or Cursor-to-Pi translation.

All hosts share the imported skill content. `pstack-pi` defines the Pi adapter:
it maps canonical roles to live pi-subagents agents, translates Cursor task
fields to `subagent` calls, documents the nine pi-subagents tools (`subagent`,
`subagent_agents`, `subagent_status`, `subagent_wait`, and the rest), and
states which Cursor-only features must be reported as skipped on Pi.

## First-time setup

After installing both packages, start a fresh Pi session in the project you want
to work on and run:

```text
/setup-pstack
```

The skill checks `/subagents-doctor` and the live model/agent inventory, asks
for a reasoning budget, confirms concrete `provider/model-id` choices for each
pstack role, and writes project-local configuration:

- `.pstack/config.md` (or `$PSTACK_CONFIG` when set) for the complete pstack
  role table and budget;
- `.pi/settings.json` under `subagents.agentOverrides` for Pi agent defaults,
  preserving unrelated keys.

Use `/subagents-models` to inspect the live mapping. Without pi-subagents, setup
reports the missing delegation capability instead of writing inactive model
assignments.

Then route a real task through the main workflow:

```text
/poteto-mode add a small feature and prove it works end to end
```

Setup may offer to create a project verification skill when the project has no
existing way to exercise the real application. Accept when you want repeatable
behavioral proof.

## Automatic upstream updates

`.github/workflows/upstream-sync.yml` checks the original pstack `main` branch
every day at 04:17 UTC and can also be started manually. The pinned baseline
lives in `upstream.lock.json`.

The updater:

1. Fetches the latest upstream revision and its pinned baseline.
2. Copies upstream pstack skills, Benny skills, and custom agents.
3. Applies minimal deterministic adaptation: canonical skill names, Pi adapter
   injection for files containing Cursor host mechanisms, and safe agent
   frontmatter cleanup.
4. Applies local overlays from `overlays/` (currently `setup-pstack`).
5. Deletes files the upstream removed since the pinned baseline, while
   preserving local-only paths such as `skills/pstack-pi/` and local additions.
6. Validates transformations before writing, then updates the lock and managed
   skill inventory.
7. Runs verification, updater tests, and bundled script tests.
8. Opens a pull request on `automation/upstream-pstack` only after checks pass.

Run it locally:

```bash
npm run sync:check
npm run sync:apply -- --dry-run
npm run sync:apply
```

Use `--source /path/to/cursor-plugins` to apply from an existing checkout. A
transformation whose required structure no longer matches fails before writing
any files.

## Development and verification

```bash
npm run verify
npm run test:sync
bun install --cwd skills/poteto-mode/scripts --frozen-lockfile
(cd skills/poteto-mode/scripts && bun test watch-pr)
bunx tsc --project skills/poteto-mode/scripts/watch-pr/tsconfig.json --noEmit --strict
```

For the statechart tooling:

```bash
npm install --prefix skills/statechart/scripts --no-package-lock
npm test --prefix skills/statechart/scripts
```

`npm run verify` checks the lock-generated skill inventory and local
`pstack-pi`, frontmatter, local references, manifests, Pi agent exposure, the
`setup-pstack` overlay, adapter marker coverage, and forbidden legacy runtime
bindings.

## Host contract

Read `skills/pstack-pi/SKILL.md` before using pstack on Pi, and
`skills/pstack-pi/references/runtime.md` for the host-neutral contract. They
define canonical roles, pi-subagents tools and fields, configuration paths,
transcript handling, interaction fallbacks, skipped Cursor-only features, and
verification ownership.

## License and attribution

MIT. See `LICENSE` and `THIRD_PARTY_NOTICES.md`.

The pstack-derived material is adapted from Lauren Tan's original work in
`cursor/plugins`. See `THIRD_PARTY_NOTICES.md` for attribution and license text.
