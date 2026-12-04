"""Smoke test do Publisher: http.server em porta efêmera, GET de cada página e de cada script local, grep de erros."""
import sys
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except AttributeError:
        pass
import functools
import json
import re
import threading
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

DOCS = Path("_reversa_docs").resolve()
PADROES = ["is not defined", "Failed to fetch", "Erro ao carregar", "Access to fetch", "NetworkError", "fetch(\"assets", "fetch('assets"]


class Quieto(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quieto, directory=str(DOCS)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}/"
    estado = json.loads((DOCS / ".state.json").read_text(encoding="utf-8"))
    erros, scripts_ok = [], set()
    for pag in estado["pagesGenerated"]:
        try:
            r = urllib.request.urlopen(base + pag, timeout=10)
            h = r.read().decode("utf-8")
        except Exception as e:
            erros.append({"page": pag, "kind": "http", "detail": str(e)})
            continue
        for src in re.findall(r'<script[^>]+src="([^"]+)"', h):
            if src.startswith(("http://", "https://", "//")):
                erros.append({"page": pag, "kind": "cdn", "detail": src})
                continue
            url = urllib.parse.urljoin(base + pag, src)
            if url in scripts_ok:
                continue
            try:
                urllib.request.urlopen(url, timeout=10).read(1)
                scripts_ok.add(url)
            except Exception as e:
                erros.append({"page": pag, "kind": "asset", "detail": f"{src}: {e}"})
        for p in PADROES:
            if p in h:
                erros.append({"page": pag, "kind": "pattern", "detail": p})
        for marcador in re.findall(r"<!-- [A-Z_]+ -->", h):
            erros.append({"page": pag, "kind": "marcador", "detail": marcador})
    srv.shutdown()
    estado["smokeTestFailed"] = bool(erros)
    estado["smokeTestErrors"] = erros
    (DOCS / ".state.json").write_text(json.dumps(estado, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"paginas {len(estado['pagesGenerated'])} | scripts locais distintos {len(scripts_ok)} | erros {len(erros)}")
    for e in erros:
        print("ERRO", e)


if __name__ == "__main__":
    import urllib.parse  # noqa: E402
    main()
