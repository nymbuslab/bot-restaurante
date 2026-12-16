# Auditoria — equipe

Data: 2026-12-15. Esta é a 4ª auditoria do plano, feita por um agente separado que só leu os arquivos. O plano tem 55 tasks, e a contagem bate entre o ORQUESTRADOR (§7) e a soma dos tasks.md (4, 12, 11, 12, 12 e 4). Uma comparação automática confirmou quatro coisas: o frontmatter de cada tasks.md espelha os blocos da prosa campo a campo; os fases.md (e as fases das sprints 01 e 06, que vão condensadas) listam exatamente as mesmas tasks; as arestas dos grafos Mermaid são iguais aos `depende_de` dentro de cada sprint; e todo `depende_de` aponta para uma task que existe, sem ciclo. As 6 chaves de segredo citadas no §4 (`PAINEL_LOJA_EMAIL`, `PAINEL_LOJA_SENHA` e os 4 `EQUIPE_PIN_*`) estão presentes no `.env.test` local. Só a presença das chaves foi conferida, sem ler nenhum valor.

A 3ª auditoria deixou 3 achados MÉDIA e 2 BAIXA:
- **MÉDIA, botões sensíveis e `podeClientes`:** resolvido, pela D-44, pelas duas linhas novas da D-32, pela T-05.11 e pela T-05.02 reescrita. A rota `GET /api/comandas/:id`, que a T-05.11 testa, existe em `src/servidor.js:2849`.
- **MÉDIA, segredos da semente:** resolvido. As chaves aparecem no §4 e existem no `.env.test`.
- **MÉDIA, DDL concorrente nos testes:** resolvido, pela D-46, pelo `aplicarMigracaoEquipe` com advisory lock e pelo caso `{ aplicada: false }` na T-01.02, e pela T-01.04 sem DDL próprio.
- **BAIXA, Termos nas rotas isentas:** resolvido, pela D-45 e pelo caso novo na T-03.02.
- **BAIXA, ORQUESTRADOR desatualizado:** resolvido em parte. As decisões (47), as cadeias das sprints 03 e 04 e o caminho crítico estão corretos, mas o resumo da sprint 05 no §3 ainda omite a T-05.11.

A task T-05.02, que tinha teste fraco, agora testa `clientes.ver` e `receber.ver`.

| severidade | arquivo | problema | correção sugerida |
|---|---|---|---|
| BAIXA | ORQUESTRADOR.md §3 | O resumo da sprint 05 diz "uma cadeia de T-05.00 até T-05.10" e não cita a T-05.11, que fica entre a T-05.03 e a T-05.04 e também altera `src/servidor.js` e `public/contas-receber.js`. O caminho crítico das tasks já está certo | Escrever a cadeia real: T-05.00 → T-05.03 → T-05.11 → T-05.04 → T-05.10, e citar os arquivos a mais |

Tasks com teste fraco: nenhuma.

VEREDITO: SIM — o plano está pronto para execução autônoma.

> Nota do autor, depois da auditoria: o achado BAIXA acima foi corrigido no §3 do ORQUESTRADOR.md em 2026-12-15 (só a frase de resumo; nenhuma task mudou).
