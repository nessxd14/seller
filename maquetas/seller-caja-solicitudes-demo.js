(() => {
  const key = 'seller-maquetas.caja.solicitudes-metodo';
  const isAdmin = new URLSearchParams(location.search).get('perfil') === 'admin';
  const method = (value) => value.split(' · ')[0];
  function read() {
    try {
      const records = JSON.parse(sessionStorage.getItem(key));
      return Array.isArray(records) ? records.map((record) => record.id ? record : {
        ...record,id:'metodo-' + record.chargeId,type:'method',status:'pending',
      }) : [];
    } catch { return []; }
  }
  function write(records) {
    try {
      sessionStorage.setItem(key,JSON.stringify(records));
    } catch { throw new Error('No se pudo guardar la solicitud. Intenta de nuevo.'); }
  }
  function project(charges,requests = read()) {
    const approved = requests.filter((record) => record.status === 'approved').sort((a,b) => a.resolvedAt - b.resolvedAt);
    return charges.map((charge) => {
      const changes = approved.filter((record) => record.chargeId === charge.id);
      const lastMethod = changes.findLast((record) => record.type === 'method');
      return {...charge,registeredMethod:charge.method,method:lastMethod?.requestedMethod ?? charge.method,
        split:lastMethod ? lastMethod.requestedSplit : charge.split,voided:changes.some((record) => record.type === 'void')};
    });
  }
  function create(charge,type,reason,requestedMethod,requestedSplit) {
    if (isAdmin) throw new Error('Las solicitudes se registran desde el turno del cajero.');
    const records = read();
    if (records.some((record) => record.chargeId === charge.id && record.status === 'pending')) {
      throw new Error('Ya hay una solicitud pendiente para este cobro.');
    }
    if (requestedMethod === 'Pago mixto' && !SellerPaymentsDemo.validSplit(requestedSplit,charge.amount)) {
      throw new Error(SellerPaymentsDemo.splitError);
    }
    const next = {id:crypto.randomUUID(),chargeId:charge.id,type,status:'pending',originalMethod:charge.method,
      originalSplit:charge.split,requestedMethod,requestedSplit,reason,amount:charge.amount,createdAt:Date.now()};
    write([next,...records]);
    return next;
  }
  function resolve(id,status,note) {
    if (!isAdmin) throw new Error('Solo administración puede resolver solicitudes.');
    const records = read();
    const request = records.find((record) => record.id === id && record.status === 'pending');
    if (!request) throw new Error('La solicitud ya fue resuelta.');
    if (status === 'approved') {
      if (request.requestedMethod === 'Pago mixto' && !SellerPaymentsDemo.validSplit(request.requestedSplit,request.amount)) {
        throw new Error('La solicitud no tiene importes por método. Se puede rechazar y enviar una nueva con la distribución.');
      }
      const source = SellerTotals.charges().find((charge) => charge.id === request.chargeId);
      const charge = source && project([source],records)[0];
      if (!charge || charge.voided || method(charge.method) !== method(request.originalMethod) || charge.amount !== request.amount ||
        !SellerPaymentsDemo.sameSplit(charge.split,request.originalSplit)) {
        throw new Error('El cobro cambió desde que se envió la solicitud. Revisa el detalle antes de resolverla.');
      }
    }
    const next = {...request,status,note,resolvedAt:Date.now()};
    write(records.map((record) => record.id === id ? next : record));
    return next;
  }
  window.SellerCashRequestsDemo = {isAdmin,method,read,project,create,resolve};
})();
