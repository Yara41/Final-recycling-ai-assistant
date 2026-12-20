// Supabase Edge Function: operations (hourly via pg_cron, and "run now" from the staff area)
// Deploy with JWT verification OFF; the function checks the cron secret or the user's token itself:
//   supabase functions deploy operations --no-verify-jwt
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { handleOperations } from "./handler.ts";

Deno.serve(handleOperations);
