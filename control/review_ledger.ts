import fs from "node:fs";
import path from "node:path";
import type {
  ConsolidatedFinding,
  ConsolidationSummary,
  FindingSeverity,
  ReviewFinding,
  ReviewLedgerState,
  VerificationStatus,
} from "./types.ts";

export const MAX_REVIEW_ROUNDS = 3;

const SEVERITY_RANK: Record<FindingSeverity, number> = {
  low: 1,
  medium: 2,
  high: 3,
};

function maxSeverity(a: FindingSeverity, b: FindingSeverity): FindingSeverity {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

export function buildFingerprint(f: ReviewFinding): string {
  const normFile = f.file_path.trim().toLowerCase();
  const normSymbol = (f.symbol ?? "").trim().toLowerCase();
  const normCheck = (f.check_type ?? "custom").trim().toLowerCase();
  if (normCheck === "file_missing") {
    return `${normFile}::file_missing`;
  }
  if (normSymbol) {
    return `${normFile}::${normCheck}::${normSymbol}`;
  }
  const tokens = f.claim
    .toLowerCase()
    .replace(/[^a-z0-9áéíóúñü\s]/gi, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 6)
    .sort()
    .join("_");
  return `${normFile}::${normCheck}::${tokens}`;
}

export function verifyFindingDeterministically(
  finding: ReviewFinding,
  repoRoot: string
): { status: "confirmed" | "refuted"; evidence: string } {
  const targetPath = path.resolve(repoRoot, finding.file_path);
  const relSafe = !path.relative(repoRoot, targetPath).startsWith("..");

  if (!relSafe) {
    return {
      status: "refuted",
      evidence: `Ruta fuera del repositorio: ${finding.file_path}`,
    };
  }

  if (finding.check_type === "file_missing") {
    if (fs.existsSync(targetPath)) {
      return {
        status: "refuted",
        evidence: `El archivo '${finding.file_path}' existe en disco.`,
      };
    }
    return {
      status: "confirmed",
      evidence: `Confirmado: el archivo '${finding.file_path}' no existe en el repositorio.`,
    };
  }

  if (finding.check_type === "symbol_missing") {
    if (!fs.existsSync(targetPath)) {
      return {
        status: "confirmed",
        evidence: `Confirmado: no existe '${finding.file_path}' para definir '${finding.symbol ?? ""}'.`,
      };
    }
    const content = fs.readFileSync(targetPath, "utf8");
    const sym = (finding.symbol ?? "").trim();
    if (!sym) {
      return {
        status: "refuted",
        evidence: "No se especificó símbolo a verificar.",
      };
    }
    if (content.includes(sym)) {
      return {
        status: "refuted",
        evidence: `El símbolo '${sym}' sí está presente en '${finding.file_path}'.`,
      };
    }
    return {
      status: "confirmed",
      evidence: `Confirmado: el símbolo '${sym}' no aparece en '${finding.file_path}'.`,
    };
  }

  if (!fs.existsSync(targetPath)) {
    return {
      status: "refuted",
      evidence: `No se puede reproducir sobre archivo inexistente '${finding.file_path}'.`,
    };
  }

  return {
    status: "refuted",
    evidence: "Sin reproducción determinista; el verificador escéptico parte de falso.",
  };
}

export class ReviewLedger {
  private readonly storePath: string;
  private state: ReviewLedgerState;

  constructor(storeDir: string, taskId = "current") {
    fs.mkdirSync(storeDir, { recursive: true });
    const safeId = taskId.replace(/[^a-zA-Z0-9_-]/g, "_");
    this.storePath = path.join(storeDir, `${safeId}.json`);
    this.state = this.load(safeId);
  }

  private load(taskId: string): ReviewLedgerState {
    if (!fs.existsSync(this.storePath)) {
      return {
        taskId,
        round: 0,
        maxRounds: MAX_REVIEW_ROUNDS,
        roundCapReached: false,
        findings: [],
      };
    }
    return JSON.parse(fs.readFileSync(this.storePath, "utf8")) as ReviewLedgerState;
  }

  private save(): void {
    fs.writeFileSync(this.storePath, JSON.stringify(this.state, null, 2), "utf8");
  }

  getState(): ReviewLedgerState {
    return this.state;
  }

  consolidate(
    incoming: ReviewFinding[],
    repoRoot?: string
  ): ConsolidationSummary {
    const nextRound = this.state.round + 1;
    if (nextRound > this.state.maxRounds) {
      this.state.roundCapReached = true;
      this.save();
      const confirmed = this.state.findings.filter((f) => f.status === "confirmed").length;
      const refuted = this.state.findings.filter((f) => f.status === "refuted").length;
      const pending = this.state.findings.filter((f) => f.status === "pending").length;
      return {
        taskId: this.state.taskId,
        round: this.state.round,
        maxRounds: this.state.maxRounds,
        roundCapReached: true,
        reportedCount: incoming.length,
        uniqueCount: this.state.findings.length,
        confirmedCount: confirmed,
        refutedCount: refuted,
        pendingCount: pending,
        skippedPreviouslyHandled: incoming.length,
        summaryText: `Límite de ${this.state.maxRounds} rondas alcanzado; escala a revisión humana.`,
        findings: this.state.findings,
      };
    }

    this.state.round = nextRound;
    let skippedPreviouslyHandled = 0;
    const byFp = new Map<string, ConsolidatedFinding>();
    for (const existing of this.state.findings) {
      byFp.set(existing.fingerprint, existing);
    }

    const roundUniqueFingerprints = new Set<string>();

    for (const f of incoming) {
      const fp = buildFingerprint(f);
      const existing = byFp.get(fp);

      if (existing) {
        if (existing.status === "resolved" || existing.status === "refuted") {
          skippedPreviouslyHandled += 1;
          continue;
        }
        if (!existing.reportedBy.includes(f.reviewer)) {
          existing.reportedBy.push(f.reviewer);
        }
        existing.severity = maxSeverity(existing.severity, f.severity);
        existing.lastRound = nextRound;
        roundUniqueFingerprints.add(fp);
        continue;
      }

      let status: VerificationStatus = "pending";
      let evidence: string | undefined;
      if (repoRoot) {
        const verified = verifyFindingDeterministically(f, repoRoot);
        status = verified.status;
        evidence = verified.evidence;
      }

      const consolidated: ConsolidatedFinding = {
        fingerprint: fp,
        id: f.id,
        reportedBy: [f.reviewer],
        severity: f.severity,
        file_path: f.file_path,
        claim: f.claim,
        check_type: f.check_type,
        symbol: f.symbol,
        status,
        evidence,
        firstRound: nextRound,
        lastRound: nextRound,
      };
      byFp.set(fp, consolidated);
      this.state.findings.push(consolidated);
      roundUniqueFingerprints.add(fp);
    }

    this.save();

    const active = this.state.findings.filter((f) => f.status !== "resolved");
    const confirmedCount = active.filter((f) => f.status === "confirmed").length;
    const refutedCount = active.filter((f) => f.status === "refuted").length;
    const pendingCount = active.filter((f) => f.status === "pending").length;
    const uniqueCount = roundUniqueFingerprints.size;

    return {
      taskId: this.state.taskId,
      round: this.state.round,
      maxRounds: this.state.maxRounds,
      roundCapReached: false,
      reportedCount: incoming.length,
      uniqueCount,
      confirmedCount,
      refutedCount,
      pendingCount,
      skippedPreviouslyHandled,
      summaryText: `${incoming.length} reportados -> ${uniqueCount} únicos -> ${confirmedCount} confirmados`,
      findings: this.state.findings,
    };
  }

  markResolved(findingId: string): boolean {
    const found = this.state.findings.find(
      (f) => f.id === findingId || f.fingerprint === findingId
    );
    if (!found) {
      return false;
    }
    found.status = "resolved";
    this.save();
    return true;
  }
}
