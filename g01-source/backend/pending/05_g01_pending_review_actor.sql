-- Candidata local. O autor original permanece imutável; a revisão autorizada
-- tem responsável separado. Sem dados de senha nem novas permissões públicas.
alter table pu_entry.enrollment add column review_actor uuid references pu_entry.account(subject);
alter table pu_entry.password_reset add column review_actor uuid references pu_entry.account(subject);
