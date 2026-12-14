import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { AdmissionQueue } from "../../control/admission_queue.ts";
import { FactoryOrchestrator } from "../../control/factory_orchestrator.ts";
import { SteeringLoop } from "../../control/steering_loop.ts";
import { syncRuntimes } from "../../control/sync_runtimes.ts";
import { TelemetryLogger } from "../../control/telemetry.ts";

test("FactoryOrchestrator paraleliza dominios disjuntos y secuencia estado o dominio compartido", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mh-l4-orch-"));
  const orchestrator = new FactoryOrchestrator(tmpDir);

  const plan = orchestrator.planEpic("epic-mig", [
    {
      id: "task-ui",
      title: "UI de facturas",
      domain: "frontend",
      acceptanceCriteria: ["Renderiza tabla"],
    },
    {
      id: "task-orders",
      title: "API de pedidos",
      domain: "orders",
      sharedStateKey: "db-orders",
      acceptanceCriteria: ["POST /orders responde 201"],
    },
    {
      id: "task-billing",
      title: "Facturación ligada a pedidos",
      domain: "billing",
      sharedStateKey: "db-orders",
      acceptanceCriteria: ["Emite factura tras pedido"],
    },
  ]);

  assert.equal(plan.tasks[0].executionMode, "parallel");
  assert.equal(plan.tasks[1].executionMode, "parallel");
  assert.equal(plan.tasks[2].executionMode, "serial");
  assert.deepEqual(plan.tasks[2].effectiveDependencies, ["task-orders"]);
  assert.equal(plan.tasks[0].worktreePath, ".worktrees/task-ui");

  const ready = orchestrator.getReadyTasks("epic-mig");
  assert.deepEqual(
    ready.map((t) => t.id),
    ["task-ui", "task-orders"]
  );
});

test("FactoryOrchestrator asigna validador de distinta familia de modelo (revisión cruzada)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mh-l4-cross-"));
  const orchestrator = new FactoryOrchestrator(tmpDir);

  const plan = orchestrator.planEpic("epic-multi", [
    {
      id: "t-claude",
      title: "Backend en Claude",
      domain: "backend",
      workerRuntime: "claude",
      acceptanceCriteria: ["Tests en verde"],
    },
    {
      id: "t-gemini",
      title: "Frontend en Gemini",
      domain: "frontend",
      workerRuntime: "gemini",
      acceptanceCriteria: ["UI renderiza"],
    },
    {
      id: "t-opencode",
      title: "CLI en OpenCode",
      domain: "cli",
      workerRuntime: "opencode",
      acceptanceCriteria: ["CLI responde 0"],
    },
  ]);

  assert.equal(plan.tasks[0].workerModelFamily, "anthropic");
  assert.equal(plan.tasks[0].validatorRuntime, "gemini");
  assert.equal(plan.tasks[0].crossModelValidated, true);

  assert.equal(plan.tasks[1].workerModelFamily, "google");
  assert.equal(plan.tasks[1].validatorRuntime, "claude");
  assert.equal(plan.tasks[1].crossModelValidated, true);

  assert.equal(plan.tasks[2].workerModelFamily, "openai");
  assert.equal(plan.tasks[2].validatorRuntime, "claude");
  assert.equal(plan.tasks[2].crossModelValidated, true);
});

test("FactoryOrchestrator detecta runaway loop y exige commitSha al completar", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mh-l4-runaway-"));
  const orchestrator = new FactoryOrchestrator(tmpDir);

  orchestrator.planEpic("epic-run", [
    {
      id: "t-1",
      title: "Tarea limitada",
      domain: "backend",
      maxAttempts: 2,
      tokenBudget: 5000,
      acceptanceCriteria: ["Pasa test"],
    },
    {
      id: "t-2",
      title: "Tarea normal",
      domain: "frontend",
      acceptanceCriteria: ["Pasa test"],
    },
  ]);

  const firstFail = orchestrator.recordAttempt("epic-run", "t-1", 1200, false);
  assert.equal(firstFail.status, "queued");
  const secondFail = orchestrator.recordAttempt("epic-run", "t-1", 1200, false);
  assert.equal(secondFail.status, "escalated");

  assert.throws(
    () => orchestrator.completeTask("epic-run", "t-2", "bad"),
    /commitSha/
  );
  const done = orchestrator.completeTask("epic-run", "t-2", "abc1234");
  assert.equal(done.status, "completed");
});

test("SteeringLoop solo propone contramedida mecánica tras >= 2 ocurrencias", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mh-l4-steer-"));
  const steering = new SteeringLoop(path.join(tmpDir, "failures.json"));

  const r1 = steering.recordFailure("secret-leak-in-log", "security", "PR #12");
  assert.equal(r1.occurrences, 1);
  assert.equal(r1.countermeasureSuggested, false);

  const r2 = steering.recordFailure("secret-leak-in-log", "security", "PR #19");
  assert.equal(r2.occurrences, 2);
  assert.equal(r2.countermeasureSuggested, true);
  assert.equal(r2.countermeasureType, "hook");
  assert.equal(steering.listPendingCountermeasures().length, 1);
});

test("AdmissionQueue exige commitSha, evidencia y respeta capacidad máxima humana", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mh-l4-adm-"));
  const queue = new AdmissionQueue(path.join(tmpDir, "queue.json"), 2);

  const missingSha = queue.submit({
    taskId: "t1",
    commitSha: "123",
    riskTier: 2,
    requirementsPassed: ["auth ok"],
  });
  assert.equal(missingSha.accepted, false);

  const ok1 = queue.submit({
    taskId: "t1",
    commitSha: "70b47b1",
    riskTier: 2,
    requirementsPassed: ["auth ok"],
    unknowns: ["latencia bajo carga > 10k"],
  });
  assert.equal(ok1.accepted, true);

  const ok2 = queue.submit({
    taskId: "t2",
    commitSha: "81c58c2",
    riskTier: 1,
    requirementsPassed: ["ui ok"],
  });
  assert.equal(ok2.accepted, true);

  const overflow = queue.submit({
    taskId: "t3",
    commitSha: "92d69d3",
    riskTier: 1,
    requirementsPassed: ["api ok"],
  });
  assert.equal(overflow.accepted, false);

  assert.equal(queue.decide(ok1.dossier!.id, "approved"), true);
  assert.equal(queue.listPending().length, 1);
});

test("TelemetryLogger registra eventos JSONL y calcula resumen agregado", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mh-l4-tel-"));
  const logger = new TelemetryLogger(path.join(tmpDir, "events.jsonl"));

  logger.emit({
    traceId: "tr-1",
    spanId: "sp-1",
    taskId: "t1",
    role: "worker",
    action: "implement",
    tokensIn: 1000,
    tokensOut: 400,
    durationMs: 250,
    outcome: "ok",
  });
  logger.emit({
    traceId: "tr-1",
    spanId: "sp-2",
    taskId: "t2",
    role: "validator",
    action: "verify",
    tokensIn: 600,
    tokensOut: 200,
    durationMs: 150,
    outcome: "fail",
  });

  const summary = logger.summarize();
  assert.equal(summary.totalEvents, 2);
  assert.equal(summary.totalTokensIn, 1600);
  assert.equal(summary.totalTokensOut, 600);
  assert.equal(summary.totalDurationMs, 400);
  assert.equal(summary.outcomes.ok, 1);
  assert.equal(summary.outcomes.fail, 1);
});

test("syncRuntimes enlaza .agents/skills hacia claude, gemini, opencode y codex, y las configs son válidas", () => {
  const repoRoot = process.cwd();
  const res = syncRuntimes(repoRoot, ["claude", "gemini", "opencode", "codex"]);

  assert.ok(res.skillsFound.includes("ai-factory-operator"));
  assert.ok(res.skillsFound.includes("rsc-brain-memory"));
  assert.equal(res.synced.length, res.skillsFound.length * 4);

  assert.equal(fs.existsSync(path.join(repoRoot, "GEMINI.md")), true);
  assert.equal(fs.existsSync(path.join(repoRoot, ".githooks", "pre-commit")), true);
  assert.equal(fs.existsSync(path.join(repoRoot, ".codex", "rules", "rsc-git.rules")), true);

  const geminiCfg = JSON.parse(
    fs.readFileSync(path.join(repoRoot, ".gemini", "settings.json"), "utf8")
  ) as { tools: { allowed: string[] }; mcpServers: Record<string, unknown> };
  assert.ok(Array.isArray(geminiCfg.tools.allowed));
  assert.ok("rsc-brain" in geminiCfg.mcpServers);

  const opencodeCfg = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "opencode.json"), "utf8")
  ) as { instructions: string[]; mcp: Record<string, unknown> };
  assert.ok(opencodeCfg.instructions.includes("AGENTS.md"));
  assert.ok("rsc-brain" in opencodeCfg.mcp);
});

test("FactoryOrchestrator rechaza especificaciones incompletas en validateIntake (Stage 1)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mh-l4-intake-"));
  const orchestrator = new FactoryOrchestrator(tmpDir);

  const bad = orchestrator.validateIntake([
    {
      id: "t-incompleta",
      title: "Sin criterios",
      domain: "",
      acceptanceCriteria: [],
    },
  ]);
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 2);
  assert.throws(
    () =>
      orchestrator.planEpic("epic-bad", [
        { id: "t-incompleta", title: "Sin criterios", domain: "", acceptanceCriteria: [] },
      ]),
    /Intake incompleto/
  );
});
