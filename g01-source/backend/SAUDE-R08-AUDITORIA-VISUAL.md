# MatrixIA PU — R08 | Auditoria da experiência visual
Data: 31/12/2026–01/01/2027, horário municipal. Escopo: Governança, Espaço MIA e Saúde. Sem alteração de regras de negócio, direitos, dados, DXF ou contratos do banco.
 
## Metodologia
Abertura pela interface gráfica das sessões remotas já autenticadas de ACS, ACE e secretário fictícios. Essas sessões haviam sido abertas antes da última publicação e são evidência de problemas da versão anteriormente carregada, não homologação autenticada da R08. Repetição em Chromium com componentes React reais da candidata, fixtures sintéticas e sem acesso externo. Cenários separados por papel, em 1365×900 (desktop), 1080×820 (tablet horizontal), 820×1080 (tablet vertical), 390×844 (celular). Avaliação de acesso aos controles, hierarquia, legibilidade, estados, contraste, toque, mapa, retorno ao contexto, layout sem overflow e erros de renderização.
 
## Achados e decisões
| Gravidade | Achado observado | Correção/critério |
|---|---|---|
| Alta (UX) | Ao retomarem a aba, ACS e ACE podiam receber novamente o aviso verde de uma gravação anterior. Rascunhos retomados também eram apresentados como sucesso. | Consumir o aviso conforme seu encerramento, limpar confirmação transitória na ocultação e classificar retomada como informação e descarte como atenção. Operação/regras e recibos preservados. |
| Alta (UX de campo) | Lote sem domicílio era laranja inclusive quando classificado como terreno vazio/comercial. O filtro confundia estado territorial com cadastro incompleto. | Cinza para uso não residencial já classificado, verde para domicílio vinculado, laranja tracejado apenas para classificação pendente ou residencial/misto sem domicílio. A seleção/mapa/lista continuam sincronizados, nenhum dado alterado. |
| Média | A MIA podia encaminhar o ACE ao mapa quando ele queria resolver a pendência, exigindo mais uma ação. | Link de pendências abre a aba existente, com a mesma competência e revalidação do servidor. |
| Média | Contador nas abas tinha um segundo fundo azul dentro do aviso laranja. | Ícone e número usam a cor semântica única, sem sobreposição. |
| Média | Na mesa de trabalho as jornadas se comprimiam em cartões estreitos no desktop/tablet deitado; sobrava espaço nas laterais. | Busca mantém dimensão central; cartões podem ocupar até 940px, com largura mínima melhor, mascote discretamente menor em telas baixas. |
| Média | O relatório usava a mesma cor nos dados disponíveis e indisponíveis. Os detalhes de preparo tinham alvos pequenos em tablet. | Cinza para indisponível/não conferido, laranja para preparo pendente/contagem positiva de pendências, alvo táctil maior. Sem transformar ausência em zero, sem mudar faixa epidemiológica. |
| Média | O fundo da imagem da cidade criava um retângulo branco visível sob as telas operacionais. | Integração da ilustração ao fundo, com mistura de cor, preservando a identidade visual. |
| Média | O campo de busca territorial utilizava terminologia de DXF (“elemento”). | Rotulagem específica de ACS e ACE em linguagem de lote, sem inventar endereço ou alterar a chave cartográfica. |
| Baixa | Alguns controles secundários de navegação/cartografia eram menores que 44px no tablet horizontal. | Aumentar alvos táctis dos controles de governança e ferramentas de mapa sem inflar as ações no desktop. |
 
## Parecer por papel
- ACS/ACE: mapa como superfície principal, foco por busca, zoom/pinça, filtro e lista alternativa; detalhe visível lado a lado em paisagem, rolagem até a ficha em retrato. Não confundir cadastro ausente com lote não residencial. Agenda a um clique; próximos testes com agentes reais apenas sob homologação de Renan.
- Recepção e triagem: filas, busca de paciente e ação principal próximas ao topo; distinção visual de aguardando/recebido/atendido; preservar ações específicas e painel por nome. 
- Médico e equipes multiprofissionais: telas clínicas priorizam paciente, atividade e confirmação; odontograma segmentado e fichas com navegação explícita; manter privacidade e não induzir classificação clínica por cores operacionais.
- Farmácia e vacinação: priorizar fila, estoque/lote ou imunobiológico; confirmação visual somente após recibo. 
- Regulação, exames, transporte, vigilâncias: fluxo de lista, detalhe, formulário, retorno ao contexto, indicadores de estado. Não considerar registro indireto como produção oficial.
- Secretário: relatórios e pendências devem ser ponto de entrada, sem obrigá-lo a pesquisar cada indicador. A visão é utilizável, mas ainda não é o painel executivo do SAM.
- Governança admin: manter lista principal, filtros, estado por cor/texto e abertura contextual; sem criar nova permissão. 
- Prefeito: fixture com o catálogo padrão de um prefeito sem atribuições operacionais mostra uma mesa acolhedora, porém vazia de informação gerencial. Não é uma experiência executiva suficiente. Recomendo futura visão de indicadores agregados, sem dados pessoais e com fonte declarada, via SAM e autorização explícita; não fabricar indicadores nem habilitar acesso por CSS nesta auditoria.
 
## Evidências
Réplicas gráficas da interface real (não tela estática): 72 capturas ACS/ACE, 48 Governança/MIA/secretário/prefeito, 68 UBS, 32 clínica/farmácia/vacinação/odonto/multiprofissionais, 32 cadastro e 144 regulação/exames/transporte/epidemiologia/vigilância sanitária, total **396** capturas finais de rodada. Incluem 4 formatos e interações verificadas; pequenas alterações de rótulo/estilo posteriores foram reconferidas nos respectivos componentes. As quantidades não equivalem a usuários reais nem certificação. Os cenários do prefeito são somente de laboratório.
 
## Limites
Não se trata de homologação clínica, legal, e-SUS, LGPD ou produção. Autorizações existentes permanecem no backend. A equipe precisa fazer a prova autenticada da versão publicada usando dados fictícios. Não se conclui nesta revisão a implantação de um painel executivo ou o censo sintético integral da cidade.

Regressão de release: 54 verificações PASS, TypeScript e build concluídos. Um teste de renderização em JSDOM inicialmente apresentou espera insuficiente sob execução gráfica concorrente; a espera passou a aguardar o DOM efetivo, sem reduzir as asserções, e a suíte completa foi reexecutada com sucesso.
