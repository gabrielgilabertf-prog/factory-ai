import fs from "node:fs";
import path from "node:path";
import type {
  DeclarativeRiskPolicy,
  RiskAssessment,
  RiskRequest,
  RiskTier,
} from "./types.ts";

const TIER2_PATH_MARKERS = [
  "auth",
  "billing",
  "ci",
  ".github/workflows",
  "migrations",
  ".env",
  "secret",
  "credential",
  "approval_gate",
  "hooks",
];

const TIER2_TASK_KEYWORDS = [
  "auth",
  "autenticacion",
  "autenticación",
  "jwt",
  "billing",
  "facturacion",
  "facturación",
  "pago",
  "stripe",
  "ci/cd",
  "workflow",
  "migracion",
  "migración",
  "migration",
  "schema",
  "secret",
];

const DOC_ONLY_EXTENSIONS = [".md", ".txt", ".rst", ".json", ".yaml", ".yml"];
const MAX_DECLARATIVE_RULES = 64;
const MAX_PATTERN_LENGTH = 200;

function isDocOnlyPath(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  if (lower.startsWith("02-docs/") || lower.startsWith("docs/")) {
    return true;
  }
  return DOC_ONLY_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function safeCompileRegex(pattern: string): RegExp | null {
  if (!pattern || pattern.length > MAX_PATTERN_LENGTH) {
    return null;
  }
  try {
    return new RegExp(pattern, "i");
  } catch {
    return null;
  }
}

function loadDeclarativePolicy(repoRoot?: string): DeclarativeRiskPolicy | null {
  if (!repoRoot) {
    return null;
  }
  const policyPath = path.join(repoRoot, ".rsc-risk.json");
  if (!fs.existsSync(policyPath)) {
    return null;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(policyPath, "utf8")) as DeclarativeRiskPolicy;
    if (!Array.isArray(raw.rules)) {
      return null;
    }
    return {
      version: raw.version ?? 1,
      trunks: raw.trunks,
      rules: raw.rules.slice(0, MAX_DECLARATIVE_RULES),
    };
  } catch {
    return null;
  }
}

export function evaluateRisk(req: RiskRequest, repoRoot?: string): RiskAssessment {
  const reasons: string[] = [];
  const changedPaths = req.changedPaths ?? [];
  const taskLower = (req.task ?? "").toLowerCase();
  const diffLines = req.diffLines ?? 0;

  if (req.lane === "Answer" && changedPaths.length === 0) {
    return {
      tier: 0,
      reasons: ["Carril Answer de solo lectura sin cambios en disco."],
      reviewersRequired: [],
      requiresFindingVerifier: false,
    };
  }

  for (const p of changedPaths) {
    const pLower = p.toLowerCase();
    for (const marker of TIER2_PATH_MARKERS) {
      if (pLower.includes(marker)) {
        reasons.push(`Ruta crítica modificada ('${p}' coincide con '${marker}').`);
      }
    }
  }

  for (const kw of TIER2_TASK_KEYWORDS) {
    if (taskLower.includes(kw)) {
      reasons.push(`Tarea de alto impacto ('${kw}').`);
    }
  }

  if (req.lane === "ASDD") {
    reasons.push("Carril ASDD activado: requiere revisión adversarial.");
  }

  if (diffLines > 200) {
    reasons.push(`Cambio extenso (${diffLines} líneas > 200).`);
  }

  // Reglas declarativas de .rsc-risk.json (nunca rebajan los pisos integrados de seguridad)
  let declarativeTier: RiskTier | null = null;
  const policy = loadDeclarativePolicy(repoRoot);
  if (policy && changedPaths.length > 0) {
    for (const rule of policy.rules) {
      const pathRe = rule.path ? safeCompileRegex(rule.path) : null;
      if (rule.path && !pathRe) {
        continue;
      }
      for (const p of changedPaths) {
        if (pathRe && !pathRe.test(p)) {
          continue;
        }
        if (rule.contains && repoRoot) {
          const full = path.resolve(repoRoot, p);
          if (!fs.existsSync(full)) {
            continue;
          }
          const contentRe = safeCompileRegex(rule.contains);
          if (!contentRe || !contentRe.test(fs.readFileSync(full, "utf8"))) {
            continue;
          }
        }
        if (declarativeTier === null || rule.tier > declarativeTier) {
          declarativeTier = rule.tier;
        }
        if (rule.tier === 2) {
          reasons.push(
            `Regla .rsc-risk.json [${rule.class}]: ${rule.because ?? p}`
          );
        } else if (rule.tier === 0 && reasons.length === 0) {
          reasons.push(
            `Regla .rsc-risk.json [${rule.class}]: ${rule.because ?? p}`
          );
        }
      }
    }
  }

  if (reasons.length > 0 && (declarativeTier === null || declarativeTier >= 2 || reasons.some((r) => !r.startsWith("Regla .rsc-risk.json [")))) {
    // Si hay razones integradas o regla declarativa Tier 2 -> Tier 2
    if (declarativeTier === 2 || reasons.some((r) => !r.startsWith("Regla .rsc-risk.json ["))) {
      return {
        tier: 2,
        reasons,
        reviewersRequired: ["correctness", "security", "tests"],
        requiresFindingVerifier: true,
      };
    }
  }

  if (declarativeTier === 0) {
    return {
      tier: 0,
      reasons: reasons.length > 0 ? reasons : ["Exención declarativa en .rsc-risk.json."],
      reviewersRequired: [],
      requiresFindingVerifier: false,
    };
  }

  if (changedPaths.length > 0 && changedPaths.every(isDocOnlyPath)) {
    return {
      tier: 0,
      reasons: ["Solo cambios en documentación o configuración declarativa."],
      reviewersRequired: [],
      requiresFindingVerifier: false,
    };
  }

  return {
    tier: 1,
    reasons: ["Cambio ordinario de código en el repositorio."],
    reviewersRequired: ["fresh-context-reviewer"],
    requiresFindingVerifier: false,
  };
}
