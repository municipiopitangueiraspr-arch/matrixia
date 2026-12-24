# Fase 6D — Progresso cadastral derivado

Migration `20261224040443_acs_progresso_cadastral.sql`.
A confirmação da quantidade física de domicílios por edificação
residencial exige contagem explícita e declaração de conferência.
O servidor verifica o conjunto de IDs ativos e guarda revisão
privada e imutável. Inclusão de outra unidade invalida a
conferência, mesmo depois de mapa verde. Não presume que o primeiro
domicílio representa toda a edificação.

Etapa 1: todas as edificações aplicáveis conferidas, domicílios
ativos com revisão domiciliar 2 e soma dos integrantes declarados
das famílias igual ao número de moradores declarado. Etapa 2:
etapa 1 completa, todos os vínculos individuais ativos e
canônicos correspondem à quantidade por família, responsável ativo
e nenhuma revisão de identidade ou relato pendente. Edificações não
residenciais são excluídas; edifício não classificado bloqueia verde,
não é contado como domicílio vazio. Lote não residencial:
não aplicável, cinza escuro. Sem aferição: cinza; parcial: laranja;
concluído: verde. O mapa continua sem dados pessoais ou nomes;
somente projeções por lote.

A interface do mapa consulta a lista de domicílios na edificação
com conexão, solicita quantidade conferida e confirmação explícita,
e atualiza a projeção. A confirmação não cria nenhum domicílio,
família ou pessoa. A regra verifica os requisitos internos já
implementados, não equivale a validação de transmissão e-SUS.

`npm run test:acs-progresso` no diretório scripts/territorio-fase1
executa 11 verificações sintéticas: sem cadastro, parcial, contagem
divergente, conferência, etapa 1, etapa 2, classificação não
resolvida, invalidação por nova unidade, isolamento e acesso
privado. 6 pgTAP de metadados fornecidos para homologação.
Nenhuma alteração remota.
