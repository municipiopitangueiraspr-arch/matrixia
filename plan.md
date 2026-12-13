

# Reconstrução integral do módulo de Atas, Saldos e Pedidos

## Objetivo
Transformar Administração e Finanças em um catálogo real de módulos, preservando Consulta e Detalhe e adicionando Cadastro, Saúde, Saldos/Consumo, Carrinho, Pedidos/Aprovações, Relatórios e FAQ, sempre usando o Supabase ativo como único backend. Aditivos ficam fora do frontend desta Central e seguem preservados no backend para avaliação em módulo separado.

## Arquitetura nova
`Home.tsx` encaminhará para `AdministrationModules`, que apresenta entradas independentes. `ProcurementOperationsModule` será o shell autenticado do domínio, carregando `loadAtasWorkspace()` uma vez e encaminhando a navegação para páginas em `client/src/components/procurement/`. O domínio reutilizará tipos/helpers de `lib/atas.ts` e uma camada de ações em `lib/atasOperations.ts`, usando exclusivamente RPCs e RLS do Supabase.

O Cadastro usará o fluxo autorizado de documento/importação/revisão/publicação existente e uma RPC transacional para criar ata e itens, sem inserts diretos no frontend. Pedidos, aprovações, entregas, estornos e saldos chamarão RPCs existentes. Relatórios serão derivados dos dados reais carregados, com exportações client-side sem persistir dados paralelos.

## Design
- **Painel administrativo editorial** (probabilidade 0,04): densidade alta, navegação lateral e tabelas operacionais.
- **Prisma municipal** (probabilidade 0,06): cartões suaves, muitos indicadores e gradientes.
- **Caderno de conformidade** (probabilidade 0,05): superfícies claras, bordas, tipografia documental e estados explícitos.

Escolha: **Caderno de conformidade**. Branco e azul-petróleo servem à leitura documental; âmbar marca risco e verde marca estados aprovados. Cada tela terá título, escopo, indicadores, filtros e ações explícitas; nenhum estado vazio será decorativo. A navegação lateral representa o catálogo e o cabeçalho mantém o contexto da Secretaria.

## Estrutura nova
- `client/src/pages/Home.tsx`: catálogo e estados de entrada.
- `client/src/components/ProcurementOperationsModule.tsx`: shell, carregamento e navegação interna.
- `client/src/components/procurement/*.tsx`: páginas independentes.
- `client/src/lib/atas.ts`: tipos/carregamento compartilhados.
- `client/src/lib/atasOperations.ts`: RPCs, CSV e operações do domínio.
- `supabase/migrations/*compras_atas_cadastro.sql`: autorização, auditoria e criação transacional de ata/itens.

## Segurança do upload documental — item 1 das pendências
O fluxo de documentos da Central usa um ciclo explícito em três fases: pré-registrar metadados como `PENDENTE_UPLOAD`, enviar o objeto ao bucket privado e finalizar como `DISPONIVEL` somente depois de confirmar que o objeto existe. Em falhas, o cliente tenta remover o objeto enquanto a linha pendente ainda autoriza essa compensação e cancela a linha apenas quando o objeto não existe; pendências não aparecem nas consultas nem podem ser baixadas. O caminho inclui município, tipo e identificador da entidade. A RPC valida que atas, pedidos, entregas, ocorrências e estornos pai existem e pertencem ao município do usuário, sem retirar do backend a aceitação já existente de aditivos. Policies permissivas legadas do bucket são substituídas por regras que consultam o metadado documental e o estado do upload; tamanho máximo fica alinhado a 25 MiB. Os dois pontos de upload da interface usam o helper compartilhado em `client/src/lib/atasOperations.ts`; a leitura continua no contrato `compras_documentos_modulo` com filtro de estado.


## Item 2 — auditoria da importação e retry idempotente
`compras_atas_importacoes` deve emitir um evento na trilha canônica em inserções e alterações reais de conteúdo/relacionamentos (`documento_id`, `ata_id`, `dados`, `itens`, `pendencias` e autor de criação). Transições que alterem somente `status` permanecem no legado `atas_historico`; se uma mesma gravação mudar conteúdo e status, a trilha canônica registra o estado completo e o trigger legado não repete o evento. Isso preserva a consulta histórica existente sem duplicar a mesma gravação em dois históricos.

As operações de criação/revisão/publicação de importações, recebimento, conciliação de consumo e encerramento recebem wrappers transacionais com chave UUID de requisição. A chave é escopada por município, usuário e operação; a mesma chave e payload retorna exatamente a resposta original sem novo efeito; reutilizar a chave com payload diferente é recusado. A interface reutiliza a chave em retry automático de falha de transporte/servidor e mantém a mesma chave enquanto o usuário repetir a mesma solicitação na sessão atual. A aprovação conserva seu contrato idempotente já existente. Homologações autenticadas seguem reservadas para a rodada final.


## Catálogo inicial — Segurança Pública e Trânsito
A nova tela será um catálogo visual isolado em `client/src/components/SecurityTransitModules.tsx`, seguindo o shell e os cards reutilizados pelos catálogos recentes. `Home.tsx` fará a navegação a partir da Secretaria, retornará ao dashboard e encaminhará o atalho compartilhado para a Central de Compras, preservando o retorno ao catálogo de origem. Oito entradas próprias serão agrupadas em Segurança cidadã e prevenção, Proteção e Defesa Civil, Trânsito e segurança viária e Articulação institucional. Cada card próprio exibirá “Não ativado” e “Catálogo inicial · disponibilidade futura”; acioná-lo apenas informará que não há fluxo disponível.

A interface e `docs/seguranca-publica-transito-pesquisa.md` registrarão as condições locais e limites de competência. Não criar formulários, persistência, dados, fixtures, importação, integrações, alterações de banco ou novas rotas. O padrão visual existente será preservado, com acento azul-ardósia e responsividade derivada dos catálogos atuais.


## Catálogo inicial — Secretaria de Planejamento e Urbanismo
A tela será um componente visual isolado em `client/src/components/PlanningUrbanismModules.tsx`, integrado a `Home.tsx` pelo card da Secretaria. Seguirá o padrão institucional e responsivo dos catálogos recentes: quatro grupos, oito cards próprios marcados como não ativados e um atalho para a Central compartilhada de Gestão de Saldos, Pedidos e Entregas. Os cards somente explicarão o escopo e as condicionantes; não terão formulário, fluxo, leitura ou escrita de domínio. O retorno da Central restaurará o catálogo de Planejamento e Urbanismo, e o botão de voltar retornará ao dashboard.

Grupos aprovados: **Planejamento e participação** (Plano Diretor e marcos de planejamento; Participação e Conselho da Cidade); **Ordenamento territorial e parcelamento** (Zoneamento, perímetros e parâmetros urbanísticos; Parcelamento, desmembramento e remembramento); **Edificações e licenciamento urbanístico** (Aprovação de projetos e atos edilícios; Regularização edilícia, vistoria e habite-se); **Informação territorial e habitação** (Mapas e estudos territoriais; Habitação de interesse social e REURB). Camadas e estudos não criarão uma base duplicada de lotes ou endereços: o cadastro territorial canônico permanece no núcleo compartilhado Território Integrado. Zoneamento e atos edilícios não duplicarão obras e engenharia, trânsito, meio ambiente, gestão de compras ou cadastros pessoais.

A pesquisa local será registrada em `docs/planejamento-urbanismo-pesquisa.md`, distinguindo normas publicadas de registros/projetos sem prova de promulgação ou operação. O texto e a tela indicarão que as LCs 027/2026 e 028/2026 são referências atuais de perímetro e parcelamento e que a LC 028/2026 revogou a LC 020/2023. Nenhum conselho, SIG/CTM, protocolo digital, canal, programa, serviço ou integração será tratado como operacional sem confirmação. A MatrixIA começa com zero dados de negócio e sem importação histórica; esta entrega não altera Supabase, não cria fixtures e não persiste dados.


## Catálogo inicial — Secretaria de Administração e Finanças
A tela atual em `Home.tsx` apresenta somente a Central compartilhada. Ela será substituída por um componente isolado em `client/src/components/AdministrationFinanceModules.tsx`, preservando o card da Secretaria no dashboard e os callbacks de retorno/logout. A Central continuará sendo o único acesso operacional existente e permanecerá acessível por atalho que retorna ao catálogo pelo comportamento atual de `returnFromMinutes`.

O catálogo exibirá oito cards futuros em quatro grupos: **Planejamento e orçamento** (PPA, LDO e LOA; Execução, programação financeira e tesouraria); **Contabilidade e prestação de contas** (Contabilidade pública e demonstrações; Relatórios fiscais e prestação de contas); **Gestão de pessoas** (Gestão da vida funcional; Folha, remuneração e encargos); **Transparência e patrimônio** (Transparência fiscal e acesso à informação; Patrimônio e inventário de bens). Todos os cards futuros exibirão “Não ativado” e “Catálogo inicial · disponibilidade futura”; clique algum não iniciará fluxo nem consultará dados. O atalho compartilhado preservará a Central de Gestão de Saldos, Pedidos e Entregas sem duplicar atas, saldos, compras, pedidos, aprovações, recebimentos, entregas, relatórios ou auditoria.

`docs/administracao-financas-pesquisa.md` registrará evidências locais, a LDO de 2027, referências federais e estaduais e incertezas sobre sistemas/competências. A interface não afirmará que sistemas SIAFIC, RH/folha, contabilidade, patrimônio, estoque, controle interno ou processos internos estão em operação. Não criar formulários, persistência, dados, fixtures, importação, migrations, integrações, tabelas ou alterações no Supabase. Preservar o início com zero dados e o isolamento municipal/tenancy presente no código; eventual etapa futura de pessoal deve referenciar Pessoa compartilhada e restringir dados remuneratórios. O visual reutilizará o padrão dos catálogos atuais com acento azul, responsividade e estados futuros explícitos.


## Padronização visual do acesso compartilhado às secretarias
O atalho para **Gestão de Saldos, Pedidos e Entregas** deve aparecer em cada uma das onze secretarias como um grupo próprio **Gestão e Integração**, com o cartão externo azul e o módulo dentro do grid interno, seguindo o padrão visual já usado na Secretaria de Assistência Social. `SharedCentralGroup.tsx` centraliza esse invólucro para os catálogos cujos atalhos hoje são renderizados separadamente. Os catálogos com grupo próprio no array preservam esse layout; Cultura mantém Obrigações e Prestação de Contas dentro da seção, e Saúde passa a oferecer também o atalho compartilhado. O retorno da Central deve restaurar a secretaria de origem, sem alterar o caminho de voltar ao dashboard ou o logout. A mudança é exclusivamente de interface e navegação: sem alterar Supabase, dados, tabelas, migrations ou operações de domínio.

## Gestão de Saldos, Pedidos e Entregas — jornadas operacionais assistidas
A Central de Compras passa a abrir na **Mesa de trabalho** (`balcao`), no mesmo padrão do Balcão da Biblioteca: a operadora escolhe a tarefa e o sistema conduz uma pergunta por vez, confere as pré-condições das RPCs antes de avançar, mostra o resumo do efeito, exige confirmação explícita e só então grava. As telas existentes (saldos, pedidos, pendências, carrinho, cadastro, relatórios) permanecem como retaguarda e chamam as mesmas RPCs, com auditoria, permissão municipal e idempotência inalteradas.

`client/src/lib/procurementJourney.ts` concentra o contrato serializável (`journeyId`, `type`, `step`, `ids`, `data`, `status`, `expiresAt`, `events`), a persistência em `sessionStorage` (`matrixia:compras:jornada-ativa`) com retomada de 120 minutos, o catálogo de onze jornadas (saldo, ajuste, reconciliação, pedido, aprovação, entrega, consumo, encerramento, estorno, cancelamento e pendência), as regras puras de saldo (piso = reservas ativas + consumo conciliado; teto = contratado), o progresso do pedido por item, os riscos por finalidade, o resumo da mesa, as buscas sem acento e a tradução das mensagens reais das RPCs em causa, solução e atalho. `client/src/lib/procurementService.ts` isola as chamadas transacionais por trás de uma interface injetável, o que permite testar o console com serviço simulado.

O console (`components/procurement/journeys/`) mostra a conversa, a trilha de passos, a ficha da jornada e cartões de restrição com atalho para a jornada correta; o recibo exibe protocolo, resumo e próximo passo recomendado. Saldos, pedidos e pendências abrem a jornada já contextualizada (item, pedido ou ocorrência), e a Home passa a entrar direto na mesa de trabalho. Nenhuma migration, tabela, RPC ou dado foi criado ou alterado; a documentação da entrega, as regras e as lacunas assumidas estão em `docs/central-compras-jornadas-operacionais.md`.


## Central de Compras — entrada única na Mesa e plano de ação
A Central passa a abrir sempre na **Mesa de trabalho**, inclusive quando um ponto antigo pede a tela `"inicio"`: o módulo normaliza essa entrada para `"balcao"` e a Visão geral permanece na navegação lateral como retaguarda. O cartão da Secretaria de Administração e Finanças, que forçava `"inicio"`, foi corrigido, e o botão **Reconciliar** da Saúde das Atas passou a abrir a jornada de reconciliação em vez de chamar a RPC sem confirmação.

`docs/central-compras-plano-de-acao-jornadas.md` registra a cobertura atual das onze jornadas, as lacunas restantes (envio para aprovação, ajuste de itens, resposta a devolução, carrinho duplicado e cadastro de ata) e o roadmap em cinco ondas: fechar o ciclo do pedido; unificar carrinho e cadastrar ata; escala e paginação server-side; experiência operacional (fila, link direto, permissões, acessibilidade e mobile); e confiança (protocolo real, auditoria visível e testes ponta a ponta).

## Texto visível dos catálogos e módulos
As telas das secretarias e os pontos de orientação compartilhados não devem exibir metatexto de implementação, status de protótipo, teste ou homologação. Os catálogos usam nomes e descrições profissionais das áreas de gestão, sem afirmar como existentes sistemas, convênios, conselhos, programas, canais ou serviços municipais sem fonte confirmada. A tela Território começa sem registros fictícios pré-carregados; nenhum dado ou schema do Supabase é alterado por esta padronização.
