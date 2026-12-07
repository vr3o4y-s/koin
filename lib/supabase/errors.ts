// Turning database errors into something a person can read. Plain TypeScript.

/** Shown when a page can't load its data */
export const LOAD_FAILED = "Couldn't load this. Refresh the page to try again.";

type DbError = { message: string; code?: string };

/** Error codes our own database functions use for messages written for people (see supabase/*.sql) */
const READABLE_CODES = new Set(["42501", "22023", "P0001", "P0002"]);

/** Postgres/PostgREST wording that is never meant for the person using the app */
const INTERNAL = /row-level security|permission denied|violates|duplicate key|relation|column|syntax|function|schema|JWT|PGRST/i;

/**
 * Text that is safe to show for a failed database call. Messages our SQL functions raise on purpose
 * ("Only the group creator can …") pass through; anything internal is logged on the server and
 * replaced with a plain sentence, so table names and SQL never reach the screen.
 */
export function userMessage(error: DbError, fallback = "Something went wrong. Please try again."): string {
  if (error.code === "23505") return "That already exists.";
  if (error.code && READABLE_CODES.has(error.code) && !INTERNAL.test(error.message)) {
    // Older databases still say the app's previous name
    return error.message.replace("Money App", "Koin");
  }
  console.error("Database error:", error.code, error.message);
  return fallback;
}
