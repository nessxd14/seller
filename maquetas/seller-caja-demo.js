(() => {
  const fiscal = SellerTotals;
  const turn = SellerCashTurnDemo;
  const requests = SellerCashRequestsDemo;
  const payments = SellerPaymentsDemo;
  const admin = requests.isAdmin;
  const { $,icon,glyph,escape,money,tag,button,dataPair,empty,segmented,openDialog,closeDialog,notify,animateContent } = SellerView;
  const dialog = $('detail');
  const chargesList = $('cash-charges');
  const requestList = $('cash-requests-list');
  const methodFilter = $('cash-method-filter');
  const requestStatus = $('cash-request-status');
  const typeNames = {method:'Cambio de método',void:'Anulación'};
  const statusNames = {pending:['Pendiente de revisión','amber'],approved:['Aprobada','green'],rejected:['Rechazada','neutral']};
  const kinds = [['all','Todos'],['VTA','Mostrador'],['VTD','Ventas directas'],['Pedido','Pagos de pedidos'],['Anticipo','Anticipos']];
  const kindLabels = Object.fromEntries(kinds);
  const methods = ['Efectivo','QR','Transferencia','Depósito','SIGEP','Cheque','Pago mixto'];
  const date = new Intl.DateTimeFormat('es-BO',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'America/La_Paz'});
  const hour = new Intl.DateTimeFormat('es-BO',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'America/La_Paz'});
  let activeView = 'charges';
  let operationType = 'all';
  let requestType = 'all';
  let currentCharge = '';
  let currentRequest = '';

  const requestTag = (record) => tag(...statusNames[record.status]);
  const methodTile = (label,method,style = '') => `<div class="cash-method-tile ${style}"><small>${label}</small><strong>${escape(method)}</strong></div>`;
  const amount = (value) => `<div class="preview-total"><span>Monto registrado</span><strong class="num">${money(value)}</strong></div>`;
  const dateLabel = (value) => Number.isFinite(value) ? date.format(value) : 'Sin fecha registrada';
  const getViewButton = (value) => $('cash-views').querySelector(`[data-value="${value}"]`);
  const closeButton = () => button('Cerrar','X','','data-close');
  const errorBox = '<p class="cash-method-error" role="alert" hidden></p>';
  const splitDetails = (split,label) => split ? `<div><h3>${label}</h3><dl class="preview-meta">
    ${dataPair('Efectivo',money(split.cash))}${dataPair(escape(split.digitalMethod),money(split.digital))}</dl></div>` : '';

  function renderCharges() {
    const charges = turn.charges();
    const pending = new Set(requests.read().filter((request) => request.status === 'pending').map((request) => request.chargeId));
    const activeMethod = methodFilter.value;
    const available = [...new Set([...methods,...charges.map((charge) => requests.method(charge.method))])];
    methodFilter.innerHTML = '<option value="">Todos los métodos</option>' + available.map((method) =>
      `<option value="${escape(method)}">${escape(method)}</option>`).join('');
    methodFilter.value = available.includes(activeMethod) ? activeMethod : '';
    const rows = charges.filter((charge) => (operationType === 'all' || charge.kind === operationType) &&
      (!methodFilter.value || requests.method(charge.method) === methodFilter.value ||
        payments.parts(charge).some(([method]) => method === methodFilter.value)));
    chargesList.innerHTML = rows.length ? rows.map((charge) => {
      const clock = Number.isFinite(charge.recordedAt) ? hour.format(charge.recordedAt) : '—';
      const kind = kindLabels[charge.kind] || charge.kind;
      const customer = charge.customer && charge.customer !== kind ? ' · ' + charge.customer : '';
      return `<li><button class="cash-ledger-columns cash-charge-row" type="button" data-charge="${escape(charge.id)}" aria-haspopup="dialog">
        <span class="cash-charge-hour num">${clock}</span>
        <span class="cash-charge-identity inline">${glyph(charge.kind === 'Pedido' ? 'ClipboardList' : 'ReceiptText')}<span>
          <strong>${escape(charge.id)}</strong><small>${escape(kind + customer)}</small></span></span>
        <span class="cash-charge-method">${tag(escape(requests.method(charge.method)))}${charge.voided ? tag('Anulada','neutral') :
          pending.has(charge.id) ? tag('En revisión','amber') : ''}</span>
        <strong class="cash-charge-amount num">${money(charge.amount)}</strong>${icon('ChevronRight')}
      </button></li>`;
    }).join('') : `<li>${empty('Wallet',charges.length ? 'Sin cobros para estos filtros' : 'Sin cobros en esta sesión',
      charges.length ? 'Cambia el tipo de operación o el método de pago.' : '')}</li>`;
    $('cash-charges-view').classList.toggle('has-charges',Boolean(rows.length));
  }

  function renderRequests() {
    const all = requests.read();
    const pending = all.filter((request) => request.status === 'pending').length;
    const supervisor = admin && activeView === 'supervision';
    $('cash-requests-title').textContent = supervisor ? 'Supervisión de solicitudes' : 'Mis solicitudes';
    $('cash-requests-count').textContent = `${pending} ${pending === 1 ? 'pendiente' : 'pendientes'}`;
    for (const badge of $('cash-views').querySelectorAll('.cash-pending-count')) {
      badge.hidden = !pending;
      badge.textContent = pending;
    }
    const rows = all.filter((request) => (requestType === 'all' || requestType === request.type) &&
      (requestStatus.value === 'all' || requestStatus.value === request.status));
    requestList.innerHTML = rows.length ? rows.map((request) => `<li><button class="draft-row cash-request-row" type="button"
      data-request="${escape(request.id)}" aria-haspopup="dialog">
      <span class="inline">${glyph(request.type === 'void' ? 'X' : 'ArrowLeftRight')}<span class="cash-request-ref">
        <strong>${escape(request.chargeId)}</strong><small>${typeNames[request.type]}${request.type === 'method' ? ' · ' +
          escape(requests.method(request.originalMethod)) + ' → ' + escape(request.requestedMethod) : ''}</small></span></span>
      <span class="row-value"><strong class="num">${money(request.amount)}</strong><small>${requestTag(request)}</small></span>
    </button></li>`).join('') : `<li>${empty('ClipboardList',supervisor ? 'Sin solicitudes para revisar con estos filtros' : 'Sin solicitudes para estos filtros',
      supervisor ? '' : 'Puedes enviar una solicitud desde el detalle de un cobro.')}</li>`;
  }

  function render() {
    turn.render();
    renderCharges();
    renderRequests();
  }

  function show(title,subtitle,name,body,actions) {
    if (!dialog.open) {
      openDialog(title,escape(subtitle),name,body,actions);
    } else {
      dialog.querySelector('.dialog-head .glyph').innerHTML = icon(name);
      $('dialog-title').textContent = title;
      dialog.querySelector('.dialog-head small').textContent = subtitle;
      const content = dialog.querySelector('.dialog-body');
      content.innerHTML = body;
      content.scrollTop = 0;
      dialog.querySelector('.dialog-foot').innerHTML = actions;
      animateContent($('dialog-title'));
    }
    $('dialog-title').tabIndex = -1;
    (dialog.querySelector('[autofocus]') || $('dialog-title')).focus({preventScroll:true});
  }

  function showCharge(id,fromReview = false) {
    const charge = (fromReview ? requests.project(fiscal.charges()) : turn.charges()).find((item) => item.id === id);
    if (!charge) return;
    currentCharge = id;
    const related = requests.read().filter((record) => record.chargeId === id);
    const pending = related.some((record) => record.status === 'pending');
    const extra = charge.method === charge.registeredMethod ? '' : dataPair('Método original',escape(charge.registeredMethod));
    const documents = charge.documents?.length ? dataPair('Pedidos',escape(charge.documents.join(', '))) : '';
    const lines = ['VTA','VTD'].includes(charge.kind) && charge.totals?.rows?.length ?
      `<section><h3>Productos</h3><ul class="preview-lines">${charge.totals.rows.map((line) => `<li><span>${escape(charge.lineNames?.[line.sku] || line.sku || 'Ítem')}
        <small>${line.quantity} × ${money(line.unitPrice)}</small></span><strong class="num">${money(line.net + line.iva)}</strong></li>`).join('')}</ul></section>` : '';
    show('Detalle del cobro',id,'ReceiptText',
      `<div class="inline">${tag(escape(kindLabels[charge.kind] || charge.kind))}${charge.voided ? tag('Anulada','neutral') : ''}${charge.totals ? tag(charge.totals.mode) : ''}</div>
      <dl class="preview-meta">${dataPair('Fecha',dateLabel(charge.recordedAt))}${dataPair('Cliente',escape(charge.customer || '—'))}
        ${dataPair('Método vigente',escape(charge.method))}${extra}${documents}${charge.reference ? dataPair('Referencia',escape(charge.reference)) : ''}</dl>
      ${splitDetails(charge.split,'Distribución del cobro')}
      ${lines}${['VTA','VTD'].includes(charge.kind) ? fiscal.breakdown(charge.totals,{showDue:false}) : ''}${amount(charge.amount)}
      ${!fromReview && related.length ? `<section><h3>Solicitudes de esta transacción</h3><ul class="preview-lines">${related.map((record) =>
        `<li><span>${typeNames[record.type]}<small>${dateLabel(record.createdAt)}</small></span>
          ${button(statusNames[record.status][0],'','',`data-detail-request="${escape(record.id)}"`)}</li>`).join('')}</ul></section>` : ''}`,
      (fromReview ? button('Volver a la solicitud','','','data-cash-back="request"') : closeButton()) +
      (!admin && !fromReview && turn.isOpen() && !charge.voided && !pending ?
        button('Solicitar cambio de método','ArrowLeftRight','','data-request-action="method"') +
        button('Solicitar anulación','X','danger','data-request-action="void"') : ''));
  }

  function reportError(form,message) {
    const error = form.querySelector('[role="alert"]');
    error.textContent = message;
    error.hidden = false;
  }

  function afterSave(view,message) {
    closeDialog(() => {
      render();
      getViewButton(view).click();
      getViewButton(view).focus({preventScroll:true});
      notify(message);
    });
  }

  function openRequestForm(type) {
    const charge = turn.charges().find(({id}) => id === currentCharge);
    if (admin || !turn.isOpen() || !charge || charge.voided) return;
    const available = methods.filter((method) => method === 'Pago mixto' || method !== requests.method(charge.method));
    const methodField = `<label class="cash-method-field">Método solicitado<select name="method" class="field" required autofocus>
      <option value="" disabled selected>Selecciona el nuevo método</option>
      ${available.map((method) => `<option value="${method}">${method}</option>`).join('')}</select></label>`;
    show(type === 'method' ? 'Solicitar cambio de método' : 'Solicitar anulación',charge.id,type === 'method' ? 'ArrowLeftRight' : 'X',
      `<form id="cash-action-form" class="cash-method-form">${methodTile('Método vigente',charge.method)}${amount(charge.amount)}
        ${type === 'method' ? methodField + '<div id="cash-request-mixed" hidden></div>' : '<p class="note warning">La anulación queda pendiente de revisión en Supervisión.</p>'}
        <label class="cash-method-field">Motivo<textarea name="reason" class="field" required maxlength="240" rows="3"
          ${type === 'void' ? 'autofocus' : ''}></textarea></label>${errorBox}</form>`,
      button('Volver al cobro','','','data-cash-back="charge"') +
        `<button class="btn primary" type="submit" form="cash-action-form">${icon('ClipboardList')}Enviar solicitud</button>`);
    const form = $('cash-action-form');
    const mixed = $('cash-request-mixed');
    form.elements.method?.addEventListener('change',() => {
      mixed.hidden = form.elements.method.value !== 'Pago mixto';
      if (mixed.hidden) mixed.replaceChildren();
      else payments.mount(mixed,charge.amount,{initial:charge.split});
    });
    form.addEventListener('input',() => { form.querySelector('[role="alert"]').hidden = true; });
    form.addEventListener('submit',(event) => {
      event.preventDefault();
      if (dialog.hasAttribute('data-closing')) return;
      const reason = form.elements.reason.value.trim();
      const requestedMethod = form.elements.method?.value;
      const split = requestedMethod === 'Pago mixto' ? payments.readSplit(new FormData(form),charge.amount) : undefined;
      const current = turn.charges().find(({id}) => id === charge.id);
      if (!turn.isOpen() || !current || current.voided || current.method !== charge.method || current.amount !== charge.amount) {
        reportError(form,'El cobro cambió. Vuelve a abrir su detalle.');
        return;
      }
      if (!reason || type === 'void' && reason.length < 5) {
        reportError(form,type === 'void' ? 'Describe el motivo en al menos 5 caracteres.' : 'Indica el motivo del cambio.');
        form.elements.reason.focus();
        return;
      }
      if (type === 'method' && !available.includes(requestedMethod)) {
        reportError(form,'Selecciona un método distinto al vigente.');
        return;
      }
      if (requestedMethod === 'Pago mixto') {
        if (!split) { reportError(form,payments.splitError); return; }
        if (payments.sameSplit(current.split,split)) { reportError(form,'Modifica los importes o el medio digital para solicitar el cambio.'); return; }
      }
      try {
        requests.create(current,type,reason,requestedMethod,split);
      } catch (error) { reportError(form,error.message); return; }
      requestType = 'all';
      $('cash-request-types').querySelector('[data-value="all"]').click();
      afterSave('requests','Solicitud enviada para revisión.');
    });
  }

  function requestContent(record) {
    return `<div class="inline">${tag(typeNames[record.type])}${requestTag(record)}</div>
      <small>Enviada el ${dateLabel(record.createdAt)}</small>
      ${record.type === 'method' ? `<div class="cash-method-route">${methodTile('Método registrado',record.originalMethod)}
        ${icon('ArrowLeftRight')}${methodTile('Método solicitado',record.requestedMethod,'proposed')}</div>` : methodTile('Método del cobro',record.originalMethod)}
      ${splitDetails(record.originalSplit,'Distribución registrada')}${splitDetails(record.requestedSplit,'Distribución solicitada')}
      <div class="cash-method-reason"><h3>Motivo</h3><p>${escape(record.reason)}</p></div>
      ${record.resolvedAt ? `<dl class="preview-meta">${dataPair('Revisada el',dateLabel(record.resolvedAt))}
        ${record.note ? dataPair('Nota de Supervisión',escape(record.note)) : ''}</dl>` : ''}${amount(record.amount)}`;
  }

  function showRequest(id,fromCharge = false) {
    const record = requests.read().find((item) => item.id === id);
    if (!record) return;
    currentRequest = id;
    const canResolve = admin && activeView === 'supervision' && record.status === 'pending';
    show('Detalle de la solicitud',record.chargeId,'ClipboardList',requestContent(record),
      (fromCharge ? button('Volver al cobro','','','data-cash-back="charge"') : closeButton()) + (canResolve ?
        button('Ver cobro','ReceiptText','','data-review-charge') +
        button('Rechazar','X','danger','data-resolve="rejected"') + button('Aprobar','Check','primary','data-resolve="approved"') : ''));
  }

  function review(status) {
    if (!admin || activeView !== 'supervision') return;
    const record = requests.read().find(({id}) => id === currentRequest);
    if (!record || record.status !== 'pending') return;
    const approval = status === 'approved';
    const action = approval ? 'Confirmar aprobación' : 'Confirmar rechazo';
    const outcome = record.type === 'void' ? 'El cobro figurará como anulado en Caja.' :
      `El método vigente en Caja cambiará a ${escape(record.requestedMethod)}.`;
    show(approval ? 'Aprobar solicitud' : 'Rechazar solicitud',record.chargeId,approval ? 'Check' : 'X',
      requestContent(record) + `<form id="cash-review-form" class="cash-method-form">
        ${approval ? `<p class="note">${outcome}</p>` : ''}
        <label class="cash-method-field">${approval ? 'Nota de revisión (opcional)' : 'Motivo del rechazo'}
          <textarea name="note" class="field" rows="2" maxlength="240" ${approval ? '' : 'required'} autofocus></textarea></label>${errorBox}</form>`,
      button('Volver a la solicitud','','','data-cash-back="request"') +
        `<button class="btn ${approval ? 'primary' : 'danger'}" type="submit" form="cash-review-form">${action}</button>`);
    const form = $('cash-review-form');
    form.addEventListener('input',() => { form.querySelector('[role="alert"]').hidden = true; });
    form.addEventListener('submit',(event) => {
      event.preventDefault();
      if (dialog.hasAttribute('data-closing')) return;
      const note = form.elements.note.value.trim();
      if (!approval && note.length < 5) { reportError(form,'Indica el motivo en al menos 5 caracteres.'); return; }
      try {
        requests.resolve(record.id,status,note);
      } catch (error) { reportError(form,error.message); return; }
      afterSave('supervision',approval ? 'Solicitud aprobada en la maqueta.' : 'Solicitud rechazada.');
    });
  }

  const views = [['charges','Cobros'],admin ? ['supervision','Supervisión'] : ['requests','Mis solicitudes']];
  segmented($('cash-views'),views,(view) => {
    activeView = view;
    $('cash-charges-view').hidden = view !== 'charges';
    $('cash-requests-view').hidden = view === 'charges';
    if (view !== 'charges') {
      requestStatus.value = view === 'supervision' ? 'pending' : 'all';
      renderRequests();
    }
  });
  for (const [view] of views.slice(1)) getViewButton(view).insertAdjacentHTML('beforeend',
    '<span class="tag amber cash-pending-count" aria-hidden="true" hidden></span>');
  segmented($('cash-operation-types'),kinds,(value) => { operationType = value; renderCharges(); });
  segmented($('cash-request-types'),[['all','Todas'],['void','Anulaciones'],['method','Cambios de método']],
    (value) => { requestType = value; renderRequests(); });
  methodFilter.addEventListener('change',renderCharges);
  requestStatus.addEventListener('change',renderRequests);
  chargesList.addEventListener('click',(event) => {
    const target = event.target.closest('[data-charge]');
    if (target) showCharge(target.dataset.charge);
  });
  requestList.addEventListener('click',(event) => {
    const target = event.target.closest('[data-request]');
    if (target) showRequest(target.dataset.request);
  });
  dialog.addEventListener('click',(event) => {
    const trigger = event.target.closest('button');
    if (!trigger) return;
    if (trigger.dataset.requestAction) openRequestForm(trigger.dataset.requestAction);
    if (trigger.dataset.detailRequest) showRequest(trigger.dataset.detailRequest,true);
    if (trigger.hasAttribute('data-review-charge') && admin && activeView === 'supervision') {
      const record = requests.read().find(({id}) => id === currentRequest);
      if (record) showCharge(record.chargeId,true);
    }
    if (trigger.dataset.resolve) review(trigger.dataset.resolve);
    if (trigger.dataset.cashBack === 'charge') showCharge(currentCharge);
    if (trigger.dataset.cashBack === 'request') showRequest(currentRequest);
  });
  fiscal.mountMode($('cash-fiscal-config'));
  turn.mount(render);
  window.addEventListener('pageshow',(event) => { if (event.persisted) render(); });
  render();
  if (admin) getViewButton('supervision').click();
})();
