# claude-rsc-harness (Nivel 4 — AI Factory)

Repository Harness completo en Python y TypeScript para Claude Code con memoria en `rsc-brain`, revisión adversarial (Nivel 3) y capacidades de **AI Factory** (Nivel 4).

## Capacidades por Nivel

- **Niveles 1 y 2:** Enrutado por carriles (`Answer`, `FTD`, `ASDD`), *hooks* blindados con `$CLAUDE_PROJECT_DIR`, sensores deterministas (`runtime/sensors.py`), puerta de aprobación y memoria en `rsc-brain`.
- **Nivel 3 (*Steering y Outer Loop*):** Subagentes independientes en `.claude/agents/` (`fresh-context-reviewer`, `reviewer-correctness`, `reviewer-security`, `reviewer-tests`, `finding-verifier`), `ReviewLedger` (deduplicación y tope de 3 rondas) y política declarativa `.rsc-risk.json`.
- **Nivel 4 (*AI Factory*):**
  - `control/factory_orchestrator.ts` + `.claude/agents/factory-orchestrator.md`: planificación por dominios acotados (paralelo en dominios disjuntos, serie en dominio/estado compartido), aislamiento en `.worktrees/<task-id>/`, control de *runaway loops* y cierre ligado a `commitSha`.
  - `control/steering_loop.ts`: bucle de mejora continua que promueve fallos repetidos (≥2) a contramedidas mecánicas (`hook`, `rule`, `test`, `skill`).
  - `control/telemetry.ts`: registro JSONL de eventos y resumen de tokens, latencia y resultados.
  - `control/admission_queue.ts`: cola de admisión humana con límite de WIP y dossier compacto.
  - `.github/workflows/ai-factory-safe-outputs.yml`: puerta de CI con sensores, tests y evaluación automatizada.

## Verificación Rápida

```bash
python3 -m runtime.sensors
npm test
python3 -m unittest discover -s tests/agent-harness -p "test_*.py"
node --experimental-strip-types control/cli.ts eval .agents/evaluations/level4_eval.json
```
