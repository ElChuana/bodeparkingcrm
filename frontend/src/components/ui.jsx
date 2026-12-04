// Shared constants used across the app (antd Tag color values)

export const ETAPA_LABEL = {
  NUEVO: 'Nuevo',
  REACTIVADO: 'Reactivado',
  NO_CONTESTA: 'No contesta',
  NO_GUSTO_IA: 'No gustó IA',
  CONTACTO_INICIAL: 'Contacto inicial',
  RECONTACTO_2: 'Recontacto 2',
  RECONTACTO_3: 'Recontacto 3',
  RECONTACTO_4: 'Recontacto 4',
  COTIZACION_ENVIADA: 'Cotización enviada',
  INTERESADO: 'Interesado',
  VISITA_AGENDADA: 'Visita agendada',
  VISITA_REALIZADA: 'Visita realizada',
  SEGUIMIENTO_POST_VISITA: 'Seguimiento post-visita',
  NEGOCIACION: 'Negociación',
  RESERVA: 'Reserva',
  PROMESA: 'Promesa',
  ESCRITURA: 'Escritura',
  ENTREGA: 'Entrega',
  POSTVENTA: 'Postventa',
  PERDIDO: 'Perdido',
}

export const ETAPA_COLOR = {
  NUEVO: 'default',
  REACTIVADO: 'magenta',
  NO_CONTESTA: 'orange',
  NO_GUSTO_IA: 'gold',
  CONTACTO_INICIAL: 'blue',
  RECONTACTO_2: 'geekblue',
  RECONTACTO_3: 'purple',
  RECONTACTO_4: 'volcano',
  COTIZACION_ENVIADA: 'cyan',
  INTERESADO: 'gold',
  VISITA_AGENDADA: 'geekblue',
  VISITA_REALIZADA: 'purple',
  SEGUIMIENTO_POST_VISITA: 'blue',
  NEGOCIACION: 'volcano',
  RESERVA: 'orange',
  PROMESA: 'lime',
  ESCRITURA: 'green',
  ENTREGA: 'success',
  POSTVENTA: 'cyan',
  PERDIDO: 'red',
}

export const MOTIVO_PERDIDA_LABEL = {
  NO_CONTESTA:        'No contesta',
  PRECIO_ALTO:        'Precio alto',
  ELIGIO_COMPETENCIA: 'Eligió competencia',
  NO_CALIFICA_FINANC: 'No califica financ.',
  NO_GUSTO_PRODUCTO:  'No gustó producto',
  PERDIO_INTERES:     'Perdió interés',
  OTRO:               'Otro',
}

export const MOTIVO_PERDIDA_OPTIONS = Object.entries(MOTIVO_PERDIDA_LABEL).map(([value, label]) => ({ value, label }))

// Estado comercial de una unidad para el inventario.
// La unidad solo guarda DISPONIBLE/RESERVADO/VENDIDO/ARRENDADO, así que una
// unidad con promesa o escritura firmada se veía igual que una recién reservada.
// El avance real vive en la venta: se DERIVA de ahí en vez de copiarlo a la
// unidad, porque ese mismo dato ya vive en venta.estado, procesoLegal y
// lead.etapa y se ha desincronizado antes.
export const ESTADO_UNIDAD_LABEL = {
  DISPONIBLE: 'Disponible',
  RESERVADO:  'Reservado',
  PROMESA:    'Promesa',
  ESCRITURA:  'Escriturado',
  VENDIDO:    'Vendido',
  ARRENDADO:  'Arrendado',
}

export const ESTADO_UNIDAD_COLOR = {
  DISPONIBLE: 'green',
  RESERVADO:  'orange',
  PROMESA:    'blue',
  ESCRITURA:  'purple',
  VENDIDO:    'red',
  ARRENDADO:  'cyan',
}

// Orden en que se muestran los contadores y el filtro de estado
export const ESTADOS_UNIDAD = ['DISPONIBLE', 'RESERVADO', 'PROMESA', 'ESCRITURA', 'VENDIDO', 'ARRENDADO']

export const estadoUnidad = (u) => {
  const v = u?.venta
  if (v && v.estado !== 'ANULADO') {
    if (v.estado === 'PROMESA')   return 'PROMESA'
    if (v.estado === 'ESCRITURA') return 'ESCRITURA'
    if (v.estado === 'ENTREGADO') return 'VENDIDO'
  }
  return u?.estado || 'DISPONIBLE'
}

export const ESTADO_VENTA_LABEL = {
  RESERVA:   'Reserva',
  PROMESA:   'Promesa',
  ESCRITURA: 'Escritura',
  ENTREGADO: 'Entregado',
  ANULADO:   'Anulado',
}

export const ESTADO_VENTA_COLOR = {
  RESERVA: 'orange',
  PROMESA: 'blue',
  ESCRITURA: 'purple',
  ENTREGADO: 'green',
  ANULADO: 'red',
}

// Semáforo del resumen legal (IA) recibido desde el proceso externo de correos
export const SEMAFORO_LEGAL = {
  AL_DIA:   { label: 'Al día',    color: 'green',  dot: '#52c41a' },
  ATENCION: { label: 'Atención',  color: 'gold',   dot: '#faad14' },
  ATRASADO: { label: 'Atrasado',  color: 'red',    dot: '#ff4d4f' },
}

export const ROL_LABEL = {
  GERENTE: 'Gerente',
  JEFE_VENTAS: 'Jefe de Ventas',
  VENDEDOR: 'Vendedor',
  BROKER_EXTERNO: 'Broker Externo',
  ABOGADO: 'Abogado',
}
