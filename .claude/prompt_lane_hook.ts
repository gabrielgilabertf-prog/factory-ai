import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const projectRoot =
  process.env.CLAUDE_PROJECT_DIR || path.resolve(import.meta.dirname, "..");

const rawInput = fs.readFileSync(0, "utf8").trim();
if (!rawInput) {
  process.exit(0);
}

let event: Record<string, unknown>;
try {
  event = JSON.parse(rawInput);
} catch {
  process.exit(0);
}

const prompt = String(event.prompt ?? "").trim();
if (!prompt) {
  process.exit(0);
}

const cliPath = path.join(projectRoot, "control", "cli.ts");
if (!fs.existsSync(cliPath)) {
  process.exit(0);
}

try {
  const out = execFileSync("node", ["--experimental-strip-types", cliPath, "route", prompt], {
    cwd: projectRoot,
    encoding: "utf8",
  });
  const decision = JSON.parse(out) as {
    lane: string;
    allowWrites: boolean;
    requiresApproval: boolean;
    reason: string;
  };

  // Persistimos el carril detectado en la raíz del proyecto para que rsc_hook.ts lo respete en PreToolUse
  const rscDir = path.join(projectRoot, ".rsc");
  fs.mkdirSync(rscDir, { recursive: true });
  fs.writeFileSync(path.join(rscDir, "current_lane"), decision.lane, "utf8");

  const hints = [
    `[meta-harness lane=${decision.lane}] ${decision.reason}`,
  ];
  if (decision.lane === "Answer") {
    hints.push("Carril de solo lectura activo: no modifiques ni crees archivos.");
  } else if (decision.requiresApproval) {
    hints.push("Carril ASDD: redacta la especificación en 02-DOCS/inbox/ y espera aprobación humana antes de implementar.");
  }
  console.log(hints.join(" "));
} catch {
  // Fail-open para no interrumpir la sesión si el CLI falla
}

process.exit(0);
