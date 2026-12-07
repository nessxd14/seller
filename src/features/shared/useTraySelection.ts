import { useState } from 'react'

export function useTraySelection<T extends { id: string | number }>(rows: readonly T[]) {
  const [selection, setSelection] = useState<T['id'] | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const selected = rows.find(({ id }) => id === selection)
  return {
    active: selected ?? rows[0],
    mobileOpen: previewOpen && Boolean(selected),
    select: (row: T) => { setSelection(row.id); setPreviewOpen(true) },
    close: () => setPreviewOpen(false),
  }
}
