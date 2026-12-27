-- Security advisor: give amman_date a fixed search_path like the other functions.
alter function public.amman_date(timestamptz) set search_path = public, extensions;
