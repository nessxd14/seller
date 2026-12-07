import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { CashSessionRecord } from '../../application/shared/models'
import { useCashSession } from '../../context/CashSessionContext'
import { cashService, sensitiveOperations } from '../../infrastructure/services'
import { Button, CajaView, CloseShiftDialog, countTotal, formatDateTime, formatHour, type CashCounts, type CloseStep } from '../../ui'
import { MovementModal } from './CashPage'
import { cashStage } from './cashKitMappers'
import type { CashPageKitProps } from './CashPageKit'

const METODOS = { cash: 'Efectivo', qr: 'QR', transfer: 'Transferencia' } as const

/** Modo mock: apertura, movimientos y cierre simulados (sin turno de cajero ni arqueos). */
export function MockCashPageKit({ notify, canCloseCash = true, onGoVenta, onGoVentaDirecta }: CashPageKitProps) {
  const [sessions, setSessions] = useState<CashSessionRecord[]>([])
  const [declarando, setDeclarando] = useState(false)
  const [apertura, setApertura] = useState<CashCounts>({})
  const [aperturaCero, setAperturaCero] = useState(false)
  const [movimiento, setMovimiento] = useState<'income' | 'expense' | null>(null)
  const [paso, setPaso] = useState<CloseStep | null>(null)
  const [contado, setContado] = useState<CashCounts>({})
  const [contadoCero, setContadoCero] = useState(false)
  const [entregado, setEntregado] = useState<CashCounts>({})
  const [receptor, setReceptor] = useState('')
  const [error, setError] = useState('')
  const [metodo, setMetodo] = useState('all')
  const { refresh } = useCashSession()
  const load = useCallback(() => cashService.list().then(setSessions), [])
  useEffect(() => { void load() }, [load])
  const activa = sessions.find((s) => s.status === 'open')

  const abrir = async () => {
    await sensitiveOperations.execute('open_cash', 'Caja Tienda', () => cashService.open(countTotal(apertura)))
    setDeclarando(false); setApertura({})
    await load(); await refresh()
    notify('Sesión de caja abierta en modo mock')
  }
  const cerrar = async () => {
    if (!activa) return
    try {
      await sensitiveOperations.execute('close_cash', activa.id, () => cashService.close(activa.id, countTotal(contado) - countTotal(entregado)))
      setPaso(null)
      await load(); await refresh()
      notify('Cierre guardado en historial local')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cerrar la caja')
    }
  }

  const cobros = (activa?.movements ?? []).filter((m) => m.type === 'income').map((m) => ({
    id: m.id, time: formatHour(new Date(m.at)), kind: 'VTA' as const, reference: m.note || 'Ingreso', customer: 'Modo mock', method: METODOS[m.method], amount: m.amountCents,
  }))

  return <>
    <CajaView
      profileLabel="Apertura, movimientos y cierre simulados"
      stage={cashStage(Boolean(activa), declarando)}
      register={{ name: 'Caja Tienda', branch: 'Sucursal Central', available: true }}
      onDeclare={() => setDeclarando(true)}
      opening={{
        counts: apertura, onCount: (d, q) => setApertura((c) => ({ ...c, [d]: q })), drawerEmpty: aperturaCero, onDrawerEmpty: setAperturaCero,
        canSubmit: countTotal(apertura) > 0 || aperturaCero, onCancel: () => setDeclarando(false), onSubmit: () => void abrir(),
      }}
      shift={activa && { registerName: activa.register, openedLabel: `Abierta el ${formatDateTime(new Date(activa.openedAt))}`, number: 'mock', openingFund: activa.openingCents }}
      onCloseShift={canCloseCash ? () => { setContado({}); setEntregado({}); setReceptor(''); setContadoCero(false); setError(''); setPaso('count') } : undefined}
      turnActions={<>
        <Button variant="onDark" icon={ArrowDownLeft} onClick={() => setMovimiento('income')}>Ingreso</Button>
        <Button variant="onDark" icon={ArrowUpRight} onClick={() => setMovimiento('expense')}>Egreso</Button>
      </>}
      tab="charges" onTab={() => undefined}
      charges={cobros.filter((c) => metodo === 'all' || c.method === metodo)}
      chargeFilter="all" onChargeFilter={() => undefined}
      methodFilter={metodo} onMethodFilter={setMetodo}
      methodOptions={[{ value: 'all', label: 'Todos los métodos' }, ...Object.values(METODOS).map((m) => ({ value: m, label: m }))]}
      onOpenCharge={() => notify('El modo mock no guarda el detalle del cobro')}
      onGoVenta={onGoVenta} onGoVentaDirecta={onGoVentaDirecta}
      requests={[]} requestFilter="all" onRequestFilter={() => undefined} requestStatus="all" onRequestStatus={() => undefined} onOpenRequest={() => undefined}
    />
    {paso && <CloseShiftDialog open onClose={() => setPaso(null)} step={paso}
      counted={contado} onCounted={(d, q) => setContado((c) => ({ ...c, [d]: q }))} drawerEmpty={contadoCero} onDrawerEmpty={setContadoCero}
      delivered={entregado} onDelivered={(d, q) => setEntregado((c) => ({ ...c, [d]: q }))} receiver={receptor} onReceiver={setReceptor}
      canContinue={paso === 'count' ? countTotal(contado) > 0 || contadoCero : paso === 'deliver' ? countTotal(entregado) > 0 && receptor.trim().length >= 2 : true}
      onBack={() => setPaso(paso === 'confirm' ? 'deliver' : 'count')}
      onNext={() => setPaso(paso === 'count' ? 'deliver' : 'confirm')}
      onSkipDeliver={() => { setEntregado({}); setReceptor(''); setPaso('confirm') }}
      onConfirm={() => void cerrar()} error={error || undefined} />}
    {movimiento && <MovementModal type={movimiento} onClose={() => setMovimiento(null)} onConfirm={(amount, method, note) => {
      if (!activa) return
      void cashService.addMovement(activa.id, movimiento, method, amount, note).then(async () => { setMovimiento(null); await load(); notify(`${movimiento === 'income' ? 'Ingreso' : 'Egreso'} registrado`) })
    }} />}
  </>
}
