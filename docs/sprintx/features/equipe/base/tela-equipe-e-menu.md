# Tela Equipe atual e menu lateral do painel

## Contrato de entrada

- `public/equipe.js` (450 linhas), dual-mode: `window.Equipe` no navegador e `module.exports` no Node (`public/equipe.js:11-15`). O cabeçalho avisa: "POR ORA SÓ NA TELA, SEM SALVAR… Não publicar em produção antes do servidor existir" (`public/equipe.js:1-10`).
- Lógica pura exportada: `pinSoDigitos`, `validarFuncionario`, `novoEstado`, `adicionarFuncionario`, `alternarAtivo`, `editarFuncionario`, `excluirFuncionario`, `renomearAparelho`, `desconectarAparelho`, `gerarCodigo`, `formatarContagem`; `iniciarTela(E)` liga a tela (`public/equipe.js:17-130`).
- PIN aceito hoje: de 4 a 6 dígitos (`PIN_MIN = 4`, `PIN_MAX = 6`, `public/equipe.js:16-18`); nome até 40 caracteres (`NOME_MAX = 40`) e sem repetição, comparada com `toLocaleLowerCase("pt-BR")` (`public/equipe.js:36-45`).
- Estado inicial traz um aparelho de exemplo "Android 34" (`public/equipe.js:52-60`).

## Contrato de saída

- Tudo vive na memória do navegador; recarregar perde os dados (`public/equipe.js:3-5`).
- A tela é carregada em `public/admin.html` por `<script src="equipe.js" defer>` (asserção em `test/equipe.test.js:92`) e tem a aba `data-aba="equipe"` no menu.
- Menu lateral: `<aside class="sidebar" id="sidebar-nav">` em `public/admin.html:15`; rodapé `.sidebar-rodape` com só "Ajuda" e "Sair" (`public/admin.html:134-140`). O cabeçalho mostra "Olá, <nome do restaurante>" (`#headerNome`, `public/admin.html:146`; preenchido em `public/app.js:49-50`).
- No celular existe uma barra de navegação inferior com badges (`public/admin.html:2465-2470`) e o botão `#btnMenuMobile` que abre a sidebar (`public/admin.html:2480`).

## Limites e cotas

NÃO DOCUMENTADO (sem paginação nem limite de funcionários na tela atual).

## Erros conhecidos e tratamento

- Mensagens de validação da tela: "Informe o nome.", "Use até 40 letras.", "Já tem um funcionário com esse nome.", "O PIN tem de 4 a 6 números." (`public/equipe.js:38-47`).

## Riscos para a nossa implementação

- A regra do PIN na tela (4 a 6) diverge da premissa decidida (exatamente 6, único na loja): a lógica pura e `test/equipe.test.js` mudam juntas.
- A tela atual não tem papéis nem permissões; o layout de papéis e da tabela tela × ação ainda não existe (protótipo pendente no Claude Design, `docs/equipe.md`).
- O rodapé do menu precisa ganhar nome, papel e "Trocar usuário" (premissa), num espaço que hoje tem só Ajuda e Sair; no celular, a sidebar é um drawer.
- O aparelho de exemplo tem de sair e o cartão ficar com selo "Em breve" e botões travados (`PROGRESSO.md`, frente Equipe).
- `test/equipe.test.js:85-92` confere ids do HTML (`eqFuncLista`, `eqFuncPin` etc.); mudar a marcação quebra esse teste.
- CSP estrita: nada de script ou handler inline no HTML novo (`CLAUDE.md`, Convenções).

## Fonte

`public/equipe.js:1-130`; `public/admin.html:15-146, 2465-2480`; `public/app.js:49-50`; `test/equipe.test.js:1-92`; `PROGRESSO.md` (frente Equipe), acessados em 2026-12-11.
