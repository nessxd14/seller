# Kit de interfaz de Seller (`src/ui`)

Recreación en React + TypeScript de la maqueta del rediseño (`maquetas/*.html`, dic 2026).
Trae **las 13 pantallas de la maqueta**: Venta, Suspendidas, Borradores, Cotizaciones (bandeja y editor),
Pedidos (con la vista Online en lista o tablero), Venta Directa, Clientes, Productos, Inventario,
Traslados, Caja, Reportes y Configuración, con sus diálogos principales. Pagos y Comisiones no estaban
en la maqueta y siguen con su pantalla actual.

Vista previa: `npm run dev` y abrir **`/maqueta`** (Venta), **`/maqueta/caja`**, **`/maqueta/pedidos`**,
**`/maqueta/venta-directa`**… (una ruta por módulo). Usa datos de
demostración, no pide sesión y carga la app real con todas sus hojas de estilo, así que lo que se
ve ahí es lo que se verá en producción. En builds de producción solo aparece con `VITE_MAQUETA=1`.

## Por qué existe

La maqueta es HTML y JS sueltos con sus propias clases (`.btn`, `.cart`, `.modal`, `.toast`…).
El Seller carga ~60 hojas globales desde `src/main.tsx` que usan esos mismos nombres y además fijan
cosas como `html,body,#root{overflow:hidden}` o `body{min-width:1280px}`. Por eso, al pasar la
maqueta a mano, cada pantalla peleaba con estilos viejos. El kit resuelve eso de raíz:

1. **Aislado.** Todo cuelga de `[data-seller-ui]` (lo pone `SellerShell`). Los tokens son `--sx-*`
   y no se mezclan con `--orange`, `--line`, `--muted`… del POS viejo.
2. **CSS Modules.** Cada componente tiene su `*.module.css`; las clases llevan hash y no chocan
   con nada. La única hoja global es `base.css`, acotada a `[data-seller-ui]`.
3. **Vistas tontas.** Las vistas reciben datos ya calculados y callbacks por props. No importan
   `PosContext`, `CashSessionContext`, servicios ni Supabase. Así se pueden probar y revisar solas.

## Mapa

```
src/ui/
  index.ts            entrada única: import { SellerShell, VentaView, … } from '../ui'
  tokens.css          variables --sx-* (colores, radios, sombras)
  base.css            reset acotado + arreglo de html/body/#root cuando el kit está montado
  format.ts           money() en centavos, plural(), horas en America/La_Paz, cx()
  primitives/         Button, SplitButton (menú popover), Badge, Glyph, Surface, SurfaceHead,
                      EmptyState, TotalCard, TotalBand, MetricCard, DataPair, Notice,
                      SearchField, SelectField, PrefixSelect, TextInput, Control, QtyStepper,
                      Segmented, Dialog, Toast, useToast
  shell/              SellerShell (barra lateral + barra superior + barra inferior en celular),
                      PageHeader, navigation.ts (ModuleKey = nombres de módulo de PosPage)
  shared/             Tray (TrayLayout, TrayPanel, RecordRow, TableList, celdas, KeyValues,
                      LineItems, StatusTiles, RankBars, ColumnBars, DataTable, Pager, Kpi) y
                      Forms (FormPair, FormSection, TextArea, ChoiceCards, ConfirmDialog)
  venta/              VentaView, CatalogPanel, ProductCard, CartPanel, CheckoutDialog, types.ts
  caja/               CajaView, CashCountForm, CloseShiftDialog, AuditDialog, types.ts
  comercial/          SuspendidasView, BorradoresView, CotizacionesView, QuoteEditorView,
                      ClientesView, CustomerFormDialog, types.ts
  pedidos/            PedidosView (Todos/Online/Retail/Wholesale), OrderDetailDialog,
                      OrderDocumentsDialog, OrderActionDialog, types.ts
  venta-directa/      VentaDirectaView, VtdAdjustDialog, VtdDeliveryDialog, VtdTicketDialog,
                      NewVtdDialog, types.ts (el cobro usa CheckoutDialog de venta/)
  operaciones/        ProductosView, ProductSheetDialog, InventarioView, TrasladosView,
                      TransferRequestDialog, ReportesView, ConfiguracionView, types.ts
  demo/               MaquetaApp (rutas /maqueta/*), un *Demo.tsx por pantalla, data.ts, img/
  __tests__/          pruebas de las piezas
```

`demo/` es solo para la vista previa: **no se importa desde el código de producción**. Sirve de
ejemplo de cómo armar las props.

## Reglas para quien conecte o extienda el kit (personas y agentes)

- **No** importar contextos, servicios, `featureFlags` ni Supabase dentro de `src/ui`. Si una vista
  necesita un dato, se agrega a sus props.
- **No** usar clases de las hojas viejas (`.modal`, `.primary-button`, `.cart-item`…) dentro del kit,
  ni clases de `maquetas/*.css`. Si falta una pieza, se crea en `primitives/` con su módulo CSS.
- **No** agregar hojas globales a `src/main.tsx` para el rediseño. Estilos nuevos = `*.module.css`.
- Colores, radios y sombras solo con `var(--sx-…)`. Si hace falta un tono nuevo, va a `tokens.css`.
- Montos siempre en **centavos** (enteros). Fechas y horas se formatean fuera o con `format.ts`.
- Controles táctiles: en ≤620 px todo botón y campo mide al menos 44 px (`--sx-touch`).
- Los nombres de módulo (`ModuleKey`) son exactamente los de `activeModule` en `PosPage`.
- Las piezas con comportamiento (no solo estilo) llevan una prueba en `__tests__/`.

## Cómo se conecta (resumen; el detalle va en el brief de integración)

1. En `PosPage`, el escritorio deja de renderizar `.app-shell.pos-root` + `PosSidebar` + `PosHeader`
   y pasa a `<SellerShell active={activeModule} onNavigate={navigate} isEnabled={…}>`.
   `isEnabled` = `moduloHabilitado(m) && PERMISOS_MODULO[m](session)`.
2. `activeModule === 'Venta'` renderiza `<VentaView>` con props armadas desde `PosContext`
   (catálogo, carrito, modos VTD/Traslado) en lugar de `DesktopSale` + `CartPanel` viejo.
   Los modales existentes (editor de línea, cliente, PagoModal, ticket) se siguen usando tal cual;
   solo se disparan desde los callbacks del kit. El cobro pasa a `CheckoutDialog`.
3. `activeModule === 'Caja'` renderiza `<CajaView>` con datos de `CashSessionContext` y
   `turnoService`; cierre y arqueo usan `CloseShiftDialog` y `AuditDialog`.
4. El resto, pantalla por pantalla, con el mismo patrón: un contenedor nuevo que arma las props desde
   el código actual (página + servicios) y renderiza la vista del kit. Los `*Demo.tsx` muestran qué
   props necesita cada vista. Pagos y Comisiones siguen con su pantalla actual dentro del `SellerShell`.

## Qué cambió respecto de la maqueta HTML

- **Celular:** las 13 opciones arriba se reemplazaron por una barra inferior (Venta, Pedidos, Caja,
  Más) y una hoja «Módulos». Libera la pantalla y queda al alcance del pulgar.
- **Carrito:** la ayuda «Alt + clic para VTD · Ctrl + clic para eliminar…» ya no está a la vista.
  Cada línea tiene un botón Editar con menú (Editar, Pasar a VTD/Tienda, Quitar); los atajos
  siguen funcionando y se explican en el tooltip.
- **Ítem personalizado:** el «+» escondido que asomaba por el borde del carrito ahora es un botón
  visible bajo las líneas.
- **Barra lateral:** incluye Pagos y Comisiones, que existen en el Seller real.
- **Tablas (Pedidos, Venta Directa, Productos, Inventario):** la fila entera se elige con un botón que la
  cubre; el botón de adjuntos o de comprobante queda encima. En la maqueta eran botones dentro de botones.
- **Reportes:** una sola vista genérica (`ReportesView`) que recibe pestaña, rango, KPIs, gráficos y tabla;
  cada reporte es solo datos.
- **Métricas en celular:** de 2 en 2 y más compactas, para que la bandeja aparezca antes.
