-- ENSAYO de 20261203010000_respaldo_reglas_y_seguimiento.sql: migración + pruebas, todo revertido.
-- Resultado: un único error al final con una línea PASS/FAIL por caso («ENSAYO respaldo OK» o «FALLÓ»).
-- Si la primera línea dice FALLÓ, la base no cambia: es un ensayo. Nada queda aplicado (termina en ROLLBACK).
-- Usa un perfil activo existente y cambia su rol/hermes_acceso solo dentro de la transacción.
-- Si hubiera cambios en la migración, regenerar este archivo copiando su cuerpo aquí.

-- Reglas de respaldo compartidas (Seller + Conciliador), excepciones «No se requiere»,
-- seguimiento de cobro («Cobrar hoy»), revisión de pedido y rechazo de pagos de Hermes.
-- Requiere 20261201144144_pedido_adjuntos.sql, 20261202000816_pedido_adjuntos_tipo_documento.sql
-- y 20261202222438_pedido_adjuntos_expediente.sql (aplicadas) y el esquema hermes de producción.
-- Pendiente de ensayar y aplicar por Ness: no se aplica desde el agente.
--
-- Decisiones que conviene revisar antes de aplicar:
--  · «Despachado» (para «documentos pendientes») es el mismo criterio del Conciliador: el pedido
--    tiene al menos una partida no anulada con hermes.v_partida_estado.fecha_entrega not null
--    (la fija hermes.sincronizar_entrega_pedido al entregar) y el pedido no está CANCELADO.
--    No se materializa aquí: el Conciliador filtra con pedido_respaldo_resumen().pendientes > 0.
--  · hermes.pago.confirmacion_humana exigía confirmado_por/confirmado_en en todo estado distinto de
--    PROPUESTO. Un rechazo no es una confirmación, así que RECHAZADO queda exento y el actor se
--    guarda en rechazado_por/rechazado_en.
--  · TODO: avisar a caja cuando se rechaza un pago de Hermes. No existe un auxiliar de aviso para
--    pagos de Hermes (public.caja_notificar solo lo usan los eventos de caja-almacén), así que
--    hermes.rechazar_pago no notifica.

-- Reglas de respaldo compartidas (Seller + Conciliador), excepciones «No se requiere»,
-- seguimiento de cobro («Cobrar hoy»), revisión de pedido y rechazo de pagos de Hermes.
-- Requiere 20261201144144_pedido_adjuntos.sql, 20261202000816_pedido_adjuntos_tipo_documento.sql
-- y 20261202222438_pedido_adjuntos_expediente.sql (aplicadas) y el esquema hermes de producción.
-- Pendiente de ensayar y aplicar por Ness: no se aplica desde el agente.
--
-- Decisiones que conviene revisar antes de aplicar:
--  · «Despachado» (para «documentos pendientes») es el mismo criterio del Conciliador: el pedido
--    tiene al menos una partida no anulada con hermes.v_partida_estado.fecha_entrega not null
--    (la fija hermes.sincronizar_entrega_pedido al entregar) y el pedido no está CANCELADO.
--    No se materializa aquí: el Conciliador filtra con pedido_respaldo_resumen().pendientes > 0.
--  · hermes.pago.confirmacion_humana exigía confirmado_por/confirmado_en en todo estado distinto de
--    PROPUESTO. Un rechazo no es una confirmación, así que RECHAZADO queda exento y el actor se
--    guarda en rechazado_por/rechazado_en.
--  · Un pedido sin partidas no anuladas cuenta como no pagado: su comprobante_pago queda en
--    espera_pago (nunca en falta) hasta que exista una partida y se salde. Un sobrepago cuenta como pagado.
--  · Los pedidos de categorías fuera de TIENDA/INSTITUCIONAL/CORPORATIVO/MAYOR no devuelven fila:
--    quien consulte debe leer la ausencia como «sin requisitos».
--  · «Cobrar hoy»: la última fecha programada no caduca; si pasó y el cliente sigue con deuda,
--    vuelve a tocar cada día hasta gestionarlo o programar otra fecha.
--  · Las acciones de excepción y de cobro exigen hermes.rol_actual() (gerente/admin con hermes_acceso),
--    igual que hermes.confirmar_pago; la lectura también admite los roles de lectura de pedido-adjuntos.
--  · Antes de aplicar, revisar en la base real los triggers de hermes.pago y public.perfil
--    (el trigger de auditoría de pagos no compara rechazado_por/rechazado_en).
--  · TODO: avisar a caja cuando se rechaza un pago de Hermes. No existe un auxiliar de aviso para
--    pagos de Hermes (public.caja_notificar solo lo usan los eventos de caja-almacén), así que
--    hermes.rechazar_pago no notifica.

begin;

-- 1. Reglas de requisitos: única fuente de verdad ----------------------------------------------

-- nivel: obligatorio (chip «Obligatorio»), requerido (cuenta) u opcional (no cuenta).
-- tipos: tipos de archivo que satisfacen el requisito (null en titulo, que vive en proceso_compra).
create function seller_adjuntos.respaldo_reglas(p_categoria text)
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
    ('INSTITUCIONAL', 4, 'acta_entrega', 'Acta de entrega firmada', 'requerido', array['acta_entrega']),
    ('CORPORATIVO', 4, 'acta_entrega', 'Acta de entrega firmada', 'requerido', array['acta_entrega']),
    ('MAYOR', 4, 'acta_entrega', 'Acta de entrega firmada', 'requerido', array['acta_entrega']),
    ('INSTITUCIONAL', 5, 'constancia_recepcion', 'Constancia de recepción de la entrega', 'requerido', array['constancia_recepcion']),
    ('CORPORATIVO', 5, 'constancia_recepcion', 'Constancia de recepción de la entrega', 'requerido', array['constancia_recepcion']),
    ('INSTITUCIONAL', 6, 'factura', 'Factura', 'requerido', array['factura']),
    ('CORPORATIVO', 6, 'factura', 'Factura', 'requerido', array['factura']),
    ('INSTITUCIONAL', 7, 'solicitud_pago', 'Solicitud de pago', 'requerido', array['solicitud_pago']),
    ('CORPORATIVO', 7, 'solicitud_pago', 'Solicitud de pago', 'requerido', array['solicitud_pago']),
    ('INSTITUCIONAL', 8, 'recepcion_solicitud', 'Recepción de la solicitud', 'requerido', array['recepcion_solicitud']),
    ('CORPORATIVO', 8, 'recepcion_solicitud', 'Recepción de la solicitud', 'requerido', array['recepcion_solicitud']),
    ('INSTITUCIONAL', 9, 'comprobante_pago', 'Cheque, voucher o comprobante SIGEP', 'requerido',
      array['voucher_pago', 'foto_cheque', 'comprobante_sigep']),
    ('CORPORATIVO', 9, 'comprobante_pago', 'Comprobante del medio de pago', 'requerido',
      array['voucher_pago', 'foto_cheque', 'comprobante_pago']),
    ('MAYOR', 9, 'comprobante_pago', 'Comprobante del medio de pago', 'requerido',
      array['voucher_pago', 'foto_cheque', 'comprobante_pago'])
  ) as r(categoria, orden, requisito, etiqueta, nivel, tipos)
  where r.categoria = p_categoria
  order by r.orden;
$$;
revoke all on function seller_adjuntos.respaldo_reglas(text) from anon, public;
grant execute on function seller_adjuntos.respaldo_reglas(text) to authenticated, service_role;

-- Mismos roles de lectura que el bucket pedido-adjuntos, o cualquiera con acceso a Hermes.
create function seller_adjuntos.respaldo_puede_leer()
returns boolean
language sql stable security invoker set search_path = ''
as $$
  select coalesce(public.app_rol_actual() in (
      'admin','gerente','supervisor','vendedor','vendedor_mayoreo','almacen','almacenero','auditor','operario'
    ), false)
    or coalesce(hermes.rol_actual() <> '', false);
$$;
revoke all on function seller_adjuntos.respaldo_puede_leer() from anon, public;
grant execute on function seller_adjuntos.respaldo_puede_leer() to authenticated, service_role;

-- 2. Excepciones «No se requiere» ---------------------------------------------------------------

create table seller_adjuntos.respaldo_excepcion (
  id bigint generated always as identity primary key,
  pedido_id bigint not null references public.pedido(id) on delete cascade,
  requisito text not null check (requisito in (
    'titulo','orden_compra','acta_entrega','constancia_recepcion','factura',
    'solicitud_pago','recepcion_solicitud','comprobante_pago'
  )),
  motivo text not null check (motivo = btrim(motivo) and char_length(motivo) between 3 and 300),
  creado_por uuid default auth.uid(),
  creado_por_nombre text,
  creado_en timestamptz not null default now(),
  revocado_en timestamptz,
  revocado_por uuid
);
create unique index respaldo_excepcion_vigente on seller_adjuntos.respaldo_excepcion (pedido_id, requisito)
  where revocado_en is null;
create index respaldo_excepcion_pedido on seller_adjuntos.respaldo_excepcion (pedido_id);

alter table seller_adjuntos.respaldo_excepcion enable row level security;
revoke all on seller_adjuntos.respaldo_excepcion from anon, public, authenticated;
grant select on seller_adjuntos.respaldo_excepcion to authenticated, service_role;

create policy respaldo_excepcion_leer on seller_adjuntos.respaldo_excepcion for select to authenticated
using (
  (select public.app_rol_actual()) in ('admin','gerente','supervisor','vendedor','vendedor_mayoreo','almacen','almacenero','auditor','operario')
);

create function public.pedido_respaldo_marcar_no_requerido(p_pedido_id bigint, p_requisito text, p_motivo text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_categoria text;
  v_id bigint;
begin
  if not coalesce(hermes.rol_actual() in ('gerente','admin'), false) then
    raise exception 'Solo gerencia puede marcar un requisito como no requerido' using errcode = '42501';
  end if;
  if char_length(v_motivo) not between 3 and 300 then
    raise exception 'Escribe el motivo (entre 3 y 300 caracteres)' using errcode = '22023';
  end if;
  select p.categoria::text into v_categoria from public.pedido p where p.id = p_pedido_id for share;
  if not found then
    raise exception 'El pedido % no existe', p_pedido_id using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from seller_adjuntos.respaldo_reglas(v_categoria) r
    where r.requisito = p_requisito and r.nivel <> 'opcional'
  ) then
    raise exception 'El requisito "%" no aplica a un pedido % o es opcional', p_requisito, v_categoria
      using errcode = '22023';
  end if;
  insert into seller_adjuntos.respaldo_excepcion (pedido_id, requisito, motivo, creado_por, creado_por_nombre)
  values (
    p_pedido_id, p_requisito, v_motivo, auth.uid(),
    coalesce((select pf.nombre from public.perfil pf where pf.id = auth.uid()), auth.jwt() ->> 'email')
  )
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'Este requisito ya está marcado como no requerido en el pedido %', p_pedido_id
    using errcode = 'PT409';
end;
$$;
revoke all on function public.pedido_respaldo_marcar_no_requerido(bigint, text, text) from anon, public;
grant execute on function public.pedido_respaldo_marcar_no_requerido(bigint, text, text) to authenticated, service_role;

create function public.pedido_respaldo_volver_a_pedir(p_pedido_id bigint, p_requisito text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not coalesce(hermes.rol_actual() in ('gerente','admin'), false) then
    raise exception 'Solo gerencia puede volver a pedir un requisito' using errcode = '42501';
  end if;
  update seller_adjuntos.respaldo_excepcion e
  set revocado_en = now(), revocado_por = auth.uid()
  where e.pedido_id = p_pedido_id and e.requisito = p_requisito and e.revocado_en is null;
  if not found then
    raise exception 'El requisito "%" no tiene una excepción vigente en el pedido %', p_requisito, p_pedido_id
      using errcode = 'PT404';
  end if;
end;
$$;
revoke all on function public.pedido_respaldo_volver_a_pedir(bigint, text) from anon, public;
grant execute on function public.pedido_respaldo_volver_a_pedir(bigint, text) to authenticated, service_role;

-- 3. Estado y resumen del respaldo --------------------------------------------------------------

create function public.pedido_respaldo_estado(p_pedido_ids bigint[])
returns table (
  pedido_id bigint, categoria text, requisito text, etiqueta text, obligatorio boolean, opcional boolean,
  estado text, documentos int, excepcion_motivo text, excepcion_por text, excepcion_en timestamptz, pagado boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_pedido_ids is null then return; end if;
  if cardinality(p_pedido_ids) > 200 then
    raise exception 'Se pueden consultar hasta 200 pedidos por llamada' using errcode = '22023';
  end if;
  if not seller_adjuntos.respaldo_puede_leer() then return; end if;

  return query
  with pedidos as (
    select p.id, p.categoria::text as categoria
    from public.pedido p
    where p.id = any(p_pedido_ids) and p.categoria::text in ('INSTITUCIONAL','CORPORATIVO','MAYOR')
  ),
  -- Un documento es el grupo de archivos con el mismo documento_id; los archivos antiguos van por ruta.
  archivos as (
    select p.id as pedido_id,
      o.user_metadata->>'tipo_documento' as tipo,
      coalesce(o.user_metadata->>'documento_id', o.name) as doc,
      o.user_metadata->>'solicitud_id' as solicitud
    from pedidos p
    join storage.objects o on o.bucket_id = 'pedido-adjuntos'
      and o.name collate "C" >= p.id::text || '/'
      and o.name collate "C" < p.id::text || '0'
  ),
  pago as (
    select v.pedido_id, (coalesce(sum(v.pendiente), 0) <= 0) as pagado
    from hermes.v_partida_estado v
    where v.pedido_id = any(p_pedido_ids) and v.estado::text not in ('ANULADA','CANCELADA')
    group by v.pedido_id
  ),
  calculo as (
    select p.id as pedido_id, p.categoria, r.orden, r.requisito, r.etiqueta, r.nivel, d.docs,
      case r.requisito
        when 'recepcion_solicitud' then
          exists (select 1 from archivos a where a.pedido_id = p.id and a.tipo = 'solicitud_pago')
          and not exists (
            select 1 from archivos s where s.pedido_id = p.id and s.tipo = 'solicitud_pago'
              and not exists (select 1 from archivos x where x.pedido_id = p.id
                and x.tipo = 'recepcion_solicitud' and x.solicitud = s.doc)
          )
        else d.docs > 0
      end as cumple
    from pedidos p
    cross join lateral seller_adjuntos.respaldo_reglas(p.categoria) r
    cross join lateral (
      select case r.requisito
        when 'titulo' then (
          select count(*)::int from seller_adjuntos.proceso_compra c
          where c.pedido_id = p.id and btrim(c.titulo) <> '')
        else (
          select count(distinct a.doc)::int from archivos a
          where a.pedido_id = p.id and a.tipo = any(r.tipos))
      end as docs
    ) d
  )
  select c.pedido_id, c.categoria, c.requisito, c.etiqueta,
    c.nivel = 'obligatorio', c.nivel = 'opcional',
    case
      when e.id is not null then 'no_requerido'
      when c.cumple then 'cargado'
      when c.nivel = 'opcional' then 'opcional_vacio'
      when c.requisito = 'comprobante_pago' and not coalesce(g.pagado, false) then 'espera_pago'
      else 'falta'
    end,
    c.docs, e.motivo, e.creado_por_nombre, e.creado_en, coalesce(g.pagado, false)
  from calculo c
  left join seller_adjuntos.respaldo_excepcion e
    on e.pedido_id = c.pedido_id and e.requisito = c.requisito and e.revocado_en is null
  left join pago g on g.pedido_id = c.pedido_id
  order by c.pedido_id, c.orden;
end;
$$;
revoke all on function public.pedido_respaldo_estado(bigint[]) from anon, public;
grant execute on function public.pedido_respaldo_estado(bigint[]) to authenticated, service_role;

-- total cuenta lo que no es opcional ni está exceptuado; el pedido «sin requisitos» (TIENDA) queda completo.
create function public.pedido_respaldo_resumen(p_pedido_ids bigint[])
returns table (
  pedido_id bigint, total int, cumplidos int, completo boolean,
  falta_obligatorio boolean, pendientes int, espera_pago boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_pedido_ids is null then return; end if;
  if cardinality(p_pedido_ids) > 200 then
    raise exception 'Se pueden consultar hasta 200 pedidos por llamada' using errcode = '22023';
  end if;
  if not seller_adjuntos.respaldo_puede_leer() then return; end if;

  return query
  with estado as (select * from public.pedido_respaldo_estado(p_pedido_ids)),
  resumen as (
    select e.pedido_id,
      count(*) filter (where not e.opcional and e.estado <> 'no_requerido')::int as total,
      count(*) filter (where not e.opcional and e.estado = 'cargado')::int as cumplidos,
      coalesce(bool_or(e.obligatorio and e.estado = 'falta'), false) as falta_obligatorio,
      count(*) filter (where e.estado = 'falta')::int as pendientes,
      coalesce(bool_or(e.estado = 'espera_pago'), false) as espera_pago
    from estado e
    group by e.pedido_id
  )
  select p.id, coalesce(r.total, 0), coalesce(r.cumplidos, 0),
    coalesce(r.total, 0) = coalesce(r.cumplidos, 0),
    coalesce(r.falta_obligatorio, false), coalesce(r.pendientes, 0), coalesce(r.espera_pago, false)
  from public.pedido p
  left join resumen r on r.pedido_id = p.id
  where p.id = any(p_pedido_ids) and p.categoria::text in ('TIENDA','INSTITUCIONAL','CORPORATIVO','MAYOR')
  order by p.id;
end;
$$;
revoke all on function public.pedido_respaldo_resumen(bigint[]) from anon, public;
grant execute on function public.pedido_respaldo_resumen(bigint[]) to authenticated, service_role;

-- 4. Seguimiento de cobro («Cobrar hoy») ------------------------------------------------------

create table hermes.cobro_seguimiento_evento (
  id bigint generated always as identity primary key,
  cliente_id bigint not null references hermes.cliente(id),
  tipo text not null check (tipo in ('GESTIONADO','PROGRAMADO','DESHECHO')),
  fecha_proxima date,
  nota text check (char_length(nota) <= 300),
  creado_por text,
  creado_en timestamptz not null default now(),
  check ((tipo = 'PROGRAMADO') = (fecha_proxima is not null))
);
create index cobro_seguimiento_evento_cliente on hermes.cobro_seguimiento_evento (cliente_id, id);
alter table hermes.cobro_seguimiento_evento enable row level security;
revoke all on hermes.cobro_seguimiento_evento from anon, public, authenticated, service_role;

create function hermes.cobro_seguimiento_bloquear()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception 'El seguimiento de cobro es un historial: no se modifica ni se borra' using errcode = '42501';
end;
$$;
revoke all on function hermes.cobro_seguimiento_bloquear() from anon, public;
create trigger cobro_seguimiento_no_modificar before update or delete on hermes.cobro_seguimiento_evento
  for each row execute function hermes.cobro_seguimiento_bloquear();

-- Eventos efectivos: PROGRAMADO, y GESTIONADO que no tiene un DESHECHO posterior el mismo día (La Paz).
create function hermes.cobro_seguimiento_actual(p_cliente_ids bigint[])
returns table (
  cliente_id bigint, proxima_fecha date, gestionado_hoy_en timestamptz,
  ultimo_contacto_en timestamptz, ultima_nota text, toca_hoy boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_hoy date := (now() at time zone 'America/La_Paz')::date;
begin
  if not coalesce(hermes.rol_actual() <> '', false) then
    raise exception 'Sin acceso a Hermes' using errcode = '42501';
  end if;
  if p_cliente_ids is null then return; end if;
  if cardinality(p_cliente_ids) > 1000 then
    raise exception 'Se pueden consultar hasta 1000 clientes por llamada' using errcode = '22023';
  end if;

  return query
  with ev as (
    select e.id, e.cliente_id, e.tipo, e.fecha_proxima, e.nota, e.creado_en,
      (e.creado_en at time zone 'America/La_Paz')::date as dia
    from hermes.cobro_seguimiento_evento e
    where e.cliente_id = any(p_cliente_ids)
  ),
  efectivo as (
    select g.* from ev g
    where g.tipo = 'PROGRAMADO'
      or (g.tipo = 'GESTIONADO' and not exists (
        select 1 from ev d where d.cliente_id = g.cliente_id and d.tipo = 'DESHECHO' and d.dia = g.dia and d.id > g.id))
  ),
  resumen as (
    select f.cliente_id,
      (array_agg(f.fecha_proxima order by f.id desc) filter (where f.tipo = 'PROGRAMADO'))[1] as proxima,
      max(f.creado_en) filter (where f.tipo = 'GESTIONADO' and f.dia = v_hoy) as hoy_en,
      max(f.creado_en) filter (where f.tipo = 'GESTIONADO') as ultimo,
      (array_agg(f.nota order by f.id desc) filter (where f.nota is not null))[1] as nota
    from efectivo f
    group by f.cliente_id
  )
  select c.id, r.proxima, r.hoy_en, r.ultimo, r.nota,
    coalesce(s.saldo_confirmado, 0) > 0
      and (r.proxima is null or r.proxima <= v_hoy)
      and r.hoy_en is null
  from hermes.cliente c
  left join resumen r on r.cliente_id = c.id
  left join hermes.v_saldo_cliente s on s.cliente_id = c.id
  where c.id = any(p_cliente_ids)
  order by c.id;
end;
$$;
revoke all on function hermes.cobro_seguimiento_actual(bigint[]) from anon, public;
grant execute on function hermes.cobro_seguimiento_actual(bigint[]) to authenticated, service_role;

create function hermes.cobro_marcar_gestionado(p_cliente_id bigint, p_nota text default null)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_hoy date := (now() at time zone 'America/La_Paz')::date;
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
  v_ultimo record;
  v_id bigint;
begin
  if not coalesce(hermes.rol_actual() in ('gerente','admin'), false) then
    raise exception 'Solo gerencia puede registrar la gestión de cobro' using errcode = '42501';
  end if;
  if char_length(v_nota) > 300 then
    raise exception 'La nota admite hasta 300 caracteres' using errcode = '22023';
  end if;
  if not exists (select 1 from hermes.cliente c where c.id = p_cliente_id) then
    raise exception 'El cliente % no existe', p_cliente_id using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('cobro_seguimiento:' || p_cliente_id, 0));

  select e.id, e.tipo into v_ultimo
  from hermes.cobro_seguimiento_evento e
  where e.cliente_id = p_cliente_id and e.tipo in ('GESTIONADO','DESHECHO')
    and (e.creado_en at time zone 'America/La_Paz')::date = v_hoy
  order by e.id desc limit 1;
  if found and v_ultimo.tipo = 'GESTIONADO' then
    return v_ultimo.id;
  end if;

  insert into hermes.cobro_seguimiento_evento (cliente_id, tipo, nota, creado_por)
  values (p_cliente_id, 'GESTIONADO', v_nota,
    coalesce((select pf.nombre from public.perfil pf where pf.id = auth.uid()), auth.jwt() ->> 'email'))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function hermes.cobro_marcar_gestionado(bigint, text) from anon, public;
grant execute on function hermes.cobro_marcar_gestionado(bigint, text) to authenticated, service_role;

create function hermes.cobro_programar(p_cliente_id bigint, p_fecha date, p_nota text default null)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_hoy date := (now() at time zone 'America/La_Paz')::date;
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
  v_id bigint;
begin
  if not coalesce(hermes.rol_actual() in ('gerente','admin'), false) then
    raise exception 'Solo gerencia puede programar el cobro' using errcode = '42501';
  end if;
  if p_fecha is null or p_fecha < v_hoy then
    raise exception 'La fecha de cobro no puede ser anterior a hoy' using errcode = '22023';
  end if;
  if char_length(v_nota) > 300 then
    raise exception 'La nota admite hasta 300 caracteres' using errcode = '22023';
  end if;
  if not exists (select 1 from hermes.cliente c where c.id = p_cliente_id) then
    raise exception 'El cliente % no existe', p_cliente_id using errcode = 'P0002';
  end if;

  insert into hermes.cobro_seguimiento_evento (cliente_id, tipo, fecha_proxima, nota, creado_por)
  values (p_cliente_id, 'PROGRAMADO', p_fecha, v_nota,
    coalesce((select pf.nombre from public.perfil pf where pf.id = auth.uid()), auth.jwt() ->> 'email'))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function hermes.cobro_programar(bigint, date, text) from anon, public;
grant execute on function hermes.cobro_programar(bigint, date, text) to authenticated, service_role;

create function hermes.cobro_deshacer_gestion(p_cliente_id bigint)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_hoy date := (now() at time zone 'America/La_Paz')::date;
  v_ultimo record;
  v_id bigint;
begin
  if not coalesce(hermes.rol_actual() in ('gerente','admin'), false) then
    raise exception 'Solo gerencia puede deshacer la gestión de cobro' using errcode = '42501';
  end if;
  if not exists (select 1 from hermes.cliente c where c.id = p_cliente_id) then
    raise exception 'El cliente % no existe', p_cliente_id using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('cobro_seguimiento:' || p_cliente_id, 0));

  select e.tipo into v_ultimo
  from hermes.cobro_seguimiento_evento e
  where e.cliente_id = p_cliente_id and e.tipo in ('GESTIONADO','DESHECHO')
    and (e.creado_en at time zone 'America/La_Paz')::date = v_hoy
  order by e.id desc limit 1;
  if not found or v_ultimo.tipo <> 'GESTIONADO' then
    raise exception 'El cliente % no tiene una gestión de hoy para deshacer', p_cliente_id using errcode = 'PT409';
  end if;

  insert into hermes.cobro_seguimiento_evento (cliente_id, tipo, creado_por)
  values (p_cliente_id, 'DESHECHO',
    coalesce((select pf.nombre from public.perfil pf where pf.id = auth.uid()), auth.jwt() ->> 'email'))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function hermes.cobro_deshacer_gestion(bigint) from anon, public;
grant execute on function hermes.cobro_deshacer_gestion(bigint) to authenticated, service_role;

-- 5. Revisión de pedido -----------------------------------------------------------------------

create table hermes.pedido_revision (
  pedido_id bigint primary key references public.pedido(id) on delete cascade,
  revisado_por text not null,
  revisado_en timestamptz not null default now()
);
alter table hermes.pedido_revision enable row level security;
revoke all on hermes.pedido_revision from anon, public, authenticated, service_role;

create function hermes.marcar_pedido_revisado(p_pedido_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not coalesce(hermes.rol_actual() in ('gerente','admin'), false) then
    raise exception 'Solo gerencia puede marcar un pedido como revisado' using errcode = '42501';
  end if;
  if not exists (select 1 from public.pedido p where p.id = p_pedido_id) then
    raise exception 'El pedido % no existe', p_pedido_id using errcode = 'P0002';
  end if;
  insert into hermes.pedido_revision (pedido_id, revisado_por)
  values (p_pedido_id,
    coalesce((select pf.nombre from public.perfil pf where pf.id = auth.uid()), auth.jwt() ->> 'email'))
  on conflict (pedido_id) do nothing;
end;
$$;
revoke all on function hermes.marcar_pedido_revisado(bigint) from anon, public;
grant execute on function hermes.marcar_pedido_revisado(bigint) to authenticated, service_role;

-- La tabla no se lee directo (RLS sin políticas): el Conciliador consulta por esta función.
create function hermes.pedidos_revisados(p_pedido_ids bigint[])
returns table (pedido_id bigint, revisado_por text, revisado_en timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not coalesce(hermes.rol_actual() <> '', false) then
    raise exception 'Sin acceso a Hermes' using errcode = '42501';
  end if;
  if p_pedido_ids is null then return; end if;
  if cardinality(p_pedido_ids) > 1000 then
    raise exception 'Se pueden consultar hasta 1000 pedidos por llamada' using errcode = '22023';
  end if;
  return query
  select r.pedido_id, r.revisado_por, r.revisado_en
  from hermes.pedido_revision r
  where r.pedido_id = any(p_pedido_ids)
  order by r.pedido_id;
end;
$$;
revoke all on function hermes.pedidos_revisados(bigint[]) from anon, public;
grant execute on function hermes.pedidos_revisados(bigint[]) to authenticated, service_role;

-- 6. Rechazo de pagos propuestos -----------------------------------------------------------------

alter table hermes.pago
  add column if not exists rechazado_por text,
  add column if not exists rechazado_en timestamptz;

-- Un rechazo no es una confirmación: el actor queda en rechazado_por/rechazado_en.
alter table hermes.pago drop constraint confirmacion_humana;
alter table hermes.pago add constraint confirmacion_humana check (
  estado in ('PROPUESTO', 'RECHAZADO') or (confirmado_por is not null and confirmado_en is not null)
);

create function hermes.rechazar_pago(p_pago_id bigint, p_motivo text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_pago record;
begin
  if not coalesce(hermes.rol_actual() in ('gerente','admin'), false) then
    raise exception 'Solo gerencia puede rechazar pagos' using errcode = '42501';
  end if;
  if char_length(v_motivo) not between 3 and 300 then
    raise exception 'Escribe el motivo del rechazo (entre 3 y 300 caracteres)' using errcode = '22023';
  end if;
  -- Mismo orden de bloqueo que hermes.confirmar_pago: primero el cliente, luego el pago.
  select p.cliente_id into v_pago from hermes.pago p where p.id = p_pago_id;
  if not found then
    raise exception 'Pago % no existe', p_pago_id using errcode = 'P0002';
  end if;
  perform 1 from hermes.cliente c where c.id = v_pago.cliente_id for update;
  select p.estado::text as estado into v_pago from hermes.pago p where p.id = p_pago_id for update;
  if not found then
    raise exception 'Pago % no existe', p_pago_id using errcode = 'P0002';
  end if;
  if v_pago.estado <> 'PROPUESTO' then
    raise exception 'El pago % está en estado % y no se puede rechazar', p_pago_id, v_pago.estado
      using errcode = 'PT409';
  end if;
  update hermes.pago
  set estado = 'RECHAZADO', motivo_rechazo = v_motivo, rechazado_en = now(),
      rechazado_por = coalesce((select pf.nombre from public.perfil pf where pf.id = auth.uid()), auth.jwt() ->> 'email')
  where id = p_pago_id;
  -- TODO: avisar a caja del rechazo. No hay auxiliar de aviso para pagos de Hermes.
end;
$$;
revoke all on function hermes.rechazar_pago(bigint, text) from anon, public;
grant execute on function hermes.rechazar_pago(bigint, text) to authenticated, service_role;

create function hermes.reabrir_pago_rechazado(p_pago_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_pago record;
begin
  if not coalesce(hermes.rol_actual() in ('gerente','admin'), false) then
    raise exception 'Solo gerencia puede reabrir un pago rechazado' using errcode = '42501';
  end if;
  select p.cliente_id into v_pago from hermes.pago p where p.id = p_pago_id;
  if not found then
    raise exception 'Pago % no existe', p_pago_id using errcode = 'P0002';
  end if;
  perform 1 from hermes.cliente c where c.id = v_pago.cliente_id for update;
  select p.estado::text as estado into v_pago from hermes.pago p where p.id = p_pago_id for update;
  if not found then
    raise exception 'Pago % no existe', p_pago_id using errcode = 'P0002';
  end if;
  if v_pago.estado <> 'RECHAZADO' then
    raise exception 'El pago % está en estado % y no se puede reabrir', p_pago_id, v_pago.estado
      using errcode = 'PT409';
  end if;
  update hermes.pago
  set estado = 'PROPUESTO', motivo_rechazo = null, rechazado_por = null, rechazado_en = null
  where id = p_pago_id;
end;
$$;
revoke all on function hermes.reabrir_pago_rechazado(bigint) from anon, public;
grant execute on function hermes.reabrir_pago_rechazado(bigint) to authenticated, service_role;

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
  v_nombre text;
  v_hoy date := (now() at time zone 'America/La_Paz')::date;
  v_log text := '';
  v_inst bigint; v_inst2 bigint; v_inst3 bigint; v_corp bigint; v_may bigint; v_tienda bigint;
  v_sol_a uuid := gen_random_uuid();
  v_sol_b uuid := gen_random_uuid();
  v_cli bigint; v_cli_sin bigint; v_partida bigint; v_pago_prop bigint; v_pago_conf bigint;
  v_f jsonb; v_r jsonb; v_x jsonb; v_y jsonb;
  v_id1 bigint;
  v_fila record;
  v_codigo text;
  v_n int;
  v_firma text;
begin
  select p.id, p.nombre into v_uid, v_nombre from public.perfil p
  where p.activo order by p.hermes_acceso desc, p.creado_en, p.id limit 1;
  if v_uid is null then raise exception 'El ensayo necesita al menos un perfil activo'; end if;

  insert into public.pedido (categoria) values ('INSTITUCIONAL') returning id into v_inst;
  insert into public.pedido (categoria) values ('INSTITUCIONAL') returning id into v_inst2;
  insert into public.pedido (categoria) values ('INSTITUCIONAL') returning id into v_inst3;
  insert into public.pedido (categoria) values ('CORPORATIVO') returning id into v_corp;
  insert into public.pedido (categoria) values ('MAYOR') returning id into v_may;
  insert into public.pedido (categoria) values ('TIENDA') returning id into v_tienda;
  perform pg_temp.poner_rol(v_uid, 'gerente', true);

  -- 1. INSTITUCIONAL con OC + acta + constancia, sin pago.
  insert into seller_adjuntos.proceso_compra (pedido_id, titulo) values (v_inst, 'Adquisición de material de oficina');
  perform pg_temp.archivo(v_inst, 'orden_compra', gen_random_uuid());
  perform pg_temp.archivo(v_inst, 'acta_entrega', gen_random_uuid());
  perform pg_temp.archivo(v_inst, 'constancia_recepcion', gen_random_uuid());
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_inst));
  v_r := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_resumen(array[%s]::bigint[])', v_inst));
  v_log := v_log || pg_temp.linea('1a INSTITUCIONAL sin pago: titulo cargado, factura falta, comprobante espera_pago',
    pg_temp.estado_de(v_f, 'titulo') = 'cargado' and pg_temp.estado_de(v_f, 'orden_compra') = 'cargado'
    and pg_temp.estado_de(v_f, 'contrato') = 'opcional_vacio' and pg_temp.estado_de(v_f, 'factura') = 'falta'
    and pg_temp.estado_de(v_f, 'comprobante_pago') = 'espera_pago'
    and (pg_temp.fila(v_f, 'requisito', 'comprobante_pago')->>'pagado')::boolean = false, v_f::text);
  v_log := v_log || pg_temp.linea('1b pendientes = 3 (factura, solicitud, recepción), total 8, cumplidos 4',
    (v_r->0->>'pendientes')::int = 3 and (v_r->0->>'total')::int = 8 and (v_r->0->>'cumplidos')::int = 4
    and (v_r->0->>'completo')::boolean = false and (v_r->0->>'falta_obligatorio')::boolean = false
    and (v_r->0->>'espera_pago')::boolean = true, v_r::text);

  -- 2. Dos solicitudes, solo una con recepción.
  insert into seller_adjuntos.proceso_compra (pedido_id, titulo) values (v_inst2, 'Contratación de servicios');
  perform pg_temp.archivo(v_inst2, 'solicitud_pago', v_sol_a);
  perform pg_temp.archivo(v_inst2, 'solicitud_pago', v_sol_a);
  perform pg_temp.archivo(v_inst2, 'solicitud_pago', v_sol_b);
  perform pg_temp.archivo(v_inst2, 'recepcion_solicitud', gen_random_uuid(), v_sol_a);
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_inst2));
  v_log := v_log || pg_temp.linea('2a dos solicitudes, una con recepción: recepcion_solicitud = falta',
    pg_temp.estado_de(v_f, 'solicitud_pago') = 'cargado' and pg_temp.estado_de(v_f, 'recepcion_solicitud') = 'falta'
    and (pg_temp.fila(v_f, 'requisito', 'solicitud_pago')->>'documentos')::int = 2, v_f::text);
  perform pg_temp.archivo(v_inst2, 'recepcion_solicitud', gen_random_uuid(), v_sol_b);
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_inst2));
  v_log := v_log || pg_temp.linea('2b con la recepción de ambas: recepcion_solicitud = cargado',
    pg_temp.estado_de(v_f, 'recepcion_solicitud') = 'cargado', v_f::text);

  -- 3. Tipo de comprobante según categoría.
  perform pg_temp.archivo(v_corp, 'comprobante_sigep', gen_random_uuid());
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_corp));
  v_r := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_resumen(array[%s]::bigint[])', v_corp));
  v_log := v_log || pg_temp.linea('3a CORPORATIVO: comprobante_sigep NO satisface comprobante_pago',
    pg_temp.estado_de(v_f, 'comprobante_pago') <> 'cargado'
    and (pg_temp.fila(v_f, 'requisito', 'comprobante_pago')->>'documentos')::int = 0, v_f::text);
  v_log := v_log || pg_temp.linea('3b CORPORATIVO: titulo y contrato opcionales no cuentan; orden_compra obligatoria (total 7)',
    pg_temp.estado_de(v_f, 'titulo') = 'opcional_vacio'
    and (pg_temp.fila(v_f, 'requisito', 'titulo')->>'opcional')::boolean
    and (pg_temp.fila(v_f, 'requisito', 'orden_compra')->>'obligatorio')::boolean
    and (v_r->0->>'total')::int = 7 and (v_r->0->>'falta_obligatorio')::boolean, v_r::text);
  perform pg_temp.archivo(v_corp, 'comprobante_pago', gen_random_uuid());
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_corp));
  v_log := v_log || pg_temp.linea('3c CORPORATIVO: comprobante_pago sí lo satisface',
    pg_temp.estado_de(v_f, 'comprobante_pago') = 'cargado', v_f::text);
  perform pg_temp.archivo(v_inst2, 'comprobante_sigep', gen_random_uuid());
  perform pg_temp.archivo(v_inst3, 'comprobante_pago', gen_random_uuid());
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_inst2));
  v_x := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_inst3));
  v_log := v_log || pg_temp.linea('3d INSTITUCIONAL: comprobante_sigep sí, comprobante_pago no',
    pg_temp.estado_de(v_f, 'comprobante_pago') = 'cargado' and pg_temp.estado_de(v_x, 'comprobante_pago') = 'espera_pago',
    v_f::text || ' / ' || v_x::text);

  -- 4. MAYOR y TIENDA.
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_may));
  v_log := v_log || pg_temp.linea('4a MAYOR: exactamente 2 requisitos (acta_entrega, comprobante_pago)',
    jsonb_array_length(v_f) = 2 and pg_temp.estado_de(v_f, 'acta_entrega') = 'falta'
    and pg_temp.estado_de(v_f, 'comprobante_pago') = 'espera_pago', v_f::text);
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_tienda));
  v_r := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_resumen(array[%s]::bigint[])', v_tienda));
  v_log := v_log || pg_temp.linea('4b TIENDA: sin requisitos y resumen completo',
    jsonb_array_length(v_f) = 0 and (v_r->0->>'total')::int = 0 and (v_r->0->>'completo')::boolean, v_f::text || v_r::text);

  -- 5. Excepciones «No se requiere».
  v_x := pg_temp.como(v_uid, format($q$select public.pedido_respaldo_marcar_no_requerido(%s, 'factura', 'La emite la municipalidad') as id$q$, v_inst));
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_inst));
  v_r := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_resumen(array[%s]::bigint[])', v_inst));
  v_y := pg_temp.fila(v_f, 'requisito', 'factura');
  v_log := v_log || pg_temp.linea('5a gerente: factura = no_requerido, fuera de total (7) y de pendientes (2)',
    v_y->>'estado' = 'no_requerido' and v_y->>'excepcion_motivo' = 'La emite la municipalidad'
    and v_y->>'excepcion_por' = v_nombre and v_y->>'excepcion_en' is not null
    and (v_r->0->>'total')::int = 7 and (v_r->0->>'pendientes')::int = 2, v_x::text || v_y::text || v_r::text);
  perform pg_temp.poner_rol(v_uid, 'vendedor', true);
  v_x := pg_temp.como(v_uid, format($q$select public.pedido_respaldo_marcar_no_requerido(%s, 'solicitud_pago', 'No aplica') as id$q$, v_inst));
  v_log := v_log || pg_temp.linea('5b vendedor no puede marcar: 42501', pg_temp.error_de(v_x) = '42501', v_x::text);
  perform pg_temp.poner_rol(v_uid, 'gerente', true);
  v_x := pg_temp.como(v_uid, format($q$select public.pedido_respaldo_marcar_no_requerido(%s, 'factura', 'Otra vez') as id$q$, v_inst));
  v_log := v_log || pg_temp.linea('5c excepción duplicada: PT409', pg_temp.error_de(v_x) = 'PT409', v_x::text);
  v_x := pg_temp.como(v_uid, format($q$select public.pedido_respaldo_marcar_no_requerido(%s, 'contrato', 'Opcional') as id$q$, v_inst));
  v_y := pg_temp.como(v_uid, format($q$select public.pedido_respaldo_marcar_no_requerido(%s, 'factura', 'No aplica a mayoreo') as id$q$, v_may));
  v_log := v_log || pg_temp.linea('5d requisito opcional o que no aplica a la categoría: 22023',
    pg_temp.error_de(v_x) = '22023' and pg_temp.error_de(v_y) = '22023', v_x::text || v_y::text);
  v_x := pg_temp.como(v_uid, format($q$select public.pedido_respaldo_marcar_no_requerido(%s, 'titulo', 'Compra directa sin proceso') as id$q$, v_inst2));
  v_log := v_log || pg_temp.linea('5e un obligatorio (titulo) sí admite excepción', pg_temp.error_de(v_x) = 'OK', v_x::text);
  v_x := pg_temp.como(v_uid, format($q$select public.pedido_respaldo_volver_a_pedir(%s, 'factura')::text as r$q$, v_inst));
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_inst));
  select count(*)::int into v_n from seller_adjuntos.respaldo_excepcion
  where pedido_id = v_inst and requisito = 'factura' and revocado_en is not null and revocado_por = v_uid;
  v_log := v_log || pg_temp.linea('5f volver a pedir: factura = falta y el historial se conserva',
    pg_temp.error_de(v_x) = 'OK' and pg_temp.estado_de(v_f, 'factura') = 'falta' and v_n = 1, v_x::text || v_f::text);
  v_x := pg_temp.como(v_uid, format($q$select public.pedido_respaldo_volver_a_pedir(%s, 'factura')::text as r$q$, v_inst));
  v_y := pg_temp.como(v_uid, format($q$select public.pedido_respaldo_marcar_no_requerido(%s, 'factura', 'Se vuelve a exceptuar') as id$q$, v_inst));
  select count(*)::int into v_n from seller_adjuntos.respaldo_excepcion where pedido_id = v_inst and requisito = 'factura';
  v_log := v_log || pg_temp.linea('5g sin excepción vigente: PT404; tras revocar se puede exceptuar de nuevo (2 filas)',
    pg_temp.error_de(v_x) = 'PT404' and pg_temp.error_de(v_y) = 'OK' and v_n = 2, v_x::text || v_y::text);

  -- 6. Seguimiento de cobro.
  select coalesce(max(c.id), 0) + 1 into v_cli from hermes.cliente c;
  v_cli_sin := v_cli + 1;
  insert into hermes.cliente (id, nombre, categoria) values (v_cli, 'ENSAYO respaldo con deuda', 'INSTITUCIONAL');
  insert into hermes.cliente (id, nombre, categoria) values (v_cli_sin, 'ENSAYO respaldo sin deuda', 'INSTITUCIONAL');
  insert into hermes.movimiento_cuenta (cliente_id, tipo, monto, idempotencia_clave, fecha_efectiva, creado_por)
  values (v_cli, 'CARGO', 100, 'ensayo-respaldo-' || v_cli, current_date, 'ensayo');
  v_f := pg_temp.como(v_uid, format('select * from hermes.cobro_seguimiento_actual(array[%s,%s]::bigint[])', v_cli, v_cli_sin));
  v_log := v_log || pg_temp.linea('6a con deuda confirmada y sin gestión: toca_hoy; sin deuda: no toca',
    (pg_temp.fila(v_f, 'cliente_id', v_cli::text)->>'toca_hoy')::boolean
    and not (pg_temp.fila(v_f, 'cliente_id', v_cli_sin::text)->>'toca_hoy')::boolean, v_f::text);
  v_x := pg_temp.como(v_uid, format($q$select hermes.cobro_marcar_gestionado(%s, 'Llamé al tesorero') as id$q$, v_cli));
  v_y := pg_temp.como(v_uid, format($q$select hermes.cobro_marcar_gestionado(%s) as id$q$, v_cli));
  v_f := pg_temp.como(v_uid, format('select * from hermes.cobro_seguimiento_actual(array[%s]::bigint[])', v_cli));
  v_log := v_log || pg_temp.linea('6b gestionado: toca_hoy = false, nota y contacto registrados; repetir es idempotente',
    not (v_f->0->>'toca_hoy')::boolean and v_f->0->>'gestionado_hoy_en' is not null
    and v_f->0->>'ultimo_contacto_en' is not null and v_f->0->>'ultima_nota' = 'Llamé al tesorero'
    and v_x->0->>'id' = v_y->0->>'id', v_x::text || v_y::text || v_f::text);
  v_x := pg_temp.como(v_uid, format($q$select hermes.cobro_deshacer_gestion(%s) as id$q$, v_cli));
  v_f := pg_temp.como(v_uid, format('select * from hermes.cobro_seguimiento_actual(array[%s]::bigint[])', v_cli));
  v_y := pg_temp.como(v_uid, format($q$select hermes.cobro_deshacer_gestion(%s) as id$q$, v_cli));
  v_log := v_log || pg_temp.linea('6c deshacer: toca_hoy = true, sin gestión de hoy; deshacer otra vez: PT409',
    (v_f->0->>'toca_hoy')::boolean and v_f->0->>'gestionado_hoy_en' is null and v_f->0->>'ultimo_contacto_en' is null
    and pg_temp.error_de(v_x) = 'OK' and pg_temp.error_de(v_y) = 'PT409', v_x::text || v_f::text || v_y::text);
  v_x := pg_temp.como(v_uid, format($q$select hermes.cobro_programar(%s, %L::date, 'Pagan la próxima semana') as id$q$, v_cli, v_hoy + 1));
  v_f := pg_temp.como(v_uid, format('select * from hermes.cobro_seguimiento_actual(array[%s]::bigint[])', v_cli));
  v_log := v_log || pg_temp.linea('6d programar mañana: toca_hoy = false hoy',
    pg_temp.error_de(v_x) = 'OK' and not (v_f->0->>'toca_hoy')::boolean and (v_f->0->>'proxima_fecha')::date = v_hoy + 1,
    v_x::text || v_f::text);
  v_x := pg_temp.como(v_uid, format($q$select hermes.cobro_programar(%s, %L::date) as id$q$, v_cli, v_hoy - 1));
  v_log := v_log || pg_temp.linea('6e programar una fecha pasada: error 22023', pg_temp.error_de(v_x) = '22023', v_x::text);
  v_x := pg_temp.como(v_uid, format($q$select hermes.cobro_programar(%s, %L::date) as id$q$, v_cli, v_hoy));
  v_f := pg_temp.como(v_uid, format('select * from hermes.cobro_seguimiento_actual(array[%s]::bigint[])', v_cli));
  v_log := v_log || pg_temp.linea('6f programar hoy: vuelve a tocar hoy', (v_f->0->>'toca_hoy')::boolean, v_f::text);
  perform pg_temp.poner_rol(v_uid, 'vendedor', true);
  v_x := pg_temp.como(v_uid, format($q$select hermes.cobro_marcar_gestionado(%s) as id$q$, v_cli));
  v_y := pg_temp.como(v_uid, format($q$select hermes.cobro_programar(%s, %L::date) as id$q$, v_cli, v_hoy));
  perform pg_temp.poner_rol(v_uid, 'gerente', true);
  v_log := v_log || pg_temp.linea('6g vendedor no puede gestionar ni programar: 42501',
    pg_temp.error_de(v_x) = '42501' and pg_temp.error_de(v_y) = '42501', v_x::text || v_y::text);
  begin
    update hermes.cobro_seguimiento_evento set nota = 'cambiada' where cliente_id = v_cli;
    v_codigo := 'OK';
  exception when others then v_codigo := sqlstate;
  end;
  v_log := v_log || pg_temp.linea('6h el historial de seguimiento es append-only (UPDATE bloqueado)', v_codigo = '42501', v_codigo);

  -- 7. Rechazo de pagos.
  insert into hermes.pago (cliente_id, medio, monto, fecha_recepcion, idempotencia_clave, creado_por)
  values (v_cli, 'EFECTIVO', 10, current_date, 'ensayo-resp-prop-' || v_cli, 'ensayo') returning id into v_pago_prop;
  insert into hermes.pago (cliente_id, medio, monto, estado, fecha_recepcion, idempotencia_clave, creado_por, confirmado_por, confirmado_en)
  values (v_cli, 'EFECTIVO', 100, 'CONFIRMADO', current_date, 'ensayo-resp-conf-' || v_cli, 'ensayo', 'ensayo', now())
  returning id into v_pago_conf;
  v_x := pg_temp.como(v_uid, format($q$select hermes.rechazar_pago(%s, 'No llegó al banco')::text as r$q$, v_pago_conf));
  v_y := pg_temp.como(v_uid, format($q$select hermes.rechazar_pago(%s, '  ')::text as r$q$, v_pago_prop));
  v_log := v_log || pg_temp.linea('7a rechazar un pago CONFIRMADO: PT409; sin motivo: 22023',
    pg_temp.error_de(v_x) = 'PT409' and pg_temp.error_de(v_y) = '22023', v_x::text || v_y::text);
  perform pg_temp.poner_rol(v_uid, 'vendedor', true);
  v_x := pg_temp.como(v_uid, format($q$select hermes.rechazar_pago(%s, 'No autorizado')::text as r$q$, v_pago_prop));
  perform pg_temp.poner_rol(v_uid, 'gerente', true);
  v_log := v_log || pg_temp.linea('7b vendedor no puede rechazar: 42501', pg_temp.error_de(v_x) = '42501', v_x::text);
  v_x := pg_temp.como(v_uid, format($q$select hermes.rechazar_pago(%s, 'Comprobante ilegible')::text as r$q$, v_pago_prop));
  select p.estado::text as estado, p.motivo_rechazo, p.rechazado_por, p.rechazado_en, p.confirmado_por into v_fila
  from hermes.pago p where p.id = v_pago_prop;
  v_y := pg_temp.como(v_uid, format($q$select hermes.rechazar_pago(%s, 'Otra vez')::text as r$q$, v_pago_prop));
  v_log := v_log || pg_temp.linea('7c rechazar un PROPUESTO: RECHAZADO con motivo, actor y hora; repetir: PT409',
    pg_temp.error_de(v_x) = 'OK' and v_fila.estado = 'RECHAZADO' and v_fila.motivo_rechazo = 'Comprobante ilegible'
    and v_fila.rechazado_por = v_nombre and v_fila.rechazado_en is not null and v_fila.confirmado_por is null
    and pg_temp.error_de(v_y) = 'PT409', v_x::text || v_y::text || row_to_json(v_fila)::text);
  v_x := pg_temp.como(v_uid, format($q$select hermes.reabrir_pago_rechazado(%s)::text as r$q$, v_pago_prop));
  select p.estado::text as estado, p.motivo_rechazo, p.rechazado_por, p.rechazado_en into v_fila
  from hermes.pago p where p.id = v_pago_prop;
  v_y := pg_temp.como(v_uid, format($q$select hermes.reabrir_pago_rechazado(%s)::text as r$q$, v_pago_prop));
  v_log := v_log || pg_temp.linea('7d reabrir: vuelve a PROPUESTO y limpia el rechazo; reabrir otra vez: PT409',
    pg_temp.error_de(v_x) = 'OK' and v_fila.estado = 'PROPUESTO' and v_fila.motivo_rechazo is null
    and v_fila.rechazado_por is null and v_fila.rechazado_en is null and pg_temp.error_de(v_y) = 'PT409',
    v_x::text || v_y::text || row_to_json(v_fila)::text);

  -- 8. Momento del comprobante de pago: con el pedido pagado, un comprobante faltante cuenta como falta.
  insert into hermes.partida_abierta (cliente_id, cliente_nombre, cliente_categoria, documento_interno, inicio_computo, pedido_id, total, creado_por)
  values (v_cli, 'ENSAYO respaldo con deuda', 'INSTITUCIONAL', 'ENSAYO-RESP-' || v_cli, 'ENTREGA', v_inst3, 100, 'ensayo')
  returning id into v_partida;
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_inst3));
  v_log := v_log || pg_temp.linea('8a pedido con partida sin pagar: sigue espera_pago',
    pg_temp.estado_de(v_f, 'comprobante_pago') = 'espera_pago'
    and not (pg_temp.fila(v_f, 'requisito', 'factura')->>'pagado')::boolean, v_f::text);
  insert into hermes.pago_aplicacion (pago_id, partida_id, monto) values (v_pago_conf, v_partida, 100);
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_inst3));
  v_r := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_resumen(array[%s]::bigint[])', v_inst3));
  v_log := v_log || pg_temp.linea('8b pedido pagado: comprobante_pago = falta (ya no espera) y faltan obligatorios',
    pg_temp.estado_de(v_f, 'comprobante_pago') = 'falta'
    and (pg_temp.fila(v_f, 'requisito', 'factura')->>'pagado')::boolean
    and (v_r->0->>'falta_obligatorio')::boolean and not (v_r->0->>'espera_pago')::boolean
    and (v_r->0->>'pendientes')::int = 8, v_f::text || v_r::text);

  -- 9. Permisos y puertas de lectura.
  v_n := 0;
  foreach v_firma in array array[
    'public.pedido_respaldo_estado(bigint[])', 'public.pedido_respaldo_resumen(bigint[])',
    'public.pedido_respaldo_marcar_no_requerido(bigint,text,text)', 'public.pedido_respaldo_volver_a_pedir(bigint,text)',
    'hermes.cobro_seguimiento_actual(bigint[])', 'hermes.cobro_marcar_gestionado(bigint,text)',
    'hermes.cobro_programar(bigint,date,text)', 'hermes.cobro_deshacer_gestion(bigint)',
    'hermes.marcar_pedido_revisado(bigint)', 'hermes.pedidos_revisados(bigint[])',
    'hermes.rechazar_pago(bigint,text)', 'hermes.reabrir_pago_rechazado(bigint)'
  ] loop
    if has_function_privilege('anon', v_firma, 'execute') or not has_function_privilege('authenticated', v_firma, 'execute')
       or not has_function_privilege('service_role', v_firma, 'execute') then
      v_n := v_n + 1;
    end if;
  end loop;
  v_log := v_log || pg_temp.linea('9a ninguna función nueva ejecutable por anon; todas por authenticated y service_role',
    v_n = 0, v_n::text || ' con grants incorrectos');
  perform pg_temp.poner_rol(v_uid, 'cajero', false);
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_inst));
  v_r := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_resumen(array[%s]::bigint[])', v_inst));
  v_x := pg_temp.como(v_uid, format('select * from hermes.cobro_seguimiento_actual(array[%s]::bigint[])', v_cli));
  v_log := v_log || pg_temp.linea('9b cajero (sin lectura de respaldo ni Hermes): estado y resumen vacíos; seguimiento 42501',
    v_f = '[]'::jsonb and v_r = '[]'::jsonb and pg_temp.error_de(v_x) = '42501', v_f::text || v_r::text || v_x::text);
  perform pg_temp.poner_rol(v_uid, 'operario', false);
  v_f := pg_temp.como(v_uid, format('select * from public.pedido_respaldo_estado(array[%s]::bigint[])', v_inst));
  v_x := pg_temp.como(v_uid, format($q$select public.pedido_respaldo_marcar_no_requerido(%s, 'solicitud_pago', 'No aplica') as id$q$, v_inst));
  v_y := pg_temp.como(v_uid, format($q$insert into seller_adjuntos.respaldo_excepcion (pedido_id, requisito, motivo) values (%s, 'solicitud_pago', 'Directo')$q$, v_inst));
  v_r := pg_temp.como(v_uid, 'select count(*)::int as n from seller_adjuntos.respaldo_excepcion');
  v_log := v_log || pg_temp.linea('9c operario (rol de solo lectura): lee estado y excepciones, no puede marcar ni insertar directo',
    jsonb_array_length(v_f) = 9 and pg_temp.error_de(v_x) = '42501' and pg_temp.error_de(v_y) = '42501'
    and (v_r->0->>'n')::int >= 2, v_x::text || v_y::text || v_r::text);
  perform pg_temp.poner_rol(v_uid, 'gerente', true);
  v_x := pg_temp.como(v_uid, 'select * from public.pedido_respaldo_estado((select array_agg(g)::bigint[] from generate_series(1, 201) g))');
  v_log := v_log || pg_temp.linea('9d más de 200 pedidos: 22023', pg_temp.error_de(v_x) = '22023', v_x::text);

  -- 10. Revisión de pedido.
  v_x := pg_temp.como(v_uid, format('select hermes.marcar_pedido_revisado(%s)::text as r', v_inst));
  v_y := pg_temp.como(v_uid, format('select hermes.marcar_pedido_revisado(%s)::text as r', v_inst));
  select count(*)::int into v_n from hermes.pedido_revision where pedido_id = v_inst and revisado_por = v_nombre;
  v_f := pg_temp.como(v_uid, format('select * from hermes.pedidos_revisados(array[%s]::bigint[])', v_inst));
  perform pg_temp.poner_rol(v_uid, 'vendedor', true);
  v_r := pg_temp.como(v_uid, format('select hermes.marcar_pedido_revisado(%s)::text as r', v_inst2));
  perform pg_temp.poner_rol(v_uid, 'gerente', true);
  v_log := v_log || pg_temp.linea('10 marcar pedido revisado es idempotente, legible por RPC y solo para gerente/admin',
    pg_temp.error_de(v_x) = 'OK' and pg_temp.error_de(v_y) = 'OK' and v_n = 1 and jsonb_array_length(v_f) = 1
    and pg_temp.error_de(v_r) = '42501', v_x::text || v_y::text || v_f::text || v_r::text);

  if position('FAIL ·' in v_log) > 0 then
    raise exception E'ENSAYO respaldo FALLÓ:\n%', v_log;
  end if;
  raise exception E'ENSAYO respaldo OK (revertido):\n%', v_log;
end;
$ensayo$;

rollback;
