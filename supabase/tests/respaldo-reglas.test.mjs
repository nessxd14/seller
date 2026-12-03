import assert from 'node:assert/strict'
import fs from 'node:fs/promises'

// Reglas de respaldo compartidas, excepciones, seguimiento de cobro y rechazo de pagos.
// Corre dentro del arnés de cobros-entregas (esquema hermes de producción sobre PGlite).
export async function testRespaldoReglas(db, claims) {
 const leer = (archivo) => fs.readFile(new URL(archivo, import.meta.url), 'utf8')
 const admin = '00000000-0000-0000-0000-000000000001'
 const caja = '00000000-0000-0000-0000-000000000002'
 const gerente = '00000000-0000-0000-0000-000000000004'
 const migracion = await leer('../migrations/20261203010000_respaldo_reglas_y_seguimiento.sql')
 const ensayo = await leer('../ensayos/20261203010000_respaldo_reglas_y_seguimiento_ENSAYO.sql')
 const migracionUnificada = await leer('../migrations/20261203120000_respaldo_reglas_acta_solicitud_unificadas.sql')
 const ensayoUnificado = await leer('../ensayos/20261203120000_respaldo_reglas_acta_solicitud_unificadas_ENSAYO.sql')

 // El arnés solo tenía lo mínimo de Storage: se completa lo que usan las migraciones de adjuntos.
 await db.exec(`
  create table if not exists storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  alter table storage.objects add column if not exists metadata jsonb, add column if not exists user_metadata jsonb,
    add column if not exists created_at timestamptz default now();
  grant usage on schema storage to anon, authenticated, service_role;
  grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
  alter table storage.objects enable row level security;
 `)
 for (const archivo of [
  '20261201144144_pedido_adjuntos.sql', '20261202000816_pedido_adjuntos_tipo_documento.sql',
  '20261202222438_pedido_adjuntos_expediente.sql',
 ]) await db.exec(await leer(`../migrations/${archivo}`))

 // El ensayo aplica la migración, prueba los siete casos del brief y revierte todo.
 await assert.rejects(db.exec(ensayo), (error) => {
  assert.match(error.message, /ENSAYO respaldo OK/, error.message)
  assert.doesNotMatch(error.message, /FAIL ·/, error.message)
  if (process.env.RESPALDO_VERBOSE) console.log(error.message)
  const pasos = (error.message.match(/PASS ·/g) ?? []).length
  assert.ok(pasos >= 25, `se esperaban al menos 25 casos PASS y hubo ${pasos}`)
  return true
 })
 await db.exec('rollback')
 assert.equal((await db.query("select to_regprocedure('public.pedido_respaldo_estado(bigint[])') f")).rows[0].f, null)
 assert.equal((await db.query("select to_regclass('hermes.cobro_seguimiento_evento') t")).rows[0].t, null)
 assert.equal((await db.query("select count(*)::int n from information_schema.columns where table_schema='hermes' and table_name='pago' and column_name='rechazado_por'")).rows[0].n, 0)

 await db.exec(migracion)

 // Segunda migración (acta y solicitud unificadas, #179): su ensayo corre sobre la primera ya aplicada.
 await assert.rejects(db.exec(ensayoUnificado), (error) => {
  assert.match(error.message, /ENSAYO respaldo-unificado OK/, error.message)
  assert.doesNotMatch(error.message, /FAIL ·/, error.message)
  if (process.env.RESPALDO_VERBOSE) console.log(error.message)
  return true
 })
 await db.exec('rollback')
 assert.equal((await db.query("select count(*)::int n from seller_adjuntos.respaldo_reglas('INSTITUCIONAL')")).rows[0].n, 9)
 await db.exec(migracionUnificada)
 assert.equal((await db.query("select count(*)::int n from seller_adjuntos.respaldo_reglas('INSTITUCIONAL')")).rows[0].n, 7)
 await db.exec("insert into public.perfil(id,nombre,rol,activo,hermes_acceso,email) values('00000000-0000-0000-0000-000000000004','Gerente de prueba','gerente',true,true,'gerente@test.invalid') on conflict (id) do nothing")
 const [pedido] = (await db.query("insert into public.pedido(categoria) values('INSTITUCIONAL') returning id")).rows
 const [pedidoTienda] = (await db.query("insert into public.pedido(categoria) values('TIENDA') returning id")).rows

 await db.exec('set role authenticated')
 await claims(gerente)
 const estado = async (ids) => (await db.query('select * from public.pedido_respaldo_estado($1::bigint[])', [ids])).rows
 assert.equal((await estado([pedido.id])).length, 7)
 assert.equal((await estado([pedidoTienda.id])).length, 0)
 const [resumen] = (await db.query('select * from public.pedido_respaldo_resumen($1::bigint[])', [[pedido.id]])).rows
 assert.deepEqual({ ...resumen }, {
  pedido_id: pedido.id, total: 6, cumplidos: 0, completo: false, falta_obligatorio: true, pendientes: 5, espera_pago: true,
 })
 assert.equal((await db.query('select * from public.pedido_respaldo_resumen($1::bigint[])', [[pedidoTienda.id]])).rows[0].completo, true)
 await assert.rejects(estado(Array.from({ length: 201 }, (_, i) => i + 1)), { code: '22023' })

 await claims(caja)
 assert.equal((await estado([pedido.id])).length, 0)
 await assert.rejects(db.query('select hermes.cobro_seguimiento_actual($1::bigint[])', [[1]]), { code: '42501' })
 await assert.rejects(db.query("select public.pedido_respaldo_marcar_no_requerido($1,'factura','Sin motivo real')", [pedido.id]), { code: '42501' })

 await db.exec('set role anon')
 for (const firma of [
  'select * from public.pedido_respaldo_estado(array[1]::bigint[])',
  'select * from hermes.cobro_seguimiento_actual(array[1]::bigint[])',
  "select hermes.rechazar_pago(1, 'No autorizado')",
 ]) await assert.rejects(db.exec(firma), { code: '42501' })
 await db.exec('reset role')
 await claims(admin)
 console.log('OK: respaldo compartido (reglas por categoría, comprobante según pago), excepciones auditadas, seguimiento de cobro append-only, revisión de pedido y rechazo/reapertura de pagos')
}
