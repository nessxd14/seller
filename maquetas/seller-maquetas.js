(() => {
  const current = document.body.dataset.sellerModule;
  const modules = {
    venta: { label: 'Venta', icon: 'ShoppingBag', href: 'venta-rediseno.html' },
    pedidos: { label: 'Pedidos', icon: 'ClipboardList', href: 'pedidos-rediseno.html' },
    directa: { label: 'Venta Directa', icon: 'Warehouse', href: 'venta-directa-rediseno.html' },
    borradores: { label: 'Borradores', icon: 'FilePenLine', href: 'borradores-rediseno.html' },
    productos: { label: 'Productos', icon: 'LayoutGrid', href: 'productos-rediseno.html' },
    inventario: { label: 'Inventario', icon: 'Package', href: 'inventario-rediseno.html' },
    clientes: { label: 'Clientes', icon: 'Users', href: 'clientes-rediseno.html' },
    cotizaciones: { label: 'Cotizaciones', icon: 'FileText', href: 'cotizaciones-rediseno.html' },
    caja: { label: 'Caja', icon: 'Wallet', href: 'caja-rediseno.html' },
    suspendidas: { label: 'Suspendidas', icon: 'PauseCircle', href: 'suspendidas-rediseno.html' },
    traslados: { label: 'Traslados', icon: 'ArrowLeftRight', href: 'traslados-rediseno.html' },
    reportes: { label: 'Reportes', icon: 'ChartNoAxesColumn', href: 'reportes-rediseno.html' },
    configuracion: { label: 'Configuración', icon: 'Settings', href: 'configuracion-rediseno.html' },
  };
  const settingsIcon = '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M4 6h7m4 0h5M4 12h3m4 0h9M4 18h9m4 0h3"/><circle cx="13" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="18" r="2"/></svg>';
  const icon = (name) => name === 'Settings' ? settingsIcon : `<svg class="icon" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  const link = (key, className) => {
    const { label, icon: glyph, href } = modules[key];
    return `<a class="${className}" href="${href}" aria-label="${label}" ${key === current ? 'aria-current="page"' : ''}>${icon(glyph)}<span>${label}</span></a>`;
  };
  document.getElementById('sales-nav').innerHTML = [
    `<li>${link('venta', 'nav-link')}</li>`,
    `<li>${link('suspendidas', 'nav-link')}</li>`,
    `<li>${link('borradores', 'nav-link')}</li>`,
    `<li>${link('cotizaciones', 'nav-link')}</li>`,
    `<li>${link('pedidos', 'nav-link')}</li>`,
    `<li>${link('directa', 'nav-link')}</li>`,
  ].join('');
  document.getElementById('operations-nav').innerHTML = [
    ...['clientes','productos','inventario','traslados','caja','reportes','configuracion'].map((key) => `<li>${link(key, 'nav-link')}</li>`),
  ].join('');
  document.getElementById('seller-mobile-nav').innerHTML = ['venta','pedidos','directa','suspendidas','borradores','cotizaciones','clientes','productos','inventario','traslados','caja','reportes','configuracion'].map((key) => link(key, 'seller-mobile-link')).join('');
})();
