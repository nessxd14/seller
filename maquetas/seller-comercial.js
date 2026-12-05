(() => {
  const {$,icon,glyph,escape,normalize,money,plural,channels,button,dataPair,tag,empty,hasMotion,animateContent,notify,openDialog,closeDialog} = SellerView;
  const {catalog,readState,writeState} = SellerCatalogDemo;
  const profiles = SellerCustomersDemo;
  const list = $('list');
  const query = $('query');
  const filter = $('record-filter');
  const freshId = () => crypto.randomUUID();
  const selectOptions = (options,selected = '') => Object.entries(options).map(([key,label]) =>
    `<option value="${escape(key)}"${key === selected ? ' selected' : ''}>${escape(label)}</option>`).join('');
  const documentOptions = Object.fromEntries(Object.entries(profiles.documentTypes).map(([key,label]) => [key,key + ' · ' + label]));
  const documentOf = (client) => escape(profiles.documentLabel(client));
  const dates = new Intl.DateTimeFormat('es-BO',{dateStyle:'medium',timeZone:'America/La_Paz'});
  const dateLabel = (date) => date ? dates.format(new Date(date + 'T12:00:00Z')) : 'Sin fecha';
  const clientById = (state,id) => profiles.directory(state).find((client) => client.id === id);

  function formError(box,message,field) {
    box.textContent = message;
    box.hidden = false;
    (field || box).focus();
  }
  function showCustomerForm(state,existing,onSaved) {
    const value = existing || {name:'',type:'retail',documentType:'',documentNumber:'',conditions:'Contado'};
    const organization = value.type === 'institutional';
    const documentNumber = organization && value.documentType !== 'NIT' ? '' : value.documentNumber || '';
    const form = `<form id="customer-form" class="commercial-form" novalidate>
      <section class="identity-block" aria-labelledby="identification-title">
        <h3 id="identification-title" class="block-title">${icon('FileText')}Identificación fiscal</h3>
        <label class="commercial-control">Tipo de cliente<select name="type" class="field">${selectOptions(profiles.types,value.type)}</select></label>
        <label class="commercial-control">Nombre o razón social<input name="name" class="field" autocomplete="off" maxlength="120" required autofocus value="${escape(value.name)}"></label>
        <div class="commercial-pair">
          <label class="commercial-control">Tipo de documento<select class="field" name="documentType" ${organization ? 'disabled' : ''}>${selectOptions({'':'Elige el tipo',...documentOptions},organization ? 'NIT' : value.documentType)}</select></label>
          <label class="commercial-control"><span id="customer-document-label">${organization ? 'NIT obligatorio' : 'Número de documento'}</span><input name="documentNumber" class="field" maxlength="48" inputmode="${organization ? 'numeric' : 'text'}" ${organization ? 'required' : ''} value="${escape(documentNumber)}"></label>
        </div>
      </section>
      <section class="identity-block" aria-labelledby="contact-title">
        <h3 id="contact-title" class="block-title">${icon('Users')}Contacto y condiciones</h3>
        <div class="commercial-pair">
          <label class="commercial-control">Teléfono<input class="field" name="phone" type="tel" maxlength="40" value="${escape(value.phone || '')}"></label>
          <label class="commercial-control">Correo electrónico<input class="field" name="email" type="email" maxlength="120" value="${escape(value.email || '')}"></label>
          <label class="commercial-control">Ciudad<input class="field" name="city" maxlength="90" value="${escape(value.city || '')}"></label>
          <label class="commercial-control">Condición habitual<select name="conditions" class="field">${selectOptions({Contado:'Contado',Crédito:'Crédito'},value.conditions)}</select></label>
        </div>
      </section><p id="customer-error" class="form-alert" role="alert" tabindex="-1" hidden></p></form>`;
    openDialog(existing ? 'Editar cliente' : 'Nuevo cliente','Datos para ventas, cotizaciones y pedidos','Users',form,
      button('Cancelar','X','','data-close') + '<button type="submit" form="customer-form" class="btn primary">' + icon('Check') + 'Guardar cliente</button>');
    const editor = $('customer-form');
    const fields = editor.elements;
    const error = $('customer-error');
    editor.addEventListener('input',() => { error.hidden = true; });
    fields.type.addEventListener('change',() => {
      const institution = fields.type.value === 'institutional';
      if (institution && fields.documentType.value && fields.documentType.value !== 'NIT') fields.documentNumber.value = '';
      if (institution) fields.documentType.value = 'NIT';
      fields.documentType.disabled = institution;
      fields.documentNumber.inputMode = institution ? 'numeric' : 'text';
      fields.documentNumber.required = institution;
      $('customer-document-label').textContent = institution ? 'NIT obligatorio' : 'Número de documento';
    });
    editor.addEventListener('submit',(event) => {
      event.preventDefault();
      if ($('detail').hasAttribute('data-closing')) return;
      const values = Object.fromEntries([...new FormData(editor)].map(([name,value]) => [name,value.trim()]));
      const client = {...existing,...values,id:existing?.id || freshId(),documentType:values.type === 'institutional' ? 'NIT' : values.documentType};
      if (!client.name) { formError(error,'Ingresa el nombre o la razón social.',fields.name); return; }
      const invalid = profiles.validateDocument(client);
      if (invalid) { formError(error,invalid[1],fields[invalid[0]]); return; }
      if (profiles.documentExists(state,client)) { formError(error,'Ya existe un cliente con ese documento.',fields.documentNumber); return; }
      if (!fields.email.validity.valid) { formError(error,'Revisa el correo electrónico.',fields.email); return; }
      const next = {...state};
      profiles.saveCustomer(next,client);
      if (!writeState(next)) { formError(error,'No se pudo guardar el cliente. Intenta de nuevo.'); return; }
      closeDialog(() => { onSaved(next,client); notify('Cliente guardado.'); });
    });
  }

  function customersView() {
    let state = readState();
    let selected = 'santa-ana';
    const profile = $('record-profile');
    function label(account) {
      if (account.pending) return ['Pendiente','amber'];
      if (account.credit) return ['Saldo a favor','green'];
      return account.hasActivity ? ['Al día','green'] : ['Sin movimientos','neutral'];
    }
    const profileIcon = ({type}) => type === 'retail' ? 'Users' : 'Landmark';
    function renderProfile(client,animate = false) {
      if (!client) { profile.innerHTML = empty('Users','Ficha del cliente','Selecciona un cliente del directorio.'); return; }
      const account = profiles.account(state,client);
      const [status,tone] = label(account);
      profile.innerHTML = `<div class="surface-head"><span class="inline">${glyph(profileIcon(client))}<strong>Ficha del cliente</strong></span>${tag(status,tone)}</div>
        <div class="preview-body"><div class="profile-name"><h2>${escape(client.name)}</h2><small>${escape(profiles.types[client.type])} · ${escape(client.conditions)}</small></div>
        <dl class="preview-meta">${dataPair(client.type === 'institutional' ? 'NIT' : 'Documento',client.type === 'institutional' ? escape(client.documentNumber || 'Pendiente') : documentOf(client))}
        ${dataPair('Canal habitual',channels[profiles.channels[client.type]])}${dataPair('Teléfono',escape(client.phone || '—'))}${dataPair('Correo',escape(client.email || '—'))}${dataPair('Ciudad',escape(client.city || '—'))}</dl>
        <section aria-labelledby="account-status"><h3 id="account-status">Estado de cuenta</h3><div class="profile-state"><div class="price-card"><small>Saldo pendiente</small><strong class="num">${money(account.pending)}</strong><small>${plural(account.count,'pedido abierto','pedidos abiertos')}</small></div>
        <div class="price-card"><small>Saldo a favor</small><strong class="num">${money(account.credit)}</strong></div></div></section>
        <div class="preview-actions">${button('Editar ficha','FilePenLine','primary','id="edit-customer"')}</div></div>`;
      if (animate) animateContent(profile.querySelector('.preview-body'));
    }
    function render() {
      const people = profiles.directory(state).filter((client) => (!filter.value || client.type === filter.value) && profiles.matches(client,query.value));
      if (!people.some(({id}) => id === selected)) selected = people[0]?.id || '';
      $('results').textContent = plural(people.length,'cliente','clientes');
      list.innerHTML = people.length ? people.map((client) => {
        const [status,tone] = label(profiles.account(state,client));
        return `<li><button class="record-row" data-client="${escape(client.id)}" type="button" aria-pressed="${client.id === selected}">
          <span class="inline">${glyph(profileIcon(client))}<span><strong>${escape(client.name)}</strong><small>${escape(profiles.types[client.type])} · ${documentOf(client)}</small></span></span>
          <span class="record-end">${tag(status,tone)}</span></button></li>`;
      }).join('') : `<li>${empty('Search','Sin coincidencias','Prueba otro nombre, tipo o número de documento.')}</li>`;
      renderProfile(people.find(({id}) => id === selected));
    }
    function edit(client) {
      showCustomerForm(state,client,(next,record) => { state = next; selected = record.id; filter.value = ''; query.value = ''; render(); });
    }
    $('directory-title').innerHTML = glyph('Users') + 'Directorio';
    $('new-record').insertAdjacentHTML('afterbegin',icon('Plus'));
    $('new-record').addEventListener('click',() => edit(null));
    filter.innerHTML = selectOptions({'':'Todos los tipos',...profiles.types});
    filter.addEventListener('change',render);
    query.addEventListener('input',render);
    list.addEventListener('click',(event) => {
      const row = event.target.closest('[data-client]');
      if (!row) return;
      selected = row.dataset.client;
      list.querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed',String(button === row)));
      renderProfile(clientById(state,selected),true);
      if (matchMedia('(max-width:880px)').matches) {
        profile.focus({preventScroll:true});
        profile.scrollIntoView({block:'start',behavior:hasMotion() ? 'smooth' : 'auto'});
      }
    });
    profile.addEventListener('click',(event) => { if (event.target.closest('#edit-customer')) edit(clientById(state,selected)); });
    window.addEventListener('pageshow',(event) => { if (event.persisted) { state = readState(); render(); } });
    render();
  }

  function quotationsView() {
    const fiscal = SellerTotals;
    const {localDay,amounts:quoteAmounts,records:quoteRecords} = SellerQuotesDemo;
    const editor = $('quote-editor');
    const workspace = $('record-workspace');
    const statuses = {draft:['Borrador','neutral'],issued:['Emitida','green'],converted:['Convertida','']};
    let state = readState();
    let editing;
    let dirty = false;
    let changingClient = false;
    const quotes = () => quoteRecords(state);
    const quoteTotal = (record) => quoteAmounts(record).amountDue;
    const catalogItem = (sku) => sku === fiscal.book.sku ? fiscal.book : catalog.find((item) => item.sku === sku);
    const readOnly = () => editing.status !== 'draft';
    const institution = () => editing.customer?.type === 'institutional';
    const orderLink = (id) => 'pedidos-rediseno.html?pedido=' + encodeURIComponent(id);

    function renderList() {
      const search = normalize(query.value);
      const records = quotes().filter((record) => (!filter.value || filter.value === record.status) &&
        normalize([record.id,record.customer?.name,record.subject,record.unit,record.responsible].join(' ')).includes(search));
      $('results').textContent = plural(records.length,'cotización','cotizaciones');
      list.innerHTML = records.length ? records.map((record) => {
        const [label,tone] = statuses[record.status];
        return `<li><button class="record-row" type="button" data-record="${escape(record.id)}"><span class="inline">${glyph('FileText')}<span>
          <strong>${escape(record.subject || 'Cotización sin asunto')}</strong><small>${escape(record.id)} · ${escape(record.customer?.name || 'Cliente por definir')}${record.unit ? ' · ' + escape(record.unit) : ''}</small></span></span>
          <span class="record-end"><strong class="num">${money(quoteTotal(record))}</strong>${tag(label,tone)}</span></button></li>`;
      }).join('') : `<li>${empty('Search','Sin cotizaciones','Prueba otra búsqueda o cambia el estado.')}</li>`;
    }
    function showList(recordId = '') {
      if (location.search) history.replaceState(null,'',location.pathname);
      $('quote-fiscal-config').querySelector('select').disabled = false;
      editor.hidden = true;
      editor.innerHTML = '';
      workspace.hidden = false;
      renderList();
      const target = [...list.querySelectorAll('[data-record]')].find((row) => row.dataset.record === recordId);
      (target || $('new-record')).focus();
    }
    function requestExit() {
      if (!dirty) { showList(editing.id); return; }
      openDialog('Volver a Cotizaciones','Cambios sin guardar','FileText','<p>Guarda un borrador para continuar más tarde.</p>',
        button('Seguir editando','X','','data-close') + button('Salir sin guardar','','danger','id="quote-leave"'));
      $('quote-leave').addEventListener('click',() => closeDialog(() => showList(editing.id)));
    }
    const labelWith = (label,field) => `<label class="commercial-control">${label}${field}</label>`;
    function renderClient() {
      const client = editing.customer;
      $('quote-client').hidden = !client;
      $('quote-client-search').hidden = Boolean(client) || readOnly();
      $('quote-keep-client').hidden = true;
      $('quote-client').innerHTML = client ? `<div><strong>${escape(client.name)}</strong><small>${documentOf(client)} · ${escape(profiles.types[client.type])}</small></div>
        ${readOnly() ? '' : button('Cambiar','','','id="quote-change-client" aria-label="Cambiar cliente"')}` : '';
      $('quote-requests').hidden = !client;
      $('quote-requests').querySelectorAll('input').forEach((input) => { input.required = institution(); });
      $('quote-unit-label').textContent = institution() ? 'Unidad solicitante' : 'Unidad solicitante (opcional)';
      $('quote-responsible-label').textContent = institution() ? 'Responsable de la solicitud' : 'Responsable de la solicitud (opcional)';
    }
    function chooseClient(client) {
      changingClient = false;
      const changed = editing.customer?.id !== client.id;
      editing.customer = {id:client.id,name:client.name,type:client.type,documentType:client.documentType,documentNumber:client.documentNumber};
      if (changed) {
        editing.unit = '';
        editing.responsible = '';
        $('quote-unit').value = '';
        $('quote-responsible').value = '';
      }
      if (!editing.lines.length) {
        editing.channel = profiles.channels[client.type];
        $('quote-channel').value = editing.channel;
      }
      editing.condition = client.conditions || 'Contado';
      $('quote-condition').value = editing.condition;
      dirty = true;
      renderClient();
      updateQuoteSummary();
      if (institution()) {
        animateContent($('quote-requests'));
        $('quote-unit').focus();
      } else $('quote-product-query').focus();
    }
    function renderLines() {
      $('quote-lines').innerHTML = editing.lines.length ? editing.lines.map((line,index) => {
        const item = catalogItem(line.sku);
        const name = escape(item?.name || line.sku);
        const fields = readOnly() ? `<span>${line.quantity} und.</span><span class="num">${money(line.price)}${editing.fiscalMode === 'V3' ? '<br><small>Neto c/u</small>' : ''}</span>` :
          labelWith('Cant.',`<input class="field" type="number" min="1" step="1" inputmode="numeric" data-quantity aria-label="Cantidad de ${name}" value="${line.quantity || ''}">`) +
          labelWith(editing.fiscalMode === 'V3' ? 'Neto c/u (Bs)' : 'Precio (Bs)',`<input class="field" type="number" min="0.01" step=".01" inputmode="decimal" data-price aria-label="Precio de ${name}" value="${line.price ? (line.price / 100).toFixed(2) : ''}">`);
        return `<li class="quote-line" data-line="${index}"><div class="quote-line-name"><strong>${name}</strong><small>${escape(line.sku)}${editing.fiscalMode === 'V3' && line.sector === 8 ? ' · Tasa Cero' : ''}</small></div>${fields}
          <div class="line-total"><small>Subtotal</small><strong class="num" data-amount>${money(line.quantity * line.price)}</strong></div>
          ${readOnly() ? '' : button('','Trash2','icon-only danger',`data-remove aria-label="Quitar ${name}"`)}</li>`;
      }).join('') : `<li>${empty('Package','Agrega el primer producto','Busca por nombre, SKU o código de barras.')}</li>`;
      updateQuoteSummary();
    }
    function updateQuoteSummary() {
      const totals = quoteAmounts(editing);
      $('quote-amount').textContent = money(totals.amountDue);
      fiscal.renderBreakdown($('quote-fiscal'),totals,{showDue:false});
      $('quote-summary-meta').innerHTML = dataPair('Cliente',escape(editing.customer?.name || 'Por seleccionar')) +
        dataPair('Unidad solicitante',escape(editing.unit || '—')) + dataPair('Responsable',escape(editing.responsible || '—')) +
        dataPair('Válida hasta',dateLabel(editing.validUntil)) + dataPair('Productos',plural(editing.lines.length,'línea','líneas'));
    }
    function clearQuoteError() { $('quote-error').hidden = true; }
    function saveQuote(status) {
      const error = $('quote-error');
      clearQuoteError();
      if (status !== 'draft') {
        if (changingClient) { formError(error,'Selecciona el nuevo cliente o vuelve al cliente actual.',$('quote-customer-query')); return; }
        if (!editing.customer) { formError(error,'Busca y selecciona el cliente.', $('quote-customer-query')); return; }
        if (institution() && (editing.customer.documentType !== 'NIT' || !profiles.validNit(editing.customer.documentNumber))) {
          formError(error,'Completa el NIT de la institución en su ficha antes de continuar.'); return;
        }
        if (institution() && !editing.unit.trim()) { formError(error,'Ingresa la unidad solicitante.',$('quote-unit')); return; }
        if (institution() && !editing.responsible.trim()) { formError(error,'Ingresa el responsable de la solicitud.',$('quote-responsible')); return; }
        if (!editing.lines.length) { formError(error,'Agrega al menos un producto.',$('quote-product-query')); return; }
        if (editing.lines.some(({quantity,price}) => !Number.isSafeInteger(quantity) || quantity < 1 || !Number.isSafeInteger(price) || price < 1)) {
          formError(error,'Revisa que cada producto tenga una cantidad entera y un precio mayor a cero.'); return;
        }
        if (!editing.validUntil || editing.validUntil < localDay()) { formError(error,'Elige una fecha de vigencia actual o futura.',$('quote-validity')); return; }
      }
      const year = localDay().slice(0,4);
      const nextNumber = (items,prefix) => Math.max(0,...items.map((item) => item.id.startsWith(prefix) ? Number(item.id.split('-').at(-1)) || 0 : 0)) + 1;
      const prefix = 'COT-' + year + '-';
      const id = editing.id || prefix + String(nextNumber(quotes(),prefix)).padStart(5,'0');
      const updated = {...editing,id,status,unit:editing.unit.trim(),responsible:editing.responsible.trim(),subject:editing.subject.trim()};
      if (!editing.id) updated.createdAt = localDay();
      if (status !== 'draft') updated.fiscalTotals = quoteAmounts(updated);
      const next = {...state};
      if (status === 'converted') {
        const current = quotes().find((quote) => quote.id === id);
        if (current?.status !== 'issued') { formError(error,'Vuelve a abrir la cotización antes de convertirla.'); return; }
        const orderPrefix = 'PED-' + year + '-';
        const orderId = orderPrefix + String(Math.max(1001,nextNumber(state.quoteOrders ?? [],orderPrefix))).padStart(5,'0');
        const {name,type,documentType,documentNumber} = updated.customer;
        const order = {id:orderId,date:localDay(),quote:id,customer:name,customerId:updated.customer.id,type,documentType,documentNumber,
          subject:updated.subject,unit:updated.unit,responsible:updated.responsible,channel:updated.channel,condition:updated.condition,
          total:quoteTotal(updated),fiscalTotals:updated.fiscalTotals,lines:updated.lines.map((line) => ({...line,name:catalogItem(line.sku)?.name || line.sku}))};
        updated.orderId = orderId;
        next.quoteOrders = [order,...(state.quoteOrders ?? [])];
      }
      next.quotes = [updated,...quotes().filter((record) => record.id !== id)];
      if (!writeState(next)) { formError(error,'No se pudo guardar la cotización. Intenta de nuevo.'); return; }
      state = next;
      dirty = false;
      if (status === 'converted') { location.href = orderLink(updated.orderId); return; }
      if (status === 'issued') { openQuote(updated); notify('Cotización emitida en la maqueta.'); return; }
      showList(id);
      notify('Borrador guardado.');
    }
    function openQuote(record) {
      editing = structuredClone(record || {id:'',status:'draft',customer:null,subject:'',unit:'',responsible:'',channel:'mayoreo',condition:'Contado',validUntil:localDay(7),lines:[],fiscalMode:fiscal.mode()});
      const v3 = editing.fiscalMode === 'V3';
      $('quote-fiscal-config').querySelector('select').disabled = true;
      dirty = false;
      changingClient = false;
      const locked = readOnly();
      const disabled = locked ? 'disabled' : '';
      const [status,tone] = statuses[editing.status];
      const actions = editing.status === 'draft' ? button('Guardar borrador','FilePenLine','','id="quote-draft"') + button('Emitir cotización','Check','primary','id="quote-issue"') :
        editing.status === 'issued' ? button('Convertir a pedido','ArrowUpRight','primary','id="quote-convert"') : `<a class="btn primary" href="${orderLink(editing.orderId)}">${icon('ArrowUpRight')}Ver pedido</a>`;
      workspace.hidden = true;
      editor.hidden = false;
      editor.innerHTML = `<header class="quote-head"><div>${button('Cotizaciones','ChevronLeft','quote-back','id="quote-back"')}
        <h1 id="quote-title" tabindex="-1">${escape(editing.id || 'Nueva cotización')}</h1></div>${tag(status + ' · ' + (v3 ? 'V3 demo' : 'V2'),tone)}</header>
        <div class="quote-board"><div class="quote-main">
          <section class="surface" aria-labelledby="quote-customer-title"><header class="surface-head"><h2 id="quote-customer-title" class="inline">${glyph('Users')}Cliente y solicitud</h2></header>
            <div class="quote-card-body"><div id="quote-client" class="quote-client" hidden></div>
              <div id="quote-client-search" class="commercial-form"><div class="inline"><label class="search">${icon('Search')}<input id="quote-customer-query" type="search" class="field" aria-label="Buscar cliente" placeholder="Nombre o número de documento" autocomplete="off"></label>
                ${button('Nuevo cliente','Plus','','id="quote-new-client"')}</div>
                ${button('Volver al cliente actual','ChevronLeft','','id="quote-keep-client" hidden')}
                <p id="quote-customer-empty" class="note" role="status" hidden>Sin clientes con esa búsqueda.</p><ul id="quote-customer-results" class="quote-lookup-list" aria-label="Clientes encontrados" hidden></ul></div>
              <div class="request-block" id="quote-requests" hidden><h3 class="block-title">${icon('ClipboardList')}Datos de la solicitud</h3>
                <div class="commercial-pair"><label class="commercial-control"><span id="quote-unit-label">Unidad solicitante</span><input ${disabled} id="quote-unit" class="field" data-record-field="unit" maxlength="120" placeholder="Ej. Dirección Administrativa" value="${escape(editing.unit)}"></label>
                <label class="commercial-control"><span id="quote-responsible-label">Responsable de la solicitud</span><input ${disabled} id="quote-responsible" class="field" data-record-field="responsible" maxlength="120" placeholder="Nombre de la persona responsable" value="${escape(editing.responsible)}"></label></div></div>
              <div class="quote-dates">
                ${labelWith('Asunto',`<input ${disabled} class="field" data-record-field="subject" maxlength="160" value="${escape(editing.subject)}" placeholder="Asunto de la cotización">`)}
                ${labelWith('Canal de precios',`<select ${disabled} id="quote-channel" class="field" data-record-field="channel">${selectOptions(channels,editing.channel)}</select>`)}
                ${labelWith('Condición',`<select ${disabled} id="quote-condition" class="field" data-record-field="condition">${selectOptions({Contado:'Contado',Crédito:'Crédito'},editing.condition)}</select>`)}
                ${labelWith('Válida hasta',`<input ${disabled} id="quote-validity" class="field" type="date" data-record-field="validUntil" value="${escape(editing.validUntil)}">`)}
              </div>
            </div></section>
          <section class="surface" aria-labelledby="quote-items-title"><header class="surface-head"><h2 id="quote-items-title" class="inline">${glyph('Package')}Productos</h2></header><div class="quote-card-body">
            <label class="search" ${locked ? 'hidden' : ''}>${icon('Search')}<input id="quote-product-query" type="search" class="field" aria-label="Buscar productos para cotizar" placeholder="Producto, SKU o código" autocomplete="off"></label>
            <p id="quote-product-empty" class="note" role="status" hidden>Sin productos con esa búsqueda.</p><ul id="quote-product-results" class="quote-lookup-list" aria-label="Productos encontrados" hidden></ul>
            <ul id="quote-lines" class="quote-lines" aria-label="Productos de la cotización"></ul>
            ${v3 && !locked ? `<div class="commercial-pair">${labelWith('Descuento de prueba (Bs)',`<input class="field" type="number" min="0" step=".01" inputmode="decimal" id="quote-discount" value="${editing.discount ? editing.discount / 100 : ''}">`)}${fiscal.giftField('quote-gift',editing.giftCard)}</div>` : ''}
          </div></section>
        </div><aside class="surface quote-side" aria-label="Resumen de la cotización">
          <header class="surface-head"><h2 class="inline">${glyph('ReceiptText')}Resumen</h2></header><div class="preview-body"><dl id="quote-summary-meta" class="preview-meta"></dl>
          <div id="quote-fiscal" ${v3 ? '' : 'hidden'}></div><div class="preview-total"><span>${v3 ? 'Monto a pagar' : 'Total de la cotización'}</span><strong id="quote-amount" class="num"></strong></div><p id="quote-error" class="form-alert" role="alert" tabindex="-1" hidden></p>
          <div class="quote-actions">${actions}</div></div></aside></div>`;
      renderClient();
      renderLines();
      animateContent(editor);
      (record ? $('quote-title') : $('quote-customer-query')).focus({preventScroll:true});
      window.scrollTo({top:0,behavior:'instant'});
    }
    function lookup(kind) {
      const raw = $('quote-' + kind + '-query').value.trim();
      const result = $('quote-' + kind + '-results');
      const search = normalize(raw);
      const people = kind === 'customer';
      const matches = raw ? (people ? profiles.directory(state).filter((client) => profiles.matches(client,raw)) :
        (editing.fiscalMode === 'V3' ? [...catalog,fiscal.book] : catalog).filter((item) => normalize([item.name,item.sku,item.code].join(' ')).includes(search))) : [];
      const opening = result.hidden && matches.length > 0;
      result.hidden = !matches.length;
      $('quote-' + kind + '-empty').hidden = !raw || Boolean(matches.length);
      result.innerHTML = matches.map((item) => `<li><button class="btn" type="button" data-${kind}="${escape(people ? item.id : item.sku)}">
        <span>${escape(item.name)}</span><small>${people ? documentOf(item) : `${escape(item.sku)} · ${money(item.prices[editing.channel])}`}</small></button></li>`).join('');
      if (opening) animateContent(result);
    }
    function addProduct(sku) {
      const item = catalogItem(sku);
      if (!item) return;
      const index = editing.lines.findIndex((line) => line.sku === sku);
      if (index >= 0) editing.lines[index].quantity += 1;
      else editing.lines.push({sku,quantity:1,price:item.prices[editing.channel],sector:item.sector});
      $('quote-product-query').value = '';
      lookup('product');
      renderLines();
      const lines = $('quote-lines');
      animateContent(index >= 0 ? lines.children[index] : lines.lastElementChild);
      $('quote-product-query').focus();
      dirty = true;
    }
    $('directory-title').innerHTML = glyph('FileText') + 'Bandeja';
    fiscal.mountMode($('quote-fiscal-config'));
    $('new-record').insertAdjacentHTML('afterbegin',icon('Plus'));
    $('new-record').addEventListener('click',() => openQuote());
    filter.innerHTML = selectOptions({'':'Todos los estados',...Object.fromEntries(Object.entries(statuses).map(([key,[label]]) => [key,label]))});
    filter.addEventListener('change',renderList);
    query.addEventListener('input',renderList);
    list.addEventListener('click',(event) => {
      const row = event.target.closest('[data-record]');
      if (row) openQuote(quotes().find(({id}) => id === row.dataset.record));
    });
    editor.addEventListener('click',(event) => {
      const target = event.target.closest('button');
      if (!target) return;
      if (target.id === 'quote-back') requestExit();
      if (target.id === 'quote-draft') saveQuote('draft');
      if (target.id === 'quote-issue') saveQuote('issued');
      if (target.id === 'quote-convert') saveQuote('converted');
      if (target.id === 'quote-new-client') showCustomerForm(state,null,(next,client) => { state = next; chooseClient(client); });
      if (target.id === 'quote-change-client') {
        changingClient = true;
        $('quote-client').hidden = true;
        $('quote-client-search').hidden = false;
        $('quote-keep-client').hidden = false;
        $('quote-customer-query').value = '';
        lookup('customer');
        $('quote-customer-query').focus();
      }
      if (target.id === 'quote-keep-client') {
        changingClient = false;
        renderClient();
        clearQuoteError();
        $('quote-change-client').focus();
      }
      if (target.dataset.customer) { chooseClient(clientById(state,target.dataset.customer)); clearQuoteError(); }
      if (target.dataset.product) { addProduct(target.dataset.product); clearQuoteError(); }
      if (target.hasAttribute('data-remove')) {
        editing.lines.splice(Number(target.closest('[data-line]').dataset.line),1);
        dirty = true;
        renderLines();
        $('quote-product-query').focus();
      }
    });
    editor.addEventListener('input',(event) => {
      if (readOnly()) return;
      clearQuoteError();
      const target = event.target;
      if (target.id === 'quote-gift') editing.giftCard = fiscal.toCents(target.value);
      if (target.id === 'quote-discount') editing.discount = fiscal.toCents(target.value);
      if (target.id === 'quote-customer-query' || target.id === 'quote-product-query') {
        lookup(target.id === 'quote-customer-query' ? 'customer' : 'product');
        return;
      }
      const key = target.dataset.recordField;
      if (key) {
        editing[key] = target.value;
        if (key === 'channel') {
          for (const line of editing.lines) if (!line.customPrice) line.price = catalogItem(line.sku)?.prices[editing.channel] ?? line.price;
          renderLines();
          lookup('product');
        }
      }
      const row = target.closest('[data-line]');
      if (row) {
        const line = editing.lines[Number(row.dataset.line)];
        if (target.hasAttribute('data-quantity')) line.quantity = Math.max(0,Number(target.value) || 0);
        if (target.hasAttribute('data-price')) { line.price = Math.max(0,Math.round(Number(target.value) * 100) || 0); line.customPrice = true; }
        row.querySelector('[data-amount]').textContent = money(line.quantity * line.price);
      }
      dirty = true;
      updateQuoteSummary();
    });
    editor.addEventListener('keydown',(event) => {
      if (event.key !== 'Enter' || event.isComposing || event.target.type !== 'search') return;
      event.preventDefault();
      const type = event.target.id === 'quote-customer-query' ? 'customer' : 'product';
      const buttons = $('quote-' + type + '-results').querySelectorAll('button');
      if (buttons.length === 1) buttons[0].click();
      else buttons[0]?.focus();
    });
    window.addEventListener('pageshow',(event) => { if (event.persisted && editor.hidden) { state = readState(); renderList(); } });
    renderList();
    const requested = new URLSearchParams(location.search).get('cotizacion');
    const quote = quotes().find(({id}) => id === requested);
    if (quote) openQuote(quote);
  }

  if (document.body.dataset.sellerModule === 'clientes') customersView();
  else quotationsView();
})();
