#!/usr/bin/env node
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  chmod,
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { tmpdir } from "node:os";

const ADAPTER_MARKER = "<!-- pstack-pi-adapter -->";
const ADAPTER_PATH = "skills/pstack-pi/SKILL.md";
const OTHER_HOST = /\bClaude Code\b|\bCodex\b|\bOpenCode\b|\boh-my-pi\b|\bOMP\b/u;
const TEXT_EXTENSIONS = new Set([
  ".md", ".markdown", ".txt", ".json", ".jsonc", ".js", ".mjs", ".cjs",
  ".ts", ".tsx", ".jsx", ".sh", ".bash", ".yaml", ".yml", ".toml",
  ".css", ".html", ".xml", ".java", ".lean", ".cfg", ".mmd", ".out",
  ".tsv", ".csv",
]);
export const HOST_MECHANISM = /\bTask (?:subagent|tool|calls?)\b|subagent_type|~\/\.cursor|\.cursor\/|AskQuestion|cursor-team-kit|update_state|SendToUser|secret-request|api2\.cursor\.sh|environment:\s*["'](?:cloud|local)["']|run_in_background|agent-transcripts|pstack-models\.mdc|\bBugbot\b|Cursor cloud agent/u;

const root = resolve(
  process.env.PSTACK_SYNC_ROOT ?? dirname(fileURLToPath(import.meta.url)),
  process.env.PSTACK_SYNC_ROOT ? "." : "..",
);
const defaultLockPath = join(root, "upstream.lock.json");

function git(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  }).trim();
}

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function toPosix(value) {
  return value.split(sep).join("/");
}

function isLocalPath(dest, lock) {
  return (lock.localPrefixes ?? []).some(
    (prefix) => dest === prefix.replace(/\/$/u, "") || dest.startsWith(prefix),
  );
}

function isExcluded(dest, lock) {
  return (lock.excludedPrefixes ?? []).some((entry) =>
    entry.endsWith("/")
      ? dest.startsWith(entry)
      : dest === entry || dest.startsWith(`${entry}/`),
  );
}

function hasFrontmatter(source) {
  return /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/u.test(source);
}

function splitFrontmatter(source) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/u);
  if (!match) return null;
  return {
    head: match[0],
    body: source.slice(match[0].length),
    lineEnding: source.includes("\r\n") ? "\r\n" : "\n",
  };
}

function canonicalSkillName(dest, source) {
  const match = dest.match(/^skills\/([^/]+)\/SKILL\.md$/u);
  if (!match) return source;
  const parts = splitFrontmatter(source);
  if (!parts) {
    throw new Error(`${dest}: SKILL.md is missing frontmatter`);
  }
  const nameLine = /^name:\s*\S.*$/mu;
  if (!nameLine.test(parts.head)) {
    throw new Error(`${dest}: SKILL.md frontmatter is missing name`);
  }
  return `${parts.head.replace(nameLine, `name: ${match[1]}`)}${parts.body}`;
}

function adapterLine(dest) {
  const rel = posix.relative(posix.dirname(dest), ADAPTER_PATH);
  return `> **Pi runtime:** Read [pstack-pi](${rel}) before following this workflow. ${ADAPTER_MARKER}`;
}

function injectAdapter(dest, source) {
  if (source.includes(ADAPTER_MARKER)) return source;
  const line = adapterLine(dest);
  const parts = splitFrontmatter(source);
  if (!parts) return `${line}\n\n${source}`;
  const eol = parts.lineEnding;
  const head = parts.head.replace(/\r?\n$/u, "");
  const body = parts.body.replace(/^\r?\n/u, "");
  return `${head}${eol}${eol}${line}${eol}${eol}${body}`;
}

function stripFrontmatterKeys(source, keys) {
  const parts = splitFrontmatter(source);
  if (!parts) return source;
  const eol = parts.lineEnding;
  const lines = parts.head.replace(/\r?\n$/u, "").split(/\r?\n/u);
  const kept = [];
  let skipping = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (index === 0 || index === lines.length - 1) {
      kept.push(line);
      continue;
    }
    const keyMatch = line.match(/^([A-Za-z0-9_-]+):/u);
    if (keyMatch) {
      skipping = keys.has(keyMatch[1]);
    } else if (!/^\s/u.test(line)) {
      skipping = false;
    }
    if (!skipping) kept.push(line);
  }
  return `${kept.join(eol)}${eol}${parts.body}`;
}

function transformAgent(dest, source) {
  let next = stripFrontmatterKeys(
    source,
    new Set(["is_background", "model", "thinkingLevel", "read-summarize", "tools"]),
  );
  if (dest === "agents/poteto-agent.md") {
    next = next.replace(
      /With no path, before any other work, search[\s\S]*?stop and tell your parent\./u,
      "With no path, stop before any other work and tell your parent.",
    );
  }
  return next;
}

function stripOtherHosts(dest, source) {
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  if (dest === "docs/guide/01-setup.md") {
    const pattern = /^In Claude Code,.*(?:\r?\n){2}/mu;
    if (!pattern.test(source)) {
      throw new Error(`${dest}: expected Claude Code install paragraph was not found`);
    }
    return source.replace(pattern, "");
  }
  if (dest === "skills/poteto-help/SKILL.md") {
    const pattern = /^pstack is built for Cursor[\s\S]*?may not work there\.(?:\r?\n){2}/mu;
    if (!pattern.test(source)) {
      throw new Error(`${dest}: expected other-host paragraphs were not found`);
    }
    return source.replace(
      pattern,
      `This package adapts pstack to Pi with \`pi-subagents\`. The [pstack-pi adapter](../pstack-pi/SKILL.md) maps the Cursor names, and a step that needs a Cursor-only feature, such as Bugbot or Automations, is skipped with a one-line note.${eol}${eol}`,
    );
  }
  return source;
}

export function transformFile(dest, source) {
  let next = source;
  if (dest.endsWith(".md")) {
    next = canonicalSkillName(dest, next);
    if (dest.startsWith("agents/")) {
      next = transformAgent(dest, next);
    } else {
      next = stripOtherHosts(dest, next);
      if (HOST_MECHANISM.test(source)) {
        next = injectAdapter(dest, next);
      }
    }
    validateAdapted(dest, source, next);
  }
  return next;
}

export function validateAdapted(dest, source, output) {
  if (!dest.endsWith(".md")) return;
  const parts = splitFrontmatter(output);
  const skillMatch = dest.match(/^skills\/([^/]+)\/SKILL\.md$/u);
  if (skillMatch) {
    if (!parts) throw new Error(`${dest}: missing frontmatter after transform`);
    const nameMatch = parts.head.match(/^name:\s*(.+)$/mu);
    if (!nameMatch || nameMatch[1].trim() !== skillMatch[1]) {
      throw new Error(`${dest}: frontmatter name does not match directory`);
    }
  }
  if (dest.startsWith("agents/")) {
    if (!parts) throw new Error(`${dest}: missing frontmatter after transform`);
    for (const key of ["is_background", "model", "tools"]) {
      if (new RegExp(`^${key}:`, "mu").test(parts.head)) {
        throw new Error(`${dest}: Cursor-only frontmatter field ${key} remains`);
      }
    }
    if (output.includes("~/.cursor/") || output.includes(".cursor-plugin")) {
      throw new Error(`${dest}: Cursor plugin path remains in agent prompt`);
    }
  } else if (HOST_MECHANISM.test(source) && !output.includes(ADAPTER_MARKER)) {
    throw new Error(`${dest}: host mechanism present without Pi adapter marker`);
  }
  if (OTHER_HOST.test(output)) {
    throw new Error(`${dest}: non-Pi host mention remains`);
  }
}

function isTextFile(path, buffer) {
  if (buffer.includes(0)) return false;
  const ext = posix.extname(toPosix(path)).toLowerCase();
  return ext === "" || TEXT_EXTENSIONS.has(ext);
}

async function filesUnder(directory) {
  const files = [];
  async function walk(current) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      const path = join(current, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile()) files.push(path);
    }
  }
  if (!existsSync(directory)) return files;
  await walk(directory);
  return files;
}

function parseArgs(argv) {
  const sourceIndex = argv.indexOf("--source");
  return {
    mode: argv.includes("--check")
      ? "check"
      : argv.includes("--apply")
        ? "apply"
        : null,
    dryRun: argv.includes("--dry-run"),
    source: sourceIndex === -1 ? null : argv[sourceIndex + 1],
  };
}

async function sourceRepository(lock, sourceArg) {
  if (sourceArg) return { path: resolve(sourceArg), cleanup: null };
  const path = await mkdtemp(join(tmpdir(), "pstack-upstream-"));
  try {
    execFileSync(
      "git",
      ["clone", "--depth", "1", "--branch", lock.ref, lock.repository, path],
      { stdio: "inherit" },
    );
    try {
      execFileSync(
        "git",
        ["fetch", "--quiet", "--depth", "1", "origin", lock.commit],
        { cwd: path },
      );
    } catch {
      // A missing baseline makes deletion review fail closed.
    }
    return { path, cleanup: path };
  } catch (error) {
    await rm(path, { recursive: true, force: true });
    throw error;
  }
}

function mapSourcePath(lock, sourceFile) {
  for (const mapping of lock.sourceRoots) {
    const prefix = `${mapping.source}/`;
    if (sourceFile.startsWith(prefix)) {
      return posix.join(mapping.destination, sourceFile.slice(prefix.length));
    }
  }
  return null;
}

function baselineDestinations(lock, sourceRoot) {
  const destinations = new Set();
  for (const mapping of lock.sourceRoots) {
    let output;
    try {
      output = git(
        ["ls-tree", "-r", "--name-only", lock.commit, "--", mapping.source],
        sourceRoot,
      );
    } catch {
      throw new Error(
        `Baseline commit ${lock.commit} is unavailable in upstream source; fetch it before applying.`,
      );
    }
    if (!output) continue;
    for (const sourceFile of output.split(/\r?\n/u)) {
      const dest = mapSourcePath(lock, sourceFile);
      if (dest) destinations.add(dest);
    }
  }
  return destinations;
}

async function readPlannedFile(path, dest) {
  const buffer = await readFile(path);
  const mode = (await stat(path)).mode & 0o777;
  if (!dest.endsWith(".md") || !isTextFile(path, buffer)) {
    return { data: buffer, mode };
  }
  const source = buffer.toString("utf8");
  return { data: Buffer.from(transformFile(dest, source), "utf8"), mode };
}

async function pruneEmptyParents(path, stopAt) {
  let current = dirname(path);
  while (current.startsWith(stopAt) && current !== stopAt) {
    const entries = await readdir(current);
    if (entries.length > 0) break;
    await rm(current, { recursive: true, force: true });
    current = dirname(current);
  }
}

async function applyUpdate(lock, sourceRoot, commit, dryRun) {
  const planned = new Map();
  const managedSkills = new Set();
  const upstreamDestinations = new Set();

  for (const mapping of lock.sourceRoots) {
    const sourceDirectory = join(sourceRoot, mapping.source);
    for (const sourceFile of await filesUnder(sourceDirectory)) {
      const rel = toPosix(relative(sourceDirectory, sourceFile));
      const dest = posix.join(mapping.destination, rel);
      if (isLocalPath(dest, lock) || isExcluded(dest, lock)) continue;
      upstreamDestinations.add(dest);
      const skillMatch = dest.match(/^skills\/([^/]+)\//u);
      if (skillMatch) managedSkills.add(skillMatch[1]);
      planned.set(dest, await readPlannedFile(sourceFile, dest));
    }
  }

  const overlayRoot = lock.overlayRoot ? join(root, lock.overlayRoot) : null;
  if (overlayRoot) {
    for (const overlayFile of await filesUnder(overlayRoot)) {
      const dest = toPosix(relative(overlayRoot, overlayFile));
      if (isLocalPath(dest, lock) || isExcluded(dest, lock)) continue;
      const plannedFile = await readPlannedFile(overlayFile, dest);
      if (!dest.endsWith(".md")) {
        planned.set(dest, plannedFile);
        continue;
      }
      const source = (await readFile(overlayFile, "utf8"));
      validateAdapted(dest, source, plannedFile.data.toString("utf8"));
      planned.set(dest, plannedFile);
    }
  }

  const baseline = baselineDestinations(lock, sourceRoot);
  const deletions = [...baseline]
    .filter(
      (dest) =>
        !planned.has(dest) &&
        !upstreamDestinations.has(dest) &&
        !isLocalPath(dest, lock),
    )
    .sort();

  const writes = [];
  for (const [dest, file] of planned) {
    const absolute = join(root, dest);
    let current = null;
    try {
      current = await readFile(absolute);
      const currentMode = (await stat(absolute)).mode & 0o777;
      if (hash(current) === hash(file.data) && currentMode === file.mode) {
        continue;
      }
      writes.push({ dest, data: file.data, mode: file.mode, kind: current ? "update" : "add" });
    } catch {
      writes.push({ dest, data: file.data, mode: file.mode, kind: "add" });
    }
  }

  const existingDeletions = [];
  for (const dest of deletions) {
    try {
      await stat(join(root, dest));
      existingDeletions.push(dest);
    } catch {
      // Already absent.
    }
  }

  const nextLock = {
    ...lock,
    commit,
    managedSkills: [...managedSkills].sort(),
  };
  const lockChanged =
    hash(readFileSync(defaultLockPath) ?? Buffer.alloc(0)) !==
    hash(Buffer.from(`${JSON.stringify(nextLock, null, 2)}\n`));

  if (
    writes.length === 0 &&
    existingDeletions.length === 0 &&
    !lockChanged
  ) {
    console.log(`No managed skill changes for upstream ${commit}.`);
    return 0;
  }

  console.log(
    `${dryRun ? "Would apply" : "Applied"} upstream ${commit}: ${writes.length} file writes, ${existingDeletions.length} deletions${lockChanged ? ", lock update" : ""}.`,
  );
  for (const write of writes) {
    console.log(`${write.kind === "add" ? "+" : "~"} ${write.dest}`);
  }
  for (const dest of existingDeletions) {
    console.log(`- ${dest}`);
  }

  if (dryRun) return 0;

  for (const write of writes) {
    const absolute = join(root, write.dest);
    await mkdir(dirname(absolute), { recursive: true });
    await writeFile(absolute, write.data);
    await chmod(absolute, write.mode);
  }
  for (const dest of existingDeletions) {
    const absolute = join(root, dest);
    await rm(absolute, { force: true });
    await pruneEmptyParents(absolute, root);
  }
  for (const write of writes) {
    const content = await readFile(join(root, write.dest), "utf8").catch(() => null);
    if (write.dest.endsWith(".md") && content !== null && HOST_MECHANISM.test(content)) {
      validateAdapted(write.dest, content, content);
    }
  }
  await writeFile(defaultLockPath, `${JSON.stringify(nextLock, null, 2)}\n`);
  return 0;
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (!args.mode || (args.source !== null && !args.source)) {
    console.error("Usage: sync-upstream.mjs --check [--source DIR]");
    console.error("       sync-upstream.mjs --apply [--dry-run] [--source DIR]");
    return 64;
  }
  const lock = JSON.parse(await readFile(defaultLockPath, "utf8"));
  const source = await sourceRepository(lock, args.source);
  try {
    const commit = git(["rev-parse", "HEAD"], source.path);
    console.log(`pinned=${lock.commit}`);
    console.log(`latest=${commit}`);
    if (args.mode === "check") {
      if (commit === lock.commit) {
        console.log("Upstream is already pinned at the latest checked revision.");
        return 0;
      }
      return 10;
    }
    return await applyUpdate(lock, source.path, commit, args.dryRun);
  } finally {
    if (source.cleanup) await rm(source.cleanup, { recursive: true, force: true });
  }
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
