-- Add factual, professional-entered instructions. Historical omissions remain NULL.
-- No default dose, derived route, treatment recommendation, or change to existing permissions.
alter table public.health_prescription_lines
 add column dose text check(dose is null or (char_length(btrim(dose)) between 1 and 200 and dose !~ '[[:cntrl:]]')),
 add column route text check(route is null or (char_length(btrim(route)) between 1 and 200 and route !~ '[[:cntrl:]]')),
 add column frequency text check(frequency is null or (char_length(btrim(frequency)) between 1 and 200 and frequency !~ '[[:cntrl:]]')),
 add column duration text check(duration is null or (char_length(btrim(duration)) between 1 and 200 and duration !~ '[[:cntrl:]]'));
