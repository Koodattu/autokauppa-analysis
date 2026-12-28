# Engine size and detail columns

Migration 0020 adds `listing_snapshots.engine_size_l`. New snapshots fill it
from the car's own page. Later search pages now keep gearbox, body style, color
and engine size instead of dropping them. Cars already in the database need one
pass of `fill-details`, which reads stored details only and fetches nothing.

Until the pass has run, the engine size filter finds only newly read cars, and
the gearbox and body style filters keep missing cars as before.

## Deploy

Ship the migration, API, worker and web together, and
`infra/compact-storage.sh` on the host. The API response has a new required
field, so do not mix an old web image with the new API. Take a backup first and
pause the compaction timer as described in [closed-storage.md](closed-storage.md).

```sh
set -eu
cd /srv/projects/nettiauto-analytics
export COMPOSE_FILE=docker-compose.yml:/srv/projects/deployments/overrides/nettiauto-analytics.yaml
docker compose build migrate api worker web
docker compose stop worker
docker compose run --rm --no-deps -T migrate
docker compose up -d --no-deps --force-recreate api web
docker compose ps
```

The migration waits at most four seconds for a lock. If it stops there, run it
again before starting the new images.

## Fill existing cars

Keep the worker stopped so no crawl adds rows during the pass. The site can
stay up. Each call handles at most 5,000 cars, checks for 4 GiB of free space
and commits every 500 cars. Run one batch and check the output first.

```sh
export EXPECTED_DB=nettiauto_analytics STORAGE_WINDOW=nettiauto_analytics
sh infra/compact-storage.sh fill-details 1
while result=$(sh infra/compact-storage.sh fill-details 10); do
  printf '%s\n' "$result"
  case "$result" in *'"done":false}'*) ;; *) break ;; esac
done
```

The last line must end with `"done":true}`. If the loop stops earlier, fix the
reported problem and run it again; it continues from the last committed batch.
Repeating a finished pass changes nothing that is already filled. A local pass
over 40,000 synthetic cars took 2.5 seconds; production will be slower.

Start the worker and turn the compaction timer back on:

```sh
docker compose up -d --no-deps --force-recreate worker
```

Check that `/api/analytics/research?availability=current` now reports `body` and
`transmission` in `fields` close to `year`. Cached results refresh within five
minutes.

## Meaning of older history

Snapshots from before a car's page was first read stay as observed. Price
history filtered by engine size, gearbox or body style therefore starts when
the car's own page was read.

## Rollback

The previous images run on the migrated schema; the column can stay.
