---
name: ai-factory-operator
description: Flujo operativo de Nivel 4 (AI Factory): Orchestrator-Worker-Validator, worktrees aislados, Steering Loop, telemetría y cola de admisión humana.
---

# Skill: AI Factory Operator (Nivel 4)

1. **Planificación (`factory-plan`):** Descompón la épica en tareas atómicas con `domain`, `acceptanceCriteria` y `sharedStateKey` (si comparten base de datos o esquema).
2. **Ejecución aislada (`worktrees`):** Cada Worker trabaja en `.worktrees/<task-id>/` bajo rama `factory/<task-id>`. Solo dominios disjuntos corren en paralelo (*parallelize last*).
3. **Validación independiente:** Todo cambio pasa por sensores (`python3 -m runtime.sensors`), tests, `rsc risk` y los subagentes de `.claude/agents/` sobre el `commitSha` generado.
4. **Meta Loop / Steering (`steering-record`):** Cualquier fallo o rechazo que ocurra **2 o más veces** dispara una contramedida mecánica (`hook`, `rule`, `test` o `skill`).
5. **Cola de admisión humana (`admission-submit`):** Limita el WIP pendiente en revisión humana (máx. 5) y exige dossier compacto (`commitSha`, `requirementsPassed`, `unknowns`, `disagreements`).
