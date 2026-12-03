-- Unifica los requisitos de respaldo con #179: la constancia de recepción de la entrega va dentro del
-- acta y la recepción de la solicitud dentro de la solicitud, así que dejan de ser requisitos aparte.
-- Requiere 20261203010000_respaldo_reglas_y_seguimiento.sql (aplicada). Pendiente de ensayar y aplicar por Ness.
--
--  · INSTITUCIONAL y CORPORATIVO: 7 requisitos (titulo, orden_compra, contrato, acta_entrega, factura,
--    solicitud_pago, comprobante_pago). MAYOR sigue con 2.
--  · Etiquetas como en la pantalla: «Acta de entrega / Constancia de recepción de entrega» y
--    «Solicitud de pago / Recepción de solicitud de pago».
--  · acta_entrega también se cumple con archivos antiguos de tipo constancia_recepcion.
--  · Los archivos antiguos recepcion_solicitud siguen en el expediente pero ya no cuentan como requisito.
--  · Las excepciones ya guardadas sobre constancia_recepcion / recepcion_solicitud quedan sin efecto
--    (no se borran: el historial se conserva) y ya no se pueden crear nuevas.
--  · pedido_respaldo_estado y pedido_respaldo_resumen no cambian: leen las reglas.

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

commit;
