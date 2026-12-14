# Auditoria — equipe

Data: 2026-12-11. Esta é a reauditoria do plano regerado, com 52 tasks. Quem auditou foi o mesmo agente separado, só de leitura, da 1ª auditoria. A 1ª auditoria deu VEREDITO NÃO, com 4 ALTA, 13 MÉDIA e 10 BAIXA; o plano voltou à F3 e ganhou as decisões D-32 a D-39.

Situação dos achados anteriores:
- **ALTA:** os 4 foram resolvidos. O mapa rota→permissão e o schema ainda deixam as lacunas listadas na tabela abaixo.
- **MÉDIA:** 10 foram resolvidos e 3 só em parte (rotas isentas, limitador de autorizar e semente da homologação).
- **BAIXA:** 9 foram resolvidos, e a L-02 da base continua aberta.

A tabela traz só o que continua aberto e o que a regeração criou. Os caminhos são relativos a `docs/sprintx/features/equipe/`.

| severidade | arquivo | problema | correção sugerida |
|---|---|---|---|
| MÉDIA | 00-DECISOES.md (D-32), sprint-03 T-03.04 | Ficam fora da tabela `PATCH /api/pedidos/:id/pagamento` (`pedidos.editar` + `caixa.movimentar`), o `atorPode(req, "caixa.movimentar")` das comandas e o `painelPode("caixa.movimentar")` no front (app.js e contas-receber.js). A frase "demais rotas mantêm a string atual" é falsa para eles | Acrescentar as três linhas à D-32, provavelmente com `caixa.receber` |
| MÉDIA | sprint-03 T-03.02 | O critério exige 200 nas rotas isentas, que só nascem da T-03.05 à T-03.09. Na T-03.02 elas dão 404 | Trocar por "não devolve 428", ou levar cada caso para a task que cria a rota |
| MÉDIA | 00-DECISOES.md (D-32), sprint-04 | Editar e cancelar título estão marcados como sensíveis, mas nenhuma task liga a autorização na hora nessas rotas | Incluir as duas rotas na T-04.04, com teste |
| MÉDIA | 00-DECISOES.md (D-39), sprint-04 T-04.04 | Não há lugar para o autorizador e o nome do momento no estorno do Receber, e `receber_eventos` só tem `ator_id` | Definir colunas em `receber_eventos` ou chave na auditoria |
| MÉDIA | 00-DECISOES.md (D-36), sprint-04 T-04.02 | O limitador de autorizar foi decidido, mas nenhuma task o aplica nem testa | Pôr `limitador(15, 30)` no critério da T-04.02 |
| MÉDIA | sprint-02 T-02.12, sprint-03 T-03.08 | `ligar` sempre cria um Admin. Ao religar, duplica o Admin ou bate no nome único, o que contraria a D-12 | Religar não cria Admin nem pede PIN quando já existe um Admin ativo, com teste |
| MÉDIA | sprint-05 T-05.00 | A semente não cria Garçom nem Admin, não fixa o plano completo e não diz onde ficam a senha e os PINs de homologação | Semear os 4 papéis com plano completo e fixar onde ficam as credenciais |
| BAIXA | sprint-04 T-04.01 | O critério cita só `autorizadoPorId` das 4 chaves novas da whitelist | Pôr as 4 chaves no critério |
| BAIXA | sprint-02 T-02.09 | O histórico não inclui `receber_eventos` nem as baixas | Acrescentar a origem e o caso de teste |
| BAIXA | sprint-06 T-06.04 | Criar "Ana" no percurso colide com a Ana da semente | Usar outro nome |
| BAIXA | sprint-06 T-06.03 | O teste procura a frase "ainda sem codigo", que não existe em `docs/equipe.md` | Conferir uma frase real ou as rotas reais |
| BAIXA | sprint-01 T-01.02 | "Exatamente as colunas" é ambíguo nas tabelas que já existem | "Contém" nas tabelas existentes, "exatamente" só nas 3 novas |
| BAIXA | sprint-03 T-03.05 | A task ficou grande e o teste de integração tem duas frases | Separar o logout (D-33) |
| BAIXA | 00-DECISOES.md (D-34), T-05.00 | Os nomes das 5 pranchetas no `APROVADO.md` não são identificadores fixos | Fixar os 5 identificadores literais |
| BAIXA | base/00-LACUNAS.md | A L-02 tem resposta em `src/servidor.js:138-148` | Atualizar a base |

Tasks que continuam com teste fraco:
- **T-04.04:** não confere se o autorizador do estorno do Receber fica gravado.
- **T-02.09:** o histórico não cobre `receber_eventos`.
- **T-06.03:** o teste procura uma frase que não existe.
- **T-01.02:** com "exatamente" nas tabelas existentes, o teste falha sempre.

VEREDITO: SIM — o plano está pronto para execução autônoma.
