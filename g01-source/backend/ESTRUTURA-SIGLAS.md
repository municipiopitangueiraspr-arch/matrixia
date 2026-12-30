# Estrutura: códigos internos e siglas

Migration remota Prefeitura Única: 20261230202946_g01_estrutura_siglas, aplicada e verificada. Preserva todos os códigos, vínculos, RLS e políticas existentes; adiciona sigla e valores padrão de código no banco. Siglas existentes não são inventadas (campo nulo até cadastro/ajuste autorizado). A sigla deve ter 2–16 caracteres, começando por letra, e é normalizada em maiúsculas. Unicidade: secretaria global, departamento na secretaria, unidade dentro de seu departamento ou diretamente na secretaria.

A Edge Function pu-governanca versão 2 foi implantada com JWT mantido, mesmo entrypoint e parser DXF; as únicas alterações no serviço são a projeção de siglas e as três operações de cadastro da estrutura. O código não é aceito do frontend: PostgreSQL gera o identificador e o serviço registra o resultado na auditoria. Nenhuma conta ou registro real/fictício foi criado pelo Dot no ambiente remoto. Atualize o Pages antes de cadastrar uma nova estrutura.

Teste independente: `PGLITE_MODULE=/caminho/para/@electric-sql/pglite/dist/index.js node backend/tests/structure-acronyms.mjs` em base descartável. Frontend: `npm test`.
