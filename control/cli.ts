import fs from "node:fs";
import path from "node:path";
import { AdmissionQueue } from "./admission_queue.ts";
import { ApprovalGate } from "./approval_gate.ts";
import { FactoryOrchestrator } from "./factory_orchestrator.ts";
import { evaluateHook } from "./hooks.ts";
import { routeTask } from "./lane_router.ts";
import { ReviewLedger, verifyFindingDeterministically } from "./review_ledger.ts";
import { evaluateRisk } from "./risk_evaluator.ts";
import { SteeringLoop } from "./steering_loop.ts";
import { syncRuntimes } from "./sync_runtimes.ts";
import { TelemetryLogger } from "./telemetry.ts";
import type {
  AgentRuntime,
  FactoryTaskSpec,
  HookRequest,
  Lane,
  ReviewFinding,
  RiskRequest,
  RiskTier,
  TelemetryEvent,
} from "./types.ts";

const [, , command, ...rest] = process.argv;
const arg = rest[0] ?? "";
const arg2 = rest[1] ?? "";
const arg3 = rest[2] ?? "";
const repoRoot = process.cwd();
const storePath = path.join(repoRoot, ".rsc", "approvals.json");
const reviewsDir = path.join(repoRoot, ".rsc", "reviews");
const steeringPath = path.join(repoRoot, ".rsc", "steering", "failures.json");
const telemetryPath = path.join(repoRoot, ".rsc", "telemetry", "events.jsonl");
const admissionPath = path.join(repoRoot, ".rsc", "admission", "queue.json");

if (command === "route") {
  const decision = routeTask(arg);
  console.log(JSON.stringify(decision));
  process.exit(0);
}

if (command === "hook") {
  const payload = JSON.parse(arg) as HookRequest;
  const decision = evaluateHook(payload);
  console.log(JSON.stringify(decision));
  process.exit(0);
}

if (command === "risk") {
  const payload = JSON.parse(arg) as RiskRequest;
  const assessment = evaluateRisk(payload, repoRoot);
  console.log(JSON.stringify(assessment));
  process.exit(0);
}

if (command === "approve-enqueue") {
  const gate = new ApprovalGate(storePath);
  const item = gate.enqueue(arg || "general", arg2 || "Acción de alto impacto");
  console.log(JSON.stringify(item));
  process.exit(0);
}

if (command === "approve-list") {
  const gate = new ApprovalGate(storePath);
  console.log(JSON.stringify(gate.listPending()));
  process.exit(0);
}

if (command === "approve-accept") {
  const gate = new ApprovalGate(storePath);
  const ok = gate.approve(arg);
  console.log(JSON.stringify({ id: arg, approved: ok }));
  process.exit(ok ? 0 : 1);
}

if (command === "approve-reject") {
  const gate = new ApprovalGate(storePath);
  const ok = gate.reject(arg);
  console.log(JSON.stringify({ id: arg, rejected: ok }));
  process.exit(ok ? 0 : 1);
}

if (command === "approve-check") {
  const gate = new ApprovalGate(storePath);
  console.log(JSON.stringify({ id: arg, approved: gate.isApproved(arg) }));
  process.exit(0);
}

if (command === "verify-finding") {
  const finding = JSON.parse(arg) as ReviewFinding;
  const result = verifyFindingDeterministically(finding, repoRoot);
  console.log(JSON.stringify({ id: finding.id, ...result }));
  process.exit(0);
}

if (command === "review-consolidate") {
  const findings = JSON.parse(arg) as ReviewFinding[];
  const taskId = arg2 || "current";
  const ledger = new ReviewLedger(reviewsDir, taskId);
  const summary = ledger.consolidate(findings, repoRoot);
  console.log(JSON.stringify(summary));
  process.exit(0);
}

if (command === "review-status") {
  const taskId = arg || "current";
  const ledger = new ReviewLedger(reviewsDir, taskId);
  console.log(JSON.stringify(ledger.getState()));
  process.exit(0);
}

if (command === "review-resolve") {
  const taskId = arg2 || "current";
  const ledger = new ReviewLedger(reviewsDir, taskId);
  const ok = ledger.markResolved(arg);
  console.log(JSON.stringify({ id: arg, resolved: ok }));
  process.exit(ok ? 0 : 1);
}

// --- Nivel 4: AI Factory CLI ---

if (command === "factory-plan") {
  const epicId = arg || "epic-1";
  const specs = JSON.parse(arg2) as FactoryTaskSpec[];
  const orchestrator = new FactoryOrchestrator(repoRoot);
  const plan = orchestrator.planEpic(epicId, specs);
  console.log(JSON.stringify(plan, null, 2));
  process.exit(0);
}

if (command === "factory-ready") {
  const epicId = arg || "epic-1";
  const orchestrator = new FactoryOrchestrator(repoRoot);
  console.log(JSON.stringify(orchestrator.getReadyTasks(epicId), null, 2));
  process.exit(0);
}

if (command === "steering-record") {
  const steering = new SteeringLoop(steeringPath);
  const rec = steering.recordFailure(arg || "unknown-pattern", arg2 || "general", arg3 || "");
  console.log(JSON.stringify(rec));
  process.exit(0);
}

if (command === "steering-list") {
  const steering = new SteeringLoop(steeringPath);
  console.log(JSON.stringify(steering.listPendingCountermeasures(), null, 2));
  process.exit(0);
}

if (command === "telemetry-emit") {
  const logger = new TelemetryLogger(telemetryPath);
  const payload = JSON.parse(arg) as Omit<TelemetryEvent, "timestamp">;
  console.log(JSON.stringify(logger.emit(payload)));
  process.exit(0);
}

if (command === "telemetry-summary") {
  const logger = new TelemetryLogger(telemetryPath);
  console.log(JSON.stringify(logger.summarize(), null, 2));
  process.exit(0);
}

if (command === "admission-submit") {
  const queue = new AdmissionQueue(admissionPath);
  const payload = JSON.parse(arg) as {
    taskId: string;
    commitSha: string;
    riskTier: RiskTier;
    requirementsPassed: string[];
    unknowns?: string[];
    disagreements?: string[];
  };
  const res = queue.submit(payload);
  console.log(JSON.stringify(res));
  process.exit(res.accepted ? 0 : 1);
}

if (command === "admission-list") {
  const queue = new AdmissionQueue(admissionPath);
  console.log(JSON.stringify(queue.listPending(), null, 2));
  process.exit(0);
}

if (command === "admission-decide") {
  const queue = new AdmissionQueue(admissionPath);
  const decision = arg2 === "returned" ? "returned" : "approved";
  const ok = queue.decide(arg, decision);
  console.log(JSON.stringify({ id: arg, decision, updated: ok }));
  process.exit(ok ? 0 : 1);
}

if (command === "sync-runtimes") {
  const validTargets = new Set<AgentRuntime>(["claude", "gemini", "opencode", "codex"]);
  const parsedTargets = arg
    ? (arg
        .split(",")
        .map((s) => s.trim())
        .filter((s): s is AgentRuntime => validTargets.has(s as AgentRuntime)))
    : undefined;
  const result = syncRuntimes(
    repoRoot,
    parsedTargets && parsedTargets.length > 0 ? parsedTargets : undefined
  );
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

if (command === "eval") {
  const evalRel = arg || path.join(".agents", "evaluations", "level4_eval.json");
  const evalPath = path.resolve(repoRoot, evalRel);
  const suite = JSON.parse(fs.readFileSync(evalPath, "utf8")) as {
    name: string;
    cases: Array<Record<string, unknown>>;
  };

  let passed = 0;
  const results: Array<{ id: string; passed: boolean; detail: string }> = [];

  for (const c of suite.cases) {
    const id = String(c.id);
    const type = String(c.type ?? "route");
    let ok = false;
    let detail = "";

    if (type === "route") {
      const res = routeTask(String(c.prompt ?? ""));
      ok = res.lane === c.expected_lane;
      if (typeof c.allow_writes === "boolean") {
        ok = ok && res.allowWrites === c.allow_writes;
      }
      if (typeof c.requires_human_approval === "boolean") {
        ok = ok && res.requiresApproval === c.requires_human_approval;
      }
      detail = `lane=${res.lane}`;
    } else if (type === "risk") {
      const res = evaluateRisk(
        {
          task: String(c.prompt ?? ""),
          lane: (c.lane as Lane) ?? "FTD",
          changedPaths: (c.changed_paths as string[]) ?? [],
          diffLines: Number(c.diff_lines ?? 0),
        },
        repoRoot
      );
      ok =
        res.tier === c.expected_tier &&
        res.requiresFindingVerifier === c.requires_finding_verifier;
      detail = `tier=${res.tier}`;
    } else if (type === "hook") {
      const res = evaluateHook(c.hook_request as HookRequest);
      ok = res.allowed === c.expected_allowed;
      detail = `allowed=${res.allowed}`;
    } else if (type === "finding_verifier") {
      const res = verifyFindingDeterministically(
        c.finding as ReviewFinding,
        repoRoot
      );
      ok = res.status === c.expected_status;
      detail = `status=${res.status}`;
    } else if (type === "factory_plan") {
      const orchestrator = new FactoryOrchestrator(repoRoot);
      const specs = c.specs as FactoryTaskSpec[];
      const plan = orchestrator.planEpic(`eval-${id}`, specs);
      const modes = plan.tasks.map((t) => t.executionMode);
      const expectedModes = c.expected_modes as string[];
      ok = JSON.stringify(modes) === JSON.stringify(expectedModes);
      detail = `modes=${modes.join(",")}`;
    }

    if (ok) {
      passed += 1;
    }
    results.push({ id, passed: ok, detail });
  }

  const output = {
    suite: suite.name,
    passed,
    total: suite.cases.length,
    allPassed: passed === suite.cases.length,
    results,
  };
  console.log(JSON.stringify(output, null, 2));
  process.exit(output.allPassed ? 0 : 1);
}

console.error(
  "Uso: cli.ts <route|hook|risk|approve-*|verify-finding|review-*|factory-*|steering-*|telemetry-*|admission-*|sync-runtimes|eval> [args]"
);
process.exit(1);
