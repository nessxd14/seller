-- Agrupa archivos, vincula la recepción a su solicitud y habilita respaldos de mayoreo.
-- Requiere 20261201144144_pedido_adjuntos.sql y 20261202000816_pedido_adjuntos_tipo_documento.sql.
-- Pendiente de aplicar y verificar en Supabase antes del merge.

begin;

create table seller_adjuntos.proceso_compra (
  pedido_id bigint primary key references public.pedido(id) on delete cascade,
  titulo text not null check (char_length(titulo) <= 160)
);
alter table seller_adjuntos.proceso_compra enable row level security;
revoke all on seller_adjuntos.proceso_compra from anon, public, authenticated;
grant select, insert, update (titulo) on seller_adjuntos.proceso_compra to authenticated, service_role;

create policy proceso_compra_leer on seller_adjuntos.proceso_compra for select to authenticated
using (
  (select public.app_rol_actual()) in ('admin','gerente','supervisor','vendedor','vendedor_mayoreo','almacen','almacenero','auditor','operario')
  and exists (select 1 from public.pedido p where p.id = pedido_id)
);

create policy proceso_compra_escribir on seller_adjuntos.proceso_compra for all to authenticated
using (
  (select public.app_rol_actual()) in ('admin','gerente','supervisor','vendedor','vendedor_mayoreo','almacen','almacenero')
  and exists (select 1 from public.pedido p where p.id = pedido_id and p.categoria in ('INSTITUCIONAL','CORPORATIVO'))
)
with check (
  (select public.app_rol_actual()) in ('admin','gerente','supervisor','vendedor','vendedor_mayoreo','almacen','almacenero')
  and exists (
    select 1 from public.pedido p where p.id = pedido_id
      and (p.categoria = 'CORPORATIVO' or (p.categoria = 'INSTITUCIONAL' and btrim(titulo) <> ''))
  )
);

create function public.pedido_adjuntos_titulo_proceso(p_pedido_id bigint)
returns text
language sql stable security invoker set search_path = ''
as $$
  select titulo from seller_adjuntos.proceso_compra where pedido_id = p_pedido_id;
$$;
revoke all on function public.pedido_adjuntos_titulo_proceso(bigint) from anon, public;
grant execute on function public.pedido_adjuntos_titulo_proceso(bigint) to authenticated, service_role;

create function public.pedido_adjuntos_guardar_proceso(p_pedido_id bigint, p_titulo text)
returns text
language sql security invoker set search_path = ''
as $$
  insert into seller_adjuntos.proceso_compra (pedido_id, titulo) values (p_pedido_id, btrim(p_titulo))
  on conflict (pedido_id) do update set titulo = excluded.titulo
  returning titulo;
$$;
revoke all on function public.pedido_adjuntos_guardar_proceso(bigint, text) from anon, public;
grant execute on function public.pedido_adjuntos_guardar_proceso(bigint, text) to authenticated, service_role;

create function seller_adjuntos.permite_subir_documento(p_ruta text, p_metadata jsonb)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  v_categoria text;
  v_pedido_id bigint;
  v_tipo text := p_metadata->>'tipo_documento';
  v_documento text := p_metadata->>'documento_id';
  v_solicitud text := p_metadata->>'solicitud_id';
  v_uuid constant text := '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
begin
  if not coalesce(public.app_rol_actual() in (
    'admin','gerente','supervisor','vendedor','vendedor_mayoreo','almacen','almacenero'
  ), false) or p_ruta is null or p_ruta !~ '^[1-9][0-9]{0,17}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return false;
  end if;

  v_pedido_id := split_part(p_ruta, '/', 1)::bigint;
  select p.categoria::text into v_categoria
  from public.pedido p
  where p.id = v_pedido_id and p.categoria in ('TIENDA','INSTITUCIONAL','CORPORATIVO','MAYOR')
  for share;
  if not found then return false; end if;

  -- Clientes anteriores aún pueden guardar adjuntos de sus canales.
  if v_documento is null then
    return v_categoria <> 'MAYOR' and v_solicitud is null and (v_tipo is null or v_tipo in (
      'orden_compra','contrato','acta_entrega','constancia_recepcion','factura','voucher_pago','foto_cheque'
    ));
  end if;
  if v_documento !~ v_uuid or char_length(coalesce(p_metadata->>'referencia', '')) > 100 then
    return false;
  end if;
  if exists (
    select 1 from storage.objects o where o.bucket_id = 'pedido-adjuntos'
      and o.name collate "C" >= v_pedido_id::text || '/'
      and o.name collate "C" < v_pedido_id::text || '0'
      and o.user_metadata->>'documento_id' = v_documento
      and (o.user_metadata->>'tipo_documento' is distinct from v_tipo
        or o.user_metadata->>'solicitud_id' is distinct from v_solicitud
        or coalesce(o.user_metadata->>'referencia', '') <> coalesce(p_metadata->>'referencia', ''))
  ) then return false; end if;
  if v_categoria = 'TIENDA' then return v_tipo is null and v_solicitud is null; end if;
  if v_tipo is null or v_tipo not in (
    'orden_compra','contrato','acta_entrega','constancia_recepcion','factura','voucher_pago','foto_cheque',
    'solicitud_pago','recepcion_solicitud','comprobante_sigep','comprobante_pago'
  ) then return false; end if;
  if v_categoria = 'MAYOR' and v_tipo not in ('acta_entrega','voucher_pago','foto_cheque','comprobante_pago') then return false; end if;
  if (v_tipo = 'comprobante_sigep' and v_categoria <> 'INSTITUCIONAL')
     or (v_tipo = 'comprobante_pago' and v_categoria = 'INSTITUCIONAL') then return false; end if;
  if v_tipo = 'solicitud_pago' and v_categoria = 'INSTITUCIONAL' then
    perform 1 from seller_adjuntos.proceso_compra c where c.pedido_id = v_pedido_id and c.titulo <> '' for share;
    if not found then return false; end if;
  end if;
  if v_tipo <> 'recepcion_solicitud' then return v_solicitud is null; end if;
  if v_solicitud is null or v_solicitud !~ v_uuid or v_solicitud = v_documento then return false; end if;
  return exists (
    select 1 from storage.objects o where o.bucket_id = 'pedido-adjuntos'
      and o.name collate "C" >= v_pedido_id::text || '/'
      and o.name collate "C" < v_pedido_id::text || '0'
      and o.user_metadata->>'tipo_documento' = 'solicitud_pago'
      and o.user_metadata->>'documento_id' = v_solicitud
  );
end;
$$;
revoke all on function seller_adjuntos.permite_subir_documento(text, jsonb) from anon, public;
grant execute on function seller_adjuntos.permite_subir_documento(text, jsonb) to authenticated, service_role;

alter policy seller_pedido_adjuntos_carga on storage.objects
with check (case when bucket_id = 'pedido-adjuntos' then seller_adjuntos.permite_subir_documento(name, user_metadata) else false end);

alter policy seller_pedido_adjuntos_lectura on storage.objects using (
  bucket_id = 'pedido-adjuntos'
  and (select public.app_rol_actual()) in ('admin','gerente','supervisor','vendedor','vendedor_mayoreo','almacen','almacenero','auditor','operario')
  and exists (
    select 1 from public.pedido p
    where p.id = case when objects.name ~ '^[1-9][0-9]{0,17}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
                      then split_part(objects.name, '/', 1)::bigint end
      and p.categoria in ('TIENDA','INSTITUCIONAL','CORPORATIVO','MAYOR')
  )
);

create or replace function public.pedido_adjuntos_conteos(p_pedido_ids bigint[])
returns table (pedido_id text, cantidad integer)
language sql stable security invoker set search_path = ''
as $$
  select p.id::text, (
    select count(*)::integer from storage.objects o where o.bucket_id = 'pedido-adjuntos'
      and o.name collate "C" >= p.id::text || '/'
      and o.name collate "C" < p.id::text || '0'
  )
  from public.pedido p
  where cardinality(p_pedido_ids) <= 200 and p.id = any(p_pedido_ids)
    and p.categoria in ('TIENDA','INSTITUCIONAL','CORPORATIVO','MAYOR')
    and (select public.app_rol_actual()) in ('admin','gerente','supervisor','vendedor','vendedor_mayoreo','almacen','almacenero','auditor','operario');
$$;
revoke all on function public.pedido_adjuntos_conteos(bigint[]) from anon, public;
grant execute on function public.pedido_adjuntos_conteos(bigint[]) to authenticated, service_role;

create function public.pedido_adjuntos_listar_respaldo(p_pedido_id bigint, p_despues_de text default '')
returns table (
  ruta text, nombre text, tipo text, bytes bigint, creado_en timestamptz,
  tipo_documento text, documento_id text, referencia text, solicitud_id text
)
language sql stable security invoker set search_path = ''
as $$
  select a.ruta, a.nombre, a.tipo, a.bytes, a.creado_en,
    o.user_metadata->>'tipo_documento', o.user_metadata->>'documento_id',
    left(o.user_metadata->>'referencia', 100), o.user_metadata->>'solicitud_id'
  from public.pedido_adjuntos_listar(p_pedido_id, p_despues_de) a
  join storage.objects o on o.bucket_id = 'pedido-adjuntos' and o.name collate "C" = a.ruta
  order by a.ruta collate "C";
$$;
revoke all on function public.pedido_adjuntos_listar_respaldo(bigint, text) from anon, public;
grant execute on function public.pedido_adjuntos_listar_respaldo(bigint, text) to authenticated, service_role;

do $$
declare
  detalle jsonb;
begin
  select jsonb_build_object(
    'rls', (select relrowsecurity from pg_class where oid = 'seller_adjuntos.proceso_compra'::regclass),
    'anon_lectura', has_function_privilege('anon', 'public.pedido_adjuntos_listar_respaldo(bigint,text)', 'execute'),
    'anon_escritura', has_function_privilege('anon', 'public.pedido_adjuntos_guardar_proceso(bigint,text)', 'execute'),
    'lectura_auth', has_function_privilege('authenticated', 'public.pedido_adjuntos_listar_respaldo(bigint,text)', 'execute'),
    'resultado_sin_pedido', (select count(*) from public.pedido_adjuntos_listar_respaldo(0))
  ) into detalle;
  if detalle is distinct from '{"rls":true,"anon_lectura":false,"anon_escritura":false,"lectura_auth":true,"resultado_sin_pedido":0}'::jsonb then
    raise exception 'ENSAYO expediente FALLÓ: %', detalle;
  end if;
  raise exception 'ENSAYO expediente OK (revertido): %', detalle;
end;
$$;

rollback;
