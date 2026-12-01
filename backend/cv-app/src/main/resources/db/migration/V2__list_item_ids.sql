-- Every list item inside an entry gets a stable id, so that a CV variant can
-- hide a single bullet, highlight or skill (ADR 0008).
--   experiences[].bullets[], projects[].highlights[], skillGroups[].items[]
-- Items that already have an id keep it; order is preserved. The row version is
-- bumped so that a client holding the old ETag reloads before saving (its copy
-- has no ids and would otherwise get new random ones).
--
-- Expand only (deploy/README.md, "Le migrazioni del database vanno solo
-- avanti"): schema_version stays 1, because the previous version of the API
-- reads these documents unchanged (it ignores the extra "id"), so a rollback
-- keeps working. A document it saves loses the ids; the current code gives
-- them new ones.

CREATE FUNCTION cvgen_add_item_ids(entries jsonb, list_key text) RETURNS jsonb
LANGUAGE sql AS $$
    SELECT COALESCE(jsonb_agg(
               CASE WHEN jsonb_typeof(entry -> list_key) = 'array' THEN
                   jsonb_set(entry, ARRAY[list_key], (
                       SELECT COALESCE(jsonb_agg(
                                  CASE WHEN item ? 'id' AND jsonb_typeof(item -> 'id') = 'string' THEN item
                                       ELSE item || jsonb_build_object('id', gen_random_uuid())
                                  END ORDER BY i), '[]'::jsonb)
                         FROM jsonb_array_elements(entry -> list_key) WITH ORDINALITY AS t(item, i)))
                   ELSE entry
               END ORDER BY n), '[]'::jsonb)
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(entries) = 'array' THEN entries ELSE '[]'::jsonb END)
           WITH ORDINALITY AS s(entry, n)
$$;

UPDATE career_profile
   SET document = document || jsonb_build_object(
           'experiences', cvgen_add_item_ids(document -> 'experiences', 'bullets'),
           'projects', cvgen_add_item_ids(document -> 'projects', 'highlights'),
           'skillGroups', cvgen_add_item_ids(document -> 'skillGroups', 'items')),
       version = version + 1,
       updated_at = now()
 WHERE true;

-- (all rows: the function keeps ids that are already there)
DROP FUNCTION cvgen_add_item_ids(jsonb, text);
