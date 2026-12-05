(() => {
  const {$,icon,escape,normalize,tag,empty,animateContent,dataPair} = SellerView;
  const settings = SellerSettingsDemo;
  const fiscal = SellerTotals;
  const sections = [['empresa','Empresa','ShoppingBag'],['usuarios','Usuarios','Users'],['operacion','Sucursales y caja','Warehouse'],
    ['impresion','Impresión','ReceiptText'],['totales','Totales','Calculator']];
  const users = [
    ['Administración','administracion@example.com','Administrador',true],
    ['Lucía · Demo','lucia@example.com','Vendedora',true],
    ['Rony · Demo','rony@example.com','Cajero',true],
    ['Almacén · Demo','almacen@example.com','Reponedor',false],
  ];
  const sectionNav = $('settings-sections');
  sectionNav.innerHTML = sections.map(([id,label,glyph],index) => `<button class="btn" type="button" data-settings-view="${id}"
    aria-pressed="${index === 0}">${icon(glyph)}${label}</button>`).join('');
  sectionNav.addEventListener('click',(event) => {
    const button = event.target.closest('[data-settings-view]');
    if (!button || button.getAttribute('aria-pressed') === 'true') return;
    sectionNav.querySelector('[aria-pressed=true]').setAttribute('aria-pressed','false');
    button.setAttribute('aria-pressed','true');
    for (const panel of $('settings-content').querySelectorAll('[data-settings-panel]')) {
      panel.hidden = panel.dataset.settingsPanel !== button.dataset.settingsView;
      if (!panel.hidden) animateContent(panel.querySelector('h2'));
    }
  });

  function preview(element,company,width) {
    element.innerHTML = `<article class="settings-ticket ${width === '58' ? 'narrow' : ''}">
      <header><strong>${escape(settings.title(company) || 'Razón social')}</strong>
        ${company.nit ? `<small>NIT ${escape(company.nit)}</small>` : ''}
        ${company.address ? `<small>${escape(company.address)}</small>` : ''}
        ${company.phone ? `<small>${escape(company.phone)}</small>` : ''}
        ${company.email ? `<small>${escape(company.email)}</small>` : ''}</header>
      <div class="inline"><span>1 × Cuaderno A4</span><strong class="num">Bs 18,50</strong></div>
      <footer>${company.footer ? escape(company.footer) + '<br>' : ''}Demostración · Documento no fiscal</footer>
    </article>`;
  }
  const companyForm = $('settings-company-form');
  const companyStatus = $('settings-company-status');
  const saveButton = companyForm.querySelector('[type="submit"]');
  const printForm = $('settings-print-form');
  const editableCompany = () => Object.fromEntries([...new FormData(companyForm)].map(([name,value]) => [name,value.trim()]));
  function refreshCompany() {
    const stored = settings.read();
    const company = editableCompany();
    const changed = Object.keys(company).some((key) => company[key] !== stored.company[key]);
    saveButton.disabled = !changed || !company.name || !companyForm.checkValidity();
    preview($('settings-company-preview'),company,stored.ticketWidth);
  }
  function refreshPrint() {
    const {company,ticketWidth} = settings.read();
    printForm.elements.ticketWidth.value = ticketWidth;
    preview($('settings-print-preview'),company,ticketWidth);
  }
  for (const [name,value] of Object.entries(settings.read().company)) {
    if (companyForm.elements.namedItem(name)) companyForm.elements.namedItem(name).value = value;
  }
  companyForm.addEventListener('input',() => { companyStatus.textContent = ''; refreshCompany(); });
  companyForm.addEventListener('submit',(event) => {
    event.preventDefault();
    if (saveButton.disabled) return;
    const company = editableCompany();
    if (!settings.save({company})) { companyStatus.textContent = 'No se pudo guardar en esta sesión.'; return; }
    companyStatus.textContent = 'Cambios guardados para esta sesión.';
    refreshCompany();
    refreshPrint();
  });
  printForm.addEventListener('change',() => {
    const ticketWidth = printForm.elements.ticketWidth.value;
    $('settings-print-status').textContent = settings.save({ticketWidth}) ? 'Formato guardado.' : 'No se pudo guardar el formato.';
    refreshPrint();
    refreshCompany();
  });
  refreshCompany();
  refreshPrint();

  function renderUsers() {
    const query = normalize($('query').value);
    const rows = users.filter(([name,email,role]) => normalize([name,email,role].join(' ')).includes(query));
    $('settings-user-count').textContent = `${rows.length} ${rows.length === 1 ? 'usuario' : 'usuarios'}`;
    $('settings-users-list').innerHTML = rows.length ? `<table class="settings-users" role="table" aria-labelledby="settings-users-title">
      <thead role="rowgroup"><tr role="row">${['Nombre','Correo','Rol','Estado'].map((column) => `<th scope="col" role="columnheader">${column}</th>`).join('')}</tr></thead>
      <tbody role="rowgroup">${rows.map(([name,email,role,active]) => `<tr role="row"><td role="cell"><strong>${escape(name)}</strong></td>
        <td role="cell">${escape(email)}</td><td role="cell">${escape(role)}</td><td role="cell">${tag(active ? 'Activo' : 'Inactivo',active ? 'green' : 'neutral')}</td></tr>`).join('')}</tbody>
      </table>` : empty('Search','Sin usuarios para esta búsqueda');
  }
  $('query').addEventListener('input',renderUsers);
  renderUsers();

  function renderTotals() {
    const total = fiscal.calculate([{price:9000,quantity:1}],{mode:fiscal.mode()});
    $('settings-fiscal-preview').innerHTML = fiscal.mode() === 'V3' ? fiscal.breakdown(total) :
      `<dl class="preview-meta">${dataPair('Subtotal con IVA incluido','Bs 90,00')}${dataPair('Monto a pagar','Bs 90,00')}</dl>`;
  }
  fiscal.mountMode($('settings-fiscal-config'),renderTotals);
  renderTotals();
})();
