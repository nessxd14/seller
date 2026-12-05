(() => {
  const localDay = (offset = 0) => new Intl.DateTimeFormat('sv-SE',{timeZone:'America/La_Paz'}).format(new Date(Date.now() + offset * 86400000));
  const demoAge = {'COT-2026-00455':1,'COT-2026-00454':3,'COT-2026-00453':5};
  const withDemoDates = (rows) => rows.map((row) => row.createdAt || !Object.hasOwn(demoAge,row.id) ? row : {...row,createdAt:localDay(-demoAge[row.id])});
  function records(state) {
    if (Array.isArray(state.quotes)) return withDemoDates(state.quotes);
    const clients = SellerCustomersDemo.directory(state);
    const client = (id) => clients.find((record) => record.id === id);
    return withDemoDates([
      {id:'COT-2026-00455',status:'converted',orderId:'PED-2026-00905',customer:client('santa-ana'),channel:'institucional',
        subject:'Material escolar gestión 2027',unit:'Dirección Administrativa',responsible:'Rosa Ibáñez',condition:'Crédito',validUntil:localDay(6),lines:[{sku:'PAP-CAR-75',quantity:20,price:4950}]},
      {id:'COT-2026-00454',status:'issued',customer:client('libreria-estudiante'),channel:'mayoreo',
        subject:'Reposición de papelería',unit:'',responsible:'',condition:'Contado',validUntil:localDay(5),lines:[{sku:'CUA-A4-100',quantity:12,price:1640}]},
      {id:'COT-2026-00453',status:'draft',customer:client('san-jose'),channel:'institucional',
        subject:'Útiles para dirección académica',unit:'Dirección Académica',responsible:'',condition:'Crédito',validUntil:localDay(7),lines:[{sku:'LAP-HB-001',quantity:30,price:210}]},
    ]);
  }
  const amounts = (record) => record.fiscalTotals ?? SellerTotals.calculate(record.lines,
    {mode:record.fiscalMode,discount:record.discount,giftCard:record.giftCard});
  window.SellerQuotesDemo = {records,amounts,localDay};
})();
