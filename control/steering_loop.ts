import fs from "node:fs";
import path from "node:path";
import type { SteeringFailureRecord } from "./types.ts";

export class SteeringLoop {
  private readonly storePath: string;

  constructor(storePath: string) {
    this.storePath = storePath;
  }

  recordFailure(
    pattern: string,
    domain: string,
    example: string
  ): SteeringFailureRecord {
    const records = this.loadAll();
    const key = `${domain}::${pattern}`.toLowerCase();
    const existing = records[key] ?? {
      pattern,
      domain,
      occurrences: 0,
      examples: [],
      countermeasureSuggested: false,
      lastSeenAt: new Date().toISOString(),
    };

    existing.occurrences += 1;
    if (example && !existing.examples.includes(example)) {
      existing.examples.push(example);
    }
    existing.lastSeenAt = new Date().toISOString();

    if (existing.occurrences >= 2 && !existing.countermeasureSuggested) {
      existing.countermeasureSuggested = true;
      existing.countermeasureType = this.suggestType(domain, pattern);
      existing.countermeasureTarget = this.suggestTarget(existing.countermeasureType, pattern);
    }

    records[key] = existing;
    this.saveAll(records);
    return existing;
  }

  listPendingCountermeasures(): SteeringFailureRecord[] {
    return Object.values(this.loadAll()).filter((r) => r.countermeasureSuggested);
  }

  private suggestType(domain: string, pattern: string): "hook" | "rule" | "test" | "skill" {
    const combined = `${domain} ${pattern}`.toLowerCase();
    if (combined.includes("secret") || combined.includes("branch") || combined.includes("env")) {
      return "hook";
    }
    if (combined.includes("syntax") || combined.includes("schema") || combined.includes("contract")) {
      return "test";
    }
    if (combined.includes("workflow") || combined.includes("deploy")) {
      return "skill";
    }
    return "rule";
  }

  private suggestTarget(type: "hook" | "rule" | "test" | "skill", pattern: string): string {
    const slug =
      pattern
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "rule";
    if (type === "hook") return "control/hooks.ts";
    if (type === "test") return `tests/agent-harness/test_${slug}.ts`;
    if (type === "skill") return `.claude/skills/${slug}/SKILL.md`;
    return `.agents/rules/${slug}.md`;
  }

  private loadAll(): Record<string, SteeringFailureRecord> {
    if (!fs.existsSync(this.storePath)) {
      return {};
    }
    try {
      return JSON.parse(fs.readFileSync(this.storePath, "utf8")) as Record<
        string,
        SteeringFailureRecord
      >;
    } catch {
      return {};
    }
  }

  private saveAll(records: Record<string, SteeringFailureRecord>): void {
    fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
    fs.writeFileSync(this.storePath, JSON.stringify(records, null, 2), "utf8");
  }
}
