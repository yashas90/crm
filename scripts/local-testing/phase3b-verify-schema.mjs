import postgres from "postgres";

const url = process.env.DATABASE_URL ?? "";
if (
  !/^postgresql:\/\/propninja_test_runner:[^@]+@127\.0\.0\.1:5434\/propninja_phase3a_test$/.test(
    url,
  )
) {
  console.error("Refusing: DATABASE_URL is not the isolated test database");
  process.exit(1);
}
const sql = postgres(url, { max: 1 });
const cols = await sql`
  select column_name, is_nullable, column_default
  from information_schema.columns
  where table_name = 'lead_follow_up_exceptions'
  order by ordinal_position
`;
const leadCol = await sql`
  select is_nullable, column_default
  from information_schema.columns
  where table_name = 'leads' and column_name = 'assignment_episode_id'
`;
const fks = await sql`
  select conname from pg_constraint
  where conrelid = 'lead_follow_up_exceptions'::regclass and contype = 'f'
  order by conname
`;
const checks = await sql`
  select conname from pg_constraint
  where conrelid = 'lead_follow_up_exceptions'::regclass and contype = 'c'
  order by conname
`;
const indexes = await sql`
  select indexname from pg_indexes
  where tablename = 'lead_follow_up_exceptions'
  order by indexname
`;
const counts = await sql`
  select
    (select count(*)::int from leads) as leads,
    (select count(*)::int from leads where assignment_episode_id is not null) as episodes,
    (select count(*)::int from lead_assignments) as assignments
`;
console.log(
  JSON.stringify(
    {
      exceptionColumns: cols.map((row) => row.column_name),
      leadEpisode: leadCol[0],
      fks: fks.map((row) => row.conname),
      checks: checks.map((row) => row.conname),
      indexes: indexes.map((row) => row.indexname),
      counts: counts[0],
    },
    null,
    2,
  ),
);
await sql.end();
