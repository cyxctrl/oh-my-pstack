import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";

import { transformFile } from "./sync-upstream.mjs";

const script = join(process.cwd(), "scripts/sync-upstream.mjs");

function runSync(target, args) {
  return execFileSync(process.execPath, [script, ...args], {
    cwd: target,
    encoding: "utf8",
    env: { ...process.env, PSTACK_SYNC_ROOT: target },
  });
}

function git(cwd, args) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

async function write(path, content) {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, content);
}

test("transformFile canonicalizes skill names, injects the adapter, and cleans agents", () => {
  const skill = transformFile(
    "skills/poteto-mode/SKILL.md",
    "---\nname: Poteto Mode\ndescription: test\n---\n\n# Mode\n\nUse a `Task subagent` call.\n",
  );
  assert.match(skill, /^name: poteto-mode$/mu);
  assert.match(skill, /<!-- pstack-pi-adapter -->/u);
  assert.match(skill, /\[pstack-pi\]\(\.\.\/pstack-pi\/SKILL\.md\)/u);

  const agent = transformFile(
    "agents/poteto-agent.md",
    "---\nname: poteto-agent\ndescription: test\nis_background: true\nmodel: claude-opus-5-5-xhigh-fast\n---\n\nRead it. With no path, before any other work, search `~/.cursor/plugins/` for a file. If none, stop and tell your parent.\n",
  );
  assert.doesNotMatch(agent, /^is_background:|^model:/mu);
  assert.doesNotMatch(agent, /~\/\.cursor/u);
  assert.match(agent, /With no path, stop before any other work and tell your parent\./u);
});

test("transformFile fails closed when required skill frontmatter is missing", () => {
  assert.throws(
    () => transformFile("skills/new-skill/SKILL.md", "# Missing frontmatter\n"),
    /missing frontmatter/u,
  );
});

test("apply syncs additions, updates, deletions, agents, overlays, modes, and lock", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "pstack-sync-test-"));
  const source = join(fixture, "source");
  const target = join(fixture, "target");
  try {
    await write(
      join(source, "pstack/skills/blast-radius/SKILL.md"),
      "---\nname: Blast Radius\ndescription: baseline\n---\n\nUse Task subagent.\n",
    );
    await write(
      join(source, "pstack/skills/old-skill/SKILL.md"),
      "---\nname: old-skill\ndescription: old\n---\n",
    );
    await write(
      join(source, "pstack/skills/setup-pstack/SKILL.md"),
      "---\nname: setup-pstack\ndescription: upstream\n---\n\nUpstream setup.\n",
    );
    await write(
      join(source, "pstack/skills/blast-radius/run.sh"),
      "#!/bin/sh\necho baseline\n",
    );
    await write(
      join(source, "pstack/agents/poteto-agent.md"),
      "---\nname: poteto-agent\ndescription: baseline\n---\n\nOld.\n",
    );
    execFileSync("chmod", ["755", join(source, "pstack/skills/blast-radius/run.sh")]);
    git(source, ["init", "-q", "-b", "main"]);
    git(source, ["config", "user.email", "test@example.invalid"]);
    git(source, ["config", "user.name", "pstack test"]);
    git(source, ["add", "."]);
    git(source, ["commit", "-q", "-m", "baseline"]);
    const baseline = git(source, ["rev-parse", "HEAD"]);

    await write(
      join(source, "pstack/skills/blast-radius/SKILL.md"),
      "---\nname: Blast Radius\ndescription: updated\n---\n\nUse Task subagent.\n",
    );
    await write(
      join(source, "pstack/skills/blast-radius/run.sh"),
      "#!/bin/sh\necho updated\n",
    );
    execFileSync("chmod", ["755", join(source, "pstack/skills/blast-radius/run.sh")]);
    await rm(join(source, "pstack/skills/old-skill"), { recursive: true });
    await write(
      join(source, "pstack/skills/new-skill/SKILL.md"),
      "---\nname: New Skill\ndescription: new\n---\n\nFresh.\n",
    );
    await write(
      join(source, "pstack/agents/poteto-agent.md"),
      "---\nname: poteto-agent\ndescription: updated\nis_background: true\nmodel: claude-opus-5-5-xhigh-fast\n---\n\nWith no path, before any other work, search `~/.cursor/plugins/` for a file. If none, stop and tell your parent.\n",
    );
    await write(
      join(source, "pstack/skills/pstack-pi/SKILL.md"),
      "---\nname: pstack-pi\ndescription: upstream collision\n---\n",
    );
    git(source, ["add", "-A"]);
    git(source, ["commit", "-q", "-m", "update"]);
    const latest = git(source, ["rev-parse", "HEAD"]);

    await write(
      join(target, "skills/blast-radius/SKILL.md"),
      "---\nname: blast-radius\ndescription: local old\n---\n",
    );
    await write(
      join(target, "skills/old-skill/SKILL.md"),
      "---\nname: old-skill\ndescription: local old\n---\n",
    );
    await write(
      join(target, "skills/local-extra/SKILL.md"),
      "---\nname: local-extra\ndescription: keep\n---\n",
    );
    await write(
      join(target, "skills/pstack-pi/SKILL.md"),
      "---\nname: pstack-pi\ndescription: local adapter\n---\n",
    );
    await write(
      join(target, "skills/setup-pstack/SKILL.md"),
      "---\nname: setup-pstack\ndescription: stale\n---\n",
    );
    await write(
      join(target, "overlays/skills/setup-pstack/SKILL.md"),
      "---\nname: setup-pstack\ndescription: overlay\n---\n\nLocal setup.\n",
    );
    await write(
      join(target, "upstream.lock.json"),
      `${JSON.stringify({
        repository: "https://github.com/cursor/plugins.git",
        ref: "main",
        path: "pstack",
        commit: baseline,
        localPrefixes: ["skills/pstack-pi/"],
        overlayRoot: "overlays",
        sourceRoots: [
          { source: "pstack/skills", destination: "skills" },
          { source: "pstack/agents", destination: "agents" },
        ],
        managedSkills: [],
      }, null, 2)}\n`,
    );

    const dryRun = runSync(target, ["--apply", "--dry-run", "--source", source]);
    assert.match(dryRun, /Would apply/u);
    assert.equal(
      JSON.parse(await readFile(join(target, "upstream.lock.json"), "utf8")).commit,
      baseline,
    );
    await stat(join(target, "skills/old-skill/SKILL.md"));
    assert.doesNotMatch(
      await readFile(join(target, "skills/blast-radius/SKILL.md"), "utf8"),
      /updated/u,
    );

    runSync(target, ["--apply", "--source", source]);

    const blast = await readFile(join(target, "skills/blast-radius/SKILL.md"), "utf8");
    assert.match(blast, /^name: blast-radius$/mu);
    assert.match(blast, /description: updated/u);
    assert.match(blast, /<!-- pstack-pi-adapter -->/u);
    await assert.rejects(stat(join(target, "skills/old-skill/SKILL.md")));
    assert.match(
      await readFile(join(target, "skills/local-extra/SKILL.md"), "utf8"),
      /description: keep/u,
    );
    assert.match(
      await readFile(join(target, "skills/pstack-pi/SKILL.md"), "utf8"),
      /description: local adapter/u,
    );
    assert.equal(
      await readFile(join(target, "skills/setup-pstack/SKILL.md"), "utf8"),
      "---\nname: setup-pstack\ndescription: overlay\n---\n\nLocal setup.\n",
    );
    const agent = await readFile(join(target, "agents/poteto-agent.md"), "utf8");
    assert.doesNotMatch(agent, /^is_background:|^model:/mu);
    assert.doesNotMatch(agent, /~\/\.cursor/u);
    const scriptStat = await stat(join(target, "skills/blast-radius/run.sh"));
    assert.equal(scriptStat.mode & 0o111, 0o111);

    const lock = JSON.parse(await readFile(join(target, "upstream.lock.json"), "utf8"));
    assert.equal(lock.commit, latest);
    assert.deepEqual(lock.managedSkills, [
      "blast-radius",
      "new-skill",
      "setup-pstack",
    ]);

    const second = runSync(target, ["--apply", "--source", source]);
    assert.match(second, /No managed skill changes/u);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test("apply writes nothing when a transform fails", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "pstack-sync-failure-"));
  const source = join(fixture, "source");
  const target = join(fixture, "target");
  try {
    await write(join(source, "pstack/skills/bad/SKILL.md"), "# no frontmatter\n");
    git(source, ["init", "-q", "-b", "main"]);
    git(source, ["config", "user.email", "test@example.invalid"]);
    git(source, ["config", "user.name", "pstack test"]);
    git(source, ["add", "."]);
    git(source, ["commit", "-q", "-m", "baseline"]);
    const baseline = git(source, ["rev-parse", "HEAD"]);
    await write(
      join(target, "upstream.lock.json"),
      `${JSON.stringify({
        repository: "local",
        ref: "main",
        path: "pstack",
        commit: baseline,
        localPrefixes: [],
        overlayRoot: null,
        sourceRoots: [{ source: "pstack/skills", destination: "skills" }],
        managedSkills: [],
      })}\n`,
    );
    await write(join(target, "skills/bad/SKILL.md"), "sentinel\n");

    assert.throws(
      () => runSync(target, ["--apply", "--source", source]),
      /missing frontmatter/u,
    );
    assert.equal(
      await readFile(join(target, "skills/bad/SKILL.md"), "utf8"),
      "sentinel\n",
    );
    const lock = JSON.parse(await readFile(join(target, "upstream.lock.json"), "utf8"));
    assert.equal(lock.commit, baseline);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});
