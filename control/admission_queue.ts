import fs from "node:fs";
import path from "node:path";
import type { AdmissionDossier, RiskTier } from "./types.ts";

export class AdmissionQueue {
  private readonly storePath: string;
  private readonly maxPending: number;

  constructor(storePath: string, maxPending = 5) {
    this.storePath = storePath;
    this.maxPending = maxPending;
  }

  submit(input: {
    taskId: string;
    commitSha: string;
    riskTier: RiskTier;
    requirementsPassed: string[];
    unknowns?: string[];
    disagreements?: string[];
  }): { accepted: boolean; reason: string; dossier?: AdmissionDossier } {
    if (!input.commitSha || input.commitSha.trim().length < 7) {
      return {
        accepted: false,
        reason: "Dossier rechazado: se requiere commitSha válido para trazabilidad.",
      };
    }

    if (input.requirementsPassed.length === 0) {
      return {
        accepted: false,
        reason: "Dossier rechazado: falta evidencia de requisitos superados.",
      };
    }

    const items = this.loadAll();
    const pendingCount = items.filter((d) => d.status === "queued").length;
    if (pendingCount >= this.maxPending) {
      return {
        accepted: false,
        reason: `Cola de admisión humana saturada (${pendingCount}/${this.maxPending}). Resuelve revisiones pendientes antes de admitir más cambios.`,
      };
    }

    const dossier: AdmissionDossier = {
      id: `adm_${Date.now().toString(36)}_${items.length + 1}`,
      taskId: input.taskId,
      commitSha: input.commitSha,
      riskTier: input.riskTier,
      requirementsPassed: input.requirementsPassed,
      unknowns: input.unknowns ?? [],
      disagreements: input.disagreements ?? [],
      status: "queued",
      createdAt: new Date().toISOString(),
    };

    items.push(dossier);
    this.saveAll(items);
    return { accepted: true, reason: "Dossier admitido en cola humana.", dossier };
  }

  decide(id: string, decision: "approved" | "returned"): boolean {
    const items = this.loadAll();
    const target = items.find((d) => d.id === id);
    if (!target) {
      return false;
    }
    target.status = decision;
    target.decidedAt = new Date().toISOString();
    this.saveAll(items);
    return true;
  }

  listPending(): AdmissionDossier[] {
    return this.loadAll().filter((d) => d.status === "queued");
  }

  private loadAll(): AdmissionDossier[] {
    if (!fs.existsSync(this.storePath)) {
      return [];
    }
    try {
      return JSON.parse(fs.readFileSync(this.storePath, "utf8")) as AdmissionDossier[];
    } catch {
      return [];
    }
  }

  private saveAll(items: AdmissionDossier[]): void {
    fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
    fs.writeFileSync(this.storePath, JSON.stringify(items, null, 2), "utf8");
  }
}
