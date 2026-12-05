(() => {
  const catalog = [
    { sku:'CUA-A4-100', code:'7770000001018', name:'Cuaderno espiral A4', pack:'100 hojas · Unidad', prices:{retail:1850,mayoreo:1640,institucional:1710,corporativo:1750}, shop:32, warehouse:92, frequent:true, x:0, y:0 },
    { sku:'PAP-CAR-75', code:'7770000001025', name:'Papel bond carta', pack:'500 hojas · Resma', prices:{retail:5300,mayoreo:4800,institucional:4950,corporativo:5100}, shop:12, warehouse:84, frequent:true, x:50, y:0 },
    { sku:'LAP-HB-001', code:'7770000001032', name:'Lápiz grafito HB', pack:'Con borrador · Unidad', prices:{retail:250,mayoreo:190,institucional:210,corporativo:220}, shop:64, warehouse:120, frequent:true, x:100, y:0 },
    { sku:'MAR-PER-N', code:'7770000001049', name:'Marcador permanente negro', pack:'Punta redonda · Unidad', prices:{retail:650,mayoreo:540,institucional:575,corporativo:610}, shop:19, warehouse:43, x:0, y:100 },
    { sku:'PEG-120', code:'7770000001056', name:'Pegamento escolar', pack:'120 ml · Frasco', prices:{retail:850,mayoreo:720,institucional:760,corporativo:810}, shop:0, warehouse:38, x:50, y:100 },
    { sku:'PER-DOB-02', code:'7770000001063', name:'Perforadora de dos huecos', pack:'Metálica · Unidad', prices:{retail:4200,mayoreo:3600,institucional:3900,corporativo:4000}, shop:0, warehouse:0, x:100, y:100 },
  ];
  const emptySale = () => ({ rows:{}, warehouseRows:{}, vtdId:'', channel:'retail', customer:'', customerId:'', seller:'', discount:0 });
  const freshState = () => ({
    sale:{...emptySale(),rows:{'CUA-A4-100':2,'PAP-CAR-75':1}}, suspended:[], drafts:[],
    stock:Object.fromEntries(catalog.map((item) => [item.sku,item.shop])), nextNumber:822,
  });
  const storageKey = 'seller-maquetas.venta.v1';
  function readState() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey));
      if (!saved?.sale?.rows || !Array.isArray(saved.suspended) || !saved.stock || !Number.isInteger(saved.nextNumber)) return freshState();
      saved.sale = { ...emptySale(),...saved.sale };
      saved.suspended = saved.suspended.map((sale,index) => ({ ...emptySale(),...sale,
        suspension:sale.suspension || {id:'guardada-' + index} }));
      saved.drafts = Array.isArray(saved.drafts) ? saved.drafts.map((draft,index) => ({
        ...draft, id:draft.id || "guardado-" + index, sale:{...emptySale(),...draft.sale},
      })) : [];
      saved.customers = Array.isArray(saved.customers) ? saved.customers : [];
      return saved;
    } catch {
      return freshState();
    }
  }

  function writeState(state) {
    try { sessionStorage.setItem(storageKey,JSON.stringify(state)); return true; }
    catch { return false; }
  }

  const stockAt = (state,item,location) => location === 'warehouse' ? state.warehouseStock?.[item.sku] ?? item.warehouse : state.stock[item.sku] ?? item.shop;
  const suspendSnapshot = (sale,totals) => ({...structuredClone(sale),suspension:{id:crypto.randomUUID(),savedAt:Date.now(),totals}});
  const resumeSnapshot = ({suspension,...sale}) => sale;
  function lineSettings(sale,sku,origin) {
    return sale.lineEdits?.[origin]?.[sku] ?? {};
  }
  function saleLines(sale,items,origin) {
    const rows = origin === 'warehouse' ? sale.warehouseRows : sale.rows;
    const source = origin === 'shop' ? [...items,...Object.values(sale.customItems ?? {})] : items;
    return source.filter((item) => rows[item.sku] > 0).map((item) => {
      const settings = lineSettings(sale,item.sku,origin);
      const factor = settings.factor ?? 1;
      const basePrice = item.prices?.[sale.channel] ?? item.prices?.retail;
      const presentation = settings.presentation ?? item.presentation;
      return {...item,origin,quantity:rows[item.sku],price:settings.price ?? (item.custom ? item.price : basePrice * factor),
        factor,unit:settings.unit ?? item.unit ?? window.SellerUnitsDemo?.unitFor(item.sku),presentation,
        pack:presentation || (item.custom ? '' : item.pack)};
    });
  }
  const stockDemand = (line) => line.quantity * (line.factor ?? 1);
  window.SellerCatalogDemo = {catalog,emptySale,readState,writeState,stockAt,suspendSnapshot,resumeSnapshot,lineSettings,saleLines,stockDemand};
})();
