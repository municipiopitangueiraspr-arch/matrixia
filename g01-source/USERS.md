# Governança — gestão de usuários · candidata cumulativa
Interface vinculada à Prefeitura Única. A origem funcional é a G01 de matrixia; destino proposto MIA. As cinco migrations candidatas, a Edge e a interface estão no pacote para revisão isolada. Nenhuma foi aplicada remotamente.

Lista de contas: filtros nome/login, secretaria, unidade, papel e situação; estados mutuamente exclusivos, reservas e redefinições em conferência distinguíveis. Perfil administrativo exibe nome oficial, cargo, dados de vínculo e login; não confunde campos pessoais omitidos pela API com dados ausentes. Meu Perfil preserva edição própria.

Cadastro guiado sem envio de e-mail, reserva com identidade pré-alocada pelo servidor, verificação do provedor e recibo municipal. Reserva antiga sem prova permanece para revisão, sem associação pelo login. Senha somente em memória, nunca registrada em eventos. A troca provisória é obrigatória.

Edição de nome cadastral, reset de senha, suspensão/reativação, transferência e gestão de vínculos, histórico individual paginado. Resultados de gravação confirmados distinguem falha de releitura de resultado desconhecido. Retomada é explícita e autorizada no serviço. Vínculos independentes preservados; uma transferência não transporta jornadas. Atribuições anteriores bloqueiam retirada/transferência ou reativação quando necessário e não são sobrescritas pelo cadastro de departamento.

Não implementados nesta rodada: conta sem papel, edição de login, busca por cargo em massa, filtro exato por departamento independente da unidade, matrícula, e-mail institucional, último acesso, delegação aos secretários ou catálogo/atribuições de jornadas. Mantém a cardinalidade institucional existente. Nenhum botão para funcionalidade futura. Visita guiada usa dados fictícios e não grava.

Validações e limitações no parecer cumulativo: frontend, serviço PGlite, funções provider no GoTrue local. Runtime Edge completo, navegador visual desktop/tablet/mobile e homologação real pendentes. Não publicar sem auditoria.

R3: origem funcional explícita, histórico de vínculos e origens (sem inferir lotações históricas), exceção de papéis exclusivamente globais, revisão de ativação e transferência administrativa de pendências por perda comprovada de competência. Native/run.sh comprova integração real local com Auth, PG, HTTP e PostgREST, inclusive UI JSDOM; não substitui Deno Edge/visual real. Consultar parecer e contrato R3.
