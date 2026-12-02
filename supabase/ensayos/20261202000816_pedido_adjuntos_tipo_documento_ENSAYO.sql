-- Ensayar antes de la aplicación en una sesión nueva. La excepción final revierte el ensayo.
-- Requiere la migración de adjuntos 20261201144144. No modifica los archivos existentes.

begin;

create function public.pedido_adjuntos_listar_documentos(p_pedido_id bigint, p_despues_de text default '')
returns table (ruta text, nombre text, tipo text, bytes bigint, creado_en timestamptz, tipo_documento text)
language sql stable
security invoker
set search_path = ''
as $$
  select a.ruta, a.nombre, a.tipo, a.bytes, a.creado_en,
         case when o.user_metadata->>'tipo_documento' in (
           'orden_compra', 'contrato', 'acta_entrega', 'constancia_recepcion', 'factura', 'voucher_pago', 'foto_cheque'
         ) then o.user_metadata->>'tipo_documento' end
  from public.pedido_adjuntos_listar(p_pedido_id, p_despues_de) a
  join storage.objects o on o.bucket_id = 'pedido-adjuntos' and o.name collate "C" = a.ruta
  order by a.ruta collate "C";
$$;

revoke all on function public.pedido_adjuntos_listar_documentos(bigint, text) from anon, public;
grant execute on function public.pedido_adjuntos_listar_documentos(bigint, text) to authenticated, service_role;

do $$
declare
  firma regprocedure := 'public.pedido_adjuntos_listar_documentos(bigint,text)'::regprocedure;
  detalle jsonb;
begin
  select jsonb_build_object(
    'invoker', not p.prosecdef,
    'anon_ejecuta', has_function_privilege('anon', firma, 'EXECUTE'),
    'authenticated_ejecuta', has_function_privilege('authenticated', firma, 'EXECUTE'),
    'service_role_ejecuta', has_function_privilege('service_role', firma, 'EXECUTE'),
    'pedido_inexistente', (select count(*) from public.pedido_adjuntos_listar_documentos(0))
  ) into detalle from pg_proc p where p.oid = firma;

  if detalle is distinct from '{"invoker":true,"anon_ejecuta":false,"authenticated_ejecuta":true,"service_role_ejecuta":true,"pedido_inexistente":0}'::jsonb then
    raise exception 'ENSAYO tipo-documento FALLÓ: %', detalle;
  end if;
  raise exception 'ENSAYO tipo-documento OK (revertido): %', detalle;
end;
$$;

rollback;
