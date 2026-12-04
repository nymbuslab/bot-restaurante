"""Funções comuns do gerador do mini-site (Time Reversa Docs).

Roda a partir da raiz do projeto. Só escreve dentro de _reversa_docs/.
"""
import sys
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except AttributeError:
        pass

import hashlib
import html
import json
import re
from datetime import datetime, timezone
from pathlib import Path

RAIZ = Path(".").resolve()
DOCS = RAIZ / "_reversa_docs"
SDD = RAIZ / "_reversa_sdd"
DADOS = DOCS / "assets" / "data"


def agora_iso():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def config():
    return json.loads((DOCS / ".config.json").read_text(encoding="utf-8"))


# ----------------------------------------------------------------- áreas
# Cada arquivo de código pertence a uma área de negócio (nome para leigo)
# e a uma unit das specs. Ordem importa: primeira regra que casa vence.
AREAS = [
    # (padrão regex no caminho, área, unit)
    (r"agente-impressora/", "Impressão", "impressao"),
    (r"(impressao-fila|serial-escpos)", "Impressão", "impressao"),
    (r"(multi-bot|fluxo|wa-auth|sessoes|testar-bot)", "Bot do WhatsApp", "bot-whatsapp"),
    (r"(cardapio-web|public/cardapio\.js)", "Cardápio online", "cardapio-web-publico"),
    (r"(store|validacao|assets|grupos|variacoes|horario|pagamentos|texto|busca|converter-complementos|normalizar-pagamentos)\.js", "Cardápio e configurações", "cardapio"),
    (r"(pedidos|clientes|paginacao-pedidos)\.js", "Pedidos e clientes", "pedidos-e-clientes"),
    (r"(frete|cep|endereco-cep)\.js", "Frete e endereço", "frete-e-endereco"),
    (r"(caixa|caixa-calc|relatorio-caixa|comprovante-caixa)\.js", "Caixa", "caixa"),
    (r"pdv\.js", "PDV (balcão)", "pdv"),
    (r"(mesas|mesas-db|comanda)\.js", "Mesas e comandas", "mesas-e-comandas"),
    (r"(estoque|estoque-db|extrato-estoque|insumos)\.js", "Estoque", "estoque-e-insumos"),
    (r"(catalogo-alvos-db|fornecedores-db|financeiro-db|auditoria-operacional)\.js", "Fornecedores e financeiro", "fornecedores-e-financeiro"),
    (r"(stripe|planos|checkout)\.js", "Assinatura e planos", "assinatura-e-planos"),
    (r"(plataforma|incidentes|app-admin|footer)\.js", "Painel da Nymbus", "super-admin-e-plataforma"),
    (r"(auditoria|email|termos|privacidade|legal-embed)\.js", "Privacidade e e-mails", "lgpd-auditoria-e-email"),
    (r"dashboard-calc\.js", "Dashboard", "dashboard"),
    (r"(empresas|supabase|login|cadastro|redefinir-senha|landing)\.js", "Conta e acesso", "autenticacao-e-empresas"),
    (r"public/app\.js", "Painel do restaurante", "infraestrutura"),
    (r"(a11y|dinheiro)\.js", "Painel do restaurante", "infraestrutura"),
    (r".*", "Infraestrutura", "infraestrutura"),
]

CORES_AREA = {
    "Pedidos e clientes": "#d4af37", "Cardápio online": "#f0c75e", "Cardápio e configurações": "#e8a33d",
    "Bot do WhatsApp": "#5fb98b", "Frete e endereço": "#7fc6c0", "Caixa": "#e36f5b",
    "PDV (balcão)": "#f28c6b", "Mesas e comandas": "#c97bd6", "Estoque": "#8fa7e6",
    "Fornecedores e financeiro": "#6f8fd6", "Impressão": "#b7b7c9", "Assinatura e planos": "#e6c26b",
    "Painel da Nymbus": "#9b8be0", "Privacidade e e-mails": "#7dbbd8", "Dashboard": "#a5d66b",
    "Conta e acesso": "#d98fa3", "Painel do restaurante": "#c9b37e", "Infraestrutura": "#6d6d80",
}


def area_de(caminho):
    for padrao, area, unit in AREAS:
        if re.search(padrao, caminho):
            return area, unit
    return "Infraestrutura", "infraestrutura"


# ----------------------------------------------------------------- chassis
VIEWER = (DOCS / ".gen" / "viewer.html").read_text(encoding="utf-8")


def pagina(*, titulo, page_id, template, produtor, payload, fonte_md="", head_extras="",
           scripts="", sidebar="", raiz_rel=""):
    """Preenche o viewer.html. NAV_LINKS e MINI_SEAL_SVG ficam para o Publisher."""
    cfg = config()
    gerado = agora_iso()
    rotulo = datetime.now().strftime("%d/%m/%Y %H:%M")
    css_extra = f'<link rel="stylesheet" href="{raiz_rel}assets/css/site.css">\n    '
    h = VIEWER
    trocas = {
        "<!-- TITLE -->": html.escape(titulo),
        "<!-- PROJECT_NAME -->": "Nymbus Pedidos",
        "<!-- REVERSA_CATEGORY -->": "index" if page_id == "index" else "diagram",
        "<!-- REVERSA_TEMPLATE -->": template,
        "<!-- REVERSA_SOURCE_MD -->": fonte_md,
        "<!-- REVERSA_PRODUCER_AGENT -->": produtor,
        "<!-- GENERATED_AT -->": gerado,
        "<!-- GENERATED_AT_LABEL -->": rotulo,
        "<!-- VISUAL_STYLE -->": cfg["interview"]["visualStyle"],
        "<!-- PAGE_ID -->": page_id,
        "<!-- HEAD_EXTRAS -->": css_extra + head_extras,
        "<!-- PAYLOAD -->": payload,
        "<!-- SIDEBAR -->": sidebar,
        "<!-- SCRIPTS -->": scripts,
    }
    for k, v in trocas.items():
        h = h.replace(k, v)
    if raiz_rel:  # páginas em subpasta (features/)
        h = re.sub(r'(href|src)="(assets/|index\.html)', lambda m: f'{m.group(1)}="{raiz_rel}{m.group(2)}', h)
    if not sidebar:
        h = h.replace('<body data-style=', '<body class="sem-sidebar" data-style=', 1)
    if not fonte_md:
        h = re.sub(r'\s*<span class="reversa-doc-footer-sep".*?</a>', "", h, flags=re.S)
    return h


def salvar_pagina(rel, conteudo, produtor):
    destino = DOCS / rel
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(conteudo, encoding="utf-8")
    registrar_pagina(rel, produtor, conteudo)


# ----------------------------------------------------------------- estado
def estado():
    p = DOCS / ".state.json"
    if p.exists():
        return json.loads(p.read_text(encoding="utf-8"))
    return {"schemaVersion": 1, "startedAt": agora_iso(), "completedAgents": [], "pendingAgents": [
        "mapper", "analyst", "storyteller", "publisher"], "pages": {}, "pagesGenerated": [], "pagesOmitted": []}


def salvar_estado(s):
    s["lastCheckpoint"] = agora_iso()
    (DOCS / ".state.json").write_text(json.dumps(s, ensure_ascii=False, indent=2), encoding="utf-8")


def sha(texto):
    return "sha256:" + hashlib.sha256(texto.encode("utf-8")).hexdigest()


def registrar_pagina(rel, produtor, conteudo):
    s = estado()
    s["pages"][rel] = {"status": "created", "agent": produtor, "hash": sha(conteudo)}
    if rel not in s["pagesGenerated"]:
        s["pagesGenerated"].append(rel)
    salvar_estado(s)


def concluir_agente(nome, omitidas=()):
    s = estado()
    if nome not in s["completedAgents"]:
        s["completedAgents"].append(nome)
    s["pendingAgents"] = [a for a in s["pendingAgents"] if a != nome]
    for o in omitidas:
        if all(x["page"] != o["page"] for x in s["pagesOmitted"]):
            s["pagesOmitted"].append(o)
    salvar_estado(s)


def salvar_json(nome, obj):
    DADOS.mkdir(parents=True, exist_ok=True)
    (DADOS / nome).write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")


def ler_json(nome, padrao=None):
    p = DADOS / nome
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else padrao


# ----------------------------------------------------------------- markdown
def _inline(t):
    t = html.escape(t, quote=False)
    t = re.sub(r"`([^`]+)`", r"<code>\1</code>", t)
    t = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<![\w*])\*([^*\n]+)\*(?!\w)", r"<em>\1</em>", t)
    t = re.sub(r"~~([^~]+)~~", r"<s>\1</s>", t)

    def link(m):
        txt, href = m.group(1), m.group(2)
        if href.startswith("http"):
            return f'<a href="{href}" rel="noopener">{txt}</a>'
        return f"<span class=\"ref\">{txt}</span>"  # links internos das specs não existem no site
    t = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", link, t)
    t = t.replace("🟢", '<span class="conf c-verde" title="Confirmado no código">●</span>')
    t = t.replace("🟡", '<span class="conf c-amarelo" title="Inferido">●</span>')
    t = t.replace("🔴", '<span class="conf c-vermelho" title="Lacuna, precisa de validação">●</span>')
    return t


def _celulas(linha):
    partes = re.split(r"(?<!\\)\|", linha.strip().strip("|"))
    return [c.strip().replace("\\|", "|") for c in partes]


def markdown(md, nivel_base=2):
    """Conversor enxuto: títulos, parágrafos, listas, tabelas, citações, código, checkbox."""
    linhas = md.replace("\r\n", "\n").split("\n")
    out, i = [], 0
    while i < len(linhas):
        l = linhas[i]
        if l.startswith("```"):
            lang = l[3:].strip()
            bloco = []
            i += 1
            while i < len(linhas) and not linhas[i].startswith("```"):
                bloco.append(linhas[i])
                i += 1
            i += 1
            cls = "mermaid-src" if lang == "mermaid" else f"lang-{lang or 'txt'}"
            rotulo = '<span class="code-label">Diagrama (código Mermaid)</span>' if lang == "mermaid" else ""
            out.append(f'<pre class="{cls}">{rotulo}<code>{html.escape(chr(10).join(bloco))}</code></pre>')
            continue
        m = re.match(r"^(#{1,6})\s+(.*)", l)
        if m:
            n = min(6, len(m.group(1)) - 1 + nivel_base - 1)
            n = max(nivel_base, n)
            out.append(f"<h{n}>{_inline(m.group(2))}</h{n}>")
            i += 1
            continue
        if l.startswith("|") and i + 1 < len(linhas) and re.match(r"^\|[\s:|-]+\|\s*$", linhas[i + 1]):
            cab = _celulas(l)
            i += 2
            corpo = []
            while i < len(linhas) and linhas[i].startswith("|"):
                corpo.append(_celulas(linhas[i]))
                i += 1
            th = "".join(f"<th>{_inline(c)}</th>" for c in cab)
            trs = "".join("<tr>" + "".join(f"<td>{_inline(c)}</td>" for c in r) + "</tr>" for r in corpo)
            out.append(f'<div class="tabela"><table><thead><tr>{th}</tr></thead><tbody>{trs}</tbody></table></div>')
            continue
        if l.startswith(">"):
            bloco = []
            while i < len(linhas) and linhas[i].startswith(">"):
                bloco.append(linhas[i].lstrip(">").strip())
                i += 1
            out.append("<blockquote>" + "<br>".join(_inline(b) for b in bloco if b) + "</blockquote>")
            continue
        if re.match(r"^\s*([-*]|\d+\.)\s+", l):
            ordenada = bool(re.match(r"^\s*\d+\.", l))
            itens = []
            while i < len(linhas) and (re.match(r"^\s*([-*]|\d+\.)\s+", linhas[i]) or (linhas[i].startswith("  ") and linhas[i].strip() and itens)):
                atual = linhas[i]
                if re.match(r"^\s*([-*]|\d+\.)\s+", atual) and not atual.startswith("  "):
                    itens.append(re.sub(r"^\s*([-*]|\d+\.)\s+", "", atual))
                else:
                    itens.append("  " + re.sub(r"^\s*([-*]|\d+\.)\s+", "", atual.strip()))
                i += 1
            lis = []
            for it in itens:
                sub = it.startswith("  ")
                txt = it.strip()
                cb = ""
                m2 = re.match(r"^\[( |x)\]\s+(.*)", txt)
                if m2:
                    cb = '<span class="cb">' + ("☑" if m2.group(1) == "x" else "☐") + "</span> "
                    txt = m2.group(2)
                lis.append(f'<li class="{"sub" if sub else ""}">{cb}{_inline(txt)}</li>')
            tag = "ol" if ordenada else "ul"
            out.append(f"<{tag}>{''.join(lis)}</{tag}>")
            continue
        if not l.strip():
            i += 1
            continue
        par = []
        while i < len(linhas) and linhas[i].strip() and not re.match(r"^(#{1,6}\s|\||>|```|\s*([-*]|\d+\.)\s)", linhas[i]):
            par.append(linhas[i].strip())
            i += 1
        out.append(f"<p>{_inline(' '.join(par))}</p>")
    return "\n".join(out)


def sem_titulo(md):
    """Remove o H1 inicial do markdown."""
    return re.sub(r"^#\s+.*\n", "", md.lstrip(), count=1)


def primeiro_paragrafo(md, secao="Visão Geral"):
    m = re.search(rf"##\s+{secao}\s*\n+(.+?)(\n\n|\n##)", md, re.S)
    txt = m.group(1) if m else ""
    return re.sub(r"\s+", " ", txt).strip()


def texto_puro(t):
    t = re.sub(r"`([^`]+)`", r"\1", t)
    t = re.sub(r"\*\*([^*]+)\*\*", r"\1", t)
    t = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", t)
    return re.sub(r"\s*[🟢🟡🔴]\s*", " ", t).strip()
