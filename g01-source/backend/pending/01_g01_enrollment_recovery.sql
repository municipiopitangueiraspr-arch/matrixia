-- Candidata de laboratório. Codex deve atribuir versão pelo CLI após auditoria.
-- Reservas históricas permanecem intactas; sem inferir a identidade de registros antigos.
alter table pu_entry.enrollment
 add column provider_subject uuid,
 add column requested_role text,
 add column requested_sec text,
 add column requested_unit uuid,
 add column completed_at timestamptz;
alter table pu_entry.enrollment add constraint enrollment_provider_unique unique(provider_subject);
alter table pu_entry.enrollment add constraint enrollment_recovery_shape check (
 (provider_subject is null and requested_role is null and requested_sec is null and requested_unit is null and completed_at is null)
 or
 (provider_subject is not null and requested_role is not null and requested_role in ('admin','prefeito','secretario','servidor','operacional')
   and ((requested_role in ('admin','prefeito') and requested_sec is null and requested_unit is null)
      or (requested_role not in ('admin','prefeito') and requested_sec is not null)))
);
