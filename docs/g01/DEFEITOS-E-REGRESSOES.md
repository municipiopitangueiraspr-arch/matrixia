# Registro de investigação — G01
A referência externa é main c5d4adceb202c7ec73ef9993edea9a7542dd874e. Os logs vermelhos, pilotos e checkpoint inicial estão preservados. Não alteramos migrations históricas nem a nota lacrada.
| Ocorrência | Reprodução e causa | Correção | Casos permanentes para contrastar |
|---|---|---|---|
| Governança apenas abria módulos, sem uso do pedido natural | main anterior: MiaDestinationView encaminhava gov.* sem levar entidade/atribuição | componente guiado no hall, intenção como pista não autorização, consulta de identidade | G03 G04 G05 G07 G10 |
| Possível repetição/confirmação obsoleta | API antiga salvava com o snapshot em memória; alteração concorrente não era ligada ao resumo | revisão vinculada ao draft, chave de estado, wrapper SQL transacional e lock atual, reconciliação | G54 G55 G56 G58 G59 |
| Diretório limitado a 500 | list_users_v2 tem LIMIT 500 no próprio SQL. Ausência não é conclusiva quando truncado | estado de incompletude, bloqueio seguro | G09 G10 G13 G14 G15 |
| UI de role/lotação sem nome acessível exato | teste inicial não encontrou Papel; label implícita com select e várias opções | nomes explícitos, campos pesquisáveis e foco | G25 G26 G28 G29 G30 |
| Clique/tap no compositor em touch | tablet/celular: ao perder foco o layout do compositor se movia, clique na ação escapava | pointerdown mantém foco; click usa submit com preventDefault; Enter preservado | G03 G04 G05 G07 G42 |
| Voltar ao hall perdia atividade | checkpoint inicial descartava draft; teste do hall anterior exigia estacionar | manter componente montado e oculto, invalidar revisão, retomar com consulta; resultado concluído encerra | G46 G50 G51 G52 G63 G64 |
| Campo de autorização em texto / relato | risco de converter condição em execução | interpretação só orienta, confirmações por botão ligado à revisão, nenhuma ação por texto | G47 G48 G49 G50 G53 G54 |
| Janela de concorrência / permissão | estado do catálogo e grant podia mudar entre leitura e gravação | validação server-side no mesmo lock/row locks, sem fallback RPC desprotegido; escopo delegado revalidado | G26 G27 G39 G41 G44 G45 G58 |
| Inclusão de capacidade nova para secretário | teste anterior de privilégios reprovou o novo identificador de capacidade | reuso da capacidade health-grants confirmada, sem ampliação | G39 G40 G41 G42 G43 |
| Credenciais e estado local | persistência legada de rascunho sem namespace em updateJourney; recuperação não deve revelar senha | namespace por usuário, retaguarda efêmera dentro da MIA, limpar no logout, senha efêmera protegida | G21 G22 G23 G24 G46 G64 |
| Infra navegador | /usr/bin/chromium apontava para binário ausente; Vite middleware após roteamento retornava HTML | Chromium 131 gratuito, plugin middleware antes dos internos, base / | G07 G17 G18 G61 G62 |
| Infra fixture Edge | Supabase client expõe getter functions; mock da instância não interceptava invoke | objeto fixture explicitamente substituído; URL externa bloqueada; VM executa handler real com transportes sintéticos | G09 G18 G20 G24 G59 G62 |
A correção do código não equivale a certificação em Supabase real. Concessão clínica permanece independente da S06R8.
