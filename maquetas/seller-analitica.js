(() => {
  const { $,icon,glyph,escape,normalize,money,channels,button,dataPair,tag,empty,notify,openDialog,segmented,animateContent } = SellerView;
  const {catalog,readState,stockAt} = SellerCatalogDemo;
  const shopLabel = 'Tienda';
  const warehouseLabel = 'Almacén Central';
  const stockLimit = 10;
  const number = new Intl.NumberFormat('es-BO');
  const units = (value) => number.format(value);
  const sum = (rows,value) => rows.reduce((total,row) => total + value(row),0);
  const quantityLabel = (value,one,many = one + 's') => units(value) + ' ' + (value === 1 ? one : many);
  const photo = ({x,y}) => `<span class="product-photo" style="--x:${x}%;--y:${y}%" aria-hidden="true"></span>`;

  function stockRows() {
    const state = readState();
    return catalog.map((item) => {
      const shop = stockAt(state,item,'shop');
      const warehouse = stockAt(state,item,'warehouse');
      return {...item,shop,warehouse,total:shop + warehouse};
    });
  }
  function metrics(target,items) {
    target.innerHTML = items.map(([title,value,name,style = '',description = '']) =>
      `<article class="surface analytics-metric ${style}"><div class="inline">${glyph(name)}<span>${title}</span></div>
        <strong class="num">${value}</strong>${description ? `<small>${description}</small>` : ''}</article>`).join('');
  }

  function inventoryView() {
    const list = $('inventory-list');
    const preview = $('inventory-preview');
    const search = $('query');
    const locationSelect = $('inventory-location');
    const filters = [['all','Todos'],['low','Stock bajo'],['empty','Sin stock']];
    const badges = {available:['Disponible','green'],low:['Stock bajo','amber'],empty:['Sin stock','neutral']};
    let filter = 'all';
    let selected = new URLSearchParams(location.search).get('sku') || '';
    let visible = [];
    const countAt = (row) => row[locationSelect.value === 'all' ? 'total' : locationSelect.value];
    const stockStatus = (row) => countAt(row) <= 0 ? 'empty' : countAt(row) < stockLimit ? 'low' : 'available';
    const statusTag = (row) => tag(...badges[stockStatus(row)]);

    function detail(row) {
      const locations = [[shopLabel,row.shop,'ShoppingBag'],[warehouseLabel,row.warehouse,'Warehouse']];
      return `<div class="inventory-detail"><div class="inventory-profile inline">${photo(row)}<div><strong>${escape(row.name)}</strong>
        <small>${escape(row.sku)} · ${escape(row.pack)}</small></div></div>
        <div class="preview-total"><span>Total disponible</span><strong class="num">${units(row.total)}</strong></div>
        <div><h3>Por ubicación</h3><dl class="stock-locations">${locations.map(([label,value,name]) => `<div><dt>${icon(name)}${label}</dt><dd class="num">${units(value)}</dd>
          <div class="stock-track" aria-hidden="true"><span style="--share:${row.total > 0 ? value / row.total * 100 : 0}%"></span></div></div>`).join('')}</dl></div>
        <dl class="preview-meta">${dataPair('Código de barras',escape(row.code))}</dl></div>`;
    }
    function renderPreview(row) {
      preview.innerHTML = row ? `<header class="surface-head analytics-head"><h2>Detalle de stock</h2>${statusTag(row)}</header>
        <div class="preview-body">${detail(row)}</div>` : empty('Package','Detalle de stock','Selecciona un producto para ver sus ubicaciones.');
    }
    function render() {
      const data = stockRows();
      const scope = locationSelect.selectedOptions[0].textContent;
      const query = normalize(search.value);
      visible = data.filter((row) => (filter === 'all' || stockStatus(row) === filter) && normalize([row.name,row.sku,row.code].join(' ')).includes(query));
      if (!visible.some((row) => row.sku === selected)) selected = visible[0]?.sku || '';
      metrics($('inventory-metrics'),[
        ['Unidades disponibles',units(sum(data,countAt)),'Package','featured',scope],
        ['Productos con stock',units(data.filter((row) => countAt(row) > 0).length),'CircleCheck','good'],
        ['Stock bajo',units(data.filter((row) => stockStatus(row) === 'low').length),'AlertTriangle','warn','De 1 a 9 unidades'],
        ['Sin stock',units(data.filter((row) => stockStatus(row) === 'empty').length),'PackageOpen'],
      ]);
      $('inventory-count').textContent = quantityLabel(visible.length,'producto');
      list.innerHTML = visible.length ? visible.map((row) => `<li><button type="button" class="inventory-row inventory-columns" data-stock-sku="${escape(row.sku)}" aria-pressed="${row.sku === selected}">
        <span class="product-id inline">${photo(row)}<span><strong>${escape(row.name)}</strong><small>${escape(row.sku)}</small></span></span>
        ${[['Tienda',row.shop],['Almacén',row.warehouse],['Total',row.total]].map(([label,value]) =>
          `<span class="inventory-value"><small>${label}</small><b class="num" aria-label="${label}, ${units(value)}">${units(value)}</b></span>`).join('')}
        ${statusTag(row)}${icon('ChevronRight')}</button></li>`).join('') :
        `<li>${empty('Search','Sin productos en esta vista','Prueba con otro nombre, ubicación o filtro.')}</li>`;
      renderPreview(visible.find((row) => row.sku === selected));
    }
    $('transfer-link').insertAdjacentHTML('afterbegin',icon('ArrowLeftRight'));
    segmented($('inventory-filter'),filters,(key) => { filter = key; render(); });
    search.addEventListener('input',render);
    locationSelect.addEventListener('change',render);
    list.addEventListener('click',(event) => {
      const target = event.target.closest('[data-stock-sku]');
      if (!target) return;
      selected = target.dataset.stockSku;
      const row = visible.find((item) => item.sku === selected);
      list.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
      target.setAttribute('aria-pressed','true');
      renderPreview(row);
      if (matchMedia('(max-width:1020px)').matches) openDialog(escape(row.name),escape(row.sku),'Package',detail(row),button('Cerrar','X','','data-close'));
      else animateContent(preview.querySelector('.product-photo'));
    });
    window.addEventListener('pageshow',(event) => { if (event.persisted) render(); });
    render();
  }

  function reportsView() {
    const fiscal = SellerTotals;
    const from = $('report-from');
    const to = $('report-to');
    const exportButton = $('export-report');
    const day = 86400000;
    const bolivia = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/La_Paz'});
    const shortDate = new Intl.DateTimeFormat('es-BO',{day:'numeric',month:'short',timeZone:'UTC'});
    const dateLabel = (value) => value ? shortDate.format(new Date(value + 'T12:00:00Z')) : '—';
    const dateByAge = (age) => bolivia.format(Date.now() - age * day);
    const kinds = [['ventas','Ventas'],['productos','Productos vendidos'],['caja','Caja'],['cotizaciones','Cotizaciones'],
      ['reorden','Analítica de reorden'],['valuacion','Valuación de inventario']];
    const datedKinds = new Set(['ventas','productos','caja','cotizaciones']);
    const names = Object.fromEntries(kinds);
    const sizes = 6;
    const stockParams = {
      'CUA-A4-100':[40,1190], 'PAP-CAR-75':[35,3650], 'LAP-HB-001':[65,145],
      'MAR-PER-N':[30,410], 'PEG-120':[40,540], 'PER-DOB-02':[8,2630],
    };
    const saleExamples = [
      [0,'Lucía','Librería El Estudiante','mayoreo','QR',0,[[0,24],[2,36]]],
      [0,'Rony','Mostrador','retail','Efectivo',0,[[1,3],[3,5]]],
      [1,'Lucía','Colegio San José','institucional','Transferencia',1500,[[1,16],[0,40]]],
      [2,'Rony','Mostrador','retail','Efectivo',0,[[2,6],[4,2]]],
      [3,'Rony','Papelería Trinidad','mayoreo','QR',500,[[1,6],[4,12]]],
      [4,'Lucía','Oficina Central','corporativo','QR',0,[[0,16],[3,12]]],
      [5,'Rony','Mostrador','retail','Efectivo',0,[[1,2],[4,1]]],
      [6,'Lucía','Colegio Santa Ana','institucional','Transferencia',1000,[[0,30],[2,50]]],
    ];
    const demoSales = saleExamples.map(([age,seller,customer,channel,method,discount,items],index) => {
      const date = dateByAge(age);
      const id = `VTA-${date.slice(0,4)}-DEMO-${String(148 - index).padStart(3,'0')}`;
      const lines = items.map(([position,quantity]) => ({sku:catalog[position].sku,quantity,price:catalog[position].prices[channel]}));
      const totals = fiscal.calculate(lines,{discount});
      return {id,date,seller,customer,channel,method,kind:'VTA',totals,amount:totals.amountDue};
    });
    from.value = dateByAge(6);
    to.value = dateByAge(0);
    let kind = 'ventas';
    let page = 1;
    let current;

    function sales() {
      const charges = fiscal.charges().filter((row) => ['VTA','VTD'].includes(row.kind) && Number.isFinite(row.recordedAt))
        .map((row) => ({...row,date:bolivia.format(row.recordedAt),channel:row.channel ?? (row.kind === 'VTD' ? 'retail' : '')}));
      return [...charges,...demoSales].sort((a,b) => b.date.localeCompare(a.date));
    }
    const amountCell = (label,get) => ({label,get,amount:true});
    const field = (label,get) => ({label,get});
    const dateField = (label,key) => ({label,get:(row) => dateLabel(row[key]),exportValue:(row) => row[key]});
    const soldName = (sale,sku) => sale.lineNames?.[sku] || catalog.find((item) => item.sku === sku)?.name ||
      (fiscal.book.sku === sku ? fiscal.book.name : 'Ítem personalizado');
    const rankData = (rows,label,value) => {
      const summary = new Map();
      for (const row of rows) {
        const key = label(row);
        summary.set(key,(summary.get(key) ?? 0) + value(row));
      }
      return [...summary.entries()].sort((a,b) => b[1] - a[1]);
    };
    function periodBars(title,rows,range,format = money) {
      const first = Date.parse(range.from);
      const days = Math.round((Date.parse(range.to) - first) / day) + 1;
      const span = Math.ceil(days / 7);
      const groups = Array.from({length:Math.ceil(days / span)},(_,index) => {
        const start = new Date(first + index * span * day).toISOString().slice(0,10);
        const end = new Date(first + Math.min((index + 1) * span - 1,days - 1) * day).toISOString().slice(0,10);
        return [start,end,0];
      });
      for (const [date,value] of rows) groups[Math.floor((Date.parse(date) - first) / day / span)][2] += value;
      const max = Math.max(1,...groups.map(([, ,value]) => value));
      return `<section class="surface report-chart"><header class="surface-head analytics-head"><h2>${title}</h2></header>
        <ul class="period-bars" style="--days:${groups.length}">${groups.map(([start,end,value]) => {
          const label = dateLabel(start) + (end === start ? '' : ' al ' + dateLabel(end));
          return `<li aria-label="${label}, ${format(value)}" title="${label} · ${format(value)}"><span class="bar-track" aria-hidden="true"><span class="bar"
            style="--bar:${value / max * 100}%;--bar-min:${value > 0 ? 3 : 0}px"></span></span><small aria-hidden="true">${dateLabel(start)}</small></li>`;
        }).join('')}</ul></section>`;
    }
    function rank(title,items,format = money) {
      const max = Math.max(1,...items.map(([,value]) => value));
      return `<section class="surface report-chart"><header class="surface-head analytics-head"><h2>${title}</h2></header>
        <ul class="report-rank">${items.slice(0,5).map(([label,value]) => `<li><div class="inline"><span>${escape(label)}</span><b class="num">${format(value)}</b></div>
          <div class="stock-track" aria-hidden="true"><span style="--share:${value / max * 100}%"></span></div></li>`).join('')}</ul></section>`;
    }

    function saleReport(rows,range) {
      const total = sum(rows,(row) => row.amount);
      return {
        rows,
        columns:[field('Venta',(row) => row.id),dateField('Fecha','date'),field('Vendedor',(row) => row.seller || '—'),
          field('Cliente',(row) => row.customer || '—'),field('Método',(row) => row.method),amountCell('Descuento',(row) => row.totals.discount),
          amountCell('Total',(row) => row.amount)],
        metrics:[['Total vendido',money(total),'Banknote','featured'],['Operaciones',units(rows.length),'ReceiptText'],
          ['Ticket promedio',money(rows.length ? Math.round(total / rows.length) : 0),'ShoppingBag'],['Descuentos',money(sum(rows,(row) => row.totals.discount)),'FileText']],
        visuals:rows.length ? periodBars('Ventas por fecha',rows.map((row) => [row.date,row.amount]),range) +
          rank('Por canal',rankData(rows,(row) => channels[row.channel] || 'Sin canal registrado',(row) => row.amount)) : '',
      };
    }
    function productReport(source) {
      const rows = new Map();
      for (const sale of source) {
        for (const item of sale.totals.rows) {
          const key = `${item.sku}:${sale.channel}`;
          const row = rows.get(key) ?? {name:soldName(sale,item.sku),sku:item.sku,channel:channels[sale.channel] || '—',quantity:0,amount:0};
          row.quantity += item.quantity;
          row.amount += item.net + item.iva;
          rows.set(key,row);
        }
      }
      const items = [...rows.values()].sort((a,b) => b.quantity - a.quantity);
      return {
        rows:items,
        columns:[field('Producto',(row) => row.name),field('SKU',(row) => row.sku || '—'),field('Canal',(row) => row.channel),field('Unidades',(row) => row.quantity),amountCell('Importe',(row) => row.amount)],
        metrics:[['Unidades vendidas',units(sum(items,(row) => row.quantity)),'Package','featured'],['Importe vendido',money(sum(items,(row) => row.amount)),'Banknote'],
          ['Productos vendidos',units(new Set(items.map((row) => row.sku)).size),'ShoppingBag']],
        visuals:items.length ? rank('Más vendidos por cantidad',rankData(items,(row) => row.name,(row) => row.quantity),units) +
          rank('Importe por canal',rankData(items,(row) => row.channel,(row) => row.amount)) : '',
      };
    }
    function cashReport(range) {
      const cashSales = sales().filter((row) => row.method === 'Efectivo');
      const rows = [0,1,3,5,6].map((age,index) => {
        const date = dateByAge(age);
        const opening = 15000;
        const income = sum(cashSales.filter((row) => row.date === date),(row) => row.amount);
        const difference = age === 0 ? null : [0,0,-150,0,0][index];
        return {date,opening,income,difference,closing:difference === null ? null : opening + income + difference,status:difference === null ? 'Abierta' : 'Cerrada'};
      }).filter((row) => row.date >= range.from && row.date <= range.to);
      return {
        rows,
        columns:[field('Caja',() => 'Caja 01'),dateField('Fecha','date'),field('Estado',(row) => row.status),
          amountCell('Apertura',(row) => row.opening),amountCell('Ingresos en efectivo',(row) => row.income),
          amountCell('Cierre contado',(row) => row.closing),amountCell('Diferencia',(row) => row.difference)],
        metrics:[['Ingresos en efectivo',money(sum(rows,(row) => row.income)),'Banknote','featured'],
          ['Turnos',units(rows.length),'Wallet'],['Turnos cerrados',units(rows.filter((row) => row.closing !== null).length),'CircleCheck','good'],
          ['Diferencia de caja',money(sum(rows,(row) => row.difference ?? 0)),'AlertTriangle','warn']],
        visuals:rows.length ? periodBars('Ingresos en efectivo por fecha',rows.map((row) => [row.date,row.income]),range) : '',
      };
    }
    function quoteReport(range) {
      const state = readState();
      const statuses = {draft:'Borrador',issued:'Emitida',converted:'Convertida'};
      const rows = SellerQuotesDemo.records(state).filter((row) => row.createdAt && row.createdAt >= range.from && row.createdAt <= range.to)
        .map((row) => ({...row,statusLabel:statuses[row.status] || row.status,amount:SellerQuotesDemo.amounts(row).amountDue}));
      return {
        rows,
        columns:[field('Cotización',(row) => row.id),dateField('Fecha','createdAt'),field('Cliente',(row) => row.customer?.name || '—'),
          field('Canal',(row) => channels[row.channel] || '—'),field('Estado',(row) => row.statusLabel),dateField('Vigencia','validUntil'),amountCell('Total',(row) => row.amount)],
        metrics:[['Valor cotizado',money(sum(rows,(row) => row.amount)),'FileText','featured'],['Cotizaciones',units(rows.length),'ClipboardList'],
          ['Emitidas',units(rows.filter((row) => row.status === 'issued').length),'FilePenLine'],['Convertidas en pedido',units(rows.filter((row) => row.status === 'converted').length),'CircleCheck','good']],
        visuals:rows.length ? rank('Cotizaciones por estado',rankData(rows,(row) => row.statusLabel,() => 1),units) +
          rank('Valor por canal',rankData(rows,(row) => channels[row.channel] || '—',(row) => row.amount)) : '',
      };
    }
    function stockReport() {
      const recent = sales().filter((row) => row.date >= dateByAge(29));
      const soldPerSku = new Map(rankData(recent.flatMap((row) => row.totals.rows),(item) => item.sku,(item) => item.quantity));
      const rows = stockRows().map((row) => {
        const [point,cost] = stockParams[row.sku] ?? [0,0];
        const sold = soldPerSku.get(row.sku) ?? 0;
        return {...row,point,cost,sold,value:row.total * cost,needed:Math.max(point - row.total,0)};
      });
      const productFields = [field('Producto',(row) => row.name),field('SKU',(row) => row.sku)];
      if (kind === 'reorden') {
        const needing = rows.filter((row) => row.needed > 0).sort((a,b) => b.needed - a.needed);
        return {
          rows,
          columns:[...productFields,field('Stock actual',(row) => row.total),field('Punto de reorden',(row) => row.point),
            field('Vendidas en 30 días',(row) => row.sold),field('Cobertura',(row) => row.sold ? `${Math.floor(row.total / row.sold * 30)} d` : '—'),
            field('Reorden',(row) => row.needed > 0 ? 'Requerido' : 'Al día')],
          metrics:[['Requieren reorden',units(needing.length),'AlertTriangle','featured'],['Unidades hasta el punto de reorden',units(sum(needing,(row) => row.needed)),'Package'],
            ['Productos sin stock',units(rows.filter((row) => row.total === 0).length),'PackageOpen']],
          visuals:needing.length ? rank('Unidades faltantes por producto',needing.map((row) => [row.name,row.needed]),units) : '',
        };
      }
      return {
        rows,
        columns:[...productFields,field('Cantidad',(row) => row.total),amountCell('Costo promedio',(row) => row.cost),
          amountCell('Valor de inventario',(row) => row.value),amountCell('Precio Retail',(row) => row.prices.retail)],
        metrics:[['Valor del inventario',money(sum(rows,(row) => row.value)),'Banknote','featured'],['Unidades disponibles',units(sum(rows,(row) => row.total)),'Package'],
          ['Productos con valor',units(rows.filter((row) => row.value > 0).length),'LayoutGrid']],
        visuals:rank('Valor por ubicación',[[shopLabel,sum(rows,(row) => row.shop * row.cost)],[warehouseLabel,sum(rows,(row) => row.warehouse * row.cost)]]) +
          rank('Mayor valor de inventario',rankData(rows,(row) => row.name,(row) => row.value)),
      };
    }

    function firstCell(value,row) {
      if (kind === 'ventas') return button(escape(value),'','row-detail',`data-sale-id="${escape(row.id)}" aria-label="Ver venta ${escape(row.id)}"`);
      if (kind === 'cotizaciones') return `<a class="analytics-link" href="cotizaciones-rediseno.html?cotizacion=${encodeURIComponent(row.id)}">${escape(value)}</a>`;
      if (kind === 'reorden' || kind === 'valuacion') return `<a class="analytics-link" href="inventario-rediseno.html?sku=${encodeURIComponent(row.sku)}">${escape(value)}</a>`;
      return `<strong>${escape(value)}</strong>`;
    }
    const display = (column,row) => {
      const value = column.get(row);
      return value == null ? '—' : column.amount ? money(value) : typeof value === 'number' ? units(value) : value;
    };
    function renderTable() {
      const {rows,columns} = current;
      const pages = Math.max(1,Math.ceil(rows.length / sizes));
      page = Math.min(page,pages);
      $('report-count').textContent = quantityLabel(rows.length,'registro');
      $('report-table').innerHTML = rows.length ? `<table class="report-table" role="table" aria-labelledby="report-title">
        <thead role="rowgroup"><tr role="row">${columns.map(({label,amount}) => `<th role="columnheader" scope="col"${amount ? ' class="number-col"' : ''}>${label}</th>`).join('')}</tr></thead>
        <tbody role="rowgroup">${rows.slice((page - 1) * sizes,page * sizes).map((row) => `<tr role="row">${columns.map((column,index) =>
          `<td role="cell" data-label="${column.label}"${column.amount ? ' class="number-col num"' : ''}>${index === 0 ? firstCell(display(column,row),row) : escape(display(column,row))}</td>`).join('')}</tr>`).join('')}</tbody></table>` :
        empty('ChartNoAxesColumn','Sin registros para mostrar',datedKinds.has(kind) ? 'Elige otro período para consultar el reporte.' : '');
      $('report-pages').hidden = pages === 1;
      $('report-page-label').textContent = `Página ${page} de ${pages}`;
      $('report-prev').disabled = page <= 1;
      $('report-next').disabled = page >= pages;
    }
    function render() {
      const range = {from:from.value,to:to.value};
      const dated = datedKinds.has(kind);
      const valid = range.from && range.to && range.from <= range.to;
      $('report-dates').hidden = !dated;
      const period = $('report-period');
      period.toggleAttribute('data-invalid',dated && !valid);
      period.innerHTML = dated ? icon(valid ? 'Clock3' : 'AlertTriangle') + (valid ? `Del ${dateLabel(range.from)} al ${dateLabel(range.to)}` :
        'Elige un período válido. La fecha inicial debe ser anterior o igual a la final.') : icon('Package') + 'Existencias al momento de la consulta';
      $('report-title').textContent = names[kind];
      if (dated && !valid) current = {rows:[],metrics:[],visuals:''};
      else if (kind === 'caja') current = cashReport(range);
      else if (kind === 'cotizaciones') current = quoteReport(range);
      else if (!dated) current = stockReport();
      else {
        const rows = sales().filter((row) => row.date >= range.from && row.date <= range.to);
        current = kind === 'ventas' ? saleReport(rows,range) : productReport(rows);
      }
      metrics($('report-metrics'),current.metrics);
      $('report-metrics').hidden = !current.metrics.length;
      $('report-visuals').innerHTML = current.visuals;
      exportButton.disabled = !current.rows.length;
      renderTable();
    }
    function showSale(row) {
      const lines = row.totals.rows.map((line) => {
        const name = soldName(row,line.sku);
        return `<li><div><strong>${escape(name)}</strong><small>${units(line.quantity)} × ${money(line.unitPrice)}</small></div><strong class="num">${money(line.net + line.iva)}</strong></li>`;
      }).join('');
      openDialog(escape(row.id),dateLabel(row.date),'ReceiptText',`<dl class="preview-meta">${dataPair('Cliente',escape(row.customer || '—'))}
        ${dataPair('Vendedor',escape(row.seller || '—'))}${dataPair('Método',escape(row.method))}</dl><div><h3>Productos</h3><ul class="preview-lines">${lines}</ul></div>
        ${fiscal.breakdown(row.totals,{showDue:false})}<div class="preview-total"><span>Total cobrado</span><strong class="num">${money(row.amount)}</strong></div>`,
        button('Cerrar','X','','data-close'));
    }
    function exportReport() {
      const {rows,columns} = current;
      if (!rows.length) return;
      const quote = (value) => {
        const text = String(value ?? '');
        return '"' + (typeof value === 'string' && /^\s*[=+\-@]/.test(text) ? "'" : '') + text.replaceAll('"','""') + '"';
      };
      const body = [columns.map(({label}) => quote(label)).join(','),...rows.map((row) => columns.map((column) => {
        const value = column.exportValue ? column.exportValue(row) : column.get(row);
        return quote(column.amount && value != null ? value / 100 : value);
      }).join(','))].join('\r\n');
      const url = URL.createObjectURL(new Blob(['\uFEFF',body],{type:'text/csv;charset=utf-8'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = `seller-demo-${kind}${datedKinds.has(kind) ? '-' + from.value + '_' + to.value : ''}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url),1000);
      notify('CSV del reporte descargado.');
    }
    exportButton.insertAdjacentHTML('afterbegin',icon('Download'));
    exportButton.addEventListener('click',exportReport);
    $('report-prev').innerHTML = icon('ChevronLeft');
    $('report-next').innerHTML = icon('ChevronRight');
    segmented($('report-tabs'),kinds,(key) => { kind = key; page = 1; render(); });
    [from,to].forEach((input) => input.addEventListener('input',() => { page = 1; render(); }));
    $('report-prev').addEventListener('click',() => { page -= 1; renderTable(); if ($('report-prev').disabled) $('report-next').focus(); });
    $('report-next').addEventListener('click',() => { page += 1; renderTable(); if ($('report-next').disabled) $('report-prev').focus(); });
    $('report-table').addEventListener('click',(event) => {
      const trigger = event.target.closest('[data-sale-id]');
      if (trigger) showSale(current.rows.find((row) => row.id === trigger.dataset.saleId));
    });
    window.addEventListener('pageshow',(event) => { if (event.persisted) render(); });
    render();
  }

  if (document.body.dataset.sellerModule === 'inventario') inventoryView();
  else reportsView();
})();
