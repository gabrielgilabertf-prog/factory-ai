import fs from "node:fs";
import path from "node:path";
import type { AgentRuntime } from "./types.ts";

export interface SyncEntry {
  target: AgentRuntime;
  skill: string;
  destination: string;
  mode: "symlink" | "copy";
}

export interface SyncResult {
  skillsFound: string[];
  synced: SyncEntry[];
}

const TARGET_BASE_DIRS: Record<AgentRuntime, string> = {
  claude: path.join(".claude", "skills"),
  gemini: path.join(".gemini", "rsc"),
  opencode: path.join(".opencode", "rsc"),
  codex: path.join(".codex", "rsc"),
};

export function syncRuntimes(
  repoRoot: string,
  targets: AgentRuntime[] = ["claude", "gemini", "opencode", "codex"]
): SyncResult {
  const sourceSkillsDir = path.join(repoRoot, ".agents", "skills");
  if (!fs.existsSync(sourceSkillsDir)) {
    throw new Error(`No existe el directorio fuente de skills: ${sourceSkillsDir}`);
  }

  const skillDirs = fs
    .readdirSync(sourceSkillsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .filter((name) => fs.existsSync(path.join(sourceSkillsDir, name, "SKILL.md")));

  const synced: SyncEntry[] = [];

  for (const target of targets) {
    const baseRel = TARGET_BASE_DIRS[target];
    if (!baseRel) continue;

    const targetBase = path.join(repoRoot, baseRel);
    fs.mkdirSync(targetBase, { recursive: true });

    for (const skill of skillDirs) {
      const sourcePath = path.join(sourceSkillsDir, skill);
      const destPath = path.join(targetBase, skill);

      if (fs.existsSync(destPath) || fs.lstatSync(destPath, { throwIfNoEntry: false })) {
        fs.rmSync(destPath, { recursive: true, force: true });
      }

      const relTarget = path.relative(path.dirname(destPath), sourcePath);
      let mode: "symlink" | "copy" = "symlink";
      try {
        fs.symlinkSync(relTarget, destPath, "dir");
      } catch {
        fs.cpSync(sourcePath, destPath, { recursive: true });
        mode = "copy";
      }

      synced.push({
        target,
        skill,
        destination: path.join(baseRel, skill),
        mode,
      });
    }
  }

  return { skillsFound: skillDirs, synced };
}
