export type Lane = "Answer" | "FTD" | "ASDD";

export type AgentRuntime = "claude" | "opencode" | "gemini" | "codex";
export type ModelFamily = "anthropic" | "openai" | "google" | "other";

export interface RouteDecision {
  lane: Lane;
  allowWrites: boolean;
  requiresApproval: boolean;
  reason: string;
}

export interface HookRequest {
  lane: Lane;
  tool: string;
  input: Record<string, unknown>;
  currentBranch?: string;
}

export interface HookDecision {
  allowed: boolean;
  reason: string;
}

export interface ApprovalItem {
  id: string;
  area: string;
  description: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  decidedAt?: string;
}

export type RiskTier = 0 | 1 | 2;

export interface RiskRequest {
  task: string;
  lane: Lane;
  changedPaths?: string[];
  diffLines?: number;
  repoRoot?: string;
}

export interface RiskRule {
  class: string;
  tier: RiskTier;
  path?: string;
  contains?: string;
  because: string;
}

export interface RiskPolicyFile {
  version: number;
  trunks?: string[];
  rules: RiskRule[];
}

export interface RiskAssessment {
  tier: RiskTier;
  reasons: string[];
  reviewersRequired: string[];
  requiresFindingVerifier: boolean;
}

export type FindingSeverity = "low" | "medium" | "high" | "critical";
export type FindingStatus = "open" | "confirmed" | "refuted" | "resolved";

export interface ReviewFinding {
  id: string;
  reviewer: string;
  severity: FindingSeverity;
  file_path: string;
  claim: string;
  symbol?: string;
  check_type?: "file_missing" | "symbol_missing" | "pattern_present" | "custom";
  pattern?: string;
  status?: FindingStatus;
  evidence?: string;
}

export interface ReviewLedgerState {
  taskId: string;
  round: number;
  maxRounds: number;
  findings: Record<string, ReviewFinding>;
  closed: boolean;
}

// --- Nivel 4: AI Factory (Multiplataforma) ---

export type FactoryTaskStatus =
  | "queued"
  | "running"
  | "validating"
  | "awaiting_human"
  | "completed"
  | "escalated";

export interface FactoryTaskSpec {
  id: string;
  title: string;
  domain: string;
  sharedStateKey?: string;
  dependsOn?: string[];
  acceptanceCriteria: string[];
  maxAttempts?: number;
  tokenBudget?: number;
  workerRuntime?: AgentRuntime;
  workerModelFamily?: ModelFamily;
  validatorRuntime?: AgentRuntime;
  validatorModelFamily?: ModelFamily;
}

export interface FactoryScheduledTask extends FactoryTaskSpec {
  executionMode: "parallel" | "serial";
  effectiveDependencies: string[];
  worktreePath: string;
  branchName: string;
  status: FactoryTaskStatus;
  attempts: number;
  tokensUsed: number;
  commitSha?: string;
  workerRuntime: AgentRuntime;
  workerModelFamily: ModelFamily;
  validatorRuntime: AgentRuntime;
  validatorModelFamily: ModelFamily;
  crossModelValidated: boolean;
}

export interface FactoryPlan {
  epicId: string;
  createdAt: string;
  tasks: FactoryScheduledTask[];
}

export interface SteeringFailureRecord {
  pattern: string;
  domain: string;
  occurrences: number;
  examples: string[];
  countermeasureSuggested: boolean;
  countermeasureType?: "hook" | "rule" | "test" | "skill";
  countermeasureTarget?: string;
  lastSeenAt: string;
}

export interface TelemetryEvent {
  traceId: string;
  spanId: string;
  timestamp: string;
  taskId: string;
  role: "orchestrator" | "worker" | "validator" | "operator";
  action: string;
  tokensIn: number;
  tokensOut: number;
  durationMs: number;
  outcome: "ok" | "fail" | "escalated";
}

export interface AdmissionDossier {
  id: string;
  taskId: string;
  commitSha: string;
  riskTier: RiskTier;
  requirementsPassed: string[];
  unknowns: string[];
  disagreements: string[];
  status: "queued" | "approved" | "returned";
  createdAt: string;
  decidedAt?: string;
}
