# Onboarding: testar 001-downgrade-frete-avancado pela primeira vez

> Para quem vai testar à mão. Use o ambiente local apontando para o banco de TESTE, nunca para produção.

## Preparação

1. Crie dois restaurantes de teste pelo `/cadastro.html`: "Loja A" e "Loja B".
2. No super-admin, deixe as duas no Plano Completo.
3. Em cada uma, cadastre um produto e o endereço completo do restaurante (com número).
4. Loja A: na aba Entrega, configure **frete por raio** com uma faixa de 0 a 5 km por R$ 8,00 e **taxa fixa R$ 7,00** (mude para fixo, preencha a taxa, salve, depois volte para raio e salve).
5. Loja B: configure **frete por bairro** com um bairro de R$ 6,00 e deixe a **taxa fixa vazia**.

## Roteiro

1. **Rebaixar a Loja A pelo super-admin** para o Essencial.
   - No cardápio web da Loja A, peça com Entrega para um endereço a 12 km: o pedido entra com taxa R$ 7,00.
   - No painel da Loja A, aba Entrega: aparece a faixa dizendo que vale a taxa fixa de R$ 7,00 e que o frete por raio está guardado.
   - Salve qualquer configuração e confira que o modo continua raio (a faixa continua lá).
2. **Voltar a Loja A para o Completo** pelo super-admin.
   - O mesmo pedido a 12 km agora é recusado ou vira retirada, conforme a política de fora da área; a 3 km cobra R$ 8,00.
3. **Rebaixar a Loja B pelo super-admin.**
   - No cardápio web, a Entrega aparece indisponível e a Retirada funciona.
   - No painel, a faixa da aba Entrega fica em destaque pedindo a taxa fixa.
   - Preencha a taxa fixa (R$ 5,00) e salve: a Entrega volta com R$ 5,00.
4. **Rebaixar pelo painel** (precisa de assinatura viva no provedor de teste): volte a Loja B ao Completo, deixe a taxa fixa em zero de novo e use "Mudar para o Essencial" na tela de Assinatura.
   - A confirmação avisa que o frete por bairro deixa de valer e pede a taxa fixa.
   - Sem preencher, não dá para confirmar.
5. **PDV no Essencial:** abra o PDV da Loja A rebaixada: aparece o aviso de recurso do Plano Completo.

## O que observar além do roteiro

- Celular e desktop, nas duas telas novas.
- Nenhuma tela mostra "fora da área" quando o motivo é falta de taxa fixa.
- Restaurante no Completo com raio e bairro funciona exatamente como antes.
