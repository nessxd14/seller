(() => {
  // Selección por descripción. Los códigos paramétricos se obtienen del catálogo sincronizado del SIN.
  const catalog = {
    'Unidades y empaque': {
      'UNIDAD (BIENES)': ['Para un artículo físico que se vende individualmente.', '1 cuaderno A4 o 3 engrapadoras sueltas.'],
      PIEZAS: ['Para componentes o artículos sueltos que se cuentan pieza por pieza.', '20 broches metálicos sueltos para archivador.'],
      PAR: ['Para dos piezas que normalmente se venden juntas. Cada par cuenta como una presentación.', '2 pares de sujetalibros, 4 piezas en total.'],
      JUEGO: ['Para piezas complementarias que se usan juntas en una misma tarea.', '1 juego geométrico con regla, escuadras y transportador.'],
      CONJUNTO: ['Para artículos coordinados que se venden juntos como una presentación.', '1 conjunto de escritorio con portalápices, bandeja y organizador.'],
      KIT: ['Para materiales y accesorios reunidos para completar una actividad.', '1 kit de encuadernación con tapas, anillos y perforadora.'],
      SET: ['Para un surtido que el proveedor presenta como una sola referencia comercial.', '1 set de 12 marcadores punta pincel en colores distintos.'],
      PACK: ['Para una presentación comercial que agrupa una cantidad fija de artículos.', '1 pack promocional de 3 cuadernos A5.'],
      PAQUETE: ['Para artículos agrupados en un envoltorio. Indica en la presentación cuántos contiene.', '2 paquetes de 25 etiquetas autoadhesivas.'],
      CAJA: ['Para artículos cuyo precio corresponde a una caja completa.', '1 caja de 12 bolígrafos azules.'],
      CARTONES: ['Para embalajes de cartón que se contabilizan completos. Indica qué contiene cada uno.', '2 cartones de notas adhesivas, con 24 bloques por cartón.'],
      BOLSA: ['Para material entregado y vendido en una bolsa completa.', '1 bolsa con 100 cuentas para manualidades.'],
      BULTO: ['Para un agrupamiento de despacho vendido completo, con varios empaques interiores.', '1 bulto con 10 paquetes de vasos para pintura.'],
      FARDO: ['Para un conjunto de material atado o prensado vendido como una sola presentación.', '1 fardo de 25 láminas de cartón gris atadas.'],
      DISPLAY: ['Para un exhibidor comercial vendido con todos los artículos que trae.', '1 display de mostrador con 24 correctores en cinta.'],
      ESTUCHE: ['Para artículos vendidos con su funda o recipiente protector.', '1 estuche con 6 rotuladores calibrados.'],
      BLISTER: ['Para una presentación sellada en plástico moldeado sobre un soporte.', '1 blíster con 2 gomas de borrar.'],
      TIRA: ['Para artículos o secciones unidos en una banda que se vende completa.', '1 tira con 10 etiquetas de precio precortadas.'],
      BANDEJA: ['Para artículos agrupados sobre una bandeja que se vende como una presentación.', '1 bandeja con 24 frascos pequeños de témpera.'],
      SOBRES: ['Para sobres que se cobran por pieza. Si el precio es por la caja cerrada, elige CAJA.', '10 sobres kraft tamaño oficio vendidos sueltos.'],
    },
    'Papel y formatos': {
      RESMA: ['Para papel vendido por resma. Una resma de papel bond suele tener 500 hojas.', '2 resmas de papel bond carta de 500 hojas cada una.'],
      HOJA: ['Para papel o material plano cuyo precio se cobra por cada hoja.', '10 hojas A4 de acetato transparente.'],
      PLIEGO: ['Para papel o cartulina vendidos en su formato grande, antes de recortar.', '3 pliegos de cartulina de 50 × 65 cm.'],
      CUARTILLA: ['Para papel cortado a un cuarto del pliego de referencia. Indica las medidas de corte cuando corresponda.', '25 cuartillas de cartulina cortadas para invitaciones.'],
      ROLLO: ['Para material enrollado vendido entero, con una longitud definida en su presentación.', '1 rollo de papel kraft de 10 m.'],
      BOBINAS: ['Para material enrollado sobre un núcleo, generalmente para equipos de etiquetado o impresión.', '2 bobinas de etiquetas térmicas de 500 etiquetas cada una.'],
    },
    Agrupaciones: {
      DOCENA: ['Para grupos de 12 artículos iguales.', '2 docenas de lápices, 24 lápices en total.'],
      GRUESA: ['Para grupos de 12 docenas, equivalentes a 144 piezas.', '1 gruesa de lápices de grafito, 144 lápices en total.'],
      'CIENTO DE UNIDADES': ['Para lotes de 100 artículos iguales.', '3 cientos de tarjetas, 300 tarjetas en total.'],
      MILLARES: ['Para lotes de 1.000 artículos iguales.', '2 millares de volantes impresos, 2.000 volantes en total.'],
    },
    'Dimensiones y peso': {
      METRO: ['Para material cortado que se cobra por metro de longitud.', '3 m de cinta para encuadernar.'],
      'METRO CUADRADO': ['Para material cuyo precio se calcula por superficie.', '2 m² de vinilo adhesivo para rotulación.'],
      'CENTIMETRO LINEAL': ['Para tramos cortos cuyo precio se calcula por centímetro de longitud.', '30 cm de cinta autoadhesiva cortada de un rollo.'],
      'CENTIMETRO CUADRADO': ['Para superficies pequeñas cuyo precio se calcula por cm².', '60 cm² de vinilo para un recorte de 6 × 10 cm.'],
      MILIMETRO: ['Para cobros por tramos de longitud expresados en milímetros.', '80 mm de tira imantada cortada a medida.'],
      PULGADAS: ['Para material cuyo precio se cobra por pulgada de longitud.', '12 pulgadas de cinta decorativa de corte.'],
      GRAMO: ['Para pequeñas cantidades de material vendido por peso.', '50 g de brillantina vendida a granel.'],
      KILOGRAMO: ['Para material vendido por peso en kilogramos.', '2 kg de papel picado para relleno.'],
    },
    'Líquidos y recipientes': {
      LITRO: ['Para líquidos vendidos por volumen en litros.', '2 L de pegamento blanco a granel.'],
      MILILITRO: ['Para volúmenes pequeños que se cobran por mililitro. Cuando se cobra el envase entero, usa su presentación.', '50 ml de tinta de recarga a granel.'],
      FRASCO: ['Para líquidos o polvos cuyo precio corresponde al frasco completo.', '1 frasco de tinta para sellos de 30 ml.'],
      BOTELLAS: ['Para líquidos vendidos por cada botella completa.', '2 botellas de cola blanca de 500 ml.'],
      'MINI BOTELLA': ['Para líquidos vendidos en botellas pequeñas, como muestras o recargas.', '1 mini botella de tinta para estilográfica de 5 ml.'],
      'BIDÓN': ['Para líquidos vendidos en un recipiente de mayor capacidad, por lo general con asa.', '1 bidón de pegamento escolar de 5 L.'],
      POMO: ['Para productos vendidos en un envase flexible que se aprieta para aplicar el contenido.', '1 pomo de adhesivo de contacto de 50 g.'],
      POTE: ['Para productos vendidos en un recipiente de boca ancha, normalmente con tapa.', '1 pote de témpera de 250 ml.'],
      BALDE: ['Para productos vendidos en un recipiente grande con asa.', '1 balde de cola para encuadernación de 4 kg.'],
      LATAS: ['Para productos cuyo precio corresponde a cada recipiente metálico cerrado.', '2 latas de barniz para manualidades de 250 ml.'],
      TUBO: ['Para productos cuyo precio corresponde a un envase tubular completo.', '1 tubo de pegamento en barra de 21 g.'],
      SACHET: ['Para dosis o recargas selladas en envoltorios flexibles pequeños.', '3 sachets de brillantina de 5 g.'],
      AEROSOL: ['Para productos vendidos en un envase presurizado que pulveriza el contenido.', '1 aerosol de adhesivo reposicionable de 400 ml.'],
    },
    Servicios: {
      'UNIDAD (SERVICIOS)': ['Para un trabajo cobrado como servicio completo. Registra cantidad 1 y el precio total del trabajo.', '1 servicio de plastificado de 20 credenciales.'],
    },
  };
  const groups = Object.fromEntries(Object.entries(catalog).map(([group,items]) => [group,Object.keys(items)]));
  const values = Object.values(groups).flat();
  const descriptions = Object.assign({},...Object.values(catalog));
  const bases = {'PAP-CAR-75':'RESMA','PEG-120':'FRASCO'};
  const unitFor = (sku) => bases[sku] || 'UNIDAD (BIENES)';
  window.SellerUnitsDemo = {groups,values,descriptions,unitFor};
})();
