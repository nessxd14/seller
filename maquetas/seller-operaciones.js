(() => {
  const {$,icon,glyph,escape,normalize,money,plural,channels,button,dataPair,tag,empty,hasMotion,animateContent,notify,openDialog,closeDialog,segmented} = SellerView;
  const {catalog,readState,writeState,stockAt,suspendSnapshot,resumeSnapshot} = SellerCatalogDemo;
  const list = $('list');
  const preview = $('preview');
  const query = $('query');
  const date = new Intl.DateTimeFormat('es-BO',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'America/La_Paz'});
  const when = (value) => value ? date.format(value) : 'Sin fecha registrada';
  const units = (count) => plural(count,'unidad','unidades');
  const lineCount = (items) => plural(items.length,'línea','líneas');
  const action = (label,name,css,value) => button(label,name,css,`data-action="${value}"`);
  const formField = (label,markup) => `<label class="transfer-field">${label}${markup}</label>`;
  const alert = '<p class="transfer-alert" id="operation-error" role="alert" tabindex="-1" hidden></p>';
  const failed = (message,field) => {
    const node = $('operation-error');
    node.textContent = message;
    node.hidden = false;
    (field || node).focus();
  };
  const totalBox = (label,value) => `<div class="preview-total"><span>${label}</span><strong class="num">${money(value)}</strong></div>`;
  const catalogItem = (sku) => catalog.find((item) => item.sku === sku);

  function tray({filters,records,match,row,show,refresh,emptyMessage}) {
    let filter = filters[0][0];
    let selected = '';
    const current = () => records().find((entry) => entry.id === selected);
    function render(animate = false) {
      const all = records();
      const text = normalize(query.value);
      const visible = all.filter((entry) => match(entry,filter,text));
      if (!visible.some((entry) => entry.id === selected)) selected = visible[0]?.id || '';
      $('results').textContent = plural(visible.length,'resultado','resultados');
      list.innerHTML = visible.length ? visible.map((entry) => `<li><button type="button" class="draft-row" data-record="${escape(entry.id)}" aria-pressed="${entry.id === selected}">${row(entry)}</button></li>`).join('') :
        `<li class="operation-empty">${empty('Search',all.length ? 'Sin coincidencias' : emptyMessage,all.length ? 'Prueba otra búsqueda o cambia el filtro.' : '')}</li>`;
      show(current(),animate);
    }
    function setCurrent(id) {
      selected = id;
      const group = $('filter');
      if (filter !== filters[0][0]) group.querySelector('[data-value]').click();
      else render(true);
    }
    segmented($('filter'),filters,(value) => { filter = value; render(true); });
    query.addEventListener('input',() => render());
    list.addEventListener('click',(event) => {
      const row = event.target.closest('[data-record]');
      if (!row) return;
      selected = row.dataset.record;
      list.querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed',String(button === row)));
      show(current(),true);
      if (matchMedia('(max-width:940px)').matches) {
        preview.focus({preventScroll:true});
        preview.scrollIntoView({block:'start',behavior:hasMotion() ? 'smooth' : 'auto'});
      }
    });
    window.addEventListener('pageshow',(event) => { if (event.persisted) { refresh(); render(); } });
    render();
    return {current,render,setCurrent};
  }

  function suspendedView() {
    let state = readState();
    const fiscal = SellerTotals;
    const book = fiscal.book;
    const products = [...catalog,book];
    function describeSale(sale) {
      const linked = sale.vtdId ? SellerVtdDemo.find(sale.vtdId) : null;
      const vtd = linked && !linked.removed ? linked : null;
      const waiting = vtd && !(vtd.paid || vtd.settled);
      const shop = SellerCatalogDemo.saleLines(sale,products,'shop');
      const warehouse = vtd ? vtd.lines.filter(({qty}) => qty > 0).map((line) => ({...line,origin:'warehouse',quantity:line.qty})) : SellerCatalogDemo.saleLines(sale,products,'warehouse');
      const mode = waiting ? vtd.fiscalMode || 'V2' : sale.suspension?.totals?.mode || fiscal.mode();
      const part = fiscal.calculate(vtd ? shop : [...shop,...warehouse],{mode,discount:sale.discount,giftCard:sale.giftCard,discountOrigin:'shop',giftOrigin:'shop'});
      const amounts = waiting ? fiscal.combine(part,fiscal.fromSale(vtd),'warehouse') : part;
      return {lines:[...shop,...warehouse],totals:sale.suspension?.totals ?? amounts};
    }
    function records() {
      return [...state.suspended].reverse().map((sale) => {
        const {lines,totals} = describeSale(sale);
        return {id:'venta:' + sale.suspension.id,kind:'sale',label:'Venta suspendida',customer:sale.customer || 'Mostrador',channel:channels[sale.channel] || 'Retail',
          savedAt:sale.suspension.savedAt,lines,totals,sale};
      }).concat(SellerQuotesDemo.records(state).filter((quote) => quote.status === 'draft').map((quote) => ({
        id:'cotizacion:' + quote.id,kind:'quote',label:'Cotización en borrador',customer:quote.customer?.name || 'Sin cliente',channel:channels[quote.channel] || 'Retail',
        lines:quote.lines.map((line) => ({...line,name:products.find(({sku}) => sku === line.sku)?.name || line.sku})),totals:SellerQuotesDemo.amounts(quote),quote,
      })));
    }
    function show(entry,animate) {
      if (!entry) { preview.innerHTML = empty('PauseCircle','Vista previa','Selecciona una operación de la bandeja.'); return; }
      const quote = entry.quote;
      const warning = entry.sale && entry.lines.some((line) => line.origin === 'shop' && !line.custom && SellerCatalogDemo.stockDemand(line) > stockAt(state,line,'shop'));
      preview.innerHTML = `<header class="surface-head"><strong class="inline">${glyph(entry.kind === 'sale' ? 'PauseCircle' : 'FileText')}Vista previa</strong>${tag(entry.label,entry.kind === 'sale' ? 'amber' : '')}</header>
        <div class="preview-body operation-info"><div class="preview-identity"><div><h2>${escape(entry.customer)}</h2><small>${escape(quote?.subject || 'Venta de mostrador')}</small></div></div>
        <dl class="preview-meta">${dataPair('Canal',escape(entry.channel))}${quote ? dataPair('Cotización',escape(quote.id)) : dataPair('Suspendida',when(entry.savedAt))}
          ${entry.sale?.vtdId ? dataPair('Venta Directa vinculada',escape(entry.sale.vtdId)) : ''}${quote?.unit ? dataPair('Unidad solicitante',escape(quote.unit)) : ''}</dl>
        <section aria-label="Productos de la operación"><h3>Productos <small>· ${lineCount(entry.lines)}</small></h3><ul class="preview-lines">${entry.lines.map((line) =>
          `<li><div><strong>${escape(line.name)}</strong><small>${units(line.quantity)}${entry.totals.mode === 'V3' ? ' · ' + money(line.price) + ' neto c/u' + (line.sector === 8 ? ' · Tasa Cero' : '') : ''}${line.origin === 'warehouse' ? ' · VTD' : ''}</small></div><strong class="num">${money(line.quantity * line.price)}</strong></li>`).join('')}</ul></section>
        ${warning ? '<p class="note warning">Algunas cantidades superan el stock actual de Tienda. Revísalas al restaurar.</p>' : ''}
        ${fiscal.breakdown(entry.totals,{showDue:false})}${totalBox(quote ? 'Total de la cotización' : entry.savedAt ? 'Total al suspender' : 'Total de la venta',entry.totals.amountDue)}
        <div class="preview-actions">${quote ? `<a class="btn primary" href="cotizaciones-rediseno.html?cotizacion=${encodeURIComponent(quote.id)}">${icon('ArrowUpRight')}Abrir cotización</a>` :
          button('','Trash2','danger icon-only','data-action="remove" aria-label="Eliminar venta suspendida"') + action('Restaurar venta','RotateCcw','primary','restore')}</div></div>`;
      if (animate) animateContent(preview.querySelector('.preview-body'));
    }
    $('tray-title').innerHTML = glyph('PauseCircle') + 'Operaciones en pausa';
    const view = tray({filters:[['all','Todas'],['sale','Ventas'],['quote','Cotizaciones']],records,
      match:(row,key,text) => (key === 'all' || key === row.kind) && normalize([row.customer,row.channel,row.label,row.quote?.id,row.quote?.subject,row.sale?.vtdId].filter(Boolean).join(' ')).includes(text),
      row:(entry) => `<span class="inline">${glyph(entry.kind === 'sale' ? 'PauseCircle' : 'FileText')}<span><strong>${escape(entry.customer)}</strong>
        <small>${escape(entry.label)} · ${escape(entry.quote?.id || entry.channel)}${entry.savedAt ? ' · ' + when(entry.savedAt) : ''}</small></span></span>
        <span class="row-value"><strong class="num">${money(entry.totals.amountDue)}</strong><small>${lineCount(entry.lines)}</small></span>`,
      show,refresh:() => { state = readState(); },emptyMessage:'Aún no hay operaciones suspendidas'});

    preview.addEventListener('click',(event) => {
      const selected = view.current();
      const key = event.target.closest('[data-action]')?.dataset.action;
      if (!selected?.sale || !key) return;
      const restoring = key === 'restore';
      const active = describeSale(state.sale);
      const hasActive = active.lines.length > 0;
      const message = restoring ? (hasActive ? 'El carrito actual quedará en Suspendidas antes de abrir esta venta.' : 'La operación se abrirá en el carrito de Venta.') :
        (selected.sale.vtdId ? 'La venta saldrá de la bandeja. Su solicitud de Almacén seguirá disponible en Venta Directa.' : 'La venta se quitará de Suspendidas.');
      openDialog(restoring ? 'Restaurar venta suspendida' : 'Eliminar venta suspendida',escape(selected.customer),restoring ? 'RotateCcw' : 'Trash2',`<p>${message}</p>${alert}`,
        button('Cancelar','X','','data-close') + button(restoring ? hasActive ? 'Suspender actual y restaurar' : 'Restaurar' : 'Eliminar',restoring ? 'RotateCcw' : 'Trash2',restoring ? 'primary' : 'danger','id="confirm-suspension"'));
      $('confirm-suspension').addEventListener('click',() => {
        const next = {...state,suspended:state.suspended.filter((sale) => sale.suspension.id !== selected.sale.suspension.id)};
        if (restoring) {
          if (hasActive) next.suspended.push(suspendSnapshot(state.sale,active.totals));
          next.sale = resumeSnapshot(selected.sale);
          next.cartMode = 'sale';
          next.lastSaleMode = 'sale';
        }
        if (!writeState(next)) { failed('No se pudo guardar el cambio. Intenta de nuevo.'); return; }
        if (restoring) {
          if (selected.sale.suspension.totals) fiscal.rememberMode(selected.totals.mode);
          location.href = 'venta-rediseno.html?suspendida=retomada';
        } else {
          state = next;
          closeDialog(() => { view.render(true); notify('Venta suspendida eliminada.'); });
        }
      });
    });
  }

  function transfersView() {
    const locations = {warehouse:'Almacén Central',shop:'Tienda'};
    const reasons = {restock:'Reposición',direct:'Venta directa',return:'Devolución'};
    const statuses = {requested:['Por despachar','amber'],transit:['En tránsito',''],received:['Recibido','green'],cancelled:['Cancelado','neutral']};
    const timestamp = Date.now();
    const hour = 3600000;
    const seeds = [
      {id:'TRA-2026-00448',subject:'Reposición de útiles de mostrador',origin:'warehouse',destination:'shop',reason:'restock',status:'requested',requestedAt:timestamp - hour,
        lines:[{sku:'CUA-A4-100',requested:8},{sku:'PAP-CAR-75',requested:4},{sku:'LAP-HB-001',requested:24}],note:'Entregar en recepción de Tienda.'},
      {id:'TRA-2026-00447',subject:'Material para retiro en Tienda',origin:'warehouse',destination:'shop',reason:'direct',status:'transit',requestedAt:timestamp - 4 * hour,dispatchedAt:timestamp - 2 * hour,
        reference:'VTD-2026-00147',lines:[{sku:'MAR-PER-N',requested:6,dispatched:6},{sku:'PEG-120',requested:10,dispatched:10}]},
      {id:'TRA-2026-00446',subject:'Devolución de material al almacén',origin:'shop',destination:'warehouse',reason:'return',status:'received',requestedAt:timestamp - 26 * hour,dispatchedAt:timestamp - 25 * hour,receivedAt:timestamp - 24 * hour,
        lines:[{sku:'PAP-CAR-75',requested:2,dispatched:2,received:2},{sku:'LAP-HB-001',requested:12,dispatched:12,received:12}]},
    ];
    let state = readState();
    const records = () => state.transfers ?? seeds;
    const route = (origin,destination) => `${locations[origin]} → ${locations[destination]}`;
    const stock = (sku,location) => stockAt(state,catalogItem(sku),location);
    const optionList = (data,selected) => Object.entries(data).map(([value,label]) => `<option value="${value}"${value === selected ? ' selected' : ''}>${label}</option>`).join('');
    const sum = (lines,key) => lines.reduce((total,line) => total + (line[key] || 0),0);
    const routeCard = ({origin,destination}) => `<div class="transfer-route" aria-label="Ruta del traslado">
      <div class="location"><small>Origen</small><strong>${locations[origin]}</strong></div>${icon('ChevronRight')}<div class="location"><small>Destino</small><strong>${locations[destination]}</strong></div></div>`;
    function nextId() {
      const year = new Intl.DateTimeFormat('es-BO',{year:'numeric',timeZone:'America/La_Paz'}).format(new Date());
      const prefix = `TRA-${year}-`;
      const number = Math.max(0,...records().filter(({id}) => id.startsWith(prefix)).map(({id}) => Number(id.split('-').at(-1)))) + 1;
      return prefix + String(number).padStart(5,'0');
    }
    function inheritedStock(location,lines,field,sign) {
      const changed = Object.fromEntries(lines.map((line) => [line.sku,stock(line.sku,location) + sign * line[field]]));
      return location === 'shop' ? {stock:{...state.stock,...changed}} : {warehouseStock:{...state.warehouseStock,...changed}};
    }
    function show(record,animate) {
      if (!record) { preview.innerHTML = empty('ArrowLeftRight','Detalle del traslado','Selecciona una solicitud para seguir su avance.'); return; }
      const [label,tone] = statuses[record.status];
      const events = [['Solicitud registrada',record.requestedAt],['Salida registrada',record.dispatchedAt],['Recepción física confirmada',record.receivedAt],['Solicitud cancelada',record.cancelledAt]].filter(([,value]) => value);
      const inTransit = record.status === 'transit';
      const isReceived = record.status === 'received';
      const pending = record.dispatchedAt ? sum(record.lines,'requested') - sum(record.lines,'dispatched') : 0;
      const missing = isReceived ? sum(record.lines,'dispatched') - sum(record.lines,'received') : 0;
      preview.innerHTML = `<header class="surface-head"><strong class="inline">${glyph('ArrowLeftRight')}Detalle del traslado</strong>${tag(label,tone)}</header>
        <div class="preview-body operation-info"><div class="preview-identity"><div><small class="num">${escape(record.id)} · ${escape(reasons[record.reason])}</small><h2>${escape(record.subject)}</h2></div></div>
        ${routeCard(record)}
        ${record.reference || record.parent ? `<dl class="preview-meta">${record.reference ? dataPair('Referencia',escape(record.reference)) : ''}${record.parent ? dataPair('Tanda de faltantes de',escape(record.parent)) : ''}</dl>` : ''}
        ${record.note ? `<p class="note transfer-note">${escape(record.note)}</p>` : ''}
        <section aria-label="Productos del traslado"><h3>Productos <small>· ${lineCount(record.lines)}</small></h3><ul class="transfer-items">${record.lines.map((line) => {
          const product = catalogItem(line.sku);
          const end = isReceived ? line.received : inTransit ? line.dispatched : stock(line.sku,record.origin);
          const endLabel = isReceived ? 'Recibido' : inTransit ? 'Enviado' : 'En origen';
          return `<li><span><strong>${escape(product.name)}</strong><small>${escape(line.sku)}</small></span><span class="transfer-count"><small>Solicitado</small><strong>${line.requested}</strong></span>
            <span class="transfer-count"><small>${endLabel}</small><strong>${end}</strong></span></li>`;
        }).join('')}</ul></section>
        ${missing ? `<p class="note warning">${units(missing)} de diferencia entre salida y recepción.</p>` : ''}
        ${pending ? `<p class="note warning">${units(pending)} quedaron pendientes de despacho.${record.followup ? ` Tanda registrada · ${escape(record.followup)}.` : ''}</p>` : ''}
        <section aria-label="Seguimiento"><h3>Seguimiento</h3><ul class="transfer-timeline">${events.map(([title,value]) => `<li><span class="dot"></span><strong>${title}</strong><small>${when(value)}</small></li>`).join('')}</ul></section>
        <div class="transfer-actions">
          ${record.status === 'requested' ? action('Cancelar solicitud','X','danger','cancel') + action('Registrar salida','ArrowUpRight','primary','dispatch') : ''}
          ${pending && !record.followup ? action('Abrir nueva tanda','Plus','','followup') : ''}
          ${record.followup ? action('Ver tanda de faltantes','ArrowUpRight','','view-followup') : ''}
          ${inTransit ? action('Confirmar recepción física','Check','primary','receive') : ''}
        </div></div>`;
      if (animate) animateContent(preview.querySelector('.preview-body'));
    }
    $('tray-title').innerHTML = glyph('ArrowLeftRight') + 'Solicitudes';
    const view = tray({filters:[['all','Todos'],['requested','Por despachar'],['transit','En tránsito'],['closed','Cerrados']],records,
      match:(entry,key,text) => (key === 'all' || key === entry.status || key === 'closed' && ['received','cancelled'].includes(entry.status)) &&
        normalize([entry.id,entry.subject,entry.reference,route(entry.origin,entry.destination),...entry.lines.map(({sku}) => sku + ' ' + catalogItem(sku).name)].filter(Boolean).join(' ')).includes(text),
      row:(entry) => `<span class="inline">${glyph('ArrowLeftRight')}<span><strong>${escape(entry.subject)}</strong><small>${escape(entry.id)} · ${route(entry.origin,entry.destination)}</small></span></span>
        <span class="row-value">${tag(...statuses[entry.status])}<small>${lineCount(entry.lines)}</small></span>`,
      show,refresh:() => { state = readState(); },emptyMessage:'Aún no hay solicitudes de traslado'});

    function save(next,selected,message) {
      if (!writeState(next)) { failed('No se pudo guardar el traslado. Intenta de nuevo.'); return; }
      state = next;
      closeDialog(() => { query.value = ''; view.setCurrent(selected); notify(message); });
    }
    function openRequest(fromCart = false) {
      const draft = fromCart ? state.transferDraft : null;
      const origin = draft?.origin === 'shop' ? 'shop' : 'warehouse';
      const destination = origin === 'warehouse' ? 'shop' : 'warehouse';
      const products = new Map(Object.entries(draft?.rows ?? {}).filter(([sku,value]) => catalogItem(sku) && Number.isSafeInteger(value) && value > 0));
      openDialog('Nueva solicitud',draft ? 'Productos seleccionados en el carrito de Traslado' : 'Traslado entre ubicaciones','ArrowLeftRight',`<form class="transfer-dialog-form" id="transfer-form" novalidate>
        <div class="transfer-pair">${formField('Origen',`<select name="origin" class="field" id="transfer-origin">${optionList(locations,origin)}</select>`)}
        ${formField('Destino',`<select name="destination" class="field" id="transfer-destination">${optionList(locations,destination)}</select>`)}</div>
        <div class="transfer-pair">${formField('Motivo',`<select name="reason" class="field">${optionList(reasons,'restock')}</select>`)}
        ${formField('Referencia (opcional)','<input name="reference" class="field" maxlength="80" placeholder="Ej. VTD-0147">')}</div>
        ${formField('Asunto','<input name="subject" class="field" maxlength="120" autofocus required placeholder="Ej. Reposición para mostrador">')}
        <div class="search">${icon('Search')}<input type="search" class="field" id="transfer-product-query" aria-label="Buscar producto para el traslado" placeholder="Producto, SKU o código" autocomplete="off"></div>
        <p id="transfer-product-empty" class="note" role="status" hidden>Sin productos con esa búsqueda.</p>
        <ul class="transfer-results" id="transfer-matches" aria-label="Productos encontrados" hidden></ul>
        <ul id="transfer-products" class="transfer-form-list" aria-label="Productos solicitados"></ul>
        ${formField('Nota (opcional)','<textarea name="note" class="field" maxlength="240" rows="2" placeholder="Indicaciones para la entrega"></textarea>')}${alert}</form>`,
        button('Cancelar','X','','data-close') + '<button type="submit" class="btn primary" form="transfer-form">' + icon('Check') + 'Crear solicitud</button>');
      const form = $('transfer-form');
      const search = $('transfer-product-query');
      const result = $('transfer-matches');
      const selected = $('transfer-products');
      function renderProducts() {
        selected.innerHTML = products.size ? [...products.entries()].map(([sku,requested]) => {
          const item = catalogItem(sku);
          return `<li data-sku="${sku}"><span><strong>${escape(item.name)}</strong><small>${sku} · ${stock(sku,form.elements.origin.value)} en origen</small></span>
            ${formField('Cantidad',`<input class="field" data-quantity type="number" min="1" step="1" value="${requested || ''}" aria-label="Cantidad de ${escape(item.name)}">`)}
            ${button('','Trash2','icon-only danger',`data-remove="${sku}" aria-label="Quitar ${escape(item.name)}"`)}</li>`;
        }).join('') : `<li class="transfer-no-products">${empty('Package','Agrega productos a la solicitud')}</li>`;
      }
      function lookup() {
        const value = normalize(search.value);
        const found = value ? catalog.filter((item) => normalize([item.name,item.sku,item.code].join(' ')).includes(value)) : [];
        const opening = result.hidden && found.length;
        result.innerHTML = found.map((item) => `<li><button type="button" class="btn" data-add="${item.sku}"><strong>${escape(item.name)}</strong><small>${item.sku}</small></button></li>`).join('');
        result.hidden = !found.length;
        $('transfer-product-empty').hidden = !value || Boolean(found.length);
        if (opening) animateContent(result);
      }
      search.addEventListener('input',lookup);
      search.addEventListener('keydown',(event) => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        const matches = result.querySelectorAll('button');
        if (matches.length === 1) matches[0].click();
        else matches[0]?.focus();
      });
      result.addEventListener('click',(event) => {
        const sku = event.target.closest('[data-add]')?.dataset.add;
        if (!sku) return;
        products.set(sku,(products.get(sku) || 0) + 1);
        search.value = '';
        lookup();
        renderProducts();
        animateContent([...selected.children].find((row) => row.dataset.sku === sku));
        search.focus();
      });
      selected.addEventListener('input',(event) => {
        if (event.target.hasAttribute('data-quantity')) products.set(event.target.closest('[data-sku]').dataset.sku,event.target.valueAsNumber || 0);
      });
      selected.addEventListener('click',(event) => {
        const sku = event.target.closest('[data-remove]')?.dataset.remove;
        if (!sku) return;
        products.delete(sku);
        renderProducts();
        search.focus();
      });
      form.elements.origin.addEventListener('change',renderProducts);
      form.addEventListener('input',() => { $('operation-error').hidden = true; });
      form.addEventListener('submit',(event) => {
        event.preventDefault();
        if ($('detail').hasAttribute('data-closing')) return;
        const fields = form.elements;
        const values = Object.fromEntries([...new FormData(form)].map(([key,value]) => [key,value.trim()]));
        if (values.origin === values.destination) { failed('El origen y el destino deben ser distintos.',fields.destination); return; }
        if (!values.subject) { failed('Escribe el asunto del traslado.',fields.subject); return; }
        if (!products.size) { failed('Agrega al menos un producto.',search); return; }
        const lines = [...products.entries()].map(([sku,requested]) => ({sku,requested}));
        if (lines.some(({requested}) => !Number.isSafeInteger(requested) || requested < 1)) { failed('Cada producto necesita una cantidad entera mayor que cero.'); return; }
        const record = {...values,lines,id:nextId(),status:'requested',requestedAt:Date.now()};
        const next = {...state,transfers:[record,...records()]};
        if (draft) next.transferDraft = {origin:values.origin,rows:{}};
        save(next,record.id,'Solicitud registrada.');
        if (draft && state === next) history.replaceState(null,'',location.pathname);
      });
      renderProducts();
    }

    function openMovement(record,dispatching) {
      const quantityField = dispatching ? 'despachar' : 'recibir';
      const limits = record.lines.map((line) => dispatching ? Math.min(line.requested,stock(line.sku,record.origin)) : line.dispatched);
      const lines = record.lines.map((line,index) => ({...line,limit:limits[index]})).filter((line) => dispatching || line.limit > 0);
      const rows = lines.map((line) => {
        const name = catalogItem(line.sku).name;
        return `<li><span><strong>${escape(name)}</strong><small>${dispatching ? `Solicitado ${line.requested} · Disponible ${stock(line.sku,record.origin)}` : `Enviado ${line.dispatched} · ${line.sku}`}</small></span>
          ${formField(dispatching ? 'Sale' : 'Recibido',`<input class="field" name="${line.sku}" type="number" min="0" max="${line.limit}" step="1" value="${line.limit}" aria-label="Cantidad a ${quantityField} de ${escape(name)}">`)}</li>`;
      }).join('');
      const description = dispatching ? 'Verifica las unidades que salen del origen. Las pendientes podrán ir en otra tanda.' : 'Verifica cuántas unidades llegaron físicamente. Las diferencias quedarán registradas.';
      openDialog(dispatching ? 'Registrar salida' : 'Confirmar recepción física',record.id,'ArrowLeftRight',
        `<form id="movement-form" class="transfer-dialog-form" novalidate>${routeCard(record)}<p class="note">${description}</p><ul class="transfer-form-list transfer-move-list">${rows}</ul>${alert}</form>`,
        button('Cancelar','X','','data-close') + `<button type="submit" form="movement-form" class="btn primary">${icon('Check')}${dispatching ? 'Confirmar salida' : 'Registrar recepción'}</button>`);
      const form = $('movement-form');
      form.addEventListener('input',() => { $('operation-error').hidden = true; });
      form.addEventListener('submit',(event) => {
        event.preventDefault();
        if ($('detail').hasAttribute('data-closing')) return;
        const values = new Map(lines.map((line) => [line.sku,form.elements[line.sku].valueAsNumber]));
        const invalid = lines.find((line) => !Number.isSafeInteger(values.get(line.sku)) || values.get(line.sku) < 0 || values.get(line.sku) > line.limit);
        if (invalid) { failed(`Ingresa una cantidad entre 0 y ${invalid.limit}.`,form.elements[invalid.sku]); return; }
        if (dispatching && ![...values.values()].some(Boolean)) { failed('Registra la salida de al menos una unidad.'); return; }
        const field = dispatching ? 'dispatched' : 'received';
        const nextLines = record.lines.map((line) => ({...line,[field]:values.get(line.sku) ?? 0}));
        const updated = {...record,lines:nextLines,status:dispatching ? 'transit' : 'received',
          [dispatching ? 'dispatchedAt' : 'receivedAt']:Date.now()};
        const changed = inheritedStock(dispatching ? record.origin : record.destination,nextLines,field,dispatching ? -1 : 1);
        save({...state,...changed,transfers:records().map((item) => item.id === record.id ? updated : item)},record.id,
          dispatching ? 'Salida registrada.' : 'Recepción física registrada.');
      });
    }

    function openStatusAction(record,followup) {
      const title = followup ? 'Abrir tanda de faltantes' : 'Cancelar solicitud';
      const description = followup ? 'Se creará otra solicitud con las cantidades que quedaron pendientes de salida.' : 'La solicitud se cerrará. Se conserva en la bandeja de traslados cerrados.';
      openDialog(title,record.id,followup ? 'ClipboardList' : 'X',`<p>${description}</p>${alert}`,
        button('Volver','ChevronLeft','','data-close') + button(followup ? 'Crear tanda' : 'Confirmar cancelación',followup ? 'Plus' : 'X',followup ? 'primary' : 'danger','id="confirm-transfer"'));
      $('confirm-transfer').addEventListener('click',() => {
        if ($('detail').hasAttribute('data-closing')) return;
        if (followup) {
          const lines = record.lines.filter((line) => line.requested > line.dispatched).map((line) => ({sku:line.sku,requested:line.requested - line.dispatched}));
          const next = {id:nextId(),origin:record.origin,destination:record.destination,reason:record.reason,status:'requested',
            subject:'Faltantes · ' + record.subject,requestedAt:Date.now(),parent:record.id,lines};
          save({...state,transfers:[next,...records().map((item) => item.id === record.id ? {...item,followup:next.id} : item)]},next.id,'Se creó la tanda de faltantes.');
          return;
        }
        save({...state,transfers:records().map((item) => item.id === record.id ? {...item,status:'cancelled',cancelledAt:Date.now()} : item)},record.id,'Solicitud cancelada.');
      });
    }
    $('new-transfer').insertAdjacentHTML('afterbegin',icon('Plus'));
    $('new-transfer').addEventListener('click',() => openRequest());
    if (new URLSearchParams(location.search).get('desde') === 'carrito') openRequest(true);
    preview.addEventListener('click',(event) => {
      const key = event.target.closest('[data-action]')?.dataset.action;
      const selected = view.current();
      if (!selected || !key) return;
      if (key === 'dispatch' || key === 'receive') { openMovement(selected,key === 'dispatch'); return; }
      if (key === 'view-followup') { query.value = ''; view.setCurrent(selected.followup); return; }
      openStatusAction(selected,key === 'followup');
    });
  }

  if (document.body.dataset.sellerModule === 'suspendidas') suspendedView();
  else transfersView();
})();
