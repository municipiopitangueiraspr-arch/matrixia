# G01 — Meu Perfil e contextos

Backend autorizado: Prefeitura Única. A migration 20261230195825 (`g01_mia_profile_and_contexts`) já consta no histórico remoto; esta cópia preserva a versão aplicada, não é uma solicitação para reaplicá-la. A função pública `mia_profile_g01(uuid,jsonb)` já existe; as tabelas de perfil e lotações ficam em `pu_entry`, com RLS e sem acesso direto de anon ou authenticated. O frontend usa exclusivamente a sessão normal do usuário e o contrato existente.

- O titular pode alterar nome de preferência, telefone e foto JPEG reencodificada de até 90.000 caracteres. Nome cadastral, cargo, lotações, papéis e jornadas são institucionais.
- A administração usa os vínculos existentes, associa departamentos da própria secretaria e define cargo. Não cria permissões de jornada: o catálogo continua vazio nesta etapa. Remoção de lotação com jornadas existentes não é oferecida.
- Troca de contexto seleciona uma lotação retornada pelo servidor para organizar a experiência. Isso não concede, revoga ou substitui a autorização do backend. As ações administrativas continuam sujeitas às verificações do servidor existentes. Futuras jornadas precisam de validação de contexto própria.
- A prévia pública é explicitamente fictícia e não acessa o banco. Testes de interface usam fixtures isoladas, sem credenciais externas.
- Teste do contrato em PGlite descartável: `PGLITE_MODULE=/caminho/para/@electric-sql/pglite/dist/index.js node backend/tests/profile-contract.mjs`. Nenhum registro real é alterado. Validação manual autenticada final pelo Renan.
