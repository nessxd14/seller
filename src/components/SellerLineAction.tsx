import { FilePenLine, Trash2, Warehouse } from 'lucide-react'
import { useState } from 'react'

type Accion = 'editar' | 'origen' | 'eliminar'

const acciones = {
  editar: { Icon: FilePenLine, label: 'Editar' },
  origen: { Icon: Warehouse, label: 'Cambiar origen de' },
  eliminar: { Icon: Trash2, label: 'Eliminar' },
}

export function SellerLineAction({ nombre, ayuda, onEdit, onOrigin, onRemove }: {
  nombre: string
  ayuda?: string
  onEdit: (viaKeyboard: boolean) => void
  onOrigin?: () => void
  onRemove: () => void
}) {
  const [action, setAction] = useState<Accion>('editar')
  const options: Accion[] = onOrigin ? ['editar', 'origen', 'eliminar'] : ['editar', 'eliminar']
  const current = action === 'origen' && !onOrigin ? 'editar' : action
  const { Icon, label } = acciones[current]

  return <button type="button" className="seller-line-action" data-line-action="edit" data-action={current}
    aria-label={label + ' ' + nombre} aria-describedby={ayuda} aria-keyshortcuts="ArrowLeft ArrowRight"
    title={label + ' · Ctrl + clic para eliminar' + (onOrigin ? ' · Alt + clic para cambiar origen' : '')}
    onBlur={() => setAction('editar')}
    onKeyDown={(event) => {
      if (event.key === 'Escape' && current !== 'editar') {
        event.preventDefault()
        setAction('editar')
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      event.preventDefault()
      const offset = event.key === 'ArrowRight' ? 1 : -1
      setAction(options[(options.indexOf(current) + offset + options.length) % options.length])
    }}
    onClick={(event) => {
      const viaKeyboard = event.detail === 0
      const chosen = event.ctrlKey || event.metaKey ? 'eliminar'
        : event.altKey && onOrigin ? 'origen'
          : viaKeyboard && !event.nativeEvent.isTrusted ? 'editar' : current
      setAction('editar')
      if (chosen === 'eliminar') onRemove()
      else if (chosen === 'origen') onOrigin?.()
      else onEdit(viaKeyboard)
    }}>
    <Icon key={current} size={17} aria-hidden />
  </button>
}
