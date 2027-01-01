-- Bounded continuation of an authenticated synthetic text conversation.
-- Keeps only a link to the prior completed intention (no raw history).
begin;
alter table pu_entry.mia_text_job add column previous_id uuid references pu_entry.mia_text_job(id) on delete set null;
commit;
