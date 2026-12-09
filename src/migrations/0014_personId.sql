-- 0014_person_id: the person orch works for is stored as 'person', no longer by a first
-- name. This rewrites the projection rows that hold the old id: who answered and who
-- resolved a queue event, and who wrote each message of its Ask thread. The event log
-- keeps the old id (it is append-only); its readers map it to 'person', so a rebuild
-- gives the same rows as this migration.
-- Never edit this file once it is committed: add 0015 instead. A quality test pins its
-- hash.

UPDATE queue_events SET answer = json_set(answer, '$.by', 'person')
WHERE answer IS NOT NULL AND json_extract(answer, '$.by') = 'pavlo';

UPDATE queue_events SET resolution = json_set(resolution, '$.by', 'person')
WHERE resolution IS NOT NULL AND json_extract(resolution, '$.by') = 'pavlo';

UPDATE queue_events SET asks = (
  SELECT json_group_array(json(
    json_set(
      ask.value,
      '$.from', CASE json_extract(ask.value, '$.from') WHEN 'pavlo' THEN 'person'
        ELSE json_extract(ask.value, '$.from') END,
      '$.to', CASE json_extract(ask.value, '$.to') WHEN 'pavlo' THEN 'person'
        ELSE json_extract(ask.value, '$.to') END
    )
  ) ORDER BY ask.key)
  FROM json_each(queue_events.asks) AS ask
)
WHERE EXISTS (
  SELECT 1 FROM json_each(queue_events.asks) AS ask
  WHERE json_extract(ask.value, '$.from') = 'pavlo' OR json_extract(ask.value, '$.to') = 'pavlo'
);
