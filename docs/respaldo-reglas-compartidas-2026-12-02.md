# Respaldo: reglas compartidas, excepciones y seguimiento de cobro (2026-12-02)

Migraciones:

1. `supabase/migrations/20261203010000_respaldo_reglas_y_seguimiento.sql` (ensayo `…_ENSAYO.sql`).
2. `supabase/migrations/20261203120000_respaldo_reglas_acta_solicitud_unificadas.sql` (ensayo `…_ENSAYO.sql`): adapta las reglas a #179, donde la constancia de recepción va dentro del acta y la recepción de la solicitud dentro de la solicitud.
Es el respaldo de base de datos del rediseño del Conciliador. Seller y Conciliador leen las mismas reglas.

## Reglas de requisitos

La fuente única es `seller_adjuntos.respaldo_reglas(categoria)`. Las claves son estables.

| clave | INSTITUCIONAL | CORPORATIVO | MAYOR |
|---|---|---|---|
| `titulo` | obligatorio | opcional | — |
| `orden_compra` | obligatorio | obligatorio | — |
| `contrato` | opcional | opcional | — |
| `acta_entrega` (acepta también archivos antiguos `constancia_recepcion`) | requerido | requerido | requerido |
| `factura`, `solicitud_pago` | requerido | requerido | — |
| `comprobante_pago` | `voucher_pago`, `foto_cheque`, `comprobante_sigep` | `voucher_pago`, `foto_cheque`, `comprobante_pago` | igual que CORPORATIVO |

`TIENDA` no tiene requisitos. Los opcionales no cuentan en el total.

## RPC (todas `authenticated` y `service_role`; `anon` sin acceso)

| RPC | Puerta | Notas |
|---|---|---|
| `public.pedido_respaldo_estado(bigint[])` | roles de lectura de `pedido-adjuntos` o `hermes.rol_actual() <> ''` | Hasta 200 pedidos (`22023` si se pasa). Sin permiso devuelve 0 filas. |
| `public.pedido_respaldo_resumen(bigint[])` | igual | Una fila por pedido de las 4 categorías; TIENDA sale completo con total 0. |
| `public.pedido_respaldo_marcar_no_requerido(pedido, requisito, motivo)` → id | `hermes.rol_actual() in ('gerente','admin')` | `42501` sin permiso, `22023` motivo (3–300) / requisito opcional o que no aplica, `PT409` ya exceptuado. |
| `public.pedido_respaldo_volver_a_pedir(pedido, requisito)` | igual | `PT404` si no hay excepción vigente. El historial no se borra. |
| `hermes.cobro_seguimiento_actual(bigint[])` | `hermes.rol_actual() <> ''` | Hasta 1000 clientes. |
| `hermes.cobro_marcar_gestionado(cliente, nota)` → id | gerente/admin | Idempotente en el día; nota ≤ 300. |
| `hermes.cobro_programar(cliente, fecha, nota)` → id | gerente/admin | `22023` si la fecha es anterior a hoy (La Paz). |
| `hermes.cobro_deshacer_gestion(cliente)` → id | gerente/admin | Solo la gestión de hoy; `PT409` si no hay. |
| `hermes.marcar_pedido_revisado(pedido)` | gerente/admin | Idempotente. |
| `hermes.pedidos_revisados(bigint[])` | `hermes.rol_actual() <> ''` | Lectura de `hermes.pedido_revision` (la tabla no se lee directo). |
| `hermes.rechazar_pago(pago, motivo)` | gerente/admin | Solo desde `PROPUESTO`; `PT409` si no. |
| `hermes.reabrir_pago_rechazado(pago)` | gerente/admin | `RECHAZADO` → `PROPUESTO`, limpia el rechazo. |

`estado` de un requisito: `cargado`, `falta`, `espera_pago`, `no_requerido`, `opcional_vacio`.

- `espera_pago`: falta `comprobante_pago` y el pedido aún no está pagado. No cuenta como faltante para «documentos pendientes», pero sí en el total.
- `pagado`: hay al menos una partida no anulada (`estado not in ('ANULADA','CANCELADA')`) y la suma de `pendiente` es 0 (o menos).
- `documentos`: documentos distintos (por `documento_id`; los archivos antiguos van por ruta).
- Los archivos antiguos `recepcion_solicitud` ya no cuentan como requisito (la recepción va dentro de la solicitud). Las excepciones previas sobre `constancia_recepcion` / `recepcion_solicitud` quedan sin efecto y no se borran.

## «Documentos pendientes» (despachado)

Un pedido tiene documentos pendientes cuando:

1. está despachado: tiene al menos una partida no anulada con `hermes.v_partida_estado.fecha_entrega` no nula (la fija `hermes.sincronizar_entrega_pedido` al entregar, que es lo que el Conciliador ya usa);
2. no está anulado (`pedido.estado <> 'CANCELADO'`);
3. `pedido_respaldo_resumen(...).pendientes > 0`.

No se materializa en SQL: el Conciliador combina estos tres datos.

## Seguimiento de cobro

«Hoy» es `America/La_Paz`. `toca_hoy` es verdadero si el cliente tiene saldo confirmado > 0, no hay `proxima_fecha` o ésta es hoy o anterior, y no está gestionado hoy. Un `DESHECHO` cancela la gestión del mismo día. El historial (`hermes.cobro_seguimiento_evento`) es solo de inserción: un trigger bloquea UPDATE y DELETE.

## Casos límite

- Un pedido sin partidas no anuladas cuenta como no pagado: su `comprobante_pago` queda en `espera_pago`, nunca en `falta`.
- Los pedidos de otras categorías no devuelven fila: la ausencia significa «sin requisitos».
- «Cobrar hoy»: la última fecha programada no caduca; si pasó y hay deuda, el cliente vuelve a tocar cada día hasta gestionarlo o reprogramar.
- Las acciones de excepción y cobro exigen `hermes.rol_actual()` (gerente/admin con `hermes_acceso`).

## Cambios a tener en cuenta

- `hermes.pago.confirmacion_humana` ahora exime a `RECHAZADO`: un rechazo no es una confirmación. El actor queda en `rechazado_por` / `rechazado_en` (columnas nuevas).
- TODO: avisar a caja cuando se rechaza un pago de Hermes. No existe un auxiliar de aviso para pagos de Hermes (`public.caja_notificar` solo lo usan los eventos de caja-almacén).
- Las excepciones no se gestionan desde Seller: Seller solo las muestra («No requerido · motivo»).
