(() => {
  const {catalog,emptySale,readState,writeState} = SellerCatalogDemo;
  const $ = (id) => document.getElementById(id);
  const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  const glyph = (name,style = '') => `<span class="glyph ${style}">${icon(name)}</span>`;
  const escape = (value) => String(value).replace(/[&<>"']/g,(char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
  const normalize = (value) => value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'').trim();
  const money = (cents) => 'Bs ' + (cents / 100).toLocaleString('es-BO',{minimumFractionDigits:2,maximumFractionDigits:2});
  const plural = (value,one,many) => `${value} ${value === 1 ? one : many}`;
  const channels = {retail:'Retail',mayoreo:'Mayoreo',institucional:'Institucional',corporativo:'Corporativo'};
  const hasMotion = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const easing = 'cubic-bezier(.2,.7,.25,1)';
  const tag = (text,tone = '') => `<span class="tag ${tone}"><span class="dot"></span>${text}</span>`;
  const empty = (name,title,message = '') => `<div class="empty">${glyph(name)}<h3>${title}</h3>${message ? `<p>${message}</p>` : ''}</div>`;
  const button = (label,name,css = '',attrs = '') => `<button type="button" class="btn ${css}" ${attrs}>${name ? icon(name) : ''}${label}</button>`;
  const dataPair = (label,value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  const dialog = $('detail');
  let dialogInvoker;
  let noticeTimer;

  function animateContent(node) {
    if (hasMotion()) node.animate([{opacity:.55,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:175,easing});
  }
  function notify(message) {
    clearTimeout(noticeTimer);
    $('notice').innerHTML = icon('CircleCheck') + `<span>${escape(message)}</span>`;
    $('notice').hidden = false;
    noticeTimer = setTimeout(() => { $('notice').hidden = true; },3200);
  }
  function openDialog(title,subtitle,name,content,actions) {
    dialogInvoker = document.activeElement;
    dialog.innerHTML = `<header class="dialog-head"><div class="inline">${glyph(name,'primary')}<div><h2 id="dialog-title">${title}</h2><small>${subtitle}</small></div></div>
      ${button('','X','icon-only','data-close aria-label="Cerrar ventana"')}</header><div class="dialog-body">${content}</div>
      <footer class="dialog-foot">${actions}</footer>`;
    dialog.showModal();
  }
  function closeDialog(after) {
    if (!dialog.open || dialog.hasAttribute('data-closing')) return;
    const invoker = dialogInvoker;
    const finish = () => {
      dialog.close();
      dialog.removeAttribute('data-closing');
      dialog.inert = false;
      after?.();
      if (!dialog.open) (invoker?.isConnected ? invoker : $('query'))?.focus({preventScroll:true});
    };
    if (!hasMotion()) { finish(); return; }
    dialog.dataset.closing = '';
    dialog.inert = true;
    const exit = dialog.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(9px) scale(.99)'}],{duration:145,easing,fill:'forwards'});
    void exit.finished.catch(() => {}).then(() => { finish(); exit.cancel(); });
  }
  dialog.addEventListener('cancel',(event) => { event.preventDefault(); closeDialog(); });
  dialog.addEventListener('click',(event) => { if (event.target.closest('[data-close]')) closeDialog(); });

  function segmented(group,options,onChange) {
    group.innerHTML = '<span class="segment-indicator" aria-hidden="true"></span>' + options.map(([key,label],index) =>
      `<button type="button" data-value="${key}" aria-pressed="${index === 0}">${label}</button>`).join('');
    const indicator = group.firstElementChild;
    const position = () => {
      const active = group.querySelector('[aria-pressed=true]');
      indicator.style.width = active.offsetWidth + 'px';
      indicator.style.height = active.offsetHeight + 'px';
      indicator.style.transform = `translate(${active.offsetLeft}px,${active.offsetTop}px)`;
    };
    group.addEventListener('click',(event) => {
      const button = event.target.closest('[data-value]');
      if (!button || button.getAttribute('aria-pressed') === 'true') return;
      group.querySelector('[aria-pressed=true]').setAttribute('aria-pressed','false');
      button.setAttribute('aria-pressed','true');
      position();
      onChange(button.dataset.value);
    });
    const observer = new ResizeObserver(position);
    observer.observe(group);
    position();
    if (dialog.contains(group)) dialog.addEventListener('close',() => observer.disconnect(),{once:true});
  }

  function draftView() {
    const day = 86400000;
    const date = new Intl.DateTimeFormat('es-BO',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'America/La_Paz'});
    const list = $('list');
    const preview = $('preview');
    let state = readState();
    let filter = 'all';
    let activeId = '';
    if (!state.draftSamplesShown) {
      if (!state.drafts.length) {
        const now = Date.now();
        state.drafts = [
          {id:'demo-aula',title:'Material de aula',savedAt:now - 35 * 60000,sale:{...emptySale(),customer:'Elena Rojas',rows:{'CUA-A4-100':4,'PAP-CAR-75':2}}},
          {id:'demo-reposicion',title:'Reposición de mostrador',savedAt:now - 5 * 3600000,sale:{...emptySale(),channel:'mayoreo',rows:{'LAP-HB-001':12,'MAR-PER-N':6}}},
          {id:'demo-almacen',title:'Útiles para recojo en almacén',savedAt:now - 29 * 3600000,sale:{...emptySale(),customer:'Sofía Méndez',warehouseRows:{'PEG-120':10,'CUA-A4-100':3}}},
        ];
      }
      state.draftSamplesShown = true;
      writeState(state);
    }
    const expired = ({savedAt}) => Boolean(savedAt && savedAt + day <= Date.now());
    const saleType = (sale) => Object.keys(sale.warehouseRows).length && !Object.keys(sale.rows).length ? 'Venta Directa' : 'Venta';
    function lines(sale) {
      const products = [...catalog,SellerTotals.book];
      return ['shop','warehouse'].flatMap((origin) => SellerCatalogDemo.saleLines(sale,products,origin));
    }
    const units = (items) => items.reduce((sum,line) => sum + line.quantity,0);
    function total(draft,items) {
      return (draft.fiscalTotals ?? SellerTotals.calculate(items,{discount:draft.sale.discount,discountOrigin:'shop'})).amountDue;
    }
    function renderPreview(draft,animate) {
      if (!draft) {
        preview.innerHTML = empty('FilePenLine','Vista previa','Selecciona un borrador para revisar sus productos.');
        return;
      }
      const sale = draft.sale;
      const items = lines(sale);
      preview.innerHTML = `<header class="surface-head"><span class="inline">${glyph('FilePenLine')}<strong>Vista previa</strong></span>${tag(expired(draft) ? 'Vencido' : 'Vigente',expired(draft) ? 'amber' : 'green')}</header>
        <div class="preview-body"><div class="preview-identity"><div><h2>${escape(draft.title)}</h2><small>${saleType(sale)} · ${channels[sale.channel] || 'Retail'}</small></div></div>
        <dl class="preview-meta">${dataPair('Cliente',escape(sale.customer || 'Mostrador'))}${dataPair('Guardado',draft.savedAt ? date.format(draft.savedAt) : 'Sin fecha registrada')}
        ${draft.savedAt && !expired(draft) ? dataPair('Vence',date.format(draft.savedAt + day)) : ''}</dl>
        <section aria-label="Productos del borrador"><h3>Productos <small>· ${plural(units(items),'unidad','unidades')}</small></h3><ul class="preview-lines">${items.map(({name,origin,quantity,price,presentation,unit}) =>
          `<li><div><strong>${escape(name)}</strong><small>${quantity} × ${money(price)} · ${origin === 'shop' ? 'Tienda' : 'VTD'}${presentation ? ' · ' + escape(presentation) : ''}${unit ? ' · ' + escape(unit) : ''}</small></div><strong class="num">${money(quantity * price)}</strong></li>`).join('')}</ul></section>
        <div class="preview-total"><span>Total del borrador</span><strong class="num">${money(total(draft,items))}</strong></div>
        <div class="preview-actions">${button('','Trash2','danger icon-only','data-draft-action="remove" aria-label="Eliminar borrador"')}
          ${button('Retomar borrador','ShoppingCart','primary','data-draft-action="resume"')}</div></div>`;
      if (animate) animateContent(preview.querySelector('.preview-body'));
    }
    function render(animate = false) {
      const query = normalize($('query').value);
      const visible = state.drafts.filter((draft) => (filter === 'all' || expired(draft) === (filter === 'expired')) &&
        (!query || normalize([draft.title,draft.sale.customer,...Object.keys(draft.sale.rows),...Object.keys(draft.sale.warehouseRows)].join(' ')).includes(query)));
      if (!visible.some((draft) => draft.id === activeId)) activeId = visible[0]?.id || '';
      $('results').textContent = plural(visible.length,'borrador','borradores');
      list.innerHTML = visible.length ? visible.map((draft) => {
        const items = lines(draft.sale);
        const isExpired = expired(draft);
        return `<li><button class="draft-row" type="button" data-draft="${escape(draft.id)}" aria-pressed="${draft.id === activeId}">
          <span class="inline">${glyph(saleType(draft.sale) === 'Venta Directa' ? 'Warehouse' : 'FilePenLine')}<span><strong>${escape(draft.title)}</strong>
          <small>${escape(draft.sale.customer || 'Mostrador')} · ${saleType(draft.sale)}${draft.savedAt ? ' · ' + date.format(draft.savedAt) : ''}</small></span></span>
          <span class="row-value"><strong class="num">${money(total(draft,items))}</strong>${tag(isExpired ? 'Vencido' : 'Vigente',isExpired ? 'amber' : 'green')}</span></button></li>`;
      }).join('') : `<li>${empty('Search',state.drafts.length ? 'Sin coincidencias' : 'Aún no hay borradores',state.drafts.length ? 'Prueba otra búsqueda o cambia el estado.' : 'Guarda un borrador desde Venta para verlo aquí.')}</li>`;
      renderPreview(visible.find((draft) => draft.id === activeId),animate);
    }
    function manageDraft(draft,action) {
      if (action === 'resume') {
        const hasCart = Object.keys(state.sale.rows).length > 0 || Object.keys(state.sale.warehouseRows).length > 0 || Boolean(state.sale.vtdId);
        const stockChanges = lines(draft.sale).filter((item) => item.origin === 'shop' && !item.custom && SellerCatalogDemo.stockDemand(item) > SellerCatalogDemo.stockAt(state,item,'shop'));
        const notes = [hasCart ? 'El carrito actual se guardará en Suspendidas antes de abrir este borrador.' : '',
          expired(draft) ? 'Este borrador está vencido. Revisa sus cantidades y precios en Venta.' : ''].filter(Boolean);
        openDialog('Retomar borrador',escape(draft.title),'FilePenLine',
          (notes.join(' ') ? `<p class="note">${notes.join(' ')}</p>` : '<p>El borrador se abrirá en Venta con sus productos guardados.</p>') +
          (stockChanges.length ? `<p class="note warning">Revisa el stock de ${stockChanges.map((item) => escape(item.name)).join(', ')} antes de cobrar.</p>` : '') +
          '<p id="operation-error" class="note warning" role="alert" hidden></p>',
          button('Cancelar','X','','data-close') + button(hasCart ? 'Suspender y retomar' : 'Retomar','ShoppingCart','primary','id="confirm-resume"'));
        $('confirm-resume').addEventListener('click',() => {
          const suspended = hasCart ? [...state.suspended,SellerCatalogDemo.suspendSnapshot(state.sale)] : state.suspended;
          const next = {...state,suspended,sale:structuredClone(draft.sale),cartMode:'sale',lastSaleMode:'sale'};
          if (writeState(next)) {
            if (draft.fiscalTotals) SellerTotals.rememberMode(draft.fiscalTotals.mode);
            location.href = 'venta-rediseno.html?borrador=retomado';
            return;
          }
          $('operation-error').textContent = 'No se pudo abrir el borrador. Intenta de nuevo.';
          $('operation-error').hidden = false;
        });
        return;
      }
      openDialog('Eliminar borrador',escape(draft.title),'Trash2','<p>El borrador se quitará de la bandeja.</p><p id="operation-error" class="note warning" role="alert" hidden></p>',
        button('Cancelar','X','','data-close') + button('Eliminar','Trash2','danger','id="confirm-remove"'));
      $('confirm-remove').addEventListener('click',() => {
        const next = {...state,drafts:state.drafts.filter(({id}) => id !== draft.id)};
        if (!writeState(next)) {
          $('operation-error').textContent = 'No se pudo eliminar el borrador. Intenta de nuevo.';
          $('operation-error').hidden = false;
          return;
        }
        state = next;
        closeDialog(() => { render(); notify('Borrador eliminado.'); });
      });
    }
    $('draft-tray-title').innerHTML = glyph('FilePenLine') + 'Guardados';
    segmented($('filter'),[['all','Todos'],['active','Vigentes'],['expired','Vencidos']],(value) => { filter = value; render(true); });
    $('query').addEventListener('input',() => render());
    list.addEventListener('click',(event) => {
      const row = event.target.closest('[data-draft]');
      if (!row) return;
      activeId = row.dataset.draft;
      for (const button of list.querySelectorAll('button')) button.setAttribute('aria-pressed',String(button === row));
      renderPreview(state.drafts.find(({id}) => id === activeId),true);
      if (matchMedia('(max-width:940px)').matches) {
        preview.focus({preventScroll:true});
        preview.scrollIntoView({block:'start',behavior:hasMotion() ? 'smooth' : 'auto'});
      }
    });
    preview.addEventListener('click',(event) => {
      const action = event.target.closest('[data-draft-action]')?.dataset.draftAction;
      const draft = state.drafts.find(({id}) => id === activeId);
      if (draft && action) manageDraft(draft,action);
    });
    window.addEventListener('pageshow',(event) => { if (event.persisted) { state = readState(); render(); } });
    render();
  }

  function productsView() {
    const list = $('list');
    let state = readState();
    const shopStock = (item) => SellerCatalogDemo.stockAt(state,item,'shop');
    const warehouseStock = (item) => SellerCatalogDemo.stockAt(state,item,'warehouse');
    const photo = (item,style = '') => `<span class="product-photo ${style}" style="--x:${item.x}%;--y:${item.y}%" aria-hidden="true"></span>`;
    function showProduct(item) {
      const identity = `<div class="product-dialog-intro inline">${photo(item,'large')}<div><h3>${escape(item.name)}</h3><small>${escape(item.pack)}</small></div></div>`;
      const general = `<div class="product-profile"><section aria-label="Precios por canal"><h3>Precios por canal</h3><div class="product-prices">${Object.entries(channels).map(([key,label]) =>
        `<div class="price-card"><small>${label}</small><strong class="num">${money(item.prices[key])}</strong></div>`).join('')}</div></section>
        <section aria-label="Disponibilidad"><h3>Disponibilidad</h3><dl class="product-meta">${dataPair('Tienda',shopStock(item))}${dataPair('Almacén Central',warehouseStock(item))}</dl>
        <h3>Identificación</h3><dl class="product-meta">${dataPair('SKU',escape(item.sku))}${dataPair('Código de barras',escape(item.code))}</dl></section></div>`;
      const history = `<div class="product-history"><div class="toolbar"><p class="note">Historial de muestra</p><select class="field" id="history-channel" aria-label="Canal del historial">${Object.entries(channels).map(([key,label]) =>
        `<option value="${key}">${label}</option>`).join('')}</select></div><ul id="history-values" aria-label="Cambios de precio"></ul></div>`;
      openDialog('Ficha del producto','Precios y existencias','Package',identity + '<div class="segmented" id="product-tabs" role="group" aria-label="Vista de la ficha"></div><div id="product-panel"></div>',
        button('Cerrar ficha','X','','data-close'));
      function renderPanel(view,animate = false) {
        const panel = $('product-panel');
        panel.innerHTML = view === 'general' ? general : history;
        if (view === 'history') {
          const field = $('history-channel');
          const renderHistory = () => {
            const price = item.prices[field.value];
            $('history-values').innerHTML = [['Precio actual',price],['Hace 30 días',price + 20],['Hace 60 días',Math.max(0,price - 10)]].map(([period,value]) =>
              `<li><span>${period}</span><strong class="num">${money(value)}</strong></li>`).join('');
          };
          field.addEventListener('change',renderHistory);
          renderHistory();
        }
        if (animate) animateContent(panel);
      }
      segmented($('product-tabs'),[['general','Información general'],['history','Historial de precios']],(view) => renderPanel(view,true));
      renderPanel('general');
    }
    function render(animate = false) {
      const query = normalize($('query').value);
      const filter = $('stock-filter').value;
      const visible = catalog.filter((item) => {
        const stock = shopStock(item) ? 'shop' : warehouseStock(item) ? 'warehouse' : 'none';
        return (!filter || filter === stock) && (!query || normalize([item.name,item.sku,item.code].join(' ')).includes(query));
      });
      $('results').textContent = plural(visible.length,'producto','productos');
      $('product-head').hidden = !visible.length;
      list.innerHTML = visible.length ? visible.map((item) => `<button type="button" class="product-row product-columns" data-sku="${item.sku}" aria-label="Ver ficha de ${escape(item.name)}">
        <span class="product-id inline">${photo(item)}<span><strong>${escape(item.name)}</strong><small>${escape(item.sku)} · ${escape(item.pack)}</small></span></span>
        ${Object.entries(channels).map(([key,label]) => `<span class="price"><small>${label}</small><b class="num">${money(item.prices[key])}</b></span>`).join('')}
        <span class="stock-mini">${tag('Tienda ' + shopStock(item),shopStock(item) ? 'green' : 'neutral')}${tag('Almacén ' + warehouseStock(item),warehouseStock(item) ? '' : 'neutral')}</span>${icon('ChevronRight')}</button>`).join('') :
        empty('Search','Sin productos para esta búsqueda','Prueba otro nombre, SKU, código o filtro.');
      if (animate) animateContent(list);
    }
    $('catalog-title').innerHTML = glyph('LayoutGrid') + 'Catálogo';
    $('query').addEventListener('input',() => render());
    $('query').addEventListener('keydown',(event) => {
      if (event.key !== 'Enter' || event.isComposing || list.querySelectorAll('button').length !== 1) return;
      event.preventDefault();
      list.querySelector('button').click();
    });
    $('stock-filter').addEventListener('change',() => render(true));
    list.addEventListener('click',(event) => {
      const sku = event.target.closest('[data-sku]')?.dataset.sku;
      if (sku) showProduct(catalog.find((item) => item.sku === sku));
    });
    window.addEventListener('pageshow',(event) => { if (event.persisted) { state = readState(); render(); } });
    render();
  }

  $('search-field')?.insertAdjacentHTML('afterbegin',icon('Search'));
  $('breadcrumb').lastElementChild.insertAdjacentHTML('beforebegin',icon('ChevronRight'));
  const page = document.body.dataset.sellerModule;
  if (page === 'borradores') draftView();
  if (page === 'productos') productsView();
  if (['clientes','cotizaciones','suspendidas','traslados','inventario','reportes','caja','configuracion'].includes(page)) window.SellerView = {
    $,icon,glyph,escape,normalize,money,plural,channels,button,dataPair,tag,empty,hasMotion,animateContent,notify,openDialog,closeDialog,segmented,
  };
})();
