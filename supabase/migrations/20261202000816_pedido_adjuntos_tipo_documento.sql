-- Expone el tipo documental de los adjuntos de Seller respetando las políticas de Storage.
-- Requiere 20261201144144_pedido_adjuntos.sql. Pendiente de aplicar y verificar antes del merge.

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

commit;
