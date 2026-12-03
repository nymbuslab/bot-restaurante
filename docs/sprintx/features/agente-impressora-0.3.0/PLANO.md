# Agente de Impressão 0.3.0: impressora serial que se configura sozinha

Plano aprovado pelo dono em 2026-12-03. Branch `feat/agente-0.3.0`.

## Por que

Em 2026-12-03 uma Daruma DR700 na COM6 de um cliente não imprimia pelo agente 0.2.8, e o teste
dizia "enviado". A impressora estava em 115200 e o agente manda 9600 por padrão. A porta serial
aceita os bytes em qualquer velocidade, então:

- o dono não tem como descobrir sozinho que o problema é o "Baud";
- o agente marcaria pedido como impresso sem ter saído papel.

A DR700 respondeu ao status ESC/POS a 115200: `DLE EOT 1` -> `16` (online), `DLE EOT 4` -> `1E`
(papel perto do fim), `ENQ` -> `16`. Em velocidade errada a impressora transforma os bytes em lixo
("àààà"), e por isso a resposta de status serve para descobrir a velocidade certa.

**Objetivo:** o dono liga a impressora serial e ela funciona sem saber o que é Baud, e o agente
nunca marca pedido como impresso quando a impressora não pode imprimir.

## Etapas

1. **Status puro** (`main/impressora/status.js`): valida a resposta pelos bits fixos do ESC/POS
   (`(b & 0x93) === 0x12`) e traduz online/offline, tampa aberta, sem papel, papel acabando e erro.
   Testes de unidade com os bytes reais da DR700.
2. **Serial** (`main/impressora/serial.js`): `consultar`, `descobrirVelocidade` (115200, 9600, 38400,
   19200, 57600; aceita só com duas respostas válidas e iguais seguidas), status e envio na MESMA
   abertura da porta, e tradução de erro (porta ocupada, porta inexistente). Testes com porta
   simulada.
3. **Checar antes de imprimir** (`transporte.js`, `poller.js`, `config.js`): sem papel, tampa aberta,
   offline ou erro seguram o pedido (não imprime, não marca, motivo na faixa, sem repetir log a cada
   ciclo). Papel acabando imprime e avisa. Impressora que nunca respondeu a status imprime como hoje.
   Impressora que respondia e parou de responder segura o pedido. Correção automática da velocidade,
   uma vez, para a config serial ainda não verificada (inclui quem atualiza da 0.2.8).
4. **Protótipo da tela** no Claude Design, com os estilos reais de `agente-impressora/renderer/style.css`:
   busca (procurando, encontrada, não encontrada), assistente de linhas numeradas, pergunta depois do
   teste, estados da faixa, "Avançado" com o Baud. **Para para aprovação antes de codar a tela.**
5. **Tela** conforme o protótipo (`renderer/*`, `ipc.js`, `preload.js`), mais a acentuação quebrada
   das mensagens do modo USB ("Exce??o").
6. **Teste real na DR700** (busca, papel acabando, impressora desligada no meio do expediente,
   quantos caracteres estranhos a busca solta no papel) e publicação da 0.3.0 pela skill
   `publicar-agente-impressora`.

## Decisões do dono

1. Corrigir sozinho a velocidade de quem já está instalado, uma vez. Custo aceito: ao testar
   velocidades erradas a impressora pode soltar poucos caracteres estranhos, uma vez.
2. Impressora que respondia a status e parou de responder: segurar o pedido até ela voltar.
3. Rede (TCP 9100) fica fora desta versão; impressora de rede segue como hoje.

## Critérios de aceite

**Busca da velocidade**

1. Dado uma DR700 em 115200 na COM6, quando o usuário escolhe a COM6, então o agente encontra 115200
   sozinho, grava e mostra "Impressora encontrada na COM6".
2. Dado uma impressora em 9600, quando a busca roda, então grava 9600 (quem funciona hoje continua).
3. Dado uma velocidade errada que devolve lixo, quando a busca a testa, então o lixo nunca é aceito.
4. Dado uma impressora que não responde a status em nenhuma velocidade, quando a busca termina,
   então abre o assistente de linhas numeradas, e a resposta do usuário grava a velocidade.
5. Dado que nenhuma linha saiu legível, quando o usuário responde "nenhuma", então a mensagem orienta
   conferir cabo e energia e indica o Avançado (sem beco sem saída).
6. Dado o outro sistema segurando a COM6, quando a busca ou o teste rodam, então aparece a frase de
   porta ocupada e nada é gravado.
7. Dado uma busca em andamento, quando o usuário clica de novo, então nada novo começa.

**Antes de imprimir**

8. Dado uma impressora sem papel, quando chega um pedido, então ele não é impresso nem marcado, a
   faixa mostra "Impressora sem papel", e o pedido sai sozinho quando o papel é trocado.
9. Dado tampa aberta ou offline, então o mesmo do critério 8, com o motivo certo.
10. Dado uma impressora que respondia a status e foi desligada, quando chega um pedido, então aparece
    "Impressora não responde (desligada ou cabo solto)", nada é marcado, e o pedido sai quando ela
    volta.
11. Dado papel perto do fim, quando chega um pedido, então imprime e a faixa mostra "Papel acabando".
12. Dado uma impressora que nunca respondeu a status, quando chega um pedido, então imprime como hoje.
13. Dado uma impressora de rede, então nada muda nesta versão.

**Teste e atualização**

14. Dado um teste de impressão enviado, quando termina, então aparece "Saiu certinho no papel?
    Sim / Não", e "Não" oferece a busca automática.
15. Dado um restaurante que atualiza da 0.2.8 com Serial em 9600 e impressora em 115200, quando o
    agente abre, então roda a busca uma vez, corrige a velocidade e registra no log.
