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

commit;
