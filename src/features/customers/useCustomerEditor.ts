import { useState } from 'react'
import type { CustomerRecord } from '../../application/shared/models'
import { requiereConfirmacion } from '../../domain/customers/duplicateWarning'
import { customerService } from '../../infrastructure/services'
import { customerRepository } from '../../infrastructure/supabase/CustomerRepository.supabase'
import type { ClienteSimilar } from '../../infrastructure/supabase/CustomerSimilarity.supabase'

export interface CustomerEditorProps {
  customer: CustomerRecord
  isNew: boolean
  onClose: () => void
  onSave: (value: CustomerRecord) => void | Promise<void>
  onGoToCustomer: (customer: CustomerRecord) => void
}

// Brief T2 Tarea 1: 23505 (unique_violation) de uq_cliente_documento — buscar cuál es el
// cliente que ya tiene ese documento para poder linkearlo, en vez de mostrar el error
// crudo de Postgres.
async function buscarClientePorDocumento(documento: string, excludeId: string): Promise<CustomerRecord | null> {
  const doc = documento.trim()
  if (!doc) return null
  const candidatos = await customerService.list({ query: doc, page: { page: 1, pageSize: 5 } })
  return candidatos.find((c) => c.id !== excludeId && c.document.trim().toUpperCase() === doc.toUpperCase()) ?? null
}

/** Estado y reglas del alta/edición de un cliente; lo usan el formulario anterior y el del kit. */
export function useCustomerEditor({ customer, isNew, onSave, onGoToCustomer }: CustomerEditorProps) {
  const [value, setValue] = useState(customer)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [duplicado, setDuplicado] = useState<CustomerRecord | null>(null)
  const [candidatosSimilares, setCandidatosSimilares] = useState<ClienteSimilar[]>([])
  const documentoFaltante = !value.document.trim()
  const requiereNit = value.type === 'institutional'
  const requiereTope = value.type === 'institutional' || value.type === 'corporate'

  const usarCandidato = async (candidate: ClienteSimilar) => {
    const full = await customerRepository.getById(String(candidate.id))
    onGoToCustomer(full ?? { ...value, id: String(candidate.id), name: candidate.nombre, document: candidate.documento ?? '', businessName: candidate.razonSocial ?? undefined })
  }

  const submit = async () => {
    if (saving || !value.name.trim()) return
    if (requiereNit && documentoFaltante) { setError('El NIT es obligatorio para una institución.'); return }
    if (isNew && requiereConfirmacion(candidatosSimilares) && !confirm('Se encontraron clientes parecidos. ¿Crear uno nuevo de todos modos?')) return
    setSaving(true)
    setError('')
    setDuplicado(null)
    try {
      await onSave({ ...value, name: value.name.trim(), document: value.document.trim() })
    } catch (err) {
      const pgError = err as { code?: string; message?: string }
      if (pgError?.code === '23505') {
        const existing = await buscarClientePorDocumento(value.document, value.id)
        setDuplicado(existing)
        setError('Ya existe un cliente con ese documento')
      } else {
        setError(err instanceof Error ? err.message : 'No se pudo guardar el cliente')
      }
    } finally {
      setSaving(false)
    }
  }

  return { value, setValue, saving, error, setError, duplicado, documentoFaltante, requiereNit, requiereTope, setCandidatosSimilares, usarCandidato, submit }
}
