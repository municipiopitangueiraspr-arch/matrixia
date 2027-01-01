# R20 — Detalhes factuais da prescrição

- Base: Matriz de coleta da Saúde, PDF-1.11.6.008–011 (atributos candidatos, não confirmação de campo federal). O catálogo continua sendo referência local; nenhum código oficial foi inventado.
- Dose, via de administração, frequência e duração são campos de texto distintos, informados e revisados pelo profissional. Nenhum valor sugerido, calculado ou preenchido automaticamente. A quantidade total de estoque e as instruções originais continuam distintas.
- A ausência permanece nula para não inventar registros anteriores ou obrigar preenchimento de fatos inaplicáveis. A interface informa quando o detalhe não foi especificado e mantém as instruções do prescritor disponíveis.
- A prescrição canônica conserva os quatro campos no mesmo item; a farmácia os visualiza na receita autorizada, não no cadastro geral de cidadãos. O fluxo de entrega/baixa do estoque permanece inalterado; o receptor não edita a prescrição. A conferência é invalidada ao alterar os dados ou itens.
- Migration aditiva, sem alterações no catálogo de permissões, sem concessões de acesso ou duplicação de prontuário. Sem retropreenchimento, sem emissão de documento assinado, sem recomendação clínica e sem transmissão ao SUS.
- Teste focal: `node tests/r20-prescription.cjs`; regressão `npm test`. O laboratório operacional usa famílias, pacientes, profissionais, produtos e prescrições exclusivamente fictícios.
