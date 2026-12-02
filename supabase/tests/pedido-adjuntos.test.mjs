import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

// Fixture local del contrato de Storage, pedido y perfiles verificado en Supabase.
const db = new PGlite()
const migracion = await readFile(new URL('../migrations/20261201144144_pedido_adjuntos.sql', import.meta.url), 'utf8')
const ensayo = await readFile(new URL('../ensayos/20261201144144_pedido_adjuntos_ENSAYO.sql', import.meta.url), 'utf8')
const migracionTipo = await readFile(new URL('../migrations/20261202000816_pedido_adjuntos_tipo_documento.sql', import.meta.url), 'utf8')
const ensayoTipo = await readFile(new URL('../ensayos/20261202000816_pedido_adjuntos_tipo_documento_ENSAYO.sql', import.meta.url), 'utf8')
const migracionExpediente = await readFile(new URL('../migrations/20261202222438_pedido_adjuntos_expediente.sql', import.meta.url), 'utf8')
const ensayoExpediente = await readFile(new URL('../ensayos/20261202222438_pedido_adjuntos_expediente_ENSAYO.sql', import.meta.url), 'utf8')
const consulta = async (sql, parametros) => (await db.query(sql, parametros)).rows
const archivo = '00112233-4455-4789-abcd-112233445566'
const insertar = (ruta, tipoDocumento, datos = {}) => db.query(`
  insert into storage.objects (bucket_id, name, metadata, user_metadata)
  values ('pedido-adjuntos', $1, '{"mimetype":"application/pdf","size":71}', $2::jsonb)`, [ruta, JSON.stringify({nombre:'Recepción firmada.pdf',tipo_documento:tipoDocumento,...datos})])
const rol = (valor) => consulta("select set_config('seller_test.rol', $1, false)", [valor])

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (
      bucket_id text not null references storage.buckets(id), name text not null,
      metadata jsonb, user_metadata jsonb, created_at timestamptz default now(), unique (bucket_id, name)
    );
    create type public.categoria_pedido_test as enum ('TIENDA', 'MAYOR', 'INSTITUCIONAL', 'CORPORATIVO');
    create table public.pedido (id bigint primary key, categoria public.categoria_pedido_test not null, estado text);
    insert into public.pedido values (1,'INSTITUCIONAL','DESPACHADO'), (2,'MAYOR','ABIERTO'), (3,'TIENDA','ABIERTO'), (10,'CORPORATIVO','ABIERTO');
    create function public.app_rol_actual() returns text language sql stable as $$select nullif(current_setting('seller_test.rol', true), '')$$;
    revoke all on function public.app_rol_actual() from anon, public;
    grant execute on function public.app_rol_actual() to authenticated, service_role;
    grant usage on schema storage to anon, authenticated, service_role;
    grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
    grant select, update, delete on public.pedido to authenticated, service_role;
    alter table public.pedido enable row level security;
    create policy auth_all on public.pedido for all to authenticated using (true) with check (true);
    alter table storage.objects enable row level security;
  `)
  await assert.rejects(db.exec(ensayo), /ENSAYO pedido-adjuntos OK/)
  await db.exec('rollback')
  assert.equal((await consulta("select count(*)::int as n from storage.buckets where id = 'pedido-adjuntos'"))[0].n, 0)
  await db.exec(migracion)
  await assert.rejects(db.exec(ensayoTipo), /ENSAYO tipo-documento OK/)
  await db.exec('rollback')
  assert.equal((await consulta("select to_regprocedure('public.pedido_adjuntos_listar_documentos(bigint,text)') as firma"))[0].firma, null)
  await db.exec(migracionTipo)
  const [bucket] = await consulta("select * from storage.buckets where id = 'pedido-adjuntos'")
  assert.equal(bucket.public, false)
  assert.equal(Number(bucket.file_size_limit), 10 * 1024 ** 2)
  assert.ok(bucket.allowed_mime_types.includes('application/pdf') && bucket.allowed_mime_types.includes('image/heic'))
  assert.ok(!bucket.allowed_mime_types.includes('image/svg+xml'))

  await db.exec('set role authenticated')
  await rol('vendedor')
  await insertar(`1/${archivo}`, 'acta_entrega')
  await insertar(`3/${archivo}`)
  await insertar(`10/${archivo}`, 'orden_servicios')
  for (const ruta of [`2/${archivo}`, `99/${archivo}`, `1/otra/${archivo}`, `100000000000000000001/${archivo}`, 'invalido']) {
    await assert.rejects(insertar(ruta), {code:'42501'})
  }
  assert.equal((await consulta('select estado from public.pedido where id=1'))[0].estado, 'DESPACHADO')
  assert.equal((await consulta("update storage.objects set user_metadata = '{}' returning name")).length, 0)
  assert.equal((await consulta('delete from storage.objects returning name')).length, 0)

  await assert.rejects(db.exec('delete from public.pedido where id=1'), {code:'23503'})
  await assert.rejects(db.exec("update public.pedido set categoria='MAYOR' where id=10"), {code:'23503'})
  await db.exec("update public.pedido set estado='CANCELADO' where id=1")

  await rol('auditor')
  assert.equal((await consulta('select nombre from public.pedido_adjuntos_listar(1)'))[0].nombre, 'Recepción firmada.pdf')
  assert.equal((await consulta('select tipo_documento from public.pedido_adjuntos_listar_documentos(1)'))[0].tipo_documento, 'acta_entrega')
  assert.equal((await consulta('select tipo_documento from public.pedido_adjuntos_listar_documentos(3)'))[0].tipo_documento, null)
  assert.equal((await consulta('select tipo_documento from public.pedido_adjuntos_listar_documentos(10)'))[0].tipo_documento, null)
  await assert.rejects(insertar('1/00000000-0000-4000-8000-000000000000'), {code:'42501'})
  for (const perfil of ['', 'cajero', 'reponedor']) {
    await rol(perfil)
    assert.equal((await consulta('select * from public.pedido_adjuntos_listar(1)')).length, 0)
    assert.equal((await consulta('select * from public.pedido_adjuntos_listar_documentos(1)')).length, 0)
    assert.equal((await consulta('select * from public.pedido_adjuntos_conteos(array[1,3]::bigint[])')).length, 0)
  }
  await db.exec('set role anon')
  assert.equal((await consulta('select * from storage.objects')).length, 0)
  await assert.rejects(db.exec('select * from public.pedido_adjuntos_listar(1)'), {code:'42501'})
  await assert.rejects(db.exec('select * from public.pedido_adjuntos_listar_documentos(1)'), {code:'42501'})
  await assert.rejects(insertar(`1/${archivo}`), {code:'42501'})

  await db.exec('set role authenticated')
  await rol('gerente')
  await db.exec(`
    insert into storage.objects (bucket_id, name) select 'pedido-adjuntos',
      '1/00000000-0000-4000-8000-' || lpad(i::text,12,'0') from generate_series(1, 100) i
  `)
  const primera = await consulta('select * from public.pedido_adjuntos_listar(1)')
  const segunda = await consulta('select * from public.pedido_adjuntos_listar(1, $1)', [primera.at(-1).ruta])
  assert.equal(primera.length, 100)
  assert.deepEqual(segunda.map(({ ruta }) => ruta), [`1/${archivo}`])
  const primeraTipada = await consulta('select ruta, tipo_documento from public.pedido_adjuntos_listar_documentos(1)')
  assert.deepEqual(primeraTipada, primera.map(({ ruta }) => ({ ruta, tipo_documento: null })))
  assert.deepEqual(await consulta('select ruta, tipo_documento from public.pedido_adjuntos_listar_documentos(1, $1)', [primeraTipada.at(-1).ruta]), [{ ruta: `1/${archivo}`, tipo_documento: 'acta_entrega' }])
  const conteos = await consulta('select * from public.pedido_adjuntos_conteos(array[1,2,3,10,1]::bigint[]) order by pedido_id')
  assert.deepEqual(conteos, [{pedido_id:'1', cantidad:101}, {pedido_id:'10', cantidad:1}, {pedido_id:'3', cantidad:1}])
  assert.equal((await consulta('select * from public.pedido_adjuntos_listar(2)')).length, 0)
  await db.exec('delete from public.pedido where id=2')
  assert.equal((await consulta('select * from public.pedido where id=2')).length, 0)
  await db.exec('reset role')
  await assert.rejects(db.exec(ensayoExpediente), /ENSAYO expediente OK/)
  await db.exec('rollback')
  assert.equal((await consulta("select to_regclass('seller_adjuntos.proceso_compra') as tabla"))[0].tabla, null)
  await db.exec(migracionExpediente)
  await db.exec("insert into public.pedido values (21,'INSTITUCIONAL','ABIERTO'), (22,'MAYOR','ABIERTO'), (23,'CORPORATIVO','ABIERTO'), (24,'INSTITUCIONAL','ABIERTO')")
  await db.exec('set role authenticated')
  await rol('vendedor')
  const grupo = '0d31a1a0-5e7b-4f31-8fb8-9f86be42526a'
  const recepcion = '4f55d784-f74b-4eb3-b649-21edb6d4baab'
  const ruta = (pedido, secuencia) => `${pedido}/00000000-0000-4000-8000-${String(secuencia).padStart(12,'0')}`
  await assert.rejects(insertar(ruta(21, 1), 'solicitud_pago', {documento_id:grupo}), {code:'42501'})
  await assert.rejects(db.exec("select public.pedido_adjuntos_guardar_proceso(21, '')"), {code:'42501'})
  await assert.rejects(db.exec("select public.pedido_adjuntos_guardar_proceso(22, 'Prueba')"), {code:'42501'})
  await db.exec("select public.pedido_adjuntos_guardar_proceso(21, 'Adquisición de material')")
  assert.equal((await consulta('select public.pedido_adjuntos_titulo_proceso(21) as titulo'))[0].titulo, 'Adquisición de material')
  await insertar(ruta(21, 1), 'solicitud_pago', {documento_id:grupo,referencia:'Solicitud A'})
  await insertar(ruta(21, 2), 'solicitud_pago', {documento_id:grupo,referencia:'Solicitud A'})
  await insertar(ruta(21, 3), 'recepcion_solicitud', {documento_id:recepcion,solicitud_id:grupo})
  await assert.rejects(insertar(ruta(24, 3), 'recepcion_solicitud', {documento_id:recepcion,solicitud_id:grupo}), {code:'42501'})
  await assert.rejects(insertar(ruta(21, 4), 'comprobante_sigep', {documento_id:recepcion}), {code:'42501'})
  await insertar(ruta(21, 4), 'comprobante_sigep', {documento_id:'80378cc8-99c2-4050-bab7-a51852c4252e'})
  await assert.rejects(insertar(ruta(22, 1), 'orden_compra', {documento_id:grupo}), {code:'42501'})
  await insertar(ruta(22, 2), 'acta_entrega', {documento_id:grupo})
  await assert.rejects(insertar(ruta(23, 1), 'comprobante_sigep', {documento_id:grupo}), {code:'42501'})
  await insertar(ruta(23, 2), 'comprobante_pago', {documento_id:grupo})
  assert.equal((await consulta('select * from public.pedido_adjuntos_conteos(array[22]::bigint[])'))[0].cantidad, 1)
  const documentos = await consulta('select * from public.pedido_adjuntos_listar_respaldo(21)')
  assert.equal(documentos[0].referencia, 'Solicitud A')
  assert.equal(documentos[0].documento_id, documentos[1].documento_id)
  assert.equal(documentos[2].solicitud_id, grupo)
  await rol('auditor')
  assert.equal((await consulta('select public.pedido_adjuntos_titulo_proceso(21) as titulo'))[0].titulo, 'Adquisición de material')
  await assert.rejects(db.exec("select public.pedido_adjuntos_guardar_proceso(21, 'No autorizado')"), {code:'42501'})
  await rol('cajero')
  assert.equal((await consulta('select * from public.pedido_adjuntos_listar_respaldo(21)')).length, 0)
  assert.equal((await consulta('select public.pedido_adjuntos_titulo_proceso(21) as titulo'))[0].titulo, null)
  await db.exec('set role anon')
  await assert.rejects(db.exec('select * from public.pedido_adjuntos_listar_respaldo(21)'), {code:'42501'})
  console.log('Pedido adjuntos OK. Ensayos revertidos, expediente, canales, permisos y paginación.')
} finally {
  await db.close()
}
