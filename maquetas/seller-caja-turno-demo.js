(() => {
  const { $,icon,glyph,escape,money,tag,button,dataPair,openDialog,closeDialog,notify,animateContent } = SellerView;
  const {isAdmin,project} = SellerCashRequestsDemo;
  const key = 'seller-maquetas.caja.turno';
  const initialTurn = {id:0,openedAt:0};
  const minute = 60000;
  const auditOffsets = [minute,120 * minute,240 * minute];
  const auditWindow = 30 * minute;
  const time = new Intl.DateTimeFormat('es-BO',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'America/La_Paz'});
  const denominations = [['Billetes',[20000,10000,5000,2000,1000]],['Monedas',[500,200,100,50]]];
  const values = denominations.flatMap(([,group]) => group);
  const date = new Intl.DateTimeFormat('es-BO',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'America/La_Paz'});
  const dialog = $('detail');
  const openingForm = $('cash-opening-form');
  const label = (value) => value === 50 ? 'Bs 0,50' : 'Bs ' + value / 100;
  const total = (counts) => values.reduce((sum,value) => sum + value * (counts[value] ?? 0),0);
  const totalCard = (title,value) => `<div class="preview-total" aria-live="polite"><span>${title}</span><strong class="num" data-count-total>${money(value)}</strong></div>`;
  const zeroControl = (checked = false) => `<label class="cash-count-zero"><input type="checkbox" name="zero"${checked ? ' checked' : ''}> El cajón está en cero</label>`;
  const errorBox = '<p class="cash-method-error" role="alert" hidden></p>';
  let auditFingerprint;

  function readTurn() {
    try {
      const data = JSON.parse(sessionStorage.getItem(key));
      return data?.id && Number.isFinite(data.openedAt) ? data : initialTurn;
    } catch { return initialTurn; }
  }
  const isOpen = () => { const turn = readTurn(); return Boolean(turn.id && !turn.closedAt); };
  function charges() {
    const turn = readTurn();
    if (!turn.id) return [];
    const start = turn.id === 1 && !turn.startedInDemo ? 0 : turn.openedAt;
    const rows = SellerTotals.charges().filter((row) => {
      const timestamp = row.recordedAt ?? 0;
      return timestamp >= start && (!turn.closedAt || timestamp <= turn.closedAt);
    });
    return project(rows);
  }
  function saveTurn(turn,form) {
    try {
      sessionStorage.setItem(key,JSON.stringify(turn));
      return true;
    } catch {
      const error = form.querySelector('[role="alert"]');
      error.hidden = false;
      error.textContent = 'No se pudo guardar el turno en esta sesión.';
      return false;
    }
  }

  function countsMarkup(counts,limits) {
    return `<div class="cash-count-groups">${denominations.map(([group,items]) => {
      const available = items.filter((value) => !limits || limits[value] > 0);
      if (!available.length) return '';
      return `<div class="cash-count-group"><h3>${group}</h3>
        <div class="cash-count-columns" aria-hidden="true"><small>Valor</small><small>Cantidad</small><small>Subtotal</small></div>
        ${available.map((value) => {
          const quantity = counts[value] ?? 0;
          return `<div class="cash-count-columns"><span>${label(value)}${limits ? ` <small>de ${limits[value]}</small>` : ''}</span>
            <input class="field" type="number" min="0" step="1" max="${limits?.[value] ?? 999999}" inputmode="numeric"
              aria-label="${limits ? 'Entregar' : 'Cantidad de'} ${group.toLowerCase()} de ${label(value)}" data-denomination="${value}" value="${quantity}">
            <strong class="num" data-subtotal="${value}">${money(quantity * value)}</strong></div>`;
        }).join('')}</div>`;
    }).join('')}</div>`;
  }
  const readCounts = (form) => Object.fromEntries([...form.querySelectorAll('[data-denomination]')].map((input) => [
    input.dataset.denomination,input.validity.valid && Number.isSafeInteger(input.valueAsNumber) ? input.valueAsNumber : 0,
  ]));
  function updateCount(form) {
    const counts = readCounts(form);
    const amount = total(counts);
    for (const line of form.querySelectorAll('[data-subtotal]')) line.textContent = money(line.dataset.subtotal * counts[line.dataset.subtotal]);
    form.querySelector('[data-count-total]').textContent = money(amount);
    return {counts,amount,valid:form.checkValidity()};
  }
  function enableCount(form,submit) {
    const zero = form.elements.zero;
    const update = () => {
      const {amount,valid} = updateCount(form);
      zero.closest('label').hidden = amount > 0;
      submit.disabled = !valid || (!amount && !zero.checked);
    };
    form.oninput = update;
    update();
  }
  function breakdown(rows) {
    const groups = [['Mostrador (VTA)',['VTA']],['Ventas directas (VTD)',['VTD']],['Pagos y anticipos de clientes',['Pedido','Anticipo']]];
    return groups.map(([title,kinds]) => {
      const methods = new Map();
      for (const row of rows) {
        if (kinds.includes(row.kind) && !row.voided) {
          for (const [method,amount] of SellerPaymentsDemo.parts(row)) methods.set(method,(methods.get(method) ?? 0) + amount);
        }
      }
      const subtotals = [...methods];
      const amount = subtotals.reduce((sum,[,cents]) => sum + cents,0);
      return `<details class="cash-turn-method"><summary><span>${title}</span><span class="inline"><b class="num">${money(amount)}</b>${icon('ChevronDown')}</span></summary>
        <dl class="preview-meta">${subtotals.length ? subtotals.map(([method,cents]) => dataPair(escape(method),money(cents))).join('') :
          dataPair('Cobros registrados','0')}</dl></details>`;
    }).join('');
  }
  function auditRows(turn,now) {
    if (!turn.id) return [];
    return auditOffsets.map((offset,index) => {
      const number = index + 1;
      const start = turn.openedAt + offset;
      const deadline = start + auditWindow;
      const response = turn.audits?.[number];
      const late = now > deadline;
      const status = response ? (response.at > deadline ? 'Registrado tarde' : 'Registrado') :
        turn.closedAt ? (turn.closedAt < start ? 'No correspondía' : 'No realizado') :
        now < start ? 'Programado' : late ? 'Vencido' : 'Pendiente';
      return {number,start,deadline,response,status};
    });
  }
  const nextAudit = (rows) => rows.find((row) => row.status === 'Pendiente' || row.status === 'Vencido');
  function renderAudits(turn = readTurn()) {
    const now = Date.now();
    const rows = auditRows(turn,now);
    const due = nextAudit(rows);
    const list = $('cash-audit-list');
    const alert = $('cash-audit-alert');
    const timer = $('cash-audit-timer');
    $('cash-audits').hidden = !rows.length;
    const state = JSON.stringify(rows);
    if (auditFingerprint !== state) {
      auditFingerprint = state;
      const styles = {'Registrado':'green','Registrado tarde':'amber',Pendiente:'amber',Vencido:'amber'};
      list.innerHTML = rows.map(({number,start,response,status}) => {
        const diff = isAdmin && response?.expected != null ? response.counted - response.expected : null;
        const outcome = diff == null ? '—' : Math.abs(diff) < 100 ? 'Cuadró' : `${diff < 0 ? 'Faltó' : 'Sobró'} ${money(Math.abs(diff))}`;
        return `<li class="cash-audit-row"><div class="inline"><strong>Arqueo ${number}</strong>${tag(status,styles[status] || 'neutral')}</div>
          ${isAdmin ? `<small>Programado ${time.format(start)}${response ? ' · Respondido ' + time.format(response.at) : ''}</small>` :
            response ? `<small>Registrado a las ${time.format(response.at)}</small>` : ''}
          ${isAdmin && response ? `<dl class="cash-audit-result">
            ${dataPair('Contado',money(response.counted))}${dataPair('Esperado',response.expected == null ? '—' : money(response.expected))}
            ${dataPair('Resultado',outcome)}</dl>` : ''}</li>`;
      }).join('');
      alert.hidden = !due || isAdmin;
      alert.innerHTML = due && !isAdmin ? `<div><strong>Arqueo ${due.number} de ${rows.length}${due.status === 'Vencido' ? ' · Fuera de hora' : ' pendiente'}</strong>
        <p>Cuenta el efectivo del cajón por denominación.</p></div>${button('Registrar arqueo','Clock3','primary','id="cash-do-audit"')}` : '';
    }
    timer.hidden = !due || due.status !== 'Pendiente';
    if (!timer.hidden) {
      const seconds = Math.max(0,Math.ceil((due.deadline - now) / 1000));
      const label = `Vence en ${String(Math.floor(seconds / 60)).padStart(2,'0')}:${String(seconds % 60).padStart(2,'0')}`;
      if (timer.textContent !== label) timer.textContent = label;
    }
  }

  function render() {
    const turn = readTurn();
    const opened = isOpen();
    const declared = !isAdmin || !turn.id ? '' : opened ? dataPair('Fondo de apertura',money(turn.opening)) :
      dataPair('Quedó en el cajón',money(turn.counted - turn.delivered));
    const checked = opened ? `<p>Abierta el ${date.format(turn.openedAt)}</p>` : turn.closedAt ? `<p>Último cierre el ${date.format(turn.closedAt)}</p>` : '';
    const declaring = !$('cash-opening').hidden;
    $('cash-start').hidden = Boolean(isAdmin || turn.id || declaring);
    $('cash-panels').hidden = declaring || (!isAdmin && !turn.id);
    $('cash-fiscal-config').hidden = declaring || !turn.id;
    $('cash-branch').classList.toggle('cash-branch-inactive',!opened);
    $('cash-branch-status').textContent = opened ? 'Caja Tienda · Turno #' + String(turn.id).padStart(2,'0') : 'Caja Tienda · Sin turno abierto';
    $('cash-turn-card').innerHTML = `<div class="inline">${glyph('Wallet')}${tag(opened ? 'Turno abierto' : 'Caja cerrada',opened ? 'green' : 'neutral')}</div>
      <h2>Caja Tienda</h2>${checked}${turn.id ? `<dl class="cash-turn-facts">${dataPair('Turno','#' + String(turn.id).padStart(2,'0'))}${declared}</dl>` : ''}
      ${isAdmin ? '' : opened ? button('Cerrar turno','Lock','','id="cash-turn-close"') : button('Declarar caja','Wallet','primary','id="cash-turn-declare"')}`;
    $('cash-turn-breakdown').hidden = !isAdmin || !turn.id;
    const rows = isAdmin ? charges() : [];
    const totalByMethod = (name) => rows.filter((row) => !row.voided).flatMap(SellerPaymentsDemo.parts)
      .reduce((sum,[method,amount]) => method === name ? sum + amount : sum,0);
    $('cash-method-totals').innerHTML = isAdmin && turn.id ? dataPair('Efectivo registrado',money(totalByMethod('Efectivo'))) +
      dataPair('QR registrado',money(totalByMethod('QR'))) : '';
    $('cash-breakdown-rows').innerHTML = isAdmin && turn.id ? breakdown(rows) : '';
    $('charges-title').textContent = opened || !turn.id ? 'Cobros registrados' : 'Cobros del último turno';
    $('cash-charge-actions').hidden = !opened || isAdmin;
    renderAudits(turn);
  }

  function mount(onChange) {
    function setOpening(show) {
      if (show && isAdmin) return;
      $('cash-opening').hidden = !show;
      render();
      if (!show) {
        openingForm.oninput = null;
        $('cash-opening-count').replaceChildren();
        return;
      }
      $('cash-opening-count').innerHTML = countsMarkup({}) + zeroControl() + totalCard('Fondo de apertura',0) + errorBox;
      enableCount(openingForm,openingForm.querySelector('button[type="submit"]'));
      $('cash-opening-title').focus();
    }
    openingForm.addEventListener('submit',(event) => {
      event.preventDefault();
      if (isAdmin || isOpen()) return;
      const opening = total(readCounts(openingForm));
      if (!openingForm.checkValidity() || (!opening && !openingForm.elements.zero.checked)) return;
      if (!saveTurn({id:readTurn().id + 1,openedAt:Date.now(),startedInDemo:true,opening},openingForm)) return;
      setOpening(false);
      onChange();
      $('cash-turn-close').focus();
      notify('Turno abierto.');
    });
    $('cash-opening-cancel').addEventListener('click',() => {
      setOpening(false);
      (readTurn().id ? $('cash-turn-declare') : $('cash-start-declare')).focus();
    });

    function openClose() {
      if (isAdmin || !isOpen() || dialog.open) return;
      let counted = {};
      let delivered = {};
      let receiver = '';
      let zero = false;
      const labels = ['Contar','Entregar','Confirmar'];
      const subtitles = ['Cuenta el efectivo del cajón por denominación.','Registra los billetes y monedas que entregas.','Revisa el conteo antes de cerrar tu turno.'];
      const steps = (current) => `<ol class="cash-close-steps" aria-label="Pasos del cierre">${labels.map((step,index) =>
        `<li${index === current ? ' aria-current="step"' : ''}>${index + 1}. ${step}</li>`).join('')}</ol>`;
      function setStep(step) {
        dialog.querySelector('.dialog-head small').textContent = subtitles[step];
        const body = step === 0 ? countsMarkup(counted) + zeroControl(zero) + totalCard('Total contado',total(counted)) :
          step === 1 ? countsMarkup(delivered,counted) + `<label class="cash-method-field">A quién se lo entregas<input class="field" name="receiver" maxlength="80"
            value="${escape(receiver)}" placeholder="Nombre de quien recibe"></label>` + totalCard('Total que entregas',total(delivered)) :
            `<dl class="preview-meta">${dataPair('Contaste en el cajón',money(total(counted)))}
              ${total(delivered) ? dataPair('Entregas a ' + escape(receiver),money(total(delivered))) : ''}</dl>` +
              totalCard('Queda en el cajón',total(counted) - total(delivered)) + errorBox;
        dialog.querySelector('.dialog-body').innerHTML = steps(step) + `<form id="cash-close-form" class="cash-close-body">${body}</form>`;
        const footer = dialog.querySelector('.dialog-foot');
        footer.classList.add('cash-count-actions');
        footer.innerHTML = (step === 0 ? button('Cancelar','X','','data-close') : button('Volver','','','id="cash-close-back"')) +
          (step === 1 ? button('No entrego nada','','','id="cash-close-skip"') : '') +
          `<button type="submit" class="btn primary" form="cash-close-form">${step === 2 ? 'Confirmar cierre' : 'Continuar'}</button>`;
        const form = $('cash-close-form');
        const submit = footer.querySelector('[type="submit"]');
        if (step === 0) enableCount(form,submit);
        if (step === 1) {
          const update = () => {
            const {amount,valid} = updateCount(form);
            submit.disabled = !valid || !amount || !form.elements.receiver.value.trim();
          };
          form.oninput = update;
          update();
        }
        $('cash-close-back')?.addEventListener('click',() => setStep(step === 2 && !total(counted) ? 0 : step - 1));
        $('cash-close-skip')?.addEventListener('click',() => { delivered = {}; receiver = ''; setStep(2); });
        form.addEventListener('submit',(event) => {
          event.preventDefault();
          if (submit.disabled || dialog.hasAttribute('data-closing')) return;
          if (step === 0) {
            counted = readCounts(form);
            zero = form.elements.zero.checked;
            delivered = Object.fromEntries(values.map((value) => [value,Math.min(delivered[value] ?? 0,counted[value] ?? 0)]));
            setStep(total(counted) ? 1 : 2);
          } else if (step === 1) {
            delivered = readCounts(form);
            receiver = form.elements.receiver.value.trim();
            setStep(2);
          } else if (saveTurn({...readTurn(),closedAt:Date.now(),counted:total(counted),delivered:total(delivered),receiver},form)) {
            closeDialog(() => {
              dialog.replaceChildren();
              onChange();
              $('cash-turn-declare').focus();
              notify('Turno cerrado en la maqueta.');
            });
          }
        });
        (form.querySelector('input') || submit).focus();
        if (step > 0) animateContent(dialog.querySelector('.cash-close-steps'));
      }
      openDialog('Cerrar turno',subtitles[0],'Lock','','');
      setStep(0);
    }
    function openAudit() {
      if (isAdmin || !isOpen() || dialog.open) return;
      const active = readTurn();
      const audit = nextAudit(auditRows(active,Date.now()));
      if (!audit) return;
      const subtitle = 'Cuenta todo el efectivo del cajón.' + (audit.status === 'Vencido' ? ' El arqueo quedará registrado fuera de hora.' : '');
      openDialog(`Arqueo ${audit.number} de ${auditOffsets.length}`,subtitle,'Clock3',
        `<form id="cash-audit-form" class="cash-close-body">${countsMarkup({})}${zeroControl()}${totalCard('Total contado',0)}${errorBox}</form>`,
        button('Más tarde','','','data-close') + '<button class="btn primary" type="submit" form="cash-audit-form">Registrar arqueo</button>');
      const form = $('cash-audit-form');
      const submit = dialog.querySelector('[type="submit"]');
      enableCount(form,submit);
      form.addEventListener('submit',(event) => {
        event.preventDefault();
        if (submit.disabled || dialog.hasAttribute('data-closing')) return;
        const turn = readTurn();
        const now = Date.now();
        if (!isOpen() || turn.id !== active.id || nextAudit(auditRows(turn,now))?.number !== audit.number) {
          closeDialog(() => { onChange(); notify('El arqueo ya no está pendiente.'); });
          return;
        }
        const cashRows = charges().filter((row) => !row.voided);
        const amounts = cashRows.flatMap(SellerPaymentsDemo.parts);
        const expected = amounts.some(([name]) => name === 'Pago mixto') ? null :
          turn.opening + amounts.reduce((sum,[name,amount]) => name === 'Efectivo' ? sum + amount : sum,0);
        const counts = readCounts(form);
        const response = {at:now,counted:total(counts),expected,counts};
        if (saveTurn({...turn,audits:{...turn.audits,[audit.number]:response}},form)) {
          closeDialog(() => {
            dialog.replaceChildren();
            onChange();
            $('cash-audits-title').focus();
            notify(`Arqueo ${audit.number} registrado${now > audit.deadline ? ' fuera de hora' : ''}.`);
          });
        }
      });
    }
    $('cash-profile-label').textContent = isAdmin ? 'Vista de administración · Demostración' : 'Mi turno de caja';
    $('cash-start-icon').innerHTML = icon('Store');
    $('cash-audit-icon').innerHTML = icon('Clock3');
    $('cash-audits-title').tabIndex = -1;
    $('cash-start-declare').addEventListener('click',() => setOpening(true));
    $('cash-audit-alert').addEventListener('click',(event) => { if (event.target.closest('#cash-do-audit')) openAudit(); });
    window.setInterval(() => { if (!document.hidden) renderAudits(); },1000);
    $('cash-turn-card').addEventListener('click',(event) => {
      if (event.target.closest('#cash-turn-declare')) setOpening(true);
      if (event.target.closest('#cash-turn-close')) openClose();
    });
  }

  window.SellerCashTurnDemo = {isOpen,charges,render,mount};
})();
