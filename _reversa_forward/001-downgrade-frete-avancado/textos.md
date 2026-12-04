# Textos da feature (T005)

> Feature: `001-downgrade-frete-avancado`. Voz: skill `copy-nymbus` (microcopy de operação, sem travessão, sem emoji, R$ no formato BR).
> Os valores entre chaves são preenchidos na hora: `{taxa}` = taxa fixa formatada, `{modo}` = "por raio" ou "por bairro".
> Status: **aprovado pelo dono em 2026-12-02 (T006)**, junto com o canvas https://claude.ai/artifact/PqPwShJMarH5LGaMU97owa.

## 1. Faixa na aba Entrega do painel (T002)

Aparece enquanto o modo salvo for raio ou bairro e o plano não der acesso.

**Estado normal (taxa fixa preenchida)**

- Título: `Seu frete {modo} está pausado`
- Texto: `No Plano Essencial, toda entrega cobra a taxa fixa de {taxa}. Suas faixas continuam salvas e voltam a valer quando você assinar o Completo.`
- Campo: `Taxa de entrega fixa (R$)` (o mesmo campo do frete fixo, visível aqui para o dono ajustar sem trocar o modo)
- Botão secundário: `Ver planos`

**Estado em destaque (taxa fixa zero)**

- Título: `Suas entregas estão desligadas`
- Texto: `No Plano Essencial, a entrega cobra uma taxa fixa, e a sua está em branco. Preencha o valor para voltar a receber pedidos de entrega. A retirada continua funcionando.`
- Campo: `Taxa de entrega fixa (R$)`, com foco ao abrir a aba
- Botão primário: `Salvar alterações` (o botão que a tela já tem)
- Botão secundário: `Ver planos`

## 2. Troca para o Essencial na tela de Assinatura (T003)

O modal de confirmação já existe. Muda o texto e, quando a taxa fixa é zero, entra um campo.

**Com raio/bairro e taxa fixa preenchida**

- Título: `Mudar para o Essencial (R$ 79,00/mês)?` (o mesmo de hoje)
- Texto: `O ajuste é proporcional. Você deixa de ter: Mesas e comandas, PDV de balcão, Caixa do dia, controle de estoque, frete por raio e impressão de pedidos.`
- Aviso de frete (novo): `Seu frete {modo} fica pausado, e as entregas passam a cobrar a taxa fixa de {taxa}. As faixas continuam salvas para quando você voltar.`
- Botões: `Mudar de plano` / `Cancelar`

**Com raio/bairro e taxa fixa zero**

- Aviso de frete (novo): `Seu frete {modo} fica pausado. No Essencial, as entregas cobram uma taxa fixa. Quanto você quer cobrar?`
- Campo: `Taxa de entrega fixa (R$)`, obrigatório
- Ajuda sob o campo: `Você pode mudar esse valor depois, na aba Entrega.`
- Erro no campo vazio: `Informe a taxa de entrega para continuar.`
- Botões: `Mudar de plano` (desabilitado até o campo ter valor) / `Cancelar`

## 3. Cardápio web do cliente (T004)

Mesmo padrão do "item só no local": botão Entrega desligado e nota curta sob os botões.

- Nota sob os botões: `No momento, este restaurante não está fazendo entregas. Disponível apenas para **Retirada**.`

## 4. Mensagens do servidor

| Onde | Texto |
|------|-------|
| `POST /api/c/:slug/frete`, campo `mensagem` (motivo `sem_taxa`) | `No momento, este restaurante não está fazendo entregas. Escolha retirada.` |
| `POST /api/c/:slug/pedido`, 409 | `No momento, este restaurante não está fazendo entregas. Escolha retirada para finalizar.` |
| `POST /api/assinatura/plano`, 409 `precisaTaxaFixa` | `Informe a taxa de entrega fixa para mudar para o Essencial.` |
