// Devuelve el foco al buscador del POS para seguir escaneando sin mouse. Un solo lugar
// para el selector — lo usan los editores en línea del carrito y el modal de edición.
export const posSearchInput = () => document.querySelector<HTMLInputElement>('[data-pos-search]') ?? document.querySelector<HTMLInputElement>('.global-search input')
export const focusPosSearch = () => posSearchInput()?.focus()
