import { readFile, readdir, stat } from "node:fs/promises";
import { join, relative, resolve } from "node:path";

import { HOST_MECHANISM } from "./sync-upstream.mjs";

const root = resolve(import.meta.dirname, "..");
const skillsRoot = join(root, "skills");
const agentsRoot = join(root, "agents");
const failures = [];

function frontmatterOf(source) {
  return source.match(/^---\r?\n([\s\S]*?)\r?\n---/u)?.[1] ?? "";
}

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    failures.push(`${relative(root, path)} is not valid JSON`);
    return null;
  }
}

const upstreamLock = await readJson(join(root, "upstream.lock.json"));
const packageManifest = await readJson(join(root, "package.json"));
const claudeManifest = await readJson(join(root, ".claude-plugin", "plugin.json"));
const codexManifest = await readJson(join(root, ".codex-plugin", "plugin.json"));

const localSkillPrefixes = (upstreamLock?.localPrefixes ?? [])
  .filter((prefix) => prefix.startsWith("skills/"))
  .map((prefix) => prefix.replace(/^skills\//u, "").replace(/\/$/u, ""));
const managedSkills = upstreamLock?.managedSkills ?? [];
const requiredSkills = new Set([...managedSkills, ...localSkillPrefixes]);

if (!Array.isArray(managedSkills) || managedSkills.length === 0) {
  failures.push("upstream.lock.json has no managedSkills inventory; run sync:apply");
}

const skillDirs = (await readdir(skillsRoot, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

for (const name of requiredSkills) {
  const path = join(skillsRoot, name, "SKILL.md");
  try {
    const source = await readFile(path, "utf8");
    const frontmatter = frontmatterOf(source);
    const nameMatch = frontmatter.match(/^name:\s*(.+)$/mu);
    if (!nameMatch) {
      failures.push(`${relative(root, path)} is missing frontmatter name`);
    } else if (nameMatch[1].trim() !== name) {
      failures.push(`${relative(root, path)} frontmatter name does not match directory`);
    }
    if (!/^description:\s*\S+/mu.test(frontmatter)) {
      failures.push(`${relative(root, path)} is missing frontmatter description`);
    }
  } catch {
    failures.push(`missing ${relative(root, path)}`);
  }
}

for (const name of skillDirs) {
  if (!requiredSkills.has(name)) {
    failures.push(`unexpected skill directory skills/${name} is not in upstream.lock.json`);
  }
}

const markdownFiles = [];
const collect = async (directory) => {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await collect(path);
    else if (entry.name.endsWith(".md")) markdownFiles.push(path);
  }
};
await collect(skillsRoot);
await collect(join(root, "docs"));
for (const path of await readdir(agentsRoot, { withFileTypes: true })) {
  if (path.isFile() && path.name.endsWith(".md")) {
    markdownFiles.push(join(agentsRoot, path.name));
  }
}

for (const path of markdownFiles) {
  const source = await readFile(path, "utf8");
  const rel = relative(root, path);
  if (rel.startsWith("skills/") || rel.startsWith("agents/")) {
    for (const match of source.matchAll(/\]\(([^)#][^)]*)\)/gu)) {
      const target = match[1].split("#", 1)[0];
      if (target === "" || /^[a-z]+[0-9]*$/u.test(target)) continue;
      if (
        target.startsWith("http://") ||
        target.startsWith("https://") ||
        target.startsWith("skill://")
      ) {
        continue;
      }
      const targetPath = resolve(path, "..", target);
      try {
        await stat(targetPath);
      } catch {
        failures.push(`${rel} references missing ${target}`);
      }
    }
  }
  if (
    (rel.startsWith("skills/") || rel.startsWith("docs/")) &&
    !rel.startsWith("skills/pstack-pi/") &&
    HOST_MECHANISM.test(source) &&
    !source.includes("<!-- pstack-pi-adapter -->")
  ) {
    failures.push(`${rel} contains Cursor host mechanisms without its Pi adapter marker`);
  }
}

for (const agent of ["poteto-agent", "comment-sicko"]) {
  const path = join(agentsRoot, `${agent}.md`);
  try {
    const source = await readFile(path, "utf8");
    const frontmatter = frontmatterOf(source);
    if (!new RegExp(`^name:\\s*${agent}$`, "mu").test(frontmatter)) {
      failures.push(`${relative(root, path)} has incorrect frontmatter name`);
    }
    if (!/^description:\s*\S+/mu.test(frontmatter)) {
      failures.push(`${relative(root, path)} is missing frontmatter description`);
    }
    for (const key of ["model", "is_background", "tools"]) {
      if (new RegExp(`^${key}:`, "mu").test(frontmatter)) {
        failures.push(`${relative(root, path)} contains Cursor/OMP-only frontmatter field ${key}`);
      }
    }
  } catch {
    failures.push(`missing ${relative(root, path)}`);
  }
}

const setupSkillPath = join(skillsRoot, "setup-pstack", "SKILL.md");
const setupOverlayPath = join(root, "overlays", "skills", "setup-pstack", "SKILL.md");
try {
  const [setupSkill, setupOverlay] = await Promise.all([
    readFile(setupSkillPath, "utf8"),
    readFile(setupOverlayPath, "utf8"),
  ]);
  if (setupSkill !== setupOverlay) {
    failures.push("skills/setup-pstack/SKILL.md differs from its overlay source");
  }
} catch {
  failures.push("setup-pstack overlay or generated skill is missing");
}

if (packageManifest) {
  const requiredKeywords = [
    "pi-package",
    "pstack",
    "agent-skills",
    "coding-agent",
    "claude-code",
    "codex",
  ];
  if (packageManifest.name !== "pstack-pi") {
    failures.push("package.json does not use the pstack-pi package name");
  }
  if (!packageManifest.pi?.skills?.includes("./skills")) {
    failures.push("package.json does not expose ./skills through the pi manifest");
  }
  if (!packageManifest.pi?.subagents?.agents?.includes("./agents")) {
    failures.push("package.json does not expose ./agents to pi-subagents");
  }
  if (requiredKeywords.some((keyword) => !packageManifest.keywords?.includes(keyword))) {
    failures.push("package.json is missing discoverability keywords");
  }
}
if (claudeManifest && claudeManifest.name !== "pstack-pi") {
  failures.push(".claude-plugin/plugin.json does not use the pstack-pi name");
}
if (codexManifest && (codexManifest.name !== "pstack-pi" || codexManifest.skills !== "./skills/")) {
  failures.push(".codex-plugin/plugin.json has incorrect package identity or skills path");
}
if (upstreamLock) {
  if (
    upstreamLock.repository !== "https://github.com/cursor/plugins.git" ||
    upstreamLock.ref !== "main" ||
    !/^[0-9a-f]{40}$/u.test(upstreamLock.commit) ||
    !Array.isArray(upstreamLock.sourceRoots) ||
    !upstreamLock.sourceRoots.some((entry) => entry.destination === "agents") ||
    upstreamLock.overlayRoot !== "overlays"
  ) {
    failures.push("upstream.lock.json is missing authoritative source, agents mapping, or overlay configuration");
  }
}

const forbidden = [
  { label: "OMP", test: /\bOMP\b/u },
  { label: "orchestrate-omp", test: /orchestrate-omp/u },
  { label: "agent://", test: /agent:\/\//u },
  { label: "history://", test: /history:\/\//u },
  { label: "@smol", test: /@smol\b/u },
  { label: "@tiny", test: /@tiny\b/u },
  { label: "@advisor", test: /@advisor\b/u },
  { label: "@task", test: /@task\b/u },
  { label: "modelRoles", test: /modelRoles/u },
  { label: "task.agentModelOverrides", test: /task\.agentModelOverrides/u },
  { label: "subagent_agents", test: /\bsubagent_agents\b/u },
  { label: "subagent_status", test: /\bsubagent_status\b/u },
  { label: "subagent_wait", test: /\bsubagent_wait\b/u },
  { label: "subagent_steer", test: /\bsubagent_steer\b/u },
  { label: "subagent_resume", test: /\bsubagent_resume\b/u },
  { label: "subagent_stop", test: /\bsubagent_stop\b/u },
  { label: "subagent_reply", test: /\bsubagent_reply\b/u },
];
const scannedFiles = [
  ...markdownFiles,
  join(root, "README.md"),
  join(root, "THIRD_PARTY_NOTICES.md"),
  join(root, "package.json"),
  join(root, "upstream.lock.json"),
  join(root, ".claude-plugin", "plugin.json"),
  join(root, ".codex-plugin", "plugin.json"),
  join(root, ".github", "workflows", "upstream-sync.yml"),
];
for (const path of new Set(scannedFiles)) {
  let source;
  try {
    source = await readFile(path, "utf8");
  } catch {
    continue;
  }
  for (const token of forbidden) {
    if (token.test.test(source)) {
      failures.push(`${relative(root, path)} contains forbidden legacy runtime binding ${token.label}`);
    }
  }
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
} else {
  console.log(
    `verified ${skillDirs.length} skill directories, ${markdownFiles.length} markdown files, and ${managedSkills.length} managed upstream skills`,
  );
}
