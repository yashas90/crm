import type postgres from "postgres";

/**
 * Removes synthetic booking rows on a disposable database.
 * The history guard stays enabled for every assertion.
 */
export async function deleteSyntheticSalesBookings(
  db: postgres.Sql,
  remove: (db: postgres.Sql) => Promise<unknown>,
): Promise<void> {
  await db`alter table sales_bookings disable trigger sales_bookings_guard`;
  try {
    await db`alter table sales_bookings disable trigger sales_bookings_truncate`;
    await remove(db);
  } finally {
    await db`alter table sales_bookings enable trigger sales_bookings_guard`;
    await db`alter table sales_bookings enable trigger sales_bookings_truncate`;
  }
}
