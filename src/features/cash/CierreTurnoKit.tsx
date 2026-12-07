import type { Denominaciones } from '../../application/shared/models'
import { LegacyBlock } from '../../components/LegacyBlock'
import { CloseShiftDialog, money, type CashCounts, type CloseStep } from '../../ui'
import { ArqueosDelTurno } from './arqueos/ArqueosTurnoVistas'
import { centavos, fromDenominaciones, toDenominaciones } from './cashKitMappers'
import { useCierreTurno, type EntregaCierre, type PasoCierre } from './useCierreTurno'

const PASO: Record<PasoCierre, CloseStep> = { cargando: 'count', conteo: 'count', entrega: 'deliver', confirmar: 'confirm' }

/** Cierre de turno con el diálogo del kit y las mismas reglas que el modal anterior. */
export function CierreTurnoKit({ aviso, onClose, onConfirm, entrega }: {
  aviso?: string
  onClose: () => void
  onConfirm: (denominaciones: Denominaciones, cajonVacio: boolean) => Promise<void>
  entrega: EntregaCierre
}) {
  const c = useCierreTurno({ onConfirm, entrega })
  const contado = fromDenominaciones(c.contado)
  const entregado = fromDenominaciones(c.entregado)
  const poner = (set: typeof c.setContado, actual: CashCounts) => (d: number, q: number) => set(toDenominaciones({ ...actual, [d]: q }))

  return <CloseShiftDialog
    open
    onClose={() => { if (!c.busy) onClose() }}
    step={PASO[c.paso]}
    counted={contado} onCounted={poner(c.setContado, contado)}
    drawerEmpty={c.cajonEnCero} onDrawerEmpty={c.setCajonEnCero}
    delivered={entregado} onDelivered={poner(c.setEntregado, entregado)}
    receiver={c.receptor} onReceiver={c.setReceptor}
    onBack={() => c.setPaso(c.paso === 'confirmar' && c.pideEntrega ? 'entrega' : 'conteo')}
    onNext={() => { if (c.paso === 'conteo') c.continuarConteo(); else if (c.paso === 'entrega' && c.entregaValida) c.setPaso('confirmar') }}
    onSkipDeliver={c.sinEntrega}
    onConfirm={() => void c.confirmar()}
    canContinue={c.paso === 'cargando' ? false : c.paso === 'conteo' ? !c.conteoBloqueado : c.paso === 'entrega' ? c.entregaValida : true}
    busy={c.busy}
    error={c.error || undefined}
    skipDeliverStep={c.entregaPreviaBs > 0}
    backDisabled={c.entregaRegistrada}
    notice={<>
      {c.paso === 'cargando' && <p role="status">Revisando el turno…</p>}
      {aviso && <p role="status">{aviso}</p>}
      {c.entregaPreviaBs > 0 && <p role="status">Ya registraste una entrega de {money(centavos(c.entregaPreviaBs))} en este cierre. Cuenta lo que quedó en el cajón.</p>}
    </>}
    confirmExtra={c.sesionId && <LegacyBlock className="cash-workspace"><ArqueosDelTurno sesionId={c.sesionId} /></LegacyBlock>}
  />
}
