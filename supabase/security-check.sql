-- Security check. Read-only: it changes nothing.
-- Paste into Supabase > SQL Editor, click Run, then send the result rows back
-- (use "Copy" or "Export CSV" in the results panel).
--
--   table    : is Row Level Security on for each table?
--   policy   : who may read or change what
--   function : which database functions can be run without logging in
--   source   : the code of the order and wallet functions

select 'table' as kind, tablename::text as name,
       case when rowsecurity then 'RLS on' else 'RLS OFF - anyone can read/write' end as detail
  from pg_tables where schemaname = 'public'
union all
select 'policy', tablename || ' / ' || policyname,
       cmd || ' for ' || array_to_string(roles, ',') ||
       ' | using: ' || coalesce(qual, '-') || ' | check: ' || coalesce(with_check, '-')
  from pg_policies where schemaname = 'public'
union all
select 'function', p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
       'anon can run: ' || has_function_privilege('anon', p.oid, 'execute') ||
       ', security definer: ' || p.prosecdef
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
union all
select 'source', p.proname::text, pg_get_functiondef(p.oid)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and (p.proname like 'rpc\_%'
        or p.proname in ('sync_listing_inventory', 'restore_listing_stock_for_order',
                         'submit_seller_review', 'delete_seller_review'))
order by 1, 2;
