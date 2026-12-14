"""mcp_headers.py debe entregar la cabecera usando solo el .env de su directorio."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[2] / "01-TOOLS" / "rsc-brain" / "mcp_headers.py"


def run_helper(env_text: str | None) -> subprocess.CompletedProcess[str]:
    """Ejecuta una copia del script junto a un .env ficticio."""
    with tempfile.TemporaryDirectory() as tmp:
        copy = Path(tmp) / SCRIPT.name
        shutil.copy(SCRIPT, copy)
        if env_text is not None:
            (Path(tmp) / ".env").write_text(env_text, encoding="utf-8")
        return subprocess.run(
            [sys.executable, "-B", str(copy)],
            capture_output=True,
            text=True,
            env={**os.environ, "RSC_BRAIN_API_KEY": "clave-del-entorno"},
        )


class McpHeadersTest(unittest.TestCase):
    def test_usa_la_clave_del_archivo_e_ignora_el_entorno(self) -> None:
        result = run_helper('# c\nRSC_BRAIN_ID=x\nRSC_BRAIN_API_KEY="clave-ficticia"\n')
        self.assertEqual(result.returncode, 0)
        self.assertEqual(json.loads(result.stdout), {"Authorization": "Bearer clave-ficticia"})
        self.assertEqual(result.stderr, "")

    def test_falla_sin_recurrir_a_otra_clave(self) -> None:
        for env_text in (None, "", "RSC_BRAIN_API_KEY=\n", "RSC_BRAIN_API_KEY=replace_with_your_token\n"):
            with self.subTest(env_text=env_text):
                result = run_helper(env_text)
                self.assertEqual(result.returncode, 1)
                self.assertEqual(result.stdout, "")
                self.assertIn("RSC_BRAIN_API_KEY", result.stderr)
                self.assertNotIn("clave-del-entorno", result.stderr)


if __name__ == "__main__":
    unittest.main()
