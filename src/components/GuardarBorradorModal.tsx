import { useState } from 'react'
import { FilePenLine, Info, Package, Save } from 'lucide-react'
import { usePos } from '../context/PosContext'
import { Modal } from './Modal'
import d from './sale/KitDialogs.module.css'

const money = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * Brief S1: guardado explícito ("tipo Instagram") — distinto de Suspender, que sí vacía
 * el carrito. Guardar un borrador NO interrumpe la operación en curso: el cajero sigue
 * trabajando, y el checkpoint queda disponible en la bandeja de Borradores.
 */
export function GuardarBorradorModal({ submitting, error, onClose, onConfirm }: { submitting: boolean; error: string; onClose: () => void; onConfirm: (titulo: string) => void }) {
  const { cart, customer, total } = usePos()
  const [titulo, setTitulo] = useState('')
  const ahora = new Date().toLocaleString('es-BO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
  const sugerencias = [`${customer?.name ?? 'Mostrador'} · ${ahora}`, 'Cotizar después', 'Espera de stock']
  const vtd = cart.filter((item) => item.ubicacion === 'Almacén' && !item.isCustomItem).length
  const fotos = cart.slice(0, 2)
  return (
    <Modal title="Guardar borrador" titleIcon={FilePenLine} subtitle="Queda en Borradores y sigues armando la venta" onClose={onClose} className={`${d.modal} ${d.narrow}`}>
      <div className={d.body}>
        {cart.length > 0 && <div className={d.row} style={{ padding: '10px 12px', border: '1px solid #e3eaf4', borderRadius: 12, background: '#f7faff' }}>
          <div style={{ display: 'flex' }}>
            {fotos.map((item, i) => <span key={item.id} className={d.mini} style={{ width: 34, height: 34, marginLeft: i ? -8 : 0, background: '#fff' }}>
              {item.imagenMiniaturaUrl ?? item.imagenUrl ? <img src={item.imagenMiniaturaUrl ?? item.imagenUrl} alt="" /> : <Package aria-hidden />}
            </span>)}
            {cart.length > 2 && <span className={d.mini} style={{ width: 34, height: 34, marginLeft: -8, background: '#fff', fontSize: 11, fontWeight: 800, color: '#526279' }}>+{cart.length - 2}</span>}
          </div>
          <div className={d.grow} style={{ fontSize: 12, color: '#526279', lineHeight: 1.35 }}>
            <b style={{ color: '#142033', fontSize: 13 }}>{cart.length} {cart.length === 1 ? 'línea' : 'líneas'} · {customer?.name ?? 'Mostrador'}</b>
            {vtd > 0 && <div>Incluye {vtd} VTD</div>}
          </div>
          <b className="sx-num" style={{ fontSize: 15 }}>Bs {money(total)}</b>
        </div>}
        <label className={d.field}><span>Título <span className={d.opt}>opcional</span></span>
          <input autoFocus value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej. Útiles 3er grado — mamá de Sofía" />
        </label>
        <div className={d.chips} style={{ marginTop: -6 }}>
          {sugerencias.map((s) => <button key={s} type="button" className={d.chip} style={{ height: 28, fontSize: 11.5 }} onClick={() => setTitulo(s)}>{s}</button>)}
        </div>
        <p className={d.muted} style={{ display: 'flex', gap: 9, margin: 0, fontSize: 11.5, lineHeight: 1.45 }}>
          <Info aria-hidden style={{ width: 15, height: 15, flex: 'none', marginTop: 1 }} />
          <span>A diferencia de <b>Suspender</b>, el carrito no se vacía: guardas una copia y sigues trabajando.</span>
        </p>
        {error && <p className={`${d.note} ${d.noteRed}`} role="alert">{error}</p>}
      </div>
      <footer className={d.foot}>
        <button type="button" className={d.btn} onClick={onClose}>Cancelar</button>
        <button type="button" className={d.primary} disabled={submitting} onClick={() => onConfirm(titulo.trim())}><Save aria-hidden />{submitting ? 'Guardando…' : 'Guardar borrador'}</button>
      </footer>
    </Modal>
  )
}
