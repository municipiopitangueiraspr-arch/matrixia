# Saúde S02 — Cadastros canônicos
Prefeitura Única. Reaproveita o modelo e as regras de identidade, domicílios, famílias, transferências e história do ACS legado sem importar seus registros, permissões ou migrations históricas.

## Quatro jornadas
- Cidadãos: nome, nome de preferência, nascimento, filiação, sexo, raça/cor, nacionalidade, município de nascimento, telefone, e-mail, CPF/CNS com validação de dígitos, revisão explícita de identidade e homônimos, registro pendente sem documento. Não consulta Receita Federal ou CADSUS.
- Domicílios: lote e edificação da base compartilhada, identificação da unidade, endereço, condições habitacionais e saneamento, moradores declarados. Exige conferência de uso residencial/misto; não presume vínculo por geometria. Depende do mapa publicado e compartilhado.
- Famílias: responsável, parentescos, pessoas existentes, residência opcional pendente, inclusão, transferência, saída, troca do responsável e histórico de residência. Não apaga pessoas ao encerrar família.
- Profissionais: aproveita a pessoa e conta institucional existentes, lotação na unidade/equipe/microárea S01, CBO, carga horária e encerramento com histórico. Associação profissional não concede permissão clínica.

## Contrato e proteção
A API pu-governanca aplica os contratos S02 à instalação PU. Administrador e secretário de Saúde, conforme competência atual validada no backend; não abre acesso ao prefeito, secretário de outra pasta, usuários operacionais ou visitantes. Migração aditiva, RLS existente preservada, históricos e recibos privados. Recibos idempotentes por intenção; revisão explícita em vez de sobrescrever estados antigos; datas civis da instalação.

Os registros sociais/clínicos completos do e-SUS, atendimento de ACS por microárea, prontuário e exportação oficial são etapas seguintes, não simuladas nesta versão. Sem integração CADSUS/RNDS. Testes usam somente dados sintéticos.
