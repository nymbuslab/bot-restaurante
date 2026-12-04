# Plano de Exploração — bot-restaurante

> Criado pelo Reversa em 2026-11-29
> Marque cada tarefa com ✅ quando concluída.
> Você pode editar este plano antes de iniciar: adicione, remova ou reordene tarefas conforme necessário.

---

## Fase 1: Reconhecimento 🔍

- ✅ **Scout** — Mapeamento de estrutura de pastas e tecnologias
- ✅ **Scout** — Análise de dependências e gerenciadores de pacotes
- ✅ **Scout** — Identificação de entry points, CI/CD e configurações

## Decisão de organização das specs 🗂️

> Entre o Scout e o Arqueólogo, o Reversa pergunta como você quer organizar as specs (por módulo, caso de uso, endpoint, híbrida, por features ou customizada). A escolha fica persistida em `.reversa/config.toml` na seção `[specs]` e não será reperguntada em execuções futuras. Para reapresentar o menu, remova manualmente a seção.

## Fase 2: Escavação 🏗️

> O Reversa preenche esta seção com os módulos reais após o Scout concluir o reconhecimento.

- ✅ **Arqueólogo** — Análise do módulo `autenticacao-e-empresas`
- ✅ **Arqueólogo** — Análise do módulo `bot-whatsapp`
- ✅ **Arqueólogo** — Análise do módulo `cardapio`
- ✅ **Arqueólogo** — Análise do módulo `cardapio-web-publico`
- ✅ **Arqueólogo** — Análise do módulo `pedidos-e-clientes`
- ✅ **Arqueólogo** — Análise do módulo `frete-e-endereco`
- ✅ **Arqueólogo** — Análise do módulo `caixa`
- ✅ **Arqueólogo** — Análise do módulo `pdv`
- ✅ **Arqueólogo** — Análise do módulo `mesas-e-comandas`
- ✅ **Arqueólogo** — Análise do módulo `estoque-e-insumos`
- ✅ **Arqueólogo** — Análise do módulo `fornecedores-e-financeiro`
- ✅ **Arqueólogo** — Análise do módulo `impressao`
- ✅ **Arqueólogo** — Análise do módulo `assinatura-e-planos`
- ✅ **Arqueólogo** — Análise do módulo `super-admin-e-plataforma`
- ✅ **Arqueólogo** — Análise do módulo `lgpd-auditoria-e-email`
- ✅ **Arqueólogo** — Análise do módulo `dashboard`
- ✅ **Arqueólogo** — Análise do módulo `infraestrutura`

## Fase 3: Interpretação 🧠

- ✅ **Detetive** — Arqueologia Git e ADRs retroativos
- ✅ **Detetive** — Regras de negócio implícitas e máquinas de estado
- ✅ **Detetive** — Matriz de permissões (RBAC/ACL)
- ✅ **Arquiteto** — Diagramas C4 (Contexto, Containers, Componentes)
- ✅ **Arquiteto** — ERD completo e integrações externas
- ✅ **Arquiteto** — Spec Impact Matrix

## Fase 4: Geração 📝

- ✅ **Redator** — Specs SDD por componente
- ✅ **Redator** — OpenAPI (se aplicável)
- ✅ **Redator** — User Stories (se aplicável)
- ✅ **Redator** — Code/Spec Matrix

## Fase 5: Revisão ✅

- ✅ **Revisor** — Revisão cruzada de specs
- ✅ **Revisor** — Resolução de lacunas com o usuário
- ✅ **Revisor** — Relatório de confiança final

---

## Agentes Independentes

> Execute estes agentes quando os recursos estiverem disponíveis — podem rodar em qualquer fase.

- [ ] **Visor** — Análise de interface via screenshots
- [ ] **Data Master** — Análise completa do banco de dados
- [ ] **Design System** — Extração de tokens de design
- [ ] **Tracer** — Análise dinâmica (requer sistema acessível)

---

## Próximo passo

Após o Time de Descoberta concluir e o `_reversa_sdd/` estar populado, você pode disparar um dos fluxos seguintes:

- `/reversa-migrate`: orquestrador do **Time de Migração** (Paradigm Advisor → Curator → Strategist → Designer → Screen Translator → Inspector). Gera as specs do sistema novo. Saída em `_reversa_sdd/migration/` e `_reversa_sdd/screens/`.
- `/reversa-reconstructor`: gera plano bottom-up para reimplementar o software a partir das specs do legado (uma tarefa por sessão).
