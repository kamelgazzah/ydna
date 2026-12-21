-- V0.8.104 — export of the population file « Msaken + family names typical of Msaken » from the LOCAL full population
-- base (dna_pop), in the 11-column TSV format of Administration → Population → Import. Run on this computer only:
--   docker cp scripts/pop-export-msaken.sql dna-pg:/tmp/x.sql
--   docker exec dna-pg psql -U postgres -d dna_pop -q -f /tmp/x.sql > population_msaken_familles_v2.tsv
-- Persons kept:
--   1. the whole delegation of Msaken, all its imadas (the city included);
--   2. outside it, the carriers of a family name typical of Msaken: at least 20 carriers in the delegation (threshold)
--      AND at least 10 % of all its carriers living in the delegation (concentration).
-- Why the concentration: a name frequent everywhere is frequent in Msaken too without being proper to it; with the
-- threshold alone, 2.4 M persons outside the delegation (2026-12-21) instead of 79 152 with it.
-- Names compared on family_key (shadda and short vowels, alif forms, ة / ه, ى / ي set aside), as in the filters.
-- 2026-12-21: 228 names, 70 367 + 79 152 = 149 519 persons. The comment of the import says the same (Population).
CREATE TEMP TABLE fam AS
  WITH d AS (SELECT family_key k, count(*) n FROM pop.person WHERE delegation = 'msaken' AND family_key <> '' GROUP BY 1),
       x AS (SELECT family_key k, count(*) n FROM pop.person WHERE family_key IN (SELECT k FROM d) GROUP BY 1)
  SELECT d.k FROM d JOIN x USING (k) WHERE d.n >= 20 AND d.n >= 0.10 * x.n;
\copy (SELECT src_id AS id, coalesce(full_name,'') AS name, coalesce(first_name,'') AS prenom, coalesce(father,'') AS prenom_pere, coalesce(grandfather,'') AS prenom_grandpere, coalesce(family,'') AS fam_name, coalesce(wilaya,'') AS wilaya, coalesce(delegation,'') AS delegation, coalesce(imada,'') AS imada, coalesce(gender,'') AS sexe, coalesce(to_char(death_date,'YYYY-MM-DD'),'') AS death_date FROM pop.person WHERE delegation = 'msaken' OR family_key IN (SELECT k FROM fam) ORDER BY src_id) TO STDOUT WITH (FORMAT text, HEADER true, NULL '')
