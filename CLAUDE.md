# CLAUDE.md — Punto de Entrada de Claude Code (Nivel 4: AI Factory)

Lee y sigue estrictamente las instrucciones de [AGENTS.md](./AGENTS.md) como fuente de verdad operativa del repositorio.

## Memoria Única Obligatoria
- **Usa el brain `rsc-brain` como única memoria persistente del proyecto** (`mem_context`, `mem_session_start`, `mem_search`, `mem_save`, `brain_propose`), sino estuviera configurado advierte que al ser la primera vez habría que configurarlo.
- **Accede a `rsc-brain` siempre con la configuración de `01-TOOLS/rsc-brain/.env`**, nunca con la registrada de forma global en Claude Code del equipo. El agente no abre ni imprime ese archivo (lectura denegada por el arnés).
- **Si `gfactory-ai` no está disponible**, avisa al usuario y no leas ni escribas en otro brain como sustituto.
- **Ignora Engram** o cualquier otro sistema de memoria global externo si estuviera presente en el entorno.

## Flujo Nativo en Sesión Interactiva (Niveles 1–4)
1. **Al iniciar sesión**: consulta `02-DOCS/wiki/index.md` y la memoria compartida en `rsc-brain`.
2. **En cada turno**: declara el carril de trabajo en la primera línea:
   - **Answer**: solo lectura (prohibido editar o crear archivos).
   - **FTD** (*Fast-Track Development*): cambios acotados con spec breve en `02-DOCS/inbox/`, implementación en `src/` y verificación observada.
   - **ASDD** (*Agent Spec-Driven Development*): cambios de alto impacto (`auth`, `billing`, `ci`, `migrations`, `schema`). Redacta la spec y detente hasta obtener aprobación humana.
3. **Aislamiento de producto**: todo código de la aplicación debe vivir en `src/` y sus tests en `tests/app/`. No modifiques `control/`, `runtime/` ni `.claude/` salvo que se pida explícitamente mejorar el arnés.
4. **Orquestación Nivel 4 (`ai-factory-operator`)**: para épicas multi-tarea, usa `factory-plan` para particionar por dominio, ejecuta cada Worker en su `.worktrees/<task-id>/`, pasa por revisión adversarial + `finding-verifier` (máx. 3 rondas), registra fallos repetidos en `steering-record` y envía el dossier a `admission-submit`.
5. **Verificación obligatoria**: antes de dar una tarea por terminada, ejecuta los tests de la app y `python3 -m runtime.sensors`, reportando el comando exacto y su salida.
6. **Cierre y memoria**: registra decisiones de arquitectura relevantes en `rsc-brain` sin incluir nunca secretos ni claves.
