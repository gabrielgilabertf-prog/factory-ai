# Spec (ASDD): `rsc-brain` por MCP con la clave de `01-TOOLS/rsc-brain/.env`

Estado: **aprobada** por el usuario en la conversación ("si") antes de implementar, el 2026-12-14. Implementada; pendiente de comprobar la conexión tras reiniciar.

## Petición
"olvida el acceso a rsc-brain que esta en el claude en el portatil en general, debemos siempre acceder al rsc-brain a traves del .env que se encuentra en el directorio 01-tools/rsc-brain"

## Diseño
- S1: `.mcp.json` en la raíz define el servidor `rsc-brain` (`type: http`, `url: http://localhost:8090/mcp`). Por ser de proyecto, tiene prioridad sobre el global del mismo nombre. No contiene la clave.
- S2: `01-TOOLS/rsc-brain/mcp_headers.py`, usado como `headersHelper`, lee `RSC_BRAIN_API_KEY` solo del `.env` de su directorio (ignora las variables de entorno) y entrega la cabecera `Authorization` a Claude Code.
- S3: si falta el archivo o la clave, termina con error, sin imprimir ningún valor y sin recurrir a otra clave.
- S4: tests en `tests/agent-harness/` con un `.env` ficticio en un directorio temporal. El agente nunca ejecuta el script contra el `.env` real.

## Límites
- La URL queda fija en `.mcp.json`; `RSC_BRAIN_URL` del `.env` no se usa para MCP.
- No se toca la configuración global del equipo.

## Verificación
Tests nuevos, `npm test`, `python3 -m runtime.sensors` y, tras reiniciar, `mem_context` sobre `gfactory-ai`.

Riesgo: item 2 (credenciales).
