(() => {
  const digitalMethods = ['QR','Transferencia'];
  const money = (value) => 'Bs ' + (value / 100).toLocaleString('es-BO',{minimumFractionDigits:2,maximumFractionDigits:2});
  function cents(value) {
    const text = String(value ?? '');
    if (!/^(?:\d+(?:[.,]\d{1,2})?|[.,]\d{1,2})$/.test(text)) return null;
    const number = Math.round(Number(text.replace(',','.')) * 100);
    return Number.isSafeInteger(number) ? number : null;
  }
  const validSplit = (split,total) => Boolean(split && Number.isSafeInteger(split.cash) && Number.isSafeInteger(split.digital) &&
    split.cash > 0 && split.digital > 0 && split.cash + split.digital === total && digitalMethods.includes(split.digitalMethod));
  function readSplit(data,total) {
    const split = {cash:cents(data.get('cash')),digital:cents(data.get('digital')),digitalMethod:data.get('digitalMethod')};
    return validSplit(split,total) ? split : null;
  }
  function mount(container,total,{withReceived = false,initial,feedbackId} = {}) {
    const preset = validSplit(initial,total) ? initial : null;
    const field = (label,name,value,required = true) => `<label>${label}<input class="field" type="number" name="${name}"
      inputmode="decimal" min="0" step=".01" value="${value / 100}"${required ? ' required' : ''}></label>`;
    container.innerHTML = `<div class="mixed-payment">
      <div class="mixed-payment-fields">
        <label>Medio digital<select class="field" name="digitalMethod">${digitalMethods.map((method) =>
          `<option${preset?.digitalMethod === method ? ' selected' : ''}>${method}</option>`).join('')}</select></label>
        ${field('Efectivo (Bs)','cash',preset?.cash ?? 0)}
        ${field('Monto digital (Bs)','digital',preset?.digital ?? total)}
      </div>
      <p class="mixed-payment-hint">Al editar un importe, el otro se ajusta para completar el total.</p>
      ${withReceived ? `<div class="mixed-payment-fields mixed-payment-received">
        ${field('Recibido en efectivo (Bs)','received',preset?.cash ?? 0,false)}
        <div class="mixed-payment-value"><span>Cambio en efectivo</span><strong class="num" data-mixed-change></strong></div>
      </div>` : ''}
      <div class="mixed-payment-value"><span>Suma del pago</span><strong class="num" data-mixed-sum${feedbackId ? ` id="${feedbackId}"` : ''}></strong></div>
    </div>`;
    const cash = container.querySelector('[name="cash"]');
    const digital = container.querySelector('[name="digital"]');
    const received = container.querySelector('[name="received"]');
    const sum = container.querySelector('[data-mixed-sum]');
    const change = container.querySelector('[data-mixed-change]');
    let anchor = cash;
    let receivedEdited = false;

    function refresh() {
      cash.max = digital.max = total / 100;
      const target = anchor === cash ? digital : cash;
      const part = cents(anchor.value);
      target.value = part != null && part <= total ? (total - part) / 100 : '';
      const cashPart = cents(cash.value);
      sum.textContent = money((cashPart ?? 0) + (cents(digital.value) ?? 0));
      if (received) {
        if (!receivedEdited) received.value = (cashPart ?? 0) / 100;
        const cashGiven = received.value === '' ? cashPart : cents(received.value);
        change.textContent = cashPart == null || cashGiven == null || cashGiven < cashPart ? '—' : money(cashGiven - cashPart);
      }
    }
    for (const field of [cash,digital]) field.addEventListener('input',() => { anchor = field; refresh(); });
    received?.addEventListener('input',() => { receivedEdited = true; refresh(); });
    refresh();
    return (amount) => { if (total !== amount) { total = amount; refresh(); } };
  }
  const parts = (charge) => validSplit(charge.split,charge.amount) ?
    [['Efectivo',charge.split.cash],[charge.split.digitalMethod,charge.split.digital]] : [[charge.method.split(' · ')[0],charge.amount]];
  const sameSplit = (first,second) => first?.cash === second?.cash && first?.digital === second?.digital &&
    first?.digitalMethod === second?.digitalMethod;
  const splitError = 'Ingresa un importe mayor que cero en cada medio. Ambos deben sumar el total.';
  window.SellerPaymentsDemo = {validSplit,readSplit,mount,parts,sameSplit,splitError};
})();
