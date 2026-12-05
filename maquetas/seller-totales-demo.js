(() => {
  const modeKey = 'seller-maquetas.totales';
  const chargeKey = 'seller-maquetas.cobros';
  const storage = (key,fallback) => {
    try { return JSON.parse(sessionStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  };
  const persist = (key,value) => {
    try { sessionStorage.setItem(key,JSON.stringify(value)); }
    catch { /* La vista sigue operativa sin almacenamiento. */ }
  };
  let preference = storage(modeKey,'V2');
  const mode = () => preference === 'V3' ? 'V3' : 'V2';
  const rememberMode = (value) => { preference = value === 'V3' ? 'V3' : 'V2'; persist(modeKey,preference); };
  const book = {sku:'LIB-DEMO-01',code:'7770000001099',name:'Libro impreso de muestra',pack:'Unidad · Muestra fiscal',sector:8,
    prices:{retail:3200,mayoreo:3200,institucional:3200,corporativo:3200},price:3200,shop:20,warehouse:20};
  const currency = new Intl.NumberFormat('es-BO',{minimumFractionDigits:2,maximumFractionDigits:2});
  const money = (cents) => 'Bs ' + currency.format(cents / 100);
  const cents = (amount) => Number.isSafeInteger(amount) && amount > 0 ? amount : 0;
  const sum = (rows,key) => rows.reduce((total,row) => total + row[key],0);

  function allocate(amount,weights) {
    const combined = weights.reduce((a,b) => a + b,0);
    if (!amount || !combined) return weights.map(() => 0);
    const divisor = BigInt(combined);
    const entries = weights.map((weight,index) => {
      const share = BigInt(amount) * BigInt(weight);
      return {index,base:Number(share / divisor),rest:share % divisor};
    });
    const remainder = amount - sum(entries,'base');
    const amounts = entries.map(({base}) => base);
    entries.sort((a,b) => a.rest === b.rest ? a.index - b.index : a.rest > b.rest ? -1 : 1);
    for (const {index} of entries.slice(0,remainder)) amounts[index] += 1;
    return amounts;
  }
  function summarize(rows,fiscalMode) {
    const numbers = (items) => {
      const net = sum(items,'net');
      const iva = sum(items,'iva');
      return {subtotal:sum(items,'subtotal'),discount:sum(items,'discount'),giftCard:sum(items,'giftCard'),net,
        iva:fiscalMode === 'V3' ? iva : null,amountDue:net + iva};
    };
    const sectors = [1,8].filter((sector) => rows.some((row) => row.sector === sector)).map((sector) => {
      const section = rows.filter((row) => row.sector === sector);
      return {codigoDocumentoSector:sector,...numbers(section),lineIndexes:section.map(({index}) => index)};
    });
    return {mode:fiscalMode,...numbers(rows),sectors,rows};
  }
  function calculate(lines,{mode:fiscalMode = 'V2',discount = 0,giftCard = 0,discountOrigin,giftOrigin} = {}) {
    fiscalMode = fiscalMode === 'V3' ? 'V3' : 'V2';
    const rows = lines.map((line,index) => {
      const quantity = cents(line.quantity ?? line.qty ?? 1);
      const price = cents(line.unitPrice ?? line.price);
      return {index,sku:line.sku,origin:line.origin,sector:line.sector === 8 ? 8 : 1,quantity,unitPrice:price,
        subtotal:cents(price * quantity),discount:0,giftCard:0,net:0,iva:0};
    });
    const eligible = rows.map((row) => !discountOrigin || row.origin === discountOrigin ? row.subtotal : 0);
    const discounts = allocate(Math.min(cents(discount),eligible.reduce((a,b) => a + b,0)),eligible);
    const remaining = rows.map((row,index) => !giftOrigin || row.origin === giftOrigin ? row.subtotal - discounts[index] : 0);
    const gifts = allocate(fiscalMode === 'V3' ? Math.min(cents(giftCard),remaining.reduce((a,b) => a + b,0)) : 0,remaining);
    for (const [index,row] of rows.entries()) {
      row.discount = discounts[index];
      row.giftCard = gifts[index];
      row.net = row.subtotal - row.discount - row.giftCard;
    }
    const taxable = rows.map((row) => row.sector === 1 ? row.net : 0);
    const base = taxable.reduce((a,b) => a + b,0);
    const tax = fiscalMode === 'V3' ? Number((BigInt(base) * 13n + 50n) / 100n) : 0;
    allocate(tax,taxable).forEach((iva,index) => { rows[index].iva = iva; });
    return summarize(rows,fiscalMode);
  }
  const forOrigin = (totals,origin) => summarize(totals.rows.filter((row) => row.origin === origin).map((row,index) => ({...row,index})),totals.mode);
  function combine(first,second,origin) {
    return summarize([...first.rows,...second.rows.map((row) => ({...row,origin}))].map((row,index) => ({...row,index})),first.mode);
  }
  function fromSale(sale) {
    return sale.fiscalTotals ?? calculate(sale.lines,{mode:sale.fiscalMode,discount:sale.discount,giftCard:sale.giftCard});
  }
  function breakdown(totals,{showDue = true} = {}) {
    if (totals?.mode !== 'V3') return '';
    const field = (label,value,minus = false) => `<div><dt>${label}</dt><dd class="num">${minus && value ? '− ' : ''}${money(value)}</dd></div>`;
    const details = (section,includeDue = showDue) => field('Subtotal neto',section.subtotal) + field('Descuento',section.discount,true) + field('Gift card',section.giftCard,true) +
      field('Total precio neto',section.net) + field(section.codigoDocumentoSector === 8 ? 'IVA 0 %' : 'IVA 13 %',section.iva) +
      (includeDue ? field('Monto a pagar',section.amountDue) : '');
    const sectorName = (sector) => sector === 8 ? 'Tasa Cero · Sector 8' : 'Compra y Venta · Sector 1';
    const split = totals.sectors.length > 1 ? `<details class="fiscal-sectors"><summary>Ver totales por sector</summary>
      ${totals.sectors.map((section) => `<section><strong>${sectorName(section.codigoDocumentoSector)}</strong><dl>${details(section,true)}</dl></section>`).join('')}</details>` : '';
    const section = totals.sectors.length === 1 ? totals.sectors[0] : totals;
    return `<div class="fiscal-breakdown" aria-label="Totales IVA Transparente"><dl>${details(section)}</dl>${split}</div>`;
  }
  function renderBreakdown(container,totals,options) {
    const previous = container.querySelector('.fiscal-breakdown');
    const expansion = previous?.querySelector('details');
    const html = breakdown(totals,options);
    if (previous && html && Boolean(expansion) === (totals.sectors.length > 1)) {
      const template = document.createElement('template');
      template.innerHTML = html;
      const existing = previous.querySelectorAll('dt,dd');
      const updated = template.content.querySelectorAll('dt,dd');
      if (existing.length === updated.length) {
        existing.forEach((field,index) => { if (field.textContent !== updated[index].textContent) field.textContent = updated[index].textContent; });
        return;
      }
    }
    const focused = document.activeElement === expansion?.firstElementChild;
    const open = expansion?.open;
    container.innerHTML = html;
    const replacement = container.querySelector('details');
    if (replacement) {
      replacement.open = Boolean(open);
      if (focused) replacement.firstElementChild.focus({preventScroll:true});
    }
    const panel = container.firstElementChild;
    if (panel && !previous && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      panel.animate([{opacity:.5,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:170,easing:'ease-out'});
    }
  }
  function recordCharge({id,kind,method,totals,amount = totals?.amountDue,customer,seller,channel,lines = [],documents,reference,split}) {
    const records = charges();
    const lineNames = Object.fromEntries(lines.map(({sku,name}) => [sku,name]));
    persist(chargeKey,[{id,kind,method,amount,totals,customer,seller,channel,lineNames,documents,reference,split,recordedAt:Date.now()},...records.filter((row) => row.id !== id)]);
  }
  const charges = () => storage(chargeKey,[]);

  function mountMode(container,onChange = () => {}) {
    container.innerHTML = `<label class="fiscal-mode-label"><span>Totales</span><select class="field fiscal-mode" aria-label="Modo de totales">
      <option value="V2">V2 · IVA incluido</option><option value="V3">V3 · IVA transparente (demo)</option></select></label>
      <small class="fiscal-mode-note" hidden>V3 usa importes netos de prueba.</small>`;
    const field = container.querySelector('select');
    const note = container.querySelector('small');
    const sync = () => { field.value = mode(); note.hidden = mode() !== 'V3'; };
    field.addEventListener('change',() => { rememberMode(field.value); sync(); onChange(); });
    window.addEventListener('pageshow',(event) => {
      if (!event.persisted) return;
      const stored = storage(modeKey,'V2');
      if (stored === preference) return;
      preference = stored;
      sync();
      onChange();
    });
    sync();
    return sync;
  }
  const toCents = (value) => cents(Math.round(Number(String(value).replace(',','.')) * 100));
  const giftField = (id,value = 0) => `<label class="fiscal-gift" for="${id}">Gift card de prueba (Bs)
    <input id="${id}" name="giftCard" class="field" type="number" min="0" step=".01" inputmode="decimal" placeholder="0,00" value="${value ? value / 100 : ''}"></label>`;
  const api = {mode,rememberMode,mountMode,calculate,forOrigin,combine,fromSale,breakdown,renderBreakdown,recordCharge,charges,toCents,giftField,book};
  if (typeof window !== 'undefined') window.SellerTotals = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
