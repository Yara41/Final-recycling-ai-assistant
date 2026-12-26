-- Al-Zaytoonah pilot: the waste company's role. Kept alone in its own migration because Postgres
-- cannot use a new enum value in the same transaction that adds it.
alter type public.user_role add value if not exists 'provider';
