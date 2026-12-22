#!/usr/bin/env bash
set -euo pipefail

tools_dir=/workspace/.aluna-cloud
source "$tools_dir/dev-env.sh"
source "$tools_dir/task-context.sh"
verify_local_db
api_port=$(python3 -c 'import sys,tomllib; print(tomllib.load(open(sys.argv[1],"rb"))["api"]["port"])' "$db_dir/supabase/config.toml")
gateway="supabase_kong_$project_id"
test "$(docker inspect --format '{{ index .Config.Labels "com.supabase.cli.workdir" }}' "$gateway")" = "$db_dir"
export PR54_LOCAL_API_ORIGIN="http://127.0.0.1:$api_port"
storage="supabase_storage_$project_id"
test "$(docker inspect --format '{{ index .Config.Labels "com.supabase.cli.workdir" }}' "$storage")" = "$db_dir"
PR54_LOCAL_ANON_KEY=$(docker inspect --format '{{range .Config.Env}}{{if eq (index (split . "=") 0) "ANON_KEY"}}{{println (index (split . "=") 1)}}{{end}}{{end}}' "$storage")
export PR54_LOCAL_ANON_KEY
node tests/pr54/realtime.local.mjs
