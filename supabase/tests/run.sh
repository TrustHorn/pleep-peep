#!/usr/bin/env bash
# Прогоняет миграции и сценарии прав на чистой локальной базе PostgreSQL.
# Supabase-специфичные схемы (auth, storage) заменены заглушками из supabase-stub.sql.
# Пример: PGUSER=postgres supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${TEST_DB:-pleep_peep_test}"
export PGOPTIONS="-c client_min_messages=warning"
dropdb --if-exists "$DB" && createdb "$DB"
for file in tests/supabase-stub.sql migrations/*.sql migrations/*.sql; do
  psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$file" > /dev/null
done
for test in tests/*.test.sql; do psql -X -q -t -v ON_ERROR_STOP=1 -d "$DB" -f "$test" | grep -E "^ *ok" | sed "s/^ *//"; done
echo "Все проверки базы пройдены (миграции применены дважды, повторный запуск безопасен)."
dropdb "$DB"
