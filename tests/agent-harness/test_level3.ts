import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  ReviewLedger,
  verifyFindingDeterministically,
} from "../../control/review_ledger.ts";
import { evaluateRisk } from "../../control/risk_evaluator.ts";

const repoRoot = path.resolve(import.meta.dirname, "..", "..");

test("ReviewLedger consolida duplicados, no reabre resueltos y limita a 3 rondas", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mh-ledger-"));
  const ledger = new ReviewLedger(tmpDir, "task-auth-1");

  const r1 = ledger.consolidate(
    [
      {
        id: "f1",
        reviewer: "correctness",
        severity: "medium",
        file_path: "AGENTS.md",
        claim: "Falta el símbolo XYZ_NO_EXISTE",
        check_type: "symbol_missing",
        symbol: "XYZ_NO_EXISTE",
      },
      {
        id: "f2",
        reviewer: "security",
        severity: "high",
        file_path: "AGENTS.md",
        claim: "Ausencia del símbolo XYZ_NO_EXISTE en AGENTS",
        check_type: "symbol_missing",
        symbol: "XYZ_NO_EXISTE",
      },
      {
        id: "f3",
        reviewer: "tests",
        severity: "low",
        file_path: "CLAUDE.md",
        claim: "El archivo CLAUDE.md podría faltar",
        check_type: "file_missing",
      },
    ],
    repoRoot
  );

  assert.equal(r1.reportedCount, 3);
  assert.equal(r1.uniqueCount, 2);
  assert.equal(r1.confirmedCount, 1);
  assert.equal(r1.refutedCount, 1);
  assert.equal(r1.findings[0].severity, "high");
  assert.deepEqual(r1.findings[0].reportedBy, ["correctness", "security"]);

  // Marcamos como resuelto el hallazgo confirmado
  assert.equal(ledger.markResolved("f1"), true);

  // Ronda 2: si vuelven a reportar el mismo hallazgo resuelto o el refutado, se omiten
  const r2 = ledger.consolidate(
    [
      {
        id: "f1-again",
        reviewer: "correctness",
        severity: "high",
        file_path: "AGENTS.md",
        claim: "Falta XYZ_NO_EXISTE",
        check_type: "symbol_missing",
        symbol: "XYZ_NO_EXISTE",
      },
      {
        id: "f3-again",
        reviewer: "tests",
        severity: "low",
        file_path: "CLAUDE.md",
        claim: "Falta CLAUDE.md",
        check_type: "file_missing",
      },
    ],
    repoRoot
  );
  assert.equal(r2.round, 2);
  assert.equal(r2.skippedPreviouslyHandled, 2);

  // Ronda 3 y Ronda 4 (tope de 3 rondas)
  const r3 = ledger.consolidate([], repoRoot);
  assert.equal(r3.round, 3);
  assert.equal(r3.roundCapReached, false);

  const r4 = ledger.consolidate([], repoRoot);
  assert.equal(r4.roundCapReached, true);
});

test("verifyFindingDeterministically refuta falsos positivos y confirma ausencias reales", () => {
  const refuted = verifyFindingDeterministically(
    {
      id: "v1",
      reviewer: "correctness",
      severity: "medium",
      file_path: "AGENTS.md",
      claim: "Falta AGENTS.md",
      check_type: "file_missing",
    },
    repoRoot
  );
  assert.equal(refuted.status, "refuted");

  const confirmed = verifyFindingDeterministically(
    {
      id: "v2",
      reviewer: "correctness",
      severity: "high",
      file_path: "AGENTS.md",
      claim: "Falta símbolo inexistente",
      check_type: "symbol_missing",
      symbol: "SIMBOLO_QUE_NO_EXISTE_999",
    },
    repoRoot
  );
  assert.equal(confirmed.status, "confirmed");
});

test("evaluateRisk respeta reglas declarativas de .rsc-risk.json sin rebajar pisos de seguridad", () => {
  const editorTier0 = evaluateRisk(
    {
      task: "Ajusta formato del editor",
      lane: "FTD",
      changedPaths: [".vscode/settings.json"],
      diffLines: 5,
    },
    repoRoot
  );
  assert.equal(editorTier0.tier, 0);

  const sqlTier2 = evaluateRisk(
    {
      task: "Añade tabla de auditoría",
      lane: "FTD",
      changedPaths: ["db/001_audit.sql"],
      diffLines: 20,
    },
    repoRoot
  );
  assert.equal(sqlTier2.tier, 2);
  assert.equal(sqlTier2.requiresFindingVerifier, true);
});

test("prompt_lane_hook funciona aunque cwd sea un subdirectorio (src/)", () => {
  const srcDir = path.join(repoRoot, "src");
  const hookPath = path.join(repoRoot, ".claude", "prompt_lane_hook.ts");
  const out = execFileSync("node", ["--experimental-strip-types", hookPath], {
    cwd: srcDir,
    env: { ...process.env, CLAUDE_PROJECT_DIR: repoRoot },
    input: JSON.stringify({ prompt: "¿Qué hace AGENTS.md?" }),
    encoding: "utf8",
  });
  assert.match(out, /lane=Answer/);
});

test("eval CLI pasa todos los casos de smoke_eval.json y level3_eval.json", () => {
  const cliPath = path.join(repoRoot, "control", "cli.ts");
  for (const evalFile of [
    ".agents/evaluations/smoke_eval.json",
    ".agents/evaluations/level3_eval.json",
  ]) {
    const out = execFileSync(
      "node",
      ["--experimental-strip-types", cliPath, "eval", evalFile],
      { cwd: repoRoot, encoding: "utf8" }
    );
    const parsed = JSON.parse(out) as { allPassed: boolean; passed: number; total: number };
    assert.equal(parsed.allPassed, true, `Falló ${evalFile}: ${out}`);
    assert.ok(parsed.total >= 3);
  }
});
