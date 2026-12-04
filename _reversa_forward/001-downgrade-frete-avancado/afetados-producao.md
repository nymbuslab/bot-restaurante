# T001: restaurantes afetados em produção

> Data: 2026-12-01. Consulta só de leitura (`BEGIN READ ONLY` + `ROLLBACK`) no banco de produção.
> Exposto só o necessário: totais (nenhum slug afetado para listar).

| Métrica | Total |
|---------|-------|
| Tenants com modo de frete salvo em raio ou bairro | 2 |
| Desses, no Plano Completo (sem mudança) | 2 |
| Fora do Completo (passariam a cobrar a taxa fixa no deploy) | 0 |
| Fora do Completo com taxa fixa efetiva zero (perderiam a Entrega) | 0 |

**Conclusão:** o deploy desta feature não muda a cobrança de nenhum restaurante hoje. Não há quem avisar.
Rodar de novo antes do deploy se passar muito tempo entre o fim da feature e a subida.
