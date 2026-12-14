"""headersHelper de Claude Code: cabecera MCP de rsc-brain a partir del .env local.

Lo ejecuta Claude Code al conectar (ver .mcp.json). Su salida contiene la clave:
no lo lances desde una conversación con un agente.
"""

from __future__ import annotations

import json
from pathlib import Path
import sys

KEY = "RSC_BRAIN_API_KEY"
PLACEHOLDER = "replace_with_your_token"


def read_key(env_path: Path) -> str:
    """Devuelve la clave del archivo, o cadena vacía. No consulta el entorno."""
    try:
        lines = env_path.read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeDecodeError):
        return ""
    for line in lines:
        name, separator, value = line.strip().partition("=")
        if separator and name.strip() == KEY:
            value = value.strip().strip('"').strip("'")
            return "" if value == PLACEHOLDER else value
    return ""


def main() -> int:
    api_key = read_key(Path(__file__).resolve().parent / ".env")
    if not api_key:
        print(f"[FAIL] Falta {KEY} en 01-TOOLS/rsc-brain/.env", file=sys.stderr)
        return 1
    print(json.dumps({"Authorization": f"Bearer {api_key}"}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
