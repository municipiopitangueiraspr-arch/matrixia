# Plano de ação executável — correções visuais da tela Lotes

**Data:** 03/12/2026<br>
**Status:** Etapas 1–4 implementadas e validadas localmente; revisão remota, integração em `main` e publicação pendentes. Nenhuma alteração de dados foi feita; as mudanças ainda não foram commitadas, enviadas ao remoto ou publicadas.<br>
**Base auditada:** `main` em `c930131` (PR #4), publicada em [MatrixIA — Território Integrado](https://municipiopitangueiraspr-arch.github.io/matrixia/).<br>
**Viewport de referência da auditoria:** 1280 × 1100 px.

## Objetivo

Corrigir os quatro achados da auditoria visual da tela **Território Integrado → Lotes**: a sidebar expandida que encobre a lista; o destaque ainda pouco perceptível do lote selecionado; a legenda pequena e técnica, com uma aparente divergência entre “Quadras” e `Quadras_Point`; e a mensagem de lista vazia exibida enquanto os dados ainda estão carregando.

O escopo é de apresentação, comportamento de interface e estado de carregamento. Não inclui alterações de registros, importações, tabelas, RPCs, RLS, migrações ou configuração do Supabase. Os rótulos “Lote sem identificação” e “Não identificado” permanecem fora do escopo: são valores exibidos dos registros, não defeitos de CSS.

## Andamento da execução

- **Etapa 1 concluída:** a lista agora distingue carregamento, atualização, resposta vazia real e falha de consulta; durante uma recarga, conserva os registros anteriores enquanto a nova consulta está pendente.
- **Etapa 2 concluída:** em telas a partir de 1200 px, a sidebar expandida reserva espaço coordenado para o workspace e o rodapé; entre 901–1199 px, usa drawer com scrim, controle de fechar, Escape, foco contido/restaurado e bloqueio do conteúdo de fundo; até 900 px, preserva a navegação horizontal sem expansão fixa por hover/foco.
- **Etapa 3 concluída:** o foco automático enquadra o lote com alvo de ocupação de 45% da dimensão limitante (margem incluída), sem o teto específico de 10× e respeitando o máximo global de 64×; preenchimento rosa compartilhado com a amostra da legenda; polígonos vizinhos e overlays DXF atenuados sem desativar seleção.
- **Etapa 4 concluída:** legenda com tipografia de 11 px, contraste e fundo opaco; todos os itens acessíveis por teclado e rolagem, sem corte silencioso; nomes conhecidos usam rótulos amigáveis e os desconhecidos preservam o nome de origem. As contagens indicam elementos DXF no singular/plural; o subtítulo de Quadras descreve valores distintos nos atributos dos lotes e pode quebrar sem reticências.
- **Validação:** `pnpm check`; testes direcionados (43/43); suíte completa (18 arquivos, 133/133); `pnpm build:static` concluído. Prévia visual local com a stylesheet do projeto e várias camadas verificada em 1280 × 1100, 1024 × 768 e 390 × 844. O build reportou apenas o aviso não fatal do Vite sobre um chunk acima de 500 kB.
- **Entrega:** alterações apenas no checkout local da branch `main`; sem commit, push ou publicação Pages. Nenhuma alteração foi feita no Supabase.

## Estado atual e arquivos envolvidos

| Arquivo | Responsabilidade no plano |
|---|---|
| `client/src/components/IntegratedTerritoryModule.tsx` | Estado `loading`, erro de lotes, carregamento, métrica `blockCount`, shell e navegação; passa `isLoading`/erro à workspace e preserva os registros enquanto atualiza. |
| `client/src/components/IntegratedLotsWorkspace.tsx` | Lista, estados vazio/carregando/atualizando/erro, polígono em foco, zoom automático e legenda das camadas publicadas. |
| `client/src/index.css` | Sidebar, offsets do workspace/rodapé, destaque do lote, lista, legenda e breakpoints. Há regras da legenda em mais de um bloco; conferir a cascata antes de alterar. |
| `client/src/components/mapLogic.ts` | `fitGeometryToViewport`; lógica matemática de zoom/pan. |
| `client/src/components/IntegratedLotsWorkspace.test.tsx` | Testes de sincronização lista–mapa–dossiê e contrato de estilo do foco sem contorno. |
| `client/src/components/IntegratedTerritoryModule.test.tsx` | Testes do módulo pai e consultas Supabase simuladas; adicionar teste com resposta pendente/demorada. |
| `client/src/lib/mapLogic.test.ts` | Testes do enquadramento geométrico, margens e limites de zoom. |

## Sequência de execução

### Etapa 0 — preservar a linha de base

1. Partir do `main` atualizado. Criar uma branch curta de correção visual; ao concluir, integrar as alterações em `main`, conforme orientação do projeto.
2. Registrar capturas da tela atual em 1280 × 1100 px e, para comparação responsiva, em 1024 × 768 px e 390 × 844 px. Usar a sessão autenticada; não registrar nem repetir credenciais.
3. Reconfirmar os estados de referência: carregamento lento, dados carregados, lote selecionado e menu lateral em hover/foco. A seleção deve continuar vinculando linha, polígono e dossiê.

**Saída da etapa:** capturas “antes” e lista de regressões existentes preservadas para comparação.

### Etapa 1 — eliminar o falso estado vazio durante o carregamento

**Achado coberto:** a lista mostrou `0 de 0` e “Nenhum lote disponível” antes de os 1.567 registros aparecerem, cerca de 11 segundos depois.

1. Em `IntegratedLotsWorkspace.tsx`, acrescentar ao contrato uma informação explícita de carregamento (`isLoading`) e, se necessário para distinguir falha de resultado vazio, um estado/erro de carregamento.
2. Em `IntegratedTerritoryModule.tsx`, passar o `loading` que já existe para a workspace. Não inferir “carregando” a partir de `lots.length === 0` — uma resposta válida pode realmente conter zero lotes.
3. Enquanto `isLoading` for verdadeiro, substituir a mensagem de lista vazia por um estado de carregamento visível e estável, por exemplo, skeleton de algumas linhas e o texto “Carregando lotes…”. Marcar a região com `aria-busy="true"` e usar mensagem acessível (`role="status"`, atualização não intrusiva).
4. Exibir “Nenhum lote disponível” somente depois de uma resposta concluída com zero lotes. Manter “Nenhum lote corresponde à busca” separado, pois significa que há registros, mas o filtro não encontrou correspondência.
5. Se houver falha na consulta dos lotes, mostrar estado de erro, não o estado vazio. Aproveitar o mecanismo de recarga existente; não criar uma chamada alternativa nem recorrer a dados de rascunho.
6. Ao recarregar após uma carga bem-sucedida, preferir manter os dados atuais visíveis com indicador discreto de atualização, substituindo-os quando a nova resposta chegar. Se a arquitetura atual exigir limpá-los, o skeleton deve continuar ocupando o painel e nenhuma mensagem de zero resultados deve aparecer durante a espera.

**Critérios de aceite:** com a resposta pendente, não aparece `0 de 0` nem “Nenhum lote disponível”; com resposta bem-sucedida vazia, aparece o estado vazio correto; com resposta preenchida, as linhas aparecem; erro e busca sem correspondência não são confundidos.

### Etapa 2 — impedir que a sidebar cubra a lista

**Achado coberto:** no desktop, a barra expande de 68 px para 258 px, mas o workspace mantém margem de 68 px; a medição encontrou sobreposição de cerca de 138 px sobre a lista e 190 px sobre a área de trabalho.

1. Revisar em `index.css` o contrato atual: `.integrated-sidebar:hover` e `:focus-within` alteram a largura para 258 px; `.integrated-workspace` e o rodapé mantêm o offset recolhido de 68 px.
2. Adotar um comportamento responsivo explícito para sidebar expandida, sem mudar o padrão do cabeçalho já corrigido:
   - **Desktop amplo (a partir de 1200 px):** quando a sidebar estiver expandida por mouse ou foco de teclado, reservar o espaço adicional (offset de 68 para 258 px) também no workspace e no rodapé. A transição deve ser coordenada e não encobrir controles.
   - **Desktop compacto/tablet (901–1199 px):** usar drawer sobreposto com fundo/scrim e fechamento claro, em vez de reduzir a área do mapa até tornar os controles impraticáveis ou encobrir a lista silenciosamente. Fechar após navegação, por Escape e ao acionar o controle de fechamento; conservar foco acessível.
   - **Até 900 px:** preservar a navegação horizontal já existente; confirmar que os seletores hover/focus da sidebar fixa não reativam o drawer nesse breakpoint.
3. Implementar a expansão de forma consistente para mouse e teclado (`:focus-within` ou estado equivalente). Se houver drawer, expor estado via `aria-expanded`/`aria-controls`, manter ordem de foco e devolver foco ao controle que o abriu ao fechar.
4. Respeitar `prefers-reduced-motion`; a mudança de largura/posição não deve deslocar abruptamente o conteúdo nem deixar scrollbars órfãs.
5. Fazer verificação rápida de outras abas do Território Integrado, pois a sidebar e o workspace são compartilhados.

**Critérios de aceite:** em 1280 × 1100, lista e busca continuam visíveis durante expansão; a sidebar não cobre alvos de interação. Em 1024 × 768, o drawer é intencional, pode ser fechado e bloqueia interação atrás dele enquanto aberto. Em 390 × 844, a navegação horizontal não muda nem se expande como sidebar fixa.

### Etapa 3 — tornar o lote em foco mais perceptível sem contorno especial

**Achado coberto:** a sincronização funciona e centraliza o polígono, mas sua caixa era de aproximadamente 56 × 29 px num mapa de 744 × 553 px; o zoom chegou a 1000% por causa do limite específico de foco em 10×. Os lotes vizinhos e camadas DXF permanecem visualmente fortes.

**Implementação local (03/12/2026):** `fitGeometryToViewport` aceita `targetOccupancy`; o foco usa 0,45, mantém 24 px de margem, não força o piso de zoom manual se isso violar o enquadramento e respeita o limite máximo global. O acento `rgba(219, 39, 119, .88)` é compartilhado entre polígono e legenda. Vizinhos e o grupo DXF visível usam opacidade reduzida apenas enquanto há geometria focada; controles e polígonos permanecem interativos.

1. Executar esta etapa depois da Etapa 2: a largura final do viewport do mapa depende do comportamento da sidebar.
2. Em `IntegratedLotsWorkspace.tsx`/`mapLogic.ts`, substituir o limite rígido de foco `MAX_FOCUSED_LOT_ZOOM = 10` por enquadramento orientado ao viewport: definir uma ocupação-alvo do lote (ponto inicial recomendado: 40–55% da dimensão disponível que limita o ajuste), preservar margem suficiente para contexto e respeitar o limite global seguro de zoom (hoje 64×). Não aumentar o limite sem validar polígonos comuns, muito pequenos e alongados.
3. Se necessário, acrescentar à função de ajuste um parâmetro de ocupação/folga em vez de usar os 24 px de margem como único controle. A finalidade é tornar o lote reconhecível sem fazê-lo preencher todo o mapa nem cortar vértices.
4. Usar um preenchimento de foco mais contrastante e distinto do azul-esverdeado padrão e das cores das camadas — testar uma cor de acento quente como candidata. O preenchimento deve ser a distinção principal; **manter `stroke: none`, `stroke-width: 0` e `filter: none` para `.is-focused`**, conforme a intenção já implementada. A cor da legenda “Lote em foco” deve corresponder ao preenchimento.
5. Atenuar os polígonos não selecionados quando há lote em foco e, se a captura ainda estiver carregada, reduzir a competição das camadas DXF visíveis. Essa atenuação não deve desativar clique, navegação por teclado, seleção da lista ou controles das camadas. Sem lote em foco, restaurar a apresentação normal.
6. Preservar o estilo de `:focus-visible` para navegação por teclado: o foco de acessibilidade pode ter indicador próprio, sem converter esse indicador em contorno permanente do lote selecionado.

**Critérios de aceite:** selecionar pela lista ou pelo mapa centraliza o mesmo polígono; a dimensão maior da caixa do lote em foco fica visivelmente maior (alvo de 35–55% do viewport no ajuste típico), com contexto ao redor e sem cortes. O preenchimento se distingue claramente dos lotes e das camadas de fundo; o selecionado continua sem borda especial. Polígono, linha, dossiê e `aria-pressed` continuam sincronizados.

### Etapa 4 — legibilidade e semântica da legenda/métrica

**Achado coberto:** a legenda estava em aproximadamente 9 px e mostrava nomes técnicos; o indicador “0 Quadras da geometria DXF” podia parecer incompatível com `Quadras_Point · 57`.

**Implementação local (03/12/2026):** a legenda passa a usar fonte de 11 px, fundo mais opaco e região rolável (`max-height` responsivo com `overflow-y: auto`), alcançável por teclado e com foco visível. O texto orienta que visibilidade se controla no menu “Camadas”. O controle mantém os nomes de origem, quebra nomes longos e anuncia a contagem de elementos DXF com concordância de singular/plural. `getDxfLayerPresentationLabel` traduz aliases conhecidos — incluindo `Quadras_Point`, `Edificacoes`/`Edificações` e variantes acentuadas/não acentuadas de `Sistema_Viario` e `Rede_Hidrografica` — e usa o nome original aparado como fallback. A métrica não teve o cálculo alterado: seu subtítulo descreve valores distintos de quadra nos atributos dos lotes e quebra em várias linhas sem reticências. Uma regressão integrada verifica simultaneamente 0 referências de quadra nos atributos e 57 elementos DXF; a contagem DXF permanece baseada nos registros de entidades retornados.

1. Aumentar a tipografia da legenda de 9 px para pelo menos 11 px (alvo 11–12 px), mantendo contraste, fundo opaco suficiente e quebra de linha responsiva. Conferir todas as regras posteriores de `.integrated-lots-map-legend` para evitar que a cascata sobrescreva o tamanho ou corte itens; a regra atual limita altura e usa `overflow: hidden`, então não deixar camadas selecionadas desaparecerem sem indicação.
2. Criar uma função de rótulos de apresentação que normalize nomes conhecidos e preserve o nome original como fallback para camadas desconhecidas. Sugestões:
   - `Quadras_Point` → **Pontos de quadra (DXF)**;
   - `Sistema_Viario`/`Sistema Viário` → **Sistema viário**;
   - `N` junto à legenda → explicitar como contagem de **feições/elementos DXF**, sem chamar pontos de quadra de quadras cadastrais.
3. A métrica `blockCount` do módulo é calculada a partir dos valores distintos de `lot.block` (excluindo “Não identificado”), não da contagem de entidades DXF. Atualizar o subtítulo hoje apresentado como “da geometria DXF” para formulação fiel ao cálculo, por exemplo **“quadras identificadas nos lotes”** ou **“valores de quadra nos lotes”**; escolher a redação final verificando o significado funcional do campo `block`.
4. Garantir que o usuário possa entender simultaneamente **0 quadras identificadas nos atributos dos lotes** e **57 pontos na camada DXF**, sem sugerir que esses números usam a mesma fonte ou a mesma unidade.
5. Para muitas camadas visíveis ou viewport estreito, permitir quebra/expansão/rolagem acessível da legenda ou resumir itens adicionais com acesso ao controle “Camadas”; não cortar silenciosamente o conteúdo. Manter as camadas disponíveis no controle com seus nomes de origem e contagens.

**Critérios de aceite:** texto da legenda legível em desktop e mobile; nomes conhecidos traduzidos para termos úteis; nomes desconhecidos continuam identificáveis; contagens indicam feições/elementos; a descrição da métrica de quadras corresponde à fonte real e não contradiz visualmente a camada DXF.

## Testes de regressão e validação

### Testes automatizados

1. **`IntegratedTerritoryModule.test.tsx`:** adicionar uma consulta de lotes controlada por promessa pendente. Verificar que a tela permanece em carregamento, depois transita para sucesso com dados; cobrir também sucesso vazio e erro, se o estado de erro for acrescentado.
2. **`IntegratedLotsWorkspace.test.tsx`:** preservar testes atuais da sincronização de linha/polígono/dossiê, navegação por teclado, rolagem interna da lista e foco sem contorno. Atualizar a expectativa da cor do foco após a decisão visual; adicionar teste de atenuação dos não focados e da legenda/rótulos, sem remover a distinção de `:focus-visible`.
3. **`client/src/lib/mapLogic.test.ts`:** cobrir enquadramento de geometrias comuns, pequenas, alongadas e próximas aos limites; validar ocupação-alvo, margem, centralização, ausência de corte e limite máximo. Não testar somente o valor arbitrário do zoom — testar o resultado geométrico relativo ao viewport.
4. Rodar os testes direcionados e o conjunto completo, além de TypeScript e build estático.

### Inspeção visual manual

Fazer a inspeção em sessão autenticada, sem alterar dados, nestes viewports:

- 1280 × 1100 px — referência da auditoria;
- 1024 × 768 px — comportamento do drawer compacto;
- 390 × 844 px — navegação horizontal/mobile.

Em cada tamanho, verificar: hover e foco de teclado na sidebar; busca/primeira linha visíveis; seleção de lote pequeno e grande; seleção clicando no mapa; legendas com as camadas padrão e com várias camadas ativadas; lista vazia verdadeira; carregamento lento; leitura por teclado e redução de movimento. Comparar capturas “antes/depois”.

## Comandos de validação

Executar na raiz do repositório:

```bash
pnpm check
pnpm exec vitest run client/src/components/IntegratedLotsWorkspace.test.tsx client/src/components/IntegratedTerritoryModule.test.tsx client/src/lib/mapLogic.test.ts
pnpm test
pnpm build:static
```

Corrigir falhas introduzidas pelas alterações; registrar separadamente qualquer falha preexistente, sem reduzir silenciosamente o escopo dos testes.

## Integração e publicação

1. Manter o escopo em frontend; não gerar migrações nem executar SQL no Supabase.
2. Depois de todos os critérios e testes aprovados, criar PR para `main`, revisar alterações e checks do GitHub Actions.
3. Integrar em `main` e confirmar conclusão bem-sucedida do workflow do GitHub Pages.
4. Reabrir a URL publicada em sessão autenticada, repetir pelo menos a inspeção de 1280 × 1100 px e confirmar que o comportamento corresponde à captura local.
5. Reportar os quatro achados resolvidos, os testes executados e o resultado da publicação. Nenhuma publicação deve ocorrer antes de a revisão e os checks aprovarem.

## Checklist de aceite final

- [x] Sidebar não encobre a lista durante expansão; desktop compacto usa drawer com fechamento acessível; mobile mantém navegação horizontal.
- [x] Estado vazio não aparece enquanto a consulta está pendente; carregamento, erro, busca sem resultados e resposta vazia são estados distintos.
- [x] Seleção continua centralizando o lote e usa preenchimento contrastante, sem contorno especial permanente; polígonos vizinhos não competem visualmente.
- [x] Legenda tem pelo menos 11 px no desktop, usa nomes amigáveis para camadas conhecidas e não corta conteúdo sem aviso.
- [x] Métrica descreve os valores de quadra nos atributos dos lotes; elementos DXF têm unidade e contexto próprios.
- [x] Testes automatizados, TypeScript, build estático e inspeção visual local em 1280 × 1100, 1024 × 768 e 390 × 844 concluídos.
- [ ] Revisão/integração remota em `main`, checks do Pages e inspeção autenticada após publicação.
- [x] Supabase e dados permanecem inalterados.
