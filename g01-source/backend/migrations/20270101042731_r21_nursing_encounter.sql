-- Separate nursing encounter; no role or grant is created by this migration.
-- Reuse canonical episode, encounter and versioned note.
alter table public.health_services add constraint health_services_flow_r21 check(care_flow in ('consultation','vaccination','dental','exam','regulation','psychology','physiotherapy','nutrition','nursing'));
alter table public.health_services drop constraint health_services_flow_s11;
alter table public.health_episodes add constraint health_episodes_flow_r21 check(care_flow in ('consultation','vaccination','dental','psychology','physiotherapy','nutrition','nursing'));
alter table public.health_episodes drop constraint health_episodes_flow_s11;
alter table public.health_rooms add constraint health_rooms_kind_r21 check(kind in ('triage','consultation','vaccination','procedure','other','dental','psychology','physiotherapy','nutrition','nursing'));
alter table public.health_rooms drop constraint health_rooms_kind_s11;
alter table public.health_episode_calls add constraint health_episode_calls_stage_r21 check(call_stage in ('triage','consultation','vaccination','dental','psychology','physiotherapy','nutrition','nursing'));
alter table public.health_episode_calls drop constraint health_episode_calls_stage_s11;
alter table public.health_clinical_notes
 add column nursing_implementation text check(nursing_implementation is null or char_length(btrim(nursing_implementation)) between 3 and 4000),
 add column nursing_evolution text check(nursing_evolution is null or char_length(btrim(nursing_evolution)) between 3 and 4000),
 add constraint nursing_note_pair_r21 check((nursing_implementation is null) = (nursing_evolution is null));
