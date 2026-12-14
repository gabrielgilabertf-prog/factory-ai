import fs from "node:fs";
import path from "node:path";
import type {
  AgentRuntime,
  FactoryPlan,
  FactoryScheduledTask,
  FactoryTaskSpec,
  ModelFamily,
} from "./types.ts";

function sanitizeSlug(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "task"
  );
}

function defaultFamilyForRuntime(runtime: AgentRuntime): ModelFamily {
  switch (runtime) {
    case "claude":
      return "anthropic";
    case "gemini":
      return "google";
    case "codex":
      return "openai";
    case "opencode":
      return "openai";
  }
}

function pickCrossValidator(workerFamily: ModelFamily): {
  runtime: AgentRuntime;
  family: ModelFamily;
} {
  if (workerFamily === "anthropic") {
    return { runtime: "gemini", family: "google" };
  }
  return { runtime: "claude", family: "anthropic" };
}

export class FactoryOrchestrator {
  private readonly stateDir: string;

  constructor(repoRoot: string) {
    this.stateDir = path.join(repoRoot, ".rsc", "factory");
  }

  validateIntake(specs: FactoryTaskSpec[]): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    if (!Array.isArray(specs) || specs.length === 0) {
      errors.push("El intake requiere al menos una tarea atómica.");
      return { valid: false, errors };
    }
    const seenIds = new Set<string>();
    for (const spec of specs) {
      if (!spec.id || !spec.id.trim()) {
        errors.push("Cada tarea requiere un 'id' no vacío.");
      } else if (seenIds.has(spec.id)) {
        errors.push(`ID duplicado en intake: '${spec.id}'.`);
      } else {
        seenIds.add(spec.id);
      }
      if (!spec.title || !spec.title.trim()) {
        errors.push(`Tarea '${spec.id || "?"}' sin 'title'.`);
      }
      if (!spec.domain || !spec.domain.trim()) {
        errors.push(`Tarea '${spec.id || "?"}' sin 'domain' acotado.`);
      }
      if (!Array.isArray(spec.acceptanceCriteria) || spec.acceptanceCriteria.length === 0) {
        errors.push(`Tarea '${spec.id || "?"}' sin 'acceptanceCriteria' verificables.`);
      }
    }
    return { valid: errors.length === 0, errors };
  }

  planEpic(epicId: string, specs: FactoryTaskSpec[]): FactoryPlan {
    const intake = this.validateIntake(specs);
    if (!intake.valid) {
      throw new Error(`Intake incompleto: ${intake.errors.join(" ")}`);
    }
    const lastByDomain = new Map<string, string>();
    const lastBySharedState = new Map<string, string>();

    const tasks: FactoryScheduledTask[] = specs.map((spec) => {
      const deps = new Set<string>(spec.dependsOn ?? []);
      let executionMode: "parallel" | "serial" = "parallel";

      const prevDomainTask = lastByDomain.get(spec.domain);
      if (prevDomainTask) {
        deps.add(prevDomainTask);
        executionMode = "serial";
      }

      if (spec.sharedStateKey) {
        const prevSharedTask = lastBySharedState.get(spec.sharedStateKey);
        if (prevSharedTask) {
          deps.add(prevSharedTask);
          executionMode = "serial";
        }
        lastBySharedState.set(spec.sharedStateKey, spec.id);
      }

      if (deps.size > 0) {
        executionMode = "serial";
      }

      lastByDomain.set(spec.domain, spec.id);
      const slug = sanitizeSlug(spec.id);

      const workerRuntime: AgentRuntime = spec.workerRuntime ?? "claude";
      const workerModelFamily: ModelFamily =
        spec.workerModelFamily ?? defaultFamilyForRuntime(workerRuntime);

      const fallbackValidator = pickCrossValidator(workerModelFamily);
      const validatorRuntime: AgentRuntime =
        spec.validatorRuntime ?? fallbackValidator.runtime;
      const validatorModelFamily: ModelFamily =
        spec.validatorModelFamily ??
        (spec.validatorRuntime
          ? defaultFamilyForRuntime(validatorRuntime)
          : fallbackValidator.family);

      return {
        ...spec,
        executionMode,
        effectiveDependencies: Array.from(deps),
        worktreePath: `.worktrees/${slug}`,
        branchName: `factory/${slug}`,
        status: "queued",
        attempts: 0,
        tokensUsed: 0,
        workerRuntime,
        workerModelFamily,
        validatorRuntime,
        validatorModelFamily,
        crossModelValidated: workerModelFamily !== validatorModelFamily,
      };
    });

    const plan: FactoryPlan = {
      epicId,
      createdAt: new Date().toISOString(),
      tasks,
    };

    this.savePlan(plan);
    return plan;
  }

  getReadyTasks(epicId: string): FactoryScheduledTask[] {
    const plan = this.loadPlan(epicId);
    const completedIds = new Set(
      plan.tasks.filter((t) => t.status === "completed").map((t) => t.id)
    );
    return plan.tasks.filter(
      (t) =>
        t.status === "queued" &&
        t.effectiveDependencies.every((dep) => completedIds.has(dep))
    );
  }

  recordAttempt(
    epicId: string,
    taskId: string,
    tokensUsed: number,
    passed: boolean,
    commitSha?: string
  ): FactoryScheduledTask {
    const plan = this.loadPlan(epicId);
    const task = plan.tasks.find((t) => t.id === taskId);
    if (!task) {
      throw new Error(`Tarea '${taskId}' no encontrada en epic '${epicId}'.`);
    }

    task.attempts += 1;
    task.tokensUsed += tokensUsed;
    if (commitSha) {
      task.commitSha = commitSha;
    }

    const maxAttempts = task.maxAttempts ?? 3;
    const tokenBudget = task.tokenBudget ?? 100000;

    if (passed) {
      task.status = "validating";
    } else if (task.attempts >= maxAttempts || task.tokensUsed > tokenBudget) {
      task.status = "escalated";
    } else {
      task.status = "queued";
    }

    this.savePlan(plan);
    return task;
  }

  completeTask(epicId: string, taskId: string, commitSha: string): FactoryScheduledTask {
    if (!commitSha || commitSha.trim().length < 7) {
      throw new Error("El cierre de tarea requiere un commitSha válido.");
    }
    const plan = this.loadPlan(epicId);
    const task = plan.tasks.find((t) => t.id === taskId);
    if (!task) {
      throw new Error(`Tarea '${taskId}' no encontrada en epic '${epicId}'.`);
    }
    task.commitSha = commitSha;
    task.status = "completed";
    this.savePlan(plan);
    return task;
  }

  loadPlan(epicId: string): FactoryPlan {
    const filePath = path.join(this.stateDir, `${sanitizeSlug(epicId)}.json`);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Plan de fábrica no encontrado para epic '${epicId}'.`);
    }
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as FactoryPlan;
  }

  private savePlan(plan: FactoryPlan): void {
    fs.mkdirSync(this.stateDir, { recursive: true });
    const filePath = path.join(this.stateDir, `${sanitizeSlug(plan.epicId)}.json`);
    fs.writeFileSync(filePath, JSON.stringify(plan, null, 2), "utf8");
  }
}
