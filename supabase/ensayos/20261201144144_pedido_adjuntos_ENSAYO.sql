-- Ensayo previo a la aplicación. El último RAISE EXCEPTION revierte toda la migración.
-- Ejecutar el archivo completo en una sesión nueva. No escribe archivos en Storage.

begin;

create schema seller_adjuntos;
revoke all on schema seller_adjuntos from anon, public;
grant usage on schema seller_adjuntos to authenticated, service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pedido-adjuntos', 'pedido-adjuntos', false, 10485760, array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
  'image/avif', 'image/gif', 'image/tiff', 'image/bmp'
]);

create function seller_adjuntos.permite_subir(p_ruta text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not coalesce(public.app_rol_actual() in (
    'admin', 'gerente', 'supervisor', 'vendedor', 'vendedor_mayoreo', 'almacen', 'almacenero'
  ), false) or p_ruta !~ '^[1-9][0-9]{0,17}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return false;
  end if;

  -- Coordina la comprobación con un borrado o cambio de categoría del pedido.
  perform 1 from public.pedido p
  where p.id = split_part(p_ruta, '/', 1)::bigint
    and p.categoria in ('TIENDA', 'INSTITUCIONAL', 'CORPORATIVO')
  for share;
  return found;
end;
$$;
revoke all on function seller_adjuntos.permite_subir(text) from anon, public;
grant execute on function seller_adjuntos.permite_subir(text) to authenticated, service_role;

create policy seller_pedido_adjuntos_lectura on storage.objects for select to authenticated
using (
  bucket_id = 'pedido-adjuntos'
  and (select public.app_rol_actual()) in (
    'admin', 'gerente', 'supervisor', 'vendedor', 'vendedor_mayoreo', 'almacen', 'almacenero', 'auditor', 'operario'
  )
  and exists (
    select 1 from public.pedido p
    where p.id = case when objects.name ~ '^[1-9][0-9]{0,17}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
                      then split_part(objects.name, '/', 1)::bigint end
      and p.categoria in ('TIENDA', 'INSTITUCIONAL', 'CORPORATIVO')
  )
);

create policy seller_pedido_adjuntos_carga on storage.objects for insert to authenticated
with check (case when bucket_id = 'pedido-adjuntos' then seller_adjuntos.permite_subir(name) else false end);

create function public.pedido_adjuntos_conteos(p_pedido_ids bigint[])
returns table (pedido_id text, cantidad integer)
language sql stable
security invoker
set search_path = ''
as $$
  select p.id::text, (
    select count(*)::integer from storage.objects o
    where o.bucket_id = 'pedido-adjuntos'
      and o.name collate "C" >= p.id::text || '/'
      and o.name collate "C" < p.id::text || '0'
  )
  from public.pedido p
  where cardinality(p_pedido_ids) <= 200 and p.id = any(p_pedido_ids)
    and p.categoria in ('TIENDA', 'INSTITUCIONAL', 'CORPORATIVO')
    and (select public.app_rol_actual()) in (
      'admin', 'gerente', 'supervisor', 'vendedor', 'vendedor_mayoreo', 'almacen', 'almacenero', 'auditor', 'operario'
    );
$$;
revoke all on function public.pedido_adjuntos_conteos(bigint[]) from anon, public;
grant execute on function public.pedido_adjuntos_conteos(bigint[]) to authenticated, service_role;

create function public.pedido_adjuntos_listar(p_pedido_id bigint, p_despues_de text default '')
returns table (ruta text, nombre text, tipo text, bytes bigint, creado_en timestamptz)
language sql stable
security invoker
set search_path = ''
as $$
  select o.name,
         coalesce(nullif(left(o.user_metadata->>'nombre', 255), ''), 'Adjunto'),
         o.metadata->>'mimetype', (o.metadata->>'size')::bigint, o.created_at
  from storage.objects o
  where o.bucket_id = 'pedido-adjuntos'
    and o.name collate "C" >= p_pedido_id::text || '/'
    and o.name collate "C" < p_pedido_id::text || '0'
    and o.name collate "C" > p_despues_de
  order by o.name collate "C"
  limit 100;
$$;
revoke all on function public.pedido_adjuntos_listar(bigint, text) from anon, public;
grant execute on function public.pedido_adjuntos_listar(bigint, text) to authenticated, service_role;

create function seller_adjuntos.conserva_respaldo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.categoria is not distinct from old.categoria
       or new.categoria in ('TIENDA', 'INSTITUCIONAL', 'CORPORATIVO') then
      return new;
    end if;
  end if;

  if exists (
    select 1 from storage.objects o
    where o.bucket_id = 'pedido-adjuntos'
      and o.name collate "C" >= old.id::text || '/'
      and o.name collate "C" < old.id::text || '0'
  ) then
    raise exception 'El pedido tiene documentos de respaldo y no se puede eliminar.'
      using errcode = '23503';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function seller_adjuntos.conserva_respaldo() from anon, public;
grant execute on function seller_adjuntos.conserva_respaldo() to authenticated, service_role;

create trigger seller_pedido_conserva_adjuntos
before delete or update of categoria on public.pedido
for each row execute function seller_adjuntos.conserva_respaldo();


do $$
declare
  detalle jsonb;
begin
  select jsonb_build_object(
    'bucket_privado', not b.public,
    'limite_bytes', b.file_size_limit,
    'formatos', b.allowed_mime_types,
    'politicas', (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'
                  and policyname in ('seller_pedido_adjuntos_lectura', 'seller_pedido_adjuntos_carga')),
    'anon_lista', has_function_privilege('anon', 'public.pedido_adjuntos_listar(bigint,text)', 'EXECUTE'),
    'auth_lista', has_function_privilege('authenticated', 'public.pedido_adjuntos_listar(bigint,text)', 'EXECUTE'),
    'auth_conteos', has_function_privilege('authenticated', 'public.pedido_adjuntos_conteos(bigint[])', 'EXECUTE'),
    'trigger_respaldo', exists (select 1 from pg_trigger where tgrelid = 'public.pedido'::regclass
                                and tgname = 'seller_pedido_conserva_adjuntos')
  ) into detalle from storage.buckets b where b.id = 'pedido-adjuntos';

  if detalle is null or detalle->>'bucket_privado' <> 'true' or detalle->>'limite_bytes' <> '10485760'
    or detalle->>'politicas' <> '2' or detalle->>'anon_lista' <> 'false'
    or detalle->>'auth_lista' <> 'true' or detalle->>'auth_conteos' <> 'true' or detalle->>'trigger_respaldo' <> 'true' then
    raise exception 'ENSAYO pedido-adjuntos FALLÓ: %', detalle;
  end if;
  raise exception 'ENSAYO pedido-adjuntos OK (revertido): %', detalle;
end;
$$;

rollback;
