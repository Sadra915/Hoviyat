create or replace function public.hoviyat_update_saved_note(
  p_saved_row_id uuid,
  p_body text
)
returns public.saved_messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $function$
declare
  v_uid uuid := auth.uid();
  v_body text := btrim(coalesce(p_body,''));
  v_row public.saved_messages;
begin
  if v_uid is null then
    raise exception 'ابتدا وارد حساب شوید';
  end if;
  if p_saved_row_id is null then
    raise exception 'شناسه یادداشت معتبر نیست';
  end if;
  if char_length(v_body)=0 then
    raise exception 'متن یادداشت خالی است';
  end if;
  if char_length(v_body)>4000 then
    raise exception 'حداکثر طول یادداشت ۴۰۰۰ نویسه است';
  end if;
  if not private.user_action_allowed(v_uid,'save_messages') then
    raise exception 'ویرایش یادداشت برای این حساب محدود شده است';
  end if;

  update public.saved_messages
     set body=left(v_body,4000)
   where id=p_saved_row_id
     and user_id=v_uid
     and source_type='note'
   returning * into v_row;

  if not found then
    raise exception 'یادداشت یافت نشد یا اجازه ویرایش آن وجود ندارد';
  end if;
  return v_row;
end;
$function$;

revoke all on function public.hoviyat_update_saved_note(uuid,text) from public, anon;
grant execute on function public.hoviyat_update_saved_note(uuid,text) to authenticated;
