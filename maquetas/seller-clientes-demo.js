(() => {
  const documentTypes = {
    CI:'Cédula de identidad', CEX:'Cédula de identidad de extranjero', PAS:'Pasaporte',
    NIT:'Número de identificación tributaria', OD:'Otro documento de identidad',
  };
  const types = {retail:'Minorista',wholesale:'Mayorista',institutional:'Institución / Gobierno',corporate:'Corporativo'};
  const channels = {retail:'retail',wholesale:'mayoreo',institutional:'institucional',corporate:'corporativo'};
  const base = [
    {id:'san-jose',type:'institutional',name:'U.E. San José',documentType:'NIT',documentNumber:'0000000001',conditions:'Crédito',orders:[['PED-00812','02/11',42000],['PED-00836','14/11',22000],['PED-00851','25/11',60000]]},
    {id:'santa-ana',type:'institutional',name:'U.E. Santa Ana',documentType:'NIT',documentNumber:'0000000002',conditions:'Crédito',orders:[['PED-2026-00905','02/12',764000]]},
    {id:'elena-rojas',type:'retail',name:'Elena Rojas',documentType:'CI',documentNumber:'0000000003',orders:[['PED-00852','26/11',8500]]},
    {id:'sofia-mendez',type:'retail',name:'Sofía Méndez',documentType:'CI',documentNumber:'0000000004',orders:[['PED-00854','28/11',16750]]},
    {id:'diego-limpias',type:'retail',name:'Diego Limpias',documentType:'CEX',documentNumber:'DEMO-CEX-01',orders:[]},
    {id:'libreria-estudiante',type:'wholesale',name:'Librería El Estudiante',documentType:'NIT',documentNumber:'0000000005',orders:[['PED-2026-00912','04/12',238000]]},
    {id:'beni',type:'corporate',name:'Distribuidora Beni S.R.L.',documentType:'NIT',documentNumber:'0000000006',conditions:'Crédito',orders:[['PED-2026-00898','29/11',215000]]},
  ];
  const normalize = (text) => String(text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
  const documentKey = (number) => normalize(number).replace(/[^\p{L}\p{N}]/gu,'');
  const validNit = (number) => /^\d+$/.test(String(number ?? '').trim());
  const documentLabel = ({documentType,documentNumber}) => documentNumber ? `${documentType ? documentType + ' · ' : ''}${documentNumber}` : 'Sin documento';
  function directory(state) {
    const result = new Map(base.map((customer) => [customer.id,{type:'retail',conditions:'Contado',...customer}]));
    for (const customer of state.customers ?? []) result.set(customer.id,{type:'retail',conditions:'Contado',...result.get(customer.id),...customer});
    return [...result.values()];
  }
  function saveCustomer(state,customer) {
    state.customers = [...(state.customers ?? []).filter(({id}) => id !== customer.id),customer];
  }
  function validateDocument(customer,requireDocument = false) {
    if (customer.type === 'institutional' && (customer.documentType !== 'NIT' || !validNit(customer.documentNumber))) {
      return ['documentNumber','Ingresa el NIT de la institución. Usa solo números.'];
    }
    if (!requireDocument && !customer.documentNumber && !customer.documentType) return null;
    if (!Object.hasOwn(documentTypes,customer.documentType)) return ['documentType','Elige el tipo de documento.'];
    if (!documentKey(customer.documentNumber)) return ['documentNumber','Ingresa el número de documento.'];
    if (customer.documentType === 'NIT' && !validNit(customer.documentNumber)) return ['documentNumber','El NIT debe contener solo números.'];
    return null;
  }
  function documentExists(state,customer) {
    return Boolean(customer.documentNumber && directory(state).some((item) => item.id !== customer.id &&
      item.documentType === customer.documentType && documentKey(item.documentNumber) === documentKey(customer.documentNumber)));
  }
  function matches(customer,query) {
    const text = normalize([customer.name,customer.documentType,customer.phone,customer.email].filter(Boolean).join(' '));
    const number = documentKey(customer.documentNumber);
    return normalize(query).split(/\s+/).every((term) => text.includes(term) || (documentKey(term) && number.includes(documentKey(term))));
  }
  function paymentsFor(state,customer) {
    if (!customer) return [];
    const originalName = base.find(({id}) => id === customer.id)?.name;
    return (state.accountPayments ?? []).filter((payment) => payment.customerId ? payment.customerId === customer.id : originalName && payment.customer === originalName);
  }
  function pendingOrders(state,customer,history = paymentsFor(state,customer)) {
    if (!customer) return [];
    const fromQuotes = (state.quoteOrders ?? []).filter(({customerId}) => customerId === customer.id)
      .sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
      .map(({id,date,total}) => [id,date.slice(8,10) + '/' + date.slice(5,7),total]);
    return [...(customer.orders ?? []),...fromQuotes].map(([id,date,balance]) => {
      const paidAtOrder = (state.orderCollections?.[id] ?? []).reduce((sum,entry) => sum + Math.round(entry.amount * 100),0);
      const paidAtAccount = history.reduce((sum,payment) => sum + (payment.allocations?.find((item) => item.id === id)?.applied || 0),0);
      return {id,date,balance:balance - paidAtOrder - paidAtAccount};
    }).filter(({balance}) => balance > 0);
  }
  function account(state,customer) {
    const history = paymentsFor(state,customer);
    const orders = pendingOrders(state,customer,history);
    return {pending:orders.reduce((sum,order) => sum + order.balance,0),credit:history.reduce((sum,payment) => sum + (payment.credit || 0),0),
      count:orders.length,hasActivity:Boolean(customer.orders?.length || history.length || orders.length)};
  }
  window.SellerCustomersDemo = {documentTypes,types,channels,directory,saveCustomer,validNit,validateDocument,documentExists,documentLabel,matches,paymentsFor,pendingOrders,account};
})();
