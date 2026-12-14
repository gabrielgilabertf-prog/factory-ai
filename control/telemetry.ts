import fs from "node:fs";
import path from "node:path";
import type { TelemetryEvent } from "./types.ts";

export interface TelemetrySummary {
  totalEvents: number;
  totalTokensIn: number;
  totalTokensOut: number;
  totalDurationMs: number;
  outcomes: Record<"ok" | "fail" | "escalated", number>;
}

export class TelemetryLogger {
  private readonly logPath: string;

  constructor(logPath: string) {
    this.logPath = logPath;
  }

  emit(event: Omit<TelemetryEvent, "timestamp">): TelemetryEvent {
    const fullEvent: TelemetryEvent = {
      ...event,
      timestamp: new Date().toISOString(),
    };
    fs.mkdirSync(path.dirname(this.logPath), { recursive: true });
    fs.appendFileSync(this.logPath, `${JSON.stringify(fullEvent)}\n`, "utf8");
    return fullEvent;
  }

  summarize(): TelemetrySummary {
    const summary: TelemetrySummary = {
      totalEvents: 0,
      totalTokensIn: 0,
      totalTokensOut: 0,
      totalDurationMs: 0,
      outcomes: { ok: 0, fail: 0, escalated: 0 },
    };

    if (!fs.existsSync(this.logPath)) {
      return summary;
    }

    const lines = fs
      .readFileSync(this.logPath, "utf8")
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0);

    for (const line of lines) {
      const ev = JSON.parse(line) as TelemetryEvent;
      summary.totalEvents += 1;
      summary.totalTokensIn += ev.tokensIn;
      summary.totalTokensOut += ev.tokensOut;
      summary.totalDurationMs += ev.durationMs;
      summary.outcomes[ev.outcome] += 1;
    }

    return summary;
  }
}
