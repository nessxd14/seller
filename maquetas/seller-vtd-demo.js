(() => {
  const key = 'seller-maquetas.vtd.v1';
  let fallback = [];

  function list() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      return Array.isArray(saved) ? saved : fallback;
    } catch {
      return fallback;
    }
  }

  function save(sale) {
    const entries = list().filter((entry) => entry.id !== sale.id);
    fallback = [sale, ...entries].sort((left, right) => right.id.localeCompare(left.id));
    try { sessionStorage.setItem(key, JSON.stringify(fallback)); }
    catch { /* La venta sigue disponible en esta página. */ }
    return sale;
  }

  function request({ lines, customer, created, paid = 0, method, verification = false, fiscalMode, fiscalTotals, giftCard, settled }) {
    const number = list().reduce((highest, sale) => Math.max(highest, Number(sale.id.split('-').at(-1))), 147) + 1;
    return save({
      id: 'VTD-2026-' + String(number).padStart(5, '0'),
      lines,
      customer,
      created,
      age: 0,
      stage: 'requested',
      shared: true,
      paid,
      method,
      verification,
      fiscalMode,
      fiscalTotals,
      giftCard,
      settled,
    });
  }

  function renderQr(canvas, id) {
    const { size, data } = window.sellerQrMatrix('CATION-DEMO:' + id);
    const border = 4;
    const scale = 6;
    canvas.width = canvas.height = (size + border * 2) * scale;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#153d2d';
    for (let row = 0; row < size; row += 1) {
      for (let column = 0; column < size; column += 1) {
        if (data[row * size + column]) {
          context.fillRect((column + border) * scale, (row + border) * scale, scale, scale);
        }
      }
    }
  }

  window.SellerVtdDemo = { list, find: (id) => list().find((sale) => sale.id === id), request, save, renderQr };
})();
