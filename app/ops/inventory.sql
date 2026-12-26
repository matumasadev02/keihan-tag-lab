-- Same query on the exported snapshot and the isolated restore. Hash each
-- complete row before aggregating. No keys, choices or identifiers leave SQL.
SET LOCAL TIME ZONE 'UTC';
SET LOCAL DateStyle = 'ISO, YMD';
WITH rooms AS (
  SELECT count(*) AS total, count(simulation) AS games,
    count(*) FILTER (WHERE safety_stopped) AS stopped,
    coalesce(sum(jsonb_array_length(simulation->'moves')), 0) AS moves,
    coalesce(string_agg(encode(sha256(convert_to(to_jsonb(l)::text, 'UTF8')), 'hex'),
                        '' ORDER BY id), '') AS hashes
  FROM lab.lobby l
), actions AS (
  SELECT count(*) AS total,
    coalesce(string_agg(encode(sha256(convert_to(to_jsonb(a)::text, 'UTF8')), 'hex'),
                        '' ORDER BY room, seq), '') AS hashes
  FROM lab.rail_action a
)
SELECT rooms.total, games, stopped, moves + actions.total,
       encode(sha256(convert_to(rooms.hashes || ':' || actions.hashes, 'UTF8')), 'hex')
FROM rooms, actions;
