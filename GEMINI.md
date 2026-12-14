# GEMINI.md — Punto de Entrada para Gemini CLI

Lee y sigue estrictamente las instrucciones de [AGENTS.md](./AGENTS.md) como fuente de verdad operativa del repositorio.

## Flujo en Gemini CLI (AI Factory Nivel 4 Multiplataforma)
Este repositorio separa el **Project Harness** (reglas, carriles, sensores, tests) del cliente que lo ejecuta (`claude`, `gemini`, `opencode`, `codex`):

1. **Al iniciar sesión**: consulta `02-DOCS/wiki/index.md` y la memoria compartida en `rsc-brain` (`mem_context`, `mem_session_start`, `mem_search`).
2. **En cada turno**: declara el carril de trabajo en la primera línea:
   - **Answer**: solo lectura (no modifiques ni crees archivos).
   - **FTD** (*Fast-Track Development*): cambios acotados en `src/` y `tests/app/` con verificación observada.
   - **ASDD** (*Agent Spec-Driven Development*): cambios de alto impacto (`auth`, `billing`, `ci`, `migrations`, `schema`). Redacta la spec y detente hasta obtener aprobación humana.
3. **Skills compartidas**: antes de tareas complejas, consulta las *skills* sincronizadas en `.gemini/rsc/` (o `.agents/skills/`).
4. **Seguridad y Git**: los *hooks* nativos de `.claude/` solo corren en Claude Code; en Gemini CLI activa el respaldo de Git ejecutando `git config core.hooksPath .githooks` y valida siempre con:
   - `python3 -m runtime.sensors`
   - `npm test`
5. **Cierre y memoria**: registra decisiones relevantes en `rsc-brain` (`mem_save` / `brain_propose`) sin incluir nunca secretos ni claves.
