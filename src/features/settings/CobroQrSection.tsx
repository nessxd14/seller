import { QrCode } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { EmpresaConfig } from '../../application/ports/configRepository'
import { useCashSession } from '../../context/CashSessionContext'
import { configService, turnoService } from '../../infrastructure/services'
import { featureFlags } from '../../config/featureFlags'
import { loadEmpresaConfig } from '../../config/empresaStore'
import { resetQrCobroCache } from '../../config/qrCobro'
import { getDocumentoEmpresaSignedUrl } from '../../infrastructure/supabase/DocumentosEmpresaStorage'
import { usePantallaCliente } from '../pantalla/PantallaClienteContext'
import type { EstadoBancoQr } from '../../application/shared/models'
import { ImageUploadField } from './ImageUploadField'

const fechaHora = (iso: string) => new Date(iso).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short' })
const hace = (minutos: number) => (minutos < 1 ? `hace ${Math.max(1, Math.round(minutos * 60))} s` : `hace ${Math.round(minutos)} min`)

/** Línea de solo lectura con el estado del banco (mismos colores que Supervisión). */
export function EstadoBancoLinea({ estado }: { estado: EstadoBancoQr | null }) {
  if (!estado) return <p className="settings-note">Pagos del banco: consultando…</p>
  return estado.enLinea
    ? <p className="banco-estado banco-estado-online">Pagos del banco: en línea{estado.minutosDesde != null ? ` (último aviso ${hace(estado.minutosDesde)})` : ''}</p>
    : <p className="banco-estado banco-estado-offline">Pagos del banco: sin datos{estado.minutosDesde != null ? ` ${hace(estado.minutosDesde)}` : ''}</p>
}

/**
 * «Cobro con QR»: el QR fijo de la tienda que ve el cliente al pagar en caja y en la pantalla del cliente.
 * Edita solo un admin; el modo «QR por venta (API del BNB)» existe pero queda deshabilitado hasta que el BNB entregue el acceso.
 */
export function CobroQrSection({ empresa, onChange, canEdit, notify }: { empresa: EmpresaConfig; onChange: (value: EmpresaConfig) => void; canEdit: boolean; notify: (message: string) => void }) {
  const { sessionId } = useCashSession()
  const { previsualizarQr } = usePantallaCliente()
  const [saving, setSaving] = useState(false)
  const [probando, setProbando] = useState(false)
  const [banco, setBanco] = useState<EstadoBancoQr | null>(null)

  useEffect(() => {
    if (!featureFlags.supabase) return
    let vivo = true
    void Promise.resolve().then(() => turnoService.estadoBancoQr()).then((e) => { if (vivo) setBanco(e) }).catch(() => { /* informativo */ })
    return () => { vivo = false }
  }, [])

  const guardar = async () => {
    setSaving(true)
    try {
      const saved = await configService.saveEmpresaConfig({ qrCobroUrl: empresa.qrCobroUrl, qrCobroTitular: empresa.qrCobroTitular, qrModo: empresa.qrModo })
      onChange({ ...empresa, qrCobroUrl: saved.qrCobroUrl, qrCobroTitular: saved.qrCobroTitular, qrCobroActualizadoEn: saved.qrCobroActualizadoEn, qrCobroActualizadoPor: saved.qrCobroActualizadoPor, qrModo: saved.qrModo })
      resetQrCobroCache()
      await loadEmpresaConfig()
      notify('QR de cobro guardado')
    } catch {
      notify('No se pudo guardar el QR. Intenta nuevamente')
    } finally {
      setSaving(false)
    }
  }

  const probar = async () => {
    setProbando(true)
    try {
      const imagenUrl = (await getDocumentoEmpresaSignedUrl(empresa.qrCobroUrl)) || null
      previsualizarQr({ imagenUrl, monto: 0, estado: 'esperando', titular: empresa.qrCobroTitular.trim() || undefined })
      notify('El QR se muestra 10 segundos en la pantalla del cliente')
    } finally {
      setProbando(false)
    }
  }

  const sinCaja = !sessionId
  const puedeProbar = !!empresa.qrCobroUrl && !sinCaja && !probando
  return <section className="settings-section" aria-labelledby="cobro-qr-titulo">
    <header><QrCode size={16} /><h2 id="cobro-qr-titulo">Cobro con QR</h2><p>QR que ve el cliente al pagar en caja y en la pantalla del cliente</p></header>
    {!canEdit && <p className="settings-note">Solo un administrador puede cambiar el QR de cobro.</p>}
    <div className="qr-modos" role="radiogroup" aria-label="Modo de cobro con QR">
      <label className={`qr-modo-card${empresa.qrModo === 'ESTATICO' ? ' activa' : ''}`}>
        <input type="radio" name="qr-modo" checked={empresa.qrModo === 'ESTATICO'} disabled={!canEdit} onChange={() => onChange({ ...empresa, qrModo: 'ESTATICO' })} />
        <span><strong>QR estático de la tienda</strong><small>Un solo QR fijo. El sistema compara los pagos que llegan al banco con los cobros de caja.</small></span>
      </label>
      <label className="qr-modo-card deshabilitada">
        <input type="radio" name="qr-modo" checked={empresa.qrModo === 'API_BNB'} disabled readOnly />
        <span><strong>QR por venta (API del BNB)</strong> <em className="qr-proximamente">Próximamente</em><small>Un QR con el monto exacto de cada ticket, confirmado al instante por el banco. Se habilita cuando el BNB entregue el acceso.</small></span>
      </label>
    </div>

    <div className="form-grid">
      <ImageUploadField
        label="QR de la tienda"
        kind="qr-cobro"
        hint="Sube la imagen del QR que te dio el banco (PNG o JPG, recortada al cuadro del QR). Revisa que se lea bien antes de guardar."
        url={empresa.qrCobroUrl}
        disabled={!canEdit}
        onUploaded={(url) => onChange({ ...empresa, qrCobroUrl: url })}
        notify={notify}
      />
      <label className="full">Titular de la cuenta (opcional)<input disabled={!canEdit} maxLength={80} value={empresa.qrCobroTitular} placeholder="Nombre que ve el cliente bajo el QR" onChange={(e) => onChange({ ...empresa, qrCobroTitular: e.target.value })} /></label>
    </div>
    {empresa.qrCobroActualizadoEn && <p className="settings-note">Actualizado el {fechaHora(empresa.qrCobroActualizadoEn)}{empresa.qrCobroActualizadoPor ? ` por ${empresa.qrCobroActualizadoPor.split('@')[0]}` : ''}</p>}
    <EstadoBancoLinea estado={banco} />
    <div className="settings-actions">
      <button type="button" className="secondary-button" disabled={!puedeProbar} title={sinCaja ? 'Abre un turno de caja para probar en la pantalla del cliente' : !empresa.qrCobroUrl ? 'Sube primero el QR' : undefined} onClick={() => void probar()}>Probar en la pantalla del cliente</button>
      {canEdit && <button type="button" className="primary-button" disabled={saving} onClick={() => void guardar()}>{saving ? 'Guardando...' : 'Guardar QR'}</button>}
    </div>
  </section>
}
