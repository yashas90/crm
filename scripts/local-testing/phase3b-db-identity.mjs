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
const id = await sql`
  select current_database() as db, inet_server_addr()::text as addr, inet_server_port() as port
`;
const counts = await sql`
  select
    (select count(*)::int from leads) as leads,
    (select count(*)::int from lead_assignments) as assignments,
    (select count(*)::int from information_schema.columns
      where table_name = 'leads' and column_name = 'assignment_episode_id') as episode_col
`;
console.log(
  JSON.stringify({
    db: id[0].db,
    addr: id[0].addr,
    port: Number(id[0].port),
    leads: counts[0].leads,
    assignments: counts[0].assignments,
    episodeCol: counts[0].episode_col,
  }),
);
await sql.end();
