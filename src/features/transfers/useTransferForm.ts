import { useEffect, useState } from 'react'
import type { AuthSession } from '../../application/auth/AuthSessionProvider'
import type { TransferMotivo } from '../../application/shared/models'
import { mensajeErrorTraslado, puedeSolicitarTraslado } from '../../domain/sales/transfers'
import { listPresentations, productRepository, transferService } from '../../infrastructure/services'
import type { Product } from '../../types'
import type { PendingTransferRequest } from './TransfersPage'

export interface TransferFormProps {
  session?: AuthSession | null
  initialRequest?: PendingTransferRequest | null
  onClose: () => void
  onCreated: () => void | Promise<void>
}

export interface TransferFormLine { productId: string; name: string; sku: string; presentacionId?: number; presentacionNombre?: string; quantity: number; nota?: string }
type Presentacion = { id: number; nombre: string; factorUnidadBase: number; esBase: boolean }

/** Estado y reglas de una solicitud nueva; lo usan el formulario anterior y el del kit. */
export function useTransferForm({ initialRequest, session, onCreated }: TransferFormProps) {
  const [motivo, setMotivo] = useState<TransferMotivo>(initialRequest ? 'VENTA_DIRECTA' : 'REPOSICION')
  const [referencia, setReferencia] = useState('')
  const [nota, setNota] = useState('')
  const [lines, setLines] = useState<TransferFormLine[]>(
    initialRequest ? [{ productId: initialRequest.productId, name: initialRequest.productName, sku: initialRequest.productSku, quantity: initialRequest.quantity }] : []
  )
  const [productQuery, setProductQuery] = useState('')
  const [productResults, setProductResults] = useState<Product[]>([])
  const [presentationsByProduct, setPresentationsByProduct] = useState<Record<string, Presentacion[]>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [reverse, setReverse] = useState(false)
  const origin = reverse ? 2 : 1
  const destination = reverse ? 1 : 2

  useEffect(() => {
    if (!initialRequest) return
    let alive = true
    void listPresentations(Number(initialRequest.productId)).then((list) => {
      if (!alive) return
      setPresentationsByProduct((prev) => ({ ...prev, [initialRequest.productId]: list }))
      const chosen = list.find((p) => p.esBase) ?? list[0]
      if (chosen && !chosen.esBase) setLines((prev) => prev.map((l) => l.productId === initialRequest.productId ? { ...l, presentacionId: chosen.id, presentacionNombre: chosen.nombre } : l))
    }).catch(() => { if (alive) setError('No se pudieron cargar las presentaciones. Reabre la solicitud para reintentar.') })
    return () => { alive = false }
  }, [initialRequest])

  useEffect(() => {
    let cancelled = false
    const handle = setTimeout(() => {
      if (!productQuery.trim()) { setProductResults([]); return }
      void productRepository.search({ query: productQuery, active: true, page: { page: 1, pageSize: 20 } }).then((page) => { if (!cancelled) setProductResults(page.items) }).catch(() => { if (!cancelled) setError('No se pudo buscar productos. Reintenta.') })
    }, 250)
    return () => { cancelled = true; clearTimeout(handle) }
  }, [productQuery])

  const updateLine = (productId: string, patch: Partial<{ quantity: number; presentacionId?: number; presentacionNombre?: string; nota?: string }>) =>
    setLines((prev) => prev.map((line) => (line.productId === productId ? { ...line, ...patch } : line)))

  const addProduct = (product: Product) => {
    if (lines.some((line) => line.productId === String(product.id))) { setProductQuery(''); setProductResults([]); return }
    setLines((prev) => [...prev, { productId: String(product.id), name: product.nombre, sku: product.sku, quantity: 1 }])
    void listPresentations(product.id).then((list) => {
      setPresentationsByProduct((prev) => ({ ...prev, [String(product.id)]: list }))
      const chosen = list.find((p) => p.esBase) ?? list[0]
      if (chosen && !chosen.esBase) updateLine(String(product.id), { presentacionId: chosen.id, presentacionNombre: chosen.nombre })
    }).catch(() => setError('No se pudieron cargar las presentaciones. Vuelve a agregar el producto.'))
    setProductQuery('')
    setProductResults([])
  }

  const removeLine = (productId: string) => setLines((prev) => prev.filter((line) => line.productId !== productId))

  const choosePresentation = (productId: string, presentationId: number) => {
    const chosen = (presentationsByProduct[productId] ?? []).find((p) => p.id === presentationId)
    if (chosen) updateLine(productId, { presentacionId: chosen.esBase ? undefined : chosen.id, presentacionNombre: chosen.esBase ? undefined : chosen.nombre })
  }

  const changeMotivo = (next: TransferMotivo) => { setMotivo(next); if (next === 'DEVOLUCION') setReverse(true) }

  const valid = puedeSolicitarTraslado(session) && lines.length > 0 && lines.every((line) => Number.isFinite(line.quantity) && line.quantity > 0)

  const submit = async () => {
    if (!valid || saving) return
    setSaving(true)
    setError('')
    try {
      await transferService.create({
        motivo,
        referencia: referencia || undefined,
        nota: nota || undefined,
        sucursalOrigenId: origin,
        sucursalDestinoId: destination,
        lines: lines.map((line) => ({
          productId: line.productId,
          nota: line.nota,
          ...(line.presentacionId != null ? { presentacionId: line.presentacionId, cantidadPresentacion: line.quantity } : { cantidadBase: line.quantity }),
        })),
      })
      await onCreated()
    } catch (e) {
      setError(mensajeErrorTraslado(e, 'No se pudo crear la solicitud'))
    } finally {
      setSaving(false)
    }
  }

  return {
    motivo, changeMotivo, referencia, setReferencia, nota, setNota, reverse, setReverse, origin, destination,
    lines, updateLine, addProduct, removeLine, choosePresentation, presentationsByProduct,
    productQuery, setProductQuery, productResults, saving, error, valid, submit,
  }
}
