# Plano de ação: alinhamento visual do módulo ACS

## Objetivo

Alinhar o módulo de Agente Comunitário de Saúde à mesma identidade visual utilizada pela Biblioteca Municipal e pelo módulo Gestão de Saldos, Pedidos e Entregas.

O alinhamento deve ser visual e estrutural. As jornadas, contratos tipados, operação offline, auditoria, retaguarda e regras de negócio do ACS devem permanecer funcionando sem alteração de comportamento.

A referência principal será o padrão já existente no MatrixIA, e não uma nova identidade criada exclusivamente para o ACS.

## Resultado esperado

Ao navegar entre Biblioteca, Compras e ACS, o usuário deve reconhecer o mesmo produto:

- mesmo cabeçalho institucional;
- mesma identificação de secretaria e módulo;
- mesmo tratamento de usuário e saída;
- mesma lógica de navegação lateral;
- mesma escala tipográfica;
- mesmos tokens de cor, borda, raio e sombra;
- mesmos padrões de botões, badges, mensagens e estados;
- mesma densidade visual para telas administrativas;
- mesma adaptação para telas menores.

As jornadas do ACS continuarão tendo componentes próprios quando isso for necessário para a operação de campo. Esses componentes deverão usar os tokens e padrões do sistema, sem criar uma linguagem visual paralela.

## Diagnóstico atual

O ACS já compartilha a base do MatrixIA, como as fontes DM Sans e Manrope, fundos claros, cartões brancos, bordas suaves e navegação lateral. A divergência está concentrada em componentes e tokens próprios definidos em `client/src/acs.css`.

Os principais pontos de diferença são:

- cabeçalho próprio em vez do padrão global `app-header`;
- cores mais azuis no lugar dos tons azul-petróleo usados nos demais módulos;
- espaçamentos e larguras próprios para a sidebar;
- botões e badges com classes exclusivas;
- diferenças na escala de títulos, cartões e estados;
- tratamento diferente para contexto institucional, usuário e ação de retorno;
- menor reutilização dos componentes visuais já consolidados em Biblioteca e Compras.

## Princípios de implementação

1. **Reutilizar antes de duplicar.** Classes, componentes e tokens globais existentes devem ser aproveitados sempre que atenderem ao caso do ACS.
2. **Separar identidade de regra de negócio.** A alteração visual não deve modificar RPCs, contratos, jornadas, persistência local ou fluxo offline.
3. **Manter a Mesa de Trabalho como primeiro item.** O alinhamento não pode alterar a prioridade da navegação ACS.
4. **Preservar o padrão de jornada conduzida.** O visual deve reforçar coleta, revisão, confirmação e gravação.
5. **Usar estados reais.** Nenhum indicador ou status visual deve ser criado apenas para preencher espaço.
6. **Manter responsividade.** O layout deve funcionar em desktop, tablet e celular, especialmente para uso em campo.
7. **Validar pela interface publicada.** A conferência final deve ocorrer no GitHub Pages com usuário autenticado.

## Fase 1 — Inventário visual e definição dos tokens

### Ações

- Mapear as classes globais usadas por Biblioteca e Compras.
- Identificar o cabeçalho padrão, o menu de usuário, os padrões de retorno e as sidebars existentes.
- Consolidar tokens de:
  - cores institucionais;
  - fundo de página;
  - superfícies;
  - bordas;
  - sombras;
  - raios de borda;
  - tipografia;
  - estados de sucesso, alerta, erro e informação;
  - foco e acessibilidade.
- Classificar cada regra de `acs.css` como:
  - reutilizável;
  - compatível após ajuste de token;
  - específica da jornada ACS;
  - candidata à remoção.

### Entrega

Uma matriz de equivalência visual entre ACS, Biblioteca e Compras, com indicação do componente de referência para cada elemento.

### Critério de aceite

Todo componente visual relevante do ACS deve ter uma referência explícita em um módulo já padronizado ou uma justificativa para permanecer específico.

## Fase 2 — Cabeçalho e contexto institucional

### Ações

- Adaptar o ACS para usar o mesmo padrão de `app-header`.
- Exibir o contexto da secretaria:
  - `Saúde e Vigilância Sanitária`;
  - `Agente Comunitário de Saúde`.
- Reutilizar o tratamento de:
  - botão de retorno aos módulos;
  - nome do usuário;
  - e-mail;
  - avatar ou iniciais;
  - menu de conta;
  - saída da sessão.
- Manter o título operacional do ACS no conteúdo principal, sem duplicar informações no cabeçalho.
- Padronizar altura, padding, borda inferior, sombra e comportamento fixo do cabeçalho.

### Critério de aceite

O cabeçalho do ACS deve ser visualmente indistinguível do cabeçalho de Biblioteca e Compras, mudando apenas o contexto textual do módulo.

## Fase 3 — Sidebar e navegação

### Ações

- Usar a mesma largura, espaçamento vertical e hierarquia tipográfica dos menus de referência.
- Padronizar:
  - ícones;
  - cor de texto;
  - estado ativo;
  - hover;
  - foco por teclado;
  - separadores e agrupamentos;
  - botão de retorno.
- Manter a ordem atual do ACS, com **Mesa de Trabalho** como primeiro item.
- Preservar todos os onze itens administrativos e operacionais já existentes.
- Reaproveitar o comportamento responsivo da navegação dos módulos consolidados.

### Critério de aceite

A sidebar ACS deve parecer parte do mesmo conjunto de navegação da Biblioteca, mantendo a nomenclatura e a ordem funcional do módulo ACS.

## Fase 4 — Mesa de Trabalho e cartões de jornada

### Ações

- Reposicionar a Mesa de Trabalho dentro do mesmo grid e largura de conteúdo usados pelas telas principais dos demais módulos.
- Padronizar o cabeçalho de página:
  - kicker;
  - título;
  - descrição;
  - ação de atualizar;
  - badge de estado.
- Ajustar os cartões de indicadores do dia para o padrão de métricas existente.
- Ajustar os cartões de jornada para usar:
  - mesmo raio;
  - mesma borda;
  - mesma sombra;
  - mesma hierarquia de título e descrição;
  - mesmo tratamento de ícone e ação;
  - mesmo estado de hover e foco.
- Manter a informação específica de campo:
  - estado de sincronização;
  - microárea;
  - atuação autorizada;
  - jornadas pendentes;
  - ações de vincular lote, reconhecer lote e registrar visita.

### Critério de aceite

A Mesa de Trabalho deve manter sua função de console operacional, mas apresentar a mesma composição visual e densidade do painel principal de Biblioteca e Compras.

## Fase 5 — Executor de jornadas e formulários

### Ações

- Padronizar títulos, breadcrumbs, etapas e status do executor.
- Usar a mesma escala de campos, labels, inputs, textareas e selects dos formulários administrativos existentes.
- Padronizar os botões de:
  - cancelar;
  - voltar;
  - revisar dados;
  - confirmar;
  - concluir.
- Padronizar cards de resumo, mensagens de validação, conflitos e conclusão.
- Manter visualmente evidente a sequência:
  - Contexto;
  - Revisão;
  - Confirmação.
- Garantir que erros de validação tenham o mesmo padrão das mensagens globais do MatrixIA.

### Critério de aceite

A jornada deve parecer uma tela do MatrixIA com um fluxo operacional específico, e não uma aplicação visualmente independente.

## Fase 6 — Telas administrativas e operação offline

### Ações

- Aplicar os mesmos padrões de toolbar, busca, paginação e tabela usados nas retaguardas existentes.
- Padronizar estados de carregamento, vazio, erro e detalhe.
- Alinhar a tela de sincronização offline aos cartões de indicadores e listas administrativas.
- Alinhar o encerramento diário ao padrão de formulário e confirmação dos demais módulos.
- Manter a distinção funcional entre operação de campo e retaguarda, sem criar uma segunda identidade visual.

### Critério de aceite

Território, domicílios, famílias, pessoas, visitas, missões, encaminhamentos, ocorrências, auditoria e sincronização devem compartilhar o mesmo padrão visual de consultas e ações administrativas.

## Fase 7 — Responsividade e acessibilidade visual

### Ações

- Comparar ACS, Biblioteca e Compras em pelo menos três larguras:
  - desktop;
  - tablet;
  - celular.
- Corrigir overflow horizontal, textos truncados e ações inacessíveis.
- Garantir foco visível em links, botões, inputs e itens da sidebar.
- Manter contraste adequado para texto, badges e estados.
- Garantir que a sidebar móvel tenha o mesmo comportamento de abertura e fechamento dos demais módulos.
- Revisar áreas de toque para uso em campo.

### Critério de aceite

Nenhuma tela principal deve exigir zoom ou rolagem horizontal em viewport móvel. Todas as ações principais devem permanecer identificáveis e acessíveis por teclado.

## Fase 8 — Validação técnica e visual

### Validação automatizada

Executar:

```bash
pnpm check
pnpm test
pnpm build:static
git diff --check
```

A validação não deve alterar contratos, migrations ou RPCs do ACS.

### Validação visual autenticada

No GitHub Pages:

1. entrar com usuário autorizado;
2. abrir Saúde e Vigilância Sanitária;
3. acessar Mesa de Trabalho ACS;
4. comparar o cabeçalho com Biblioteca e Compras;
5. comparar sidebar, títulos, cards, botões e estados;
6. abrir uma jornada;
7. validar a etapa de contexto, revisão e confirmação;
8. abrir ao menos uma tela administrativa;
9. verificar a tela offline;
10. verificar o console do navegador.

### Critério de aceite final

O módulo será considerado alinhado quando:

- o usuário não perceber uma troca de produto ao passar entre ACS, Biblioteca e Compras;
- o ACS mantiver todas as jornadas e contratos atuais;
- os componentes exclusivos usarem os mesmos tokens e padrões globais;
- a Mesa de Trabalho continuar sendo o primeiro item;
- desktop e mobile preservarem a hierarquia operacional;
- `pnpm check`, `pnpm test` e `pnpm build:static` passarem;
- a verificação visual publicada não apresentar erros de console nem desalinhamentos críticos.

## Fora do escopo

Esta ação não inclui:

- alteração de RPCs;
- alteração de migrations;
- mudança no catálogo de jornadas;
- criação de novas atividades ACS;
- alteração de regras de autorização;
- substituição da experiência conduzida por CRUD tradicional;
- criação de uma identidade visual exclusiva para o ACS;
- mudança de dados ou execução de operações reais durante a validação visual.

## Arquivos candidatos à alteração

- `client/src/acs.css`;
- `client/src/components/acs/AcsModuleShell.tsx`;
- `client/src/components/acs/AcsWorkDeskPage.tsx`;
- `client/src/components/acs/AcsJourneyRunner.tsx`;
- `client/src/components/acs/AcsAdminPage.tsx`;
- `client/src/components/acs/AcsOfflineSyncPanel.tsx`;
- `client/src/components/acs/AcsFieldDayPanel.tsx`;
- `client/src/components/acs/AcsConfirmationPanel.tsx`;
- `client/src/components/acs/AcsConflictPanel.tsx`;
- `client/src/index.css`, somente se for necessário consolidar tokens ou componentes globais.

Os arquivos de contrato, serviço, jornada, persistência local, migration e testes SQL não devem ser alterados durante o alinhamento visual, salvo se surgir um erro técnico independente da aparência.

## Ordem recomendada de execução

1. Inventário e tokens.
2. Cabeçalho global.
3. Sidebar e navegação.
4. Mesa de Trabalho.
5. Executor de jornadas.
6. Retaguarda e offline.
7. Responsividade e acessibilidade.
8. Validação automatizada e visual.
9. Commit e publicação somente após a comparação final com os módulos de referência.
