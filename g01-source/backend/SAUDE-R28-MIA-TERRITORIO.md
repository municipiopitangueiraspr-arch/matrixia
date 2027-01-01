# Saúde R28 — Agenda territorial por data civil

A agenda da MIA de cada ACS/ACE agora distingue atividades em atraso, de hoje e futuras, sem criar outra agenda nem acessar registros pessoais para produzir o cartão.

- `acs_work_summary`: atividade exclusiva da jornada territorial/visitas, com os mesmos predicados da agenda de retornos, autor, microárea vigente, vínculo canônico e mapa compartilhado vigente. Contagem agregada de retornos pendentes por data.
- `ace_work_summary`: atividade exclusiva do ACE territorial, nunca entomologia. Mesma elegibilidade de retornos de inspeção e ciclos de coleta úteis na agenda da microárea/unidade. Contagem separada por retorno e coleta. Sem identificação de lote, pessoa, família, ponto ou amostra na resposta.
- O dia civil vem da instalação municipal. Se não houver lote vinculado na versão cartográfica atual, retorna estado explícito de configuração pendente em vez de zero. Mapa/escopo não confirmado, camada indisponível ou revogação continuam impedindo a operação.
- Contagens usam as mesmas consultas canônicas, não dupla persistência. Nenhuma migration, grant, alteração do DXF ou regra clínica.
- MIA conserva escolha explícita de microárea quando houver múltiplas competências; não agrega áreas. Atualiza no foco/visibilidade e a cada 30 segundos visível; fonte indisponível é apresentada como falha, não como zero. Cartão neutro para só futuros ou agenda vazia confirmada, laranja para vencidos/hoje/configuração requerida.
- O atalho abre a agenda existente. Dentro da agenda, grupos Atrasados / Hoje / Futuros / Data a conferir, com ícone e texto. Nenhuma tarefa fica oculta; não exige novo clique para encontrá-la. Mantidas as ações de registrar retorno/inspeção/coleta, reprogramar e cancelar com os controles vigentes.
- A navegação e mapa original permanecem intactos. A classificação é operacional de data, não diagnóstico ou decisão automática.

Testes sintéticos incluem zero confirmado, data de hoje, data passada em fixture histórica do laboratório, reprogramação, conclusão efetiva e retorno/coleta em separado. O ensaio remoto exige login válido do profissional fictício; laboratório e homologação humana não são a mesma coisa. Não declare compatibilidade e-SUS apenas por estas provas.
