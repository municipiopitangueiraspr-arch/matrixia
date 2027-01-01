# R23 — complemento documental do catálogo farmacêutico

A farmácia continua usando o mesmo item municipal e seus lotes/estoque. A nova ficha "Completar cadastro" / "Detalhes e histórico" registra informações factuais, específicas do produto, separadas da classificação e das movimentações:

- princípio ativo informado, denominação padronizada informada, apresentação comercial;
- condições de armazenamento conforme documento, programa/componente, lista/protocolo de referência;
- sistema/lista, código e versão/competência da referência (quando informados, os três juntos) e documento/fonte conferida.

Campos desconhecidos ou inaplicáveis ficam vazios; a fonte é exigida se houver informação preenchida. Nenhuma regra clínica, recomendação de armazenamento, código oficial, compatibilidade, substituição ou classificação é inferida pelo sistema. O lançamento não autoriza medicamento controlado, não altera apresentação/concentração usada na receita, nem modifica saldos, lotes, prescrições anteriores ou seu histórico. O código é factual tal como informado, não uma validação oficial do catálogo. A edição ocorre só na jornada de gestão farmacêutica com a competência existente.

A revisão registrada no item canônico é incrementada mediante versão esperada e gravação atômica. A operação possui recibo idempotente e auditoria central com ator, nome histórico, lotação/atribuição, data/hora, motivo e estado anterior/posterior. As últimas vinte revisões são consultáveis na ficha de gestão; não se expõe a tabela privada por API direta. O cadastro anterior permanece sem dados inventados (revisão zero). Campos/documentos complementares não constituem certificação SUS, RNDS ou integração eletrônica.

Referência: matriz municipal V6 R2, PDF-1.11.4.002–.018; cruzamento R22 atualizado na Biblioteca. O documento distingue requisito funcional candidato e validação federal ainda não concluída.
