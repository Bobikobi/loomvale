-- Erasure takes the character's name out of both books and leaves their rows under the account id.
create function book_step_without_name(step jsonb) returns jsonb
language sql immutable strict
as $$
  select case
    when step->>'t' in ('start', 'carve')
      and jsonb_typeof(step->'name') = 'string' and step->>'name' <> ''
    then step - 'name'
    else step
  end;
$$;

create function book_action_without_name(action jsonb) returns jsonb
language sql immutable strict
as $$
  select case
    when action->>'kind' = 'opening' and jsonb_typeof(action->'log') = 'array' then
      jsonb_set(action, '{log}', (
        select coalesce(jsonb_agg(
          case when entry ? 'a' and jsonb_typeof(entry) = 'object'
            then jsonb_set(entry, '{a}', book_step_without_name(entry->'a'))
            else entry
          end order by step_no
        ), '[]'::jsonb)
        from jsonb_array_elements(action->'log') with ordinality as steps(entry, step_no)
      ))
    -- A crossing row's copy of the state holds an empty name, which the proof asks for. Empty it if an old copy holds one.
    when action->>'kind' = 'adapt' and jsonb_typeof(action #> '{state,player,name}') = 'string'
      and action #>> '{state,player,name}' <> ''
    then jsonb_set(action, '{state,player,name}', '""')
    else book_step_without_name(action)
  end;
$$;

create or replace function append_only() returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from accounts where id = old.account_id) then
    return old;
  elsif tg_op = 'UPDATE' then
    if to_jsonb(new) - 'action' = to_jsonb(old) - 'action'
      and new.action is distinct from old.action
      and new.action = book_action_without_name(old.action)
      and exists (select 1 from accounts where id = old.account_id and erased_at is not null)
    then
      return new;
    end if;
  end if;
  raise exception '% is append-only: a row is never changed or removed except to erase the character name', tg_table_name;
end;
$$;

-- Backfill even when the next sweep has no accounts left to erase.
update action_log as book
set action = book_action_without_name(book.action)
from accounts
where book.account_id = accounts.id and accounts.erased_at is not null
  and book.action is distinct from book_action_without_name(book.action);

update gold_ledger as book
set action = book_action_without_name(book.action)
from accounts
where book.account_id = accounts.id and accounts.erased_at is not null
  and book.action is distinct from book_action_without_name(book.action);
