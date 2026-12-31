alter table public.saved_messages
  drop constraint if exists saved_messages_source_type_check;

alter table public.saved_messages
  add constraint saved_messages_source_type_check
  check (source_type = any (array['private'::text,'group'::text,'channel'::text,'note'::text]));

create or replace function public.hoviyat_add_saved_note(p_body text)
returns public.saved_messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $function$
declare
  v_uid uuid := auth.uid();
  v_body text := btrim(coalesce(p_body,''));
  v_sender_name text;
  v_row public.saved_messages;
begin
  if v_uid is null then
    raise exception 'ابتدا وارد حساب شوید';
  end if;
  if char_length(v_body)=0 then
    raise exception 'متن یادداشت خالی است';
  end if;
  if char_length(v_body)>4000 then
    raise exception 'حداکثر طول یادداشت ۴۰۰۰ نویسه است';
  end if;
  if not private.user_action_allowed(v_uid,'save_messages') then
    raise exception 'ذخیره پیام برای این حساب محدود شده است';
  end if;

  select coalesce(nullif(btrim(display_name),''),nullif(btrim(username),''),'هویت')
    into v_sender_name
    from public.profiles
    where id=v_uid;

  insert into public.saved_messages(
    user_id,source_type,source_id,message_id,body,message_type,media_url,
    duration,waveform,sender_id,sender_name,note
  ) values (
    v_uid,'note','self',gen_random_uuid(),left(v_body,4000),'text',null,
    null,'[]'::jsonb,v_uid,coalesce(v_sender_name,'هویت'),''
  )
  returning * into v_row;

  return v_row;
end;
$function$;

revoke all on function public.hoviyat_add_saved_note(text) from public, anon;
grant execute on function public.hoviyat_add_saved_note(text) to authenticated;
