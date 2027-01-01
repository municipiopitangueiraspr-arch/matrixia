-- Documented catalog attributes, separate from medication identity/classification and stock.
-- Existing product records retain NULL; no official code, protocol or recommendation is inferred.
alter table public.pharmacy_products
 add column active_ingredient text check(active_ingredient is null or char_length(btrim(active_ingredient)) between 1 and 500),
 add column standard_name text check(standard_name is null or char_length(btrim(standard_name)) between 1 and 500),
 add column package_presentation text check(package_presentation is null or char_length(btrim(package_presentation)) between 1 and 500),
 add column storage_conditions text check(storage_conditions is null or char_length(btrim(storage_conditions)) between 1 and 500),
 add column program_component text check(program_component is null or char_length(btrim(program_component)) between 1 and 500),
 add column protocol_reference text check(protocol_reference is null or char_length(btrim(protocol_reference)) between 1 and 500),
 add column official_catalog_system text check(official_catalog_system is null or char_length(btrim(official_catalog_system)) between 1 and 500),
 add column official_catalog_code text check(official_catalog_code is null or char_length(btrim(official_catalog_code)) between 1 and 500),
 add column official_catalog_version text check(official_catalog_version is null or char_length(btrim(official_catalog_version)) between 1 and 500),
 add column source_document text check(source_document is null or char_length(btrim(source_document)) between 1 and 500),
 add column metadata_revision integer not null default 0 check(metadata_revision>=0),
 add constraint pharmacy_catalog_reference_r23 check(
  (official_catalog_system is null and official_catalog_code is null and official_catalog_version is null)
  or (official_catalog_system is not null and official_catalog_code is not null and official_catalog_version is not null and source_document is not null)
 ),
 add constraint pharmacy_catalog_source_r23 check(
  source_document is not null or coalesce(active_ingredient,standard_name,package_presentation,storage_conditions,program_component,protocol_reference,official_catalog_system,official_catalog_code,official_catalog_version) is null
 );
