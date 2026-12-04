# T023: conferência visual e relatório de usabilidade

> Data: 2026-12-02. App rodando localmente contra o **banco de teste** (travas de `test/integracao/ajuda/ambiente.js`), com dois restaurantes Essencial criados para isso e apagados no fim. Navegador real via `playwright-cli`, desktop (1280 px) e celular (390 px).

## O que foi visto

| Tela | Estado | Resultado |
|------|--------|-----------|
| Aba Entrega (desktop) | Raio salvo, taxa R$ 7,00 | Faixa "Seu frete por raio está pausado", taxa no texto e no campo, cadeados nos modos avançados. Igual ao protótipo |
| Aba Entrega (celular) | Taxa apagada no campo da faixa | Vira o aviso amarelo "Suas entregas estão desligadas" na hora; campo e botão em coluna |
| Aba Entrega | Digitou R$ 5,00 e salvou | Banco de teste: `frete.modo` continua `raio`, `atendimento.taxaEntrega` = 5 (sem troca silenciosa para fixo) |
| Cardápio web (celular) | Bairro salvo, taxa zero | Entrega desligada, Retirada selecionada, nota "No momento, este restaurante não está fazendo entregas". Igual ao protótipo |
| Modal "Mudar para o Plano Essencial" | Bairro salvo, taxa zero | Bloco de frete com o campo em foco e "Mudar de plano" desabilitado; digitar R$ 6,00 libera; Esc fecha e limpa o bloco para as outras confirmações |

## Diferenças conscientes em relação ao protótipo

- O botão de confirmar do modal saiu **vermelho**, não roxo: é o estilo do modal compartilhado do painel (`.modal-confirmar`), usado em todas as confirmações. Mantido por consistência.
- O rótulo do campo no modal saiu em **caixa alta**: é o estilo global de `.campo label` do painel.

## Avaliação heurística (nível A, Nielsen)

| Heurística | Situação |
|------------|----------|
| Visibilidade do estado | A faixa diz o que está sendo cobrado agora; o estado amarelo aparece assim que a taxa fica zerada |
| Correspondência com o mundo real | Fala em "taxa de entrega", "entregas desligadas", "retirada"; nenhum termo interno (plano efetivo, modo salvo) |
| Controle e liberdade | O dono ajusta a taxa sem trocar o modo; voltar ao Completo restaura tudo; o modal tem Cancelar e Esc |
| Consistência | Reusa o aviso de caixa vencido, o bloqueio de "item só no local" e o modal compartilhado |
| Prevenção de erro | Não dá para rebaixar com taxa zero sem informar o valor (tela e servidor) |
| Reconhecer em vez de lembrar | O campo da taxa aparece onde o problema é explicado |
| Estética e minimalismo | Uma faixa e um bloco no modal; nada de tela nova |
| Ajudar a sair do erro | Mensagem junto ao campo no modal; no cardápio, o cliente vê o caminho que funciona (Retirada) |

## Percurso de tarefa (nível B)

1. **Dono rebaixado quer saber quanto cobra de entrega:** abre a aba Entrega e lê na faixa. 1 passo.
2. **Dono rebaixado com taxa zero quer voltar a entregar:** a aba já abre com o aviso amarelo e o campo em foco; digita e salva. 2 passos.
3. **Cliente no cardápio de restaurante sem entrega:** chega ao checkout com Retirada já marcada e entende o porquê. 0 passos extras.
4. **Dono rebaixa pelo painel usando bairro sem taxa:** o modal pede a taxa antes de confirmar. 1 passo a mais, só quando necessário.

Nenhum problema crítico ou alto encontrado.

## Não validado aqui

- O fluxo completo de trocar o plano no provedor de pagamento (precisa de assinatura viva no ambiente de teste do provedor). A regra do servidor está coberta por teste unitário (`taxaNoRebaixamento`) e pela trava de ordem da rota (`test/frete-porteiros.test.js`).
