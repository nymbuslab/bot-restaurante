# Análise de código: bot-restaurante

> Gerado pelo Arqueólogo (Reversa), nível **Completo**. Cada módulo tem uma seção própria. Fluxogramas em [flowcharts/](flowcharts/) e dicionário em [data-dictionary.md](data-dictionary.md).
>
> Escala: 🟢 CONFIRMADO (lido no código) · 🟡 INFERIDO · 🔴 LACUNA

## Convenções transversais observadas

- 🟢 Todo o backend é CommonJS; bibliotecas ESM-only (`jose`, Baileys) entram por `import()` dinâmico com cache em variável de módulo.
- 🟢 Toda rota autenticada passa por `exigeAuth` (`src/servidor.js:227`), que resolve `req.slug`, `req.empresaId`, `req.ator`, `req.tenantDir` e aquece o cache do tenant (`store.ensure`).
- 🟢 `req.tenantDir` é só uma **chave**: `data/tenants/{slug}`, cujo basename é o slug. Nada é lido ou gravado no disco (`src/empresas.js:41`).
- 🟢 Erros de rota respondem `{ erro: "<mensagem pt-BR>" }`; detalhes vão só para o `console.error`.
- 🟢 Toda falha de efeito colateral (e-mail, auditoria, revogação de sessão, limpeza de Storage) é **best-effort**: loga e não derruba a operação principal.

---

