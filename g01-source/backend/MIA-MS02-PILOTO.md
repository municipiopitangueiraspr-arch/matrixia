# MIA — piloto de texto MS02

O ambiente Prefeitura Única permanece único. As funções de Governança e Saúde existentes não são alteradas por este piloto. `pu-mia-chat` verifica a sessão Auth, consulta o contexto e os resumos canônicos usando a própria sessão do servidor e obtém uma intenção estruturada via fila privada. `pu-mia-worker` executa somente a fila de inferência; não recebe acesso ao banco, credenciais administrativas, resultados de consultas clínicas ou operações de negócio.

Migração incremental `20270101172237_mia_text_pilot_queue.sql`: três tabelas privadas com RLS, sem acesso aos papéis anon/authenticated. Registre apenas identidades sintéticas, com validade; o trabalhador deve ter uma identidade Auth dedicada, sem vínculo e sem jornadas operacionais. A autenticação do trabalhador é distinta da autenticação do servidor. Não utilize a conta de TI, prefeito real nem service_role no Colab.

Use o script `mia-lab/colab-worker.py` com Qwen 3.5 4B já instalado no Ollama local do Colab. A chave publicável e a credencial fictícia são solicitadas interativamente. Nenhum túnel público; o Colab faz chamadas HTTPS à função autorizada. Sessão limitada a uma hora. O motor não fica disponível após a interrupção do runtime; a interface distingue esta indisponibilidade e mantém as jornadas normais.

A MIA só interpreta e seleciona os resumos apresentados. O servidor devolve dados atuais, autorizados, não resultados inventados pelo modelo. Não há execução, SQL gerado pelo modelo, voz, SAM ou consulta de paciente individual neste piloto. Não é homologação para dados reais.

A implantação deve publicar somente as novas funções `pu-mia-chat` e `pu-mia-worker` com JWT ativo, e a interface. Não é necessário redeploy da `pu-governanca`. A migração incremental e as novas funções podem ser observadas sem afetar as demais jornadas.
