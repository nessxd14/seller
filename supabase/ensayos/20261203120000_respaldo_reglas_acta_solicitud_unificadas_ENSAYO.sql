-- ENSAYO de 20261203120000_respaldo_reglas_acta_solicitud_unificadas.sql: migración + pruebas, todo revertido.
-- Requiere la 20261203010000 aplicada. Termina con un error final: «ENSAYO respaldo-unificado OK» (todo PASS) o «FALLÓ».
-- Cambia temporalmente el rol de un perfil existente, solo dentro de la transacción.

begin;

create or replace function seller_adjuntos.respaldo_reglas(p_categoria text)
returns table (orden int, requisito text, etiqueta text, nivel text, tipos text[])
language sql immutable set search_path = ''
as $$
  select r.orden, r.requisito, r.etiqueta, r.nivel, r.tipos
  from (values
    ('INSTITUCIONAL', 1, 'titulo', 'Título del proceso de compra', 'obligatorio', null::text[]),
    ('CORPORATIVO', 1, 'titulo', 'Título del proceso de compra', 'opcional', null::text[]),
    ('INSTITUCIONAL', 2, 'orden_compra', 'Orden de compra', 'obligatorio', array['orden_compra']),
    ('CORPORATIVO', 2, 'orden_compra', 'Orden de compra', 'obligatorio', array['orden_compra']),
    ('INSTITUCIONAL', 3, 'contrato', 'Contrato', 'opcional', array['contrato']),
    ('CORPORATIVO', 3, 'contrato', 'Contrato', 'opcional', array['contrato']),
    ('INSTITUCIONAL', 4, 'acta_entrega', 'Acta de entrega / Constancia de recepción de entrega', 'requerido', array['acta_entrega', 'constancia_recepcion']),
    ('CORPORATIVO', 4, 'acta_entrega', 'Acta de entrega / Constancia de recepción de entrega', 'requerido', array['acta_entrega', 'constancia_recepcion']),
    ('MAYOR', 4, 'acta_entrega', 'Acta de entrega / Constancia de recepción de entrega', 'requerido', array['acta_entrega', 'constancia_recepcion']),
    ('INSTITUCIONAL', 5, 'factura', 'Factura', 'requerido', array['factura']),
    ('CORPORATIVO', 5, 'factura', 'Factura', 'requerido', array['factura']),
    ('INSTITUCIONAL', 6, 'solicitud_pago', 'Solicitud de pago / Recepción de solicitud de pago', 'requerido', array['solicitud_pago']),
    ('CORPORATIVO', 6, 'solicitud_pago', 'Solicitud de pago / Recepción de solicitud de pago', 'requerido', array['solicitud_pago']),
    ('INSTITUCIONAL', 7, 'comprobante_pago', 'Cheque, voucher o comprobante SIGEP', 'requerido',
      array['voucher_pago', 'foto_cheque', 'comprobante_sigep']),
    ('CORPORATIVO', 7, 'comprobante_pago', 'Comprobante del medio de pago', 'requerido',
      array['voucher_pago', 'foto_cheque', 'comprobante_pago']),
    ('MAYOR', 7, 'comprobante_pago', 'Comprobante del medio de pago', 'requerido',
      array['voucher_pago', 'foto_cheque', 'comprobante_pago'])
  ) as r(categoria, orden, requisito, etiqueta, nivel, tipos)
  where r.categoria = p_categoria
  order by r.orden;
$$;
revoke all on function seller_adjuntos.respaldo_reglas(text) from anon, public;
grant execute on function seller_adjuntos.respaldo_reglas(text) to authenticated, service_role;

-- Ayudas del ensayo (temporales: se van con el rollback) ---------------------------------------------

-- Ejecuta una sentencia como `authenticated` con un JWT falso. Devuelve las filas como jsonb,
-- '[]' si fue DML, o {"error": sqlstate, "msg": ...} si falló.
create function pg_temp.como(p_uid uuid, p_sql text) returns jsonb language plpgsql as $f$
declare v jsonb;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  execute 'set local role authenticated';
  begin
    if lower(left(btrim(p_sql), 6)) = 'select' then
      execute 'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from (' || p_sql || ') t' into v;
    else
      execute p_sql;
      v := '[]'::jsonb;
    end if;
    execute 'reset role';
    return v;
  exception when others then
    execute 'reset role';
    return jsonb_build_object('error', sqlstate, 'msg', sqlerrm);
  end;
end $f$;

create function pg_temp.linea(p_caso text, p_ok boolean, p_detalle text default '') returns text language sql as $f$
  select case when coalesce(p_ok, false) then 'PASS · ' || p_caso
    else 'FAIL · ' || p_caso || ' · ' || coalesce(p_detalle, '(sin detalle)') end || E'\n'
$f$;

create function pg_temp.fila(p_filas jsonb, p_clave text, p_valor text) returns jsonb language sql as $f$
  select case when jsonb_typeof(p_filas) <> 'array' then p_filas
    else (select x from jsonb_array_elements(p_filas) x where x->>p_clave = p_valor limit 1) end
$f$;

create function pg_temp.estado_de(p_filas jsonb, p_req text) returns text language sql as $f$
  select case when jsonb_typeof(p_filas) <> 'array' then 'ERROR ' || coalesce(p_filas->>'error', '')
    else (select x->>'estado' from jsonb_array_elements(p_filas) x where x->>'requisito' = p_req limit 1) end
$f$;

create function pg_temp.error_de(p_resultado jsonb) returns text language sql as $f$
  select case when jsonb_typeof(p_resultado) = 'object' then p_resultado->>'error' else 'OK' end
$f$;

create function pg_temp.poner_rol(p_uid uuid, p_rol text, p_hermes boolean) returns void language sql as $f$
  update public.perfil set rol = p_rol, hermes_acceso = p_hermes where id = p_uid
$f$;

create function pg_temp.archivo(p_pedido bigint, p_tipo text, p_doc uuid, p_solicitud uuid default null)
returns void language sql as $f$
  insert into storage.objects (bucket_id, name, user_metadata)
  values ('pedido-adjuntos', p_pedido::text || '/' || gen_random_uuid()::text,
    jsonb_strip_nulls(jsonb_build_object('nombre', 'ensayo.pdf', 'tipo_documento', p_tipo,
      'documento_id', p_doc, 'solicitud_id', p_solicitud)))
$f$;

do $ensayo$
declare
  v_uid uuid;
  v_log text := '';
  v_inst bigint; v_corp bigint; v_may bigint;
  v_f jsonb; v_r jsonb; v_x jsonb;
begin
  select p.id into v_uid from public.perfil p where p.activo order by p.hermes_acceso desc, p.creado_en, p.id limit 1;
  if v_uid is null then raise exception 'El ensayo necesita al menos un perfil activo'; end if;
  insert into public.pedido (categoria) values ('INSTITUCIONAL') returning id into v_inst;
  insert into public.pedido (categoria) values ('CORPORATIVO') returning id into v_corp;
  insert into public.pedido (categoria) values ('MAYOR') returning id into v_may;
  perform pg_temp.poner_rol(v_uid, 'gerente', true);

  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_inst));
  v_log := v_log || pg_temp.linea('1a INSTITUCIONAL: 7 requisitos, sin constancia_recepcion ni recepcion_solicitud',
    jsonb_array_length(v_f) = 7 and pg_temp.estado_de(v_f, 'constancia_recepcion') is null
    and pg_temp.estado_de(v_f, 'recepcion_solicitud') is null and pg_temp.estado_de(v_f, 'acta_entrega') = 'falta', v_f::text);
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_corp));
  v_log := v_log || pg_temp.linea('1b CORPORATIVO: 7 requisitos', jsonb_array_length(v_f) = 7, v_f::text);
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_may));
  v_log := v_log || pg_temp.linea('1c MAYOR sigue con 2 requisitos', jsonb_array_length(v_f) = 2, v_f::text);

  perform pg_temp.archivo(v_inst, 'constancia_recepcion', gen_random_uuid());
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_inst));
  v_log := v_log || pg_temp.linea('2a un archivo antiguo constancia_recepcion cumple acta_entrega',
    pg_temp.estado_de(v_f, 'acta_entrega') = 'cargado', v_f::text);
  perform pg_temp.archivo(v_may, 'acta_entrega', gen_random_uuid());
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_may));
  v_log := v_log || pg_temp.linea('2b un acta_entrega nueva cumple acta_entrega', pg_temp.estado_de(v_f, 'acta_entrega') = 'cargado', v_f::text);

  perform pg_temp.archivo(v_inst, 'solicitud_pago', gen_random_uuid());
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_inst));
  v_r := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_resumen(array[%s]::bigint[])', v_inst));
  v_log := v_log || pg_temp.linea('3 una solicitud_pago basta (sin recepción aparte): total 6, cumplidos 2, pendientes 3 (titulo, orden_compra, factura)',
    pg_temp.estado_de(v_f, 'solicitud_pago') = 'cargado' and (v_r->0->>'total')::int = 6
    and (v_r->0->>'cumplidos')::int = 2 and (v_r->0->>'pendientes')::int = 3, v_r::text);

  v_x := pg_temp.como(v_uid, format($q$select public.pedido_respaldo_marcar_no_requerido(%s, 'recepcion_solicitud', 'Ya no es un requisito') as id$q$, v_inst));
  v_log := v_log || pg_temp.linea('4 ya no se puede exceptuar recepcion_solicitud: 22023', pg_temp.error_de(v_x) = '22023', v_x::text);

  if position('FAIL ·' in v_log) > 0 then
    raise exception E'ENSAYO respaldo-unificado FALLÓ:
%', v_log;
  end if;
  raise exception E'ENSAYO respaldo-unificado OK (revertido):
%', v_log;
end;
$ensayo$;

rollback;
