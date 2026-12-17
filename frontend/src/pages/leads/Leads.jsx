import React, { useState, useRef, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  Button, Modal, Form, Input, Select, Tag, Table, Spin, Tooltip,
  Typography, Space, Card, App, Segmented, Drawer,
  Timeline, Descriptions, Divider, Avatar, DatePicker,
  InputNumber, Checkbox
} from 'antd'
import {
  PlusOutlined, AppstoreOutlined, UnorderedListOutlined,
  PhoneOutlined, MailOutlined, CalendarOutlined, ArrowRightOutlined,
  EditOutlined, MessageOutlined, ClockCircleOutlined, FilterOutlined,
  UserSwitchOutlined, CloseOutlined, SwapOutlined
} from '@ant-design/icons'
import {
  DndContext, PointerSensor, MouseSensor, TouchSensor, useSensor, useSensors,
  DragOverlay, useDroppable, useDraggable, closestCenter
} from '@dnd-kit/core'
import { formatDistanceToNow, format } from 'date-fns'
import { es } from 'date-fns/locale'
import api from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import { ETAPA_COLOR, ETAPA_LABEL, MOTIVO_PERDIDA_LABEL, MOTIVO_PERDIDA_OPTIONS } from '../../components/ui'
import ModalPerdido from '../../components/ModalPerdido'
import BotonFavorito from '../../components/BotonFavorito'
import useIsMobile from '../../hooks/useIsMobile'

const { Title, Text } = Typography
const { RangePicker } = DatePicker

const ETAPAS = Object.keys(ETAPA_LABEL)

const TIPO_ICON = {
  LLAMADA: <PhoneOutlined />, EMAIL: <MailOutlined />,
  WHATSAPP: <MessageOutlined />, REUNION: <CalendarOutlined />, REUNION_COMERCIAL: <CalendarOutlined />,
  OTRO: <ClockCircleOutlined />, NOTA: <EditOutlined />,
}
const TIPO_COLOR_MAP = {
  LLAMADA: '#1677ff', EMAIL: '#722ed1', WHATSAPP: '#52c41a',
  REUNION: '#fa8c16', REUNION_COMERCIAL: '#fa8c16', OTRO: '#8c8c8c', NOTA: '#8c8c8c',
}
const TIPO_LABEL = {
  LLAMADA: 'Llamada', EMAIL: 'Email', WHATSAPP: 'WhatsApp',
  REUNION: 'Reunión', REUNION_COMERCIAL: 'Reunión comercial', OTRO: 'Otra', NOTA: 'Nota',
}

const ORIGEN_OPTIONS = [
  { value: 'INSTAGRAM', label: 'Instagram' }, { value: 'GOOGLE', label: 'Google' },
  { value: 'REFERIDO', label: 'Referido' }, { value: 'BROKER', label: 'Broker' },
  { value: 'VISITA_DIRECTA', label: 'Visita directa' }, { value: 'WEB', label: 'Web' },
  { value: 'META', label: 'Meta' }, { value: 'ORIGEN', label: 'Origen' },
  { value: 'OTRO', label: 'Otro' },
]

// ─── Panel de filtros ────────────────────────────────────────────
function FiltrosLeads({ filtros, onChange, vendedores, edificios, esGerenciaOJV, vista }) {
  const isMobile = useIsMobile()
  const [panelAbierto, setPanelAbierto] = useState(false)
  // En celular cada filtro ocupa el ancho completo del panel
  const w = (px) => (isMobile ? '100%' : px)
  const tam = isMobile ? 'middle' : 'small'
  const activeCount = [filtros.search, filtros.vendedorId, filtros.etapa, filtros.origen,
    filtros.edificioId, filtros.tipoUnidad, filtros.desde, filtros.sinActividad, filtros.campana
  ].filter(Boolean).length

  const busqueda = (
    <Input.Search
      placeholder="Buscar nombre, email, teléfono..."
      value={filtros.search || ''}
      onChange={e => onChange({ ...filtros, search: e.target.value || undefined })}
      allowClear size={isMobile ? 'middle' : 'small'}
      style={{ width: w(240) }}
    />
  )

  const resto = (
    <>
        {esGerenciaOJV && (
          <Select
            placeholder="Vendedor"
            value={filtros.vendedorId}
            onChange={v => onChange({ ...filtros, vendedorId: v })}
            allowClear size={tam} style={{ width: w(160) }}
            options={vendedores.map(v => ({ value: v.id, label: `${v.nombre} ${v.apellido}` }))}
          />
        )}
        {vista === 'lista' && (
          <Select
            placeholder="Etapa"
            value={filtros.etapa}
            onChange={v => onChange({ ...filtros, etapa: v })}
            allowClear size={tam} style={{ width: w(160) }}
            options={Object.entries(ETAPA_LABEL).map(([k, v]) => ({ value: k, label: v }))}
          />
        )}
        <Select
          placeholder="Origen"
          value={filtros.origen}
          onChange={v => onChange({ ...filtros, origen: v })}
          allowClear size={tam} style={{ width: w(140) }}
          options={ORIGEN_OPTIONS}
        />
        <Select
          placeholder="Edificio"
          value={filtros.edificioId}
          onChange={v => onChange({ ...filtros, edificioId: v })}
          allowClear size={tam} style={{ width: w(150) }}
          options={edificios.map(e => ({ value: e.id, label: e.nombre }))}
        />
        <Select
          placeholder="Tipo unidad"
          value={filtros.tipoUnidad}
          onChange={v => onChange({ ...filtros, tipoUnidad: v })}
          allowClear size={tam} style={{ width: w(140) }}
          options={[{ value: 'BODEGA', label: 'Bodega' }, { value: 'ESTACIONAMIENTO', label: 'Estacionamiento' }]}
        />
        <Input
          placeholder="Campaña"
          value={filtros.campana || ''}
          onChange={e => onChange({ ...filtros, campana: e.target.value || undefined })}
          allowClear size={tam} style={{ width: w(160) }}
        />
        <DatePicker.RangePicker
          placeholder={['Ingreso desde', 'hasta']}
          size={tam} style={{ width: w(230) }}
          value={filtros._rango || null}
          onChange={(dates) => onChange({
            ...filtros,
            _rango: dates,
            desde: dates?.[0]?.startOf('day').toISOString(),
            hasta: dates?.[1]?.endOf('day').toISOString()
          })}
        />
        {esGerenciaOJV && (
          <InputNumber
            placeholder="Días sin actividad"
            value={filtros.sinActividad}
            onChange={v => onChange({ ...filtros, sinActividad: v || undefined })}
            min={1} max={365} size={tam} style={{ width: w(160) }}
            addonAfter="días"
          />
        )}
    </>
  )

  if (isMobile) {
    return (
      <>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>{busqueda}</div>
          <Button icon={<FilterOutlined />} onClick={() => setPanelAbierto(true)} type={activeCount > 0 ? 'primary' : 'default'} ghost={activeCount > 0}>
            {activeCount > 0 ? activeCount : ''}
          </Button>
        </div>
        <Drawer
          placement="bottom"
          open={panelAbierto}
          onClose={() => setPanelAbierto(false)}
          size="auto"
          title="Filtros"
          extra={activeCount > 0 && <Button type="link" onClick={() => onChange({})}>Limpiar</Button>}
          styles={{ body: { padding: 16 } }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {resto}
            <Button type="primary" block size="large" onClick={() => setPanelAbierto(false)} style={{ marginTop: 6 }}>
              Ver resultados
            </Button>
          </div>
        </Drawer>
      </>
    )
  }

  return (
    <Card
      size="small"
      style={{ marginBottom: 16, background: '#fafafa' }}
      styles={{ body: { padding: '10px 14px' } }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <FilterOutlined style={{ color: '#8c8c8c' }} />
        <Text style={{ fontSize: 13, fontWeight: 500 }}>Filtros</Text>
        {activeCount > 0 && (
          <Tag color="blue" style={{ fontSize: 11 }}>{activeCount} activo{activeCount > 1 ? 's' : ''}</Tag>
        )}
        {activeCount > 0 && (
          <Button size="small" type="link" style={{ padding: 0, marginLeft: 'auto', fontSize: 12 }} onClick={() => onChange({})}>
            Limpiar
          </Button>
        )}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {busqueda}
        {resto}
      </div>
    </Card>
  )
}

// ─── Drawer de vista previa del lead ─────────────────────────────
function LeadPreviewDrawer({ leadId, onClose }) {
  const navigate = useNavigate()
  const isMobile = useIsMobile()

  const { data: lead, isLoading } = useQuery({
    queryKey: ['lead', leadId],
    queryFn: () => api.get(`/leads/${leadId}`).then(r => r.data),
    enabled: !!leadId
  })

  const timeline = useMemo(() => lead ? [
    ...(lead.interacciones || []).map(i => ({ ...i, _tipo: 'interaccion' })),
    ...(lead.actividades || []).map(a => ({ ...a, _tipo: 'actividad' })),
    ...(lead.visitas || []).map(v => ({ ...v, _tipo: 'visita', fecha: v.fechaHora }))
  ].sort((a, b) => new Date(a.fecha) - new Date(b.fecha)) : [], [lead])

  const esEtapa = (desc) => desc?.startsWith('Etapa cambiada:') || desc?.startsWith('Automatización:')

  const timelineItems = timeline.map(item => {
    const isEtapaCambio = item._tipo === 'interaccion' && esEtapa(item.descripcion)
    const isVisita = item._tipo === 'visita'

    let color = '#d9d9d9'
    let dot = <ClockCircleOutlined />
    if (isEtapaCambio) { color = '#faad14'; dot = <ArrowRightOutlined /> }
    else if (isVisita) { color = '#fa8c16'; dot = <CalendarOutlined /> }
    else if (item.tipo) { color = TIPO_COLOR_MAP[item.tipo] || '#8c8c8c'; dot = TIPO_ICON[item.tipo] }

    return {
      key: item.id,
      color,
      dot,
      children: (
        <div style={{ paddingBottom: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ fontSize: 12, fontWeight: isEtapaCambio ? 600 : 400, color: isEtapaCambio ? '#faad14' : undefined }}>
              {isVisita ? `Visita ${item.tipo}` : isEtapaCambio ? item.descripcion : (TIPO_LABEL[item.tipo] || item.tipo)}
            </Text>
            <Text type="secondary" style={{ fontSize: 11, whiteSpace: 'nowrap', flexShrink: 0 }}>
              {format(new Date(item.fecha || item.fechaHora), 'd MMM yyyy', { locale: es })}
            </Text>
          </div>
          {!isEtapaCambio && item.descripcion && (
            <Text style={{ fontSize: 12, color: '#595959' }}>{item.descripcion}</Text>
          )}
          {isVisita && item.resultado && (
            <Tag color={item.resultado === 'positivo' ? 'green' : 'red'} style={{ fontSize: 11, marginTop: 2 }}>
              {item.resultado}
            </Tag>
          )}
        </div>
      )
    }
  })

  return (
    <Drawer
      open={!!leadId}
      onClose={onClose}
      width={isMobile ? '100%' : 420}
      title={
        isLoading ? 'Cargando...' : (
          <Space>
            <Avatar style={{ background: '#1677ff' }}>{lead?.contacto?.nombre?.[0]}</Avatar>
            <div>
              <div style={{ fontWeight: 600 }}>{lead?.contacto?.nombre} {lead?.contacto?.apellido}</div>
              <Tag color={ETAPA_COLOR[lead?.etapa]} style={{ marginTop: 2 }}>{ETAPA_LABEL[lead?.etapa]}</Tag>
            </div>
          </Space>
        )
      }
      extra={
        <Button type="primary" size="small" onClick={() => { onClose(); navigate(`/leads/${leadId}`) }}>
          Ver detalle completo
        </Button>
      }
    >
      {isLoading ? (
        <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div>
      ) : !lead ? null : (
        <div>
          <Descriptions column={1} size="small" style={{ marginBottom: 16 }}>
            {lead.contacto.telefono && (
              <Descriptions.Item label="Teléfono">
                <a href={`tel:${lead.contacto.telefono}`}><PhoneOutlined /> {lead.contacto.telefono}</a>
              </Descriptions.Item>
            )}
            {lead.contacto.email && (
              <Descriptions.Item label="Email">
                <a href={`mailto:${lead.contacto.email}`}>{lead.contacto.email}</a>
              </Descriptions.Item>
            )}
            {lead.contacto.origen && (
              <Descriptions.Item label="Origen">
                <Tag>{lead.contacto.origen.toLowerCase().replace('_', ' ')}</Tag>
                {lead.campana && <Text type="secondary" style={{ fontSize: 12, marginLeft: 6 }}>{lead.campana}</Text>}
              </Descriptions.Item>
            )}
            <Descriptions.Item label="Ingresó">
              {format(new Date(lead.creadoEn), "d 'de' MMMM yyyy", { locale: es })}
              <Text type="secondary" style={{ fontSize: 11, marginLeft: 6 }}>
                ({formatDistanceToNow(new Date(lead.creadoEn), { addSuffix: true, locale: es })})
              </Text>
            </Descriptions.Item>
            {lead.vendedor && (
              <Descriptions.Item label="Vendedor">
                {lead.vendedor.nombre} {lead.vendedor.apellido}
              </Descriptions.Item>
            )}
            {lead.unidadInteres && (
              <Descriptions.Item label="Unidad de interés">
                {lead.unidadInteres.edificio?.nombre} — {lead.unidadInteres.tipo === 'BODEGA' ? 'Bodega' : 'Est.'} {lead.unidadInteres.numero}
              </Descriptions.Item>
            )}
          </Descriptions>

          <Divider style={{ margin: '12px 0' }}>
            <Text type="secondary" style={{ fontSize: 12 }}>Historial ({timeline.length})</Text>
          </Divider>

          {timeline.length === 0 ? (
            <Text type="secondary" style={{ display: 'block', textAlign: 'center', padding: 16 }}>
              Sin actividad registrada
            </Text>
          ) : (
            <Timeline items={timelineItems} />
          )}
        </div>
      )}
    </Drawer>
  )
}

// ─── Tarjeta del Kanban (draggable) ─────────────────────────────
const LeadCard = React.memo(function LeadCard({ lead, onPreview, seleccionado, onToggle, isMobile }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: lead.id })

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      style={{ opacity: isDragging ? 0.4 : 1, touchAction: isMobile ? 'manipulation' : 'none', marginBottom: 8 }}
    >
      <Card
        size="small"
        style={{
          cursor: 'grab', fontSize: 13, userSelect: 'none',
          boxShadow: isDragging ? '0 4px 12px rgba(0,0,0,0.15)'
            : seleccionado ? '0 0 0 2px #1677ff'
            : (lead.emailsNoLeidos > 0 ? '0 0 0 2px #fa8c16' : undefined),
          background: seleccionado ? '#e6f4ff' : (lead.emailsNoLeidos > 0 ? '#fff7e6' : undefined)
        }}
        onClick={() => { if (!isDragging) onPreview(lead.id) }}
        styles={{ body: { padding: '8px 10px' } }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', marginBottom: 2 }}>
          {/* El checkbox corta el pointerdown para que no inicie el drag ni abra la vista previa */}
          <span
            onPointerDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); onToggle(lead.id) }}
            style={{ display: 'inline-flex', marginRight: 2, cursor: 'pointer' }}
          >
            <Checkbox checked={!!seleccionado} />
          </span>
          <Text strong style={{ fontSize: 13 }}>
            {lead.contacto.nombre} {lead.contacto.apellido}
          </Text>
          {lead.emailsNoLeidos > 0 && (
            <Tag color="orange" icon={<MailOutlined />} style={{ fontSize: 10, padding: '0 6px', margin: 0, fontWeight: 600 }}>
              {lead.emailsNoLeidos} sin leer
            </Tag>
          )}
          {lead.perdidaAutomatica && (
            <Tag color="blue" style={{ fontSize: 10, padding: '0 4px', margin: 0 }}>🤖 Auto</Tag>
          )}
          {lead.etapa === 'PERDIDO' && lead.motivoPerdidaCat && (
            <Tag color="red" style={{ fontSize: 10, padding: '0 4px', margin: 0 }}>
              {MOTIVO_PERDIDA_LABEL[lead.motivoPerdidaCat] || lead.motivoPerdidaCat}
            </Tag>
          )}
        </div>
        <Text type="secondary" style={{ fontSize: 12 }}>
          {lead.contacto.telefono || lead.contacto.email || '-'}
        </Text>
        {lead.unidadInteres && (
          <div style={{ color: '#1677ff', fontSize: 12, marginTop: 4 }}>
            {lead.unidadInteres.edificio?.nombre} — {lead.unidadInteres.tipo === 'BODEGA' ? 'Bodega' : 'Est.'} {lead.unidadInteres.numero}
          </div>
        )}
        {lead.campana && (
          <div style={{ color: '#722ed1', fontSize: 11, marginTop: 2 }}>{lead.campana}</div>
        )}
        {lead.vendedor && (
          <div style={{ color: '#aaa', fontSize: 11, marginTop: 2 }}>
            {lead.vendedor.nombre} {lead.vendedor.apellido}
          </div>
        )}
        <div style={{ marginTop: 6, paddingTop: 5, borderTop: '1px solid #f0f0f0', display: 'flex', alignItems: 'center', gap: 4 }}>
          <ClockCircleOutlined style={{ fontSize: 10, color: '#bfbfbf' }} />
          <Text type="secondary" style={{ fontSize: 11 }}>
            {format(new Date(lead.creadoEn), "d MMM yyyy", { locale: es })}
          </Text>
        </div>
      </Card>
    </div>
  )
})

// ─── Columna del Kanban (droppable) ─────────────────────────────
const KanbanColumn = React.memo(function KanbanColumn({ etapa, leads, total, onPreview, seleccion, onToggle, onToggleColumna, isMobile }) {
  const { setNodeRef, isOver } = useDroppable({ id: etapa })
  const masLeads = total - leads.length
  const nSel = leads.filter(l => seleccion.has(l.id)).length
  const todos = leads.length > 0 && nSel === leads.length

  return (
    <div
      ref={setNodeRef}
      className="kanban-col"
      style={{
        borderRadius: 8,
        background: isOver ? '#e6f4ff' : 'transparent',
        border: isOver ? '1.5px dashed #1677ff' : '1.5px solid transparent',
        transition: 'background 0.15s',
        padding: 4,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <Space size={6}>
          <Tooltip title={todos ? 'Quitar selección de la columna' : 'Seleccionar todos los de la columna'}>
            <Checkbox
              checked={todos}
              indeterminate={nSel > 0 && !todos}
              disabled={leads.length === 0}
              onChange={e => onToggleColumna(leads.map(l => l.id), e.target.checked)}
            />
          </Tooltip>
          <Tag color={ETAPA_COLOR[etapa]} style={{ margin: 0 }}>{ETAPA_LABEL[etapa]}</Tag>
        </Space>
        <Text type="secondary" style={{ fontSize: 12 }}>{nSel > 0 ? `${nSel}/${total}` : total}</Text>
      </div>
      <div className="kanban-col-body">
        {leads.map(lead => (
          <LeadCard key={lead.id} lead={lead} onPreview={onPreview} seleccionado={seleccion.has(lead.id)} onToggle={onToggle} isMobile={isMobile} />
        ))}
        {masLeads > 0 && (
          <div style={{ textAlign: 'center', padding: '8px 4px', color: '#8c8c8c', fontSize: 12 }}>
            y {masLeads} más — filtra para ver todos
          </div>
        )}
      </div>
    </div>
  )
})

// ─── Modal: mover varios leads de etapa con motivo ────────────────
function ModalMoverMasivo({ open, cantidad, etapaInicial, onConfirm, onCancel, loading }) {
  const [form] = Form.useForm()
  const etapa = Form.useWatch('etapa', form)

  React.useEffect(() => {
    if (open) form.setFieldsValue({ etapa: etapaInicial || undefined, motivo: '', motivoPerdidaCat: undefined, motivoPerdidaNota: '' })
  }, [open, etapaInicial, form])

  const handleOk = () => form.validateFields().then(values => onConfirm(values))

  return (
    <Modal
      title={<Space><SwapOutlined /> Mover {cantidad} {cantidad === 1 ? 'lead' : 'leads'} de etapa</Space>}
      open={open}
      onOk={handleOk}
      onCancel={onCancel}
      okText="Mover"
      cancelText="Cancelar"
      confirmLoading={loading}
      okButtonProps={{ danger: etapa === 'PERDIDO' }}
      width={460}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
        <Form.Item name="etapa" label="Etapa destino" rules={[{ required: true, message: 'Elige la etapa' }]}>
          <Select
            placeholder="¿A qué etapa se mueven?"
            showSearch
            optionFilterProp="label"
            options={ETAPAS.map(e => ({ value: e, label: ETAPA_LABEL[e] }))}
          />
        </Form.Item>
        {etapa === 'PERDIDO' && (
          <Form.Item name="motivoPerdidaCat" label="Motivo de pérdida" rules={[{ required: true, message: 'Selecciona el motivo de pérdida' }]}>
            <Select placeholder="¿Por qué se perdieron?" options={MOTIVO_PERDIDA_OPTIONS} />
          </Form.Item>
        )}
        <Form.Item
          name="motivo"
          label="Motivo del cambio"
          rules={[{ required: true, whitespace: true, message: 'Escribe por qué se mueven' }]}
          extra="Queda registrado en el historial de cada lead."
        >
          <Input.TextArea rows={3} placeholder="Ej: Campaña webinar cerrada, se pasan a seguimiento para rellamar" maxLength={300} showCount autoFocus />
        </Form.Item>
      </Form>
    </Modal>
  )
}

// ─── Vista Kanban con DnD ─────────────────────────────────────────
function VistaKanban({ filtros, onPreview }) {
  const { message } = App.useApp()
  const qc = useQueryClient()
  const [activeId, setActiveId] = useState(null)
  const [modalPerdido, setModalPerdido] = useState(null) // { leadId, etapaActual }
  const [seleccion, setSeleccion] = useState(() => new Set()) // ids seleccionados para mover en bloque
  const [modalMasivo, setModalMasivo] = useState(null) // { etapaInicial } | null
  const dragStartEtapa = useRef(null)

  const toggleSeleccion = React.useCallback((id) => {
    setSeleccion(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }, [])
  const toggleColumna = React.useCallback((ids, marcar) => {
    setSeleccion(prev => {
      const next = new Set(prev)
      ids.forEach(id => marcar ? next.add(id) : next.delete(id))
      return next
    })
  }, [])
  const limpiarSeleccion = () => setSeleccion(new Set())

  const params = {
    ...(filtros.vendedorId && { vendedorId: filtros.vendedorId }),
    ...(filtros.edificioId && { edificioId: filtros.edificioId }),
    ...(filtros.origen     && { origen:     filtros.origen }),
    ...(filtros.tipoUnidad && { tipoUnidad: filtros.tipoUnidad }),
    ...(filtros.search     && { search:     filtros.search }),
    ...(filtros.campana    && { campana:    filtros.campana }),
    ...(filtros.desde      && { desde:      filtros.desde }),
    ...(filtros.hasta      && { hasta:      filtros.hasta }),
  }

  const { data: kanban = {}, isLoading } = useQuery({
    queryKey: ['leads-kanban', params],
    queryFn: ({ queryKey }) => api.get('/leads/kanban', { params: queryKey[1] }).then(r => r.data),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  })

  const cambiarEtapa = useMutation({
    mutationFn: ({ id, etapa, motivoPerdidaCat, motivoPerdidaNota }) =>
      api.put(`/leads/${id}/etapa`, { etapa, motivoPerdidaCat, motivoPerdidaNota }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leads-kanban'] }),
    onError: () => message.error('No se pudo cambiar la etapa')
  })

  const moverMasivo = useMutation({
    mutationFn: (body) => api.post('/leads/cambiar-etapa-masivo', body).then(r => r.data),
    onSuccess: (r) => {
      const partes = [`${r.actualizados} ${r.actualizados === 1 ? 'lead movido' : 'leads movidos'}`]
      if (r.sinCambio) partes.push(`${r.sinCambio} ya estaban ahí`)
      if (r.omitidos) partes.push(`${r.omitidos} sin permiso`)
      message.success(partes.join(' · '))
      setModalMasivo(null)
      limpiarSeleccion()
      qc.invalidateQueries({ queryKey: ['leads-kanban'] })
      qc.invalidateQueries({ queryKey: ['leads'] })
    },
    onError: err => message.error(err.response?.data?.error || 'No se pudieron mover los leads')
  })

  // Escritorio: arrastrar con el mouse. Celular: mantener presionada la tarjeta
  // ~¼ s para arrastrar, así el deslizamiento normal sigue moviendo el tablero.
  const isMobile = useIsMobile()
  const sensoresEscritorio = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const sensoresCelular = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
  )
  const sensors = isMobile ? sensoresCelular : sensoresEscritorio

  const activeLead = activeId
    ? Object.values(kanban).flatMap(c => c.leads || []).find(l => l.id === activeId)
    : null

  const handleDragStart = ({ active }) => {
    setActiveId(active.id)
    for (const [etapa, col] of Object.entries(kanban)) {
      if ((col.leads || []).find(l => l.id === active.id)) {
        dragStartEtapa.current = etapa
        break
      }
    }
  }

  const handleDragCancel = () => {
    setActiveId(null)
    dragStartEtapa.current = null
  }

  const handleDragEnd = ({ active, over }) => {
    setActiveId(null)
    if (!over) return
    let etapaDestino = over.id
    // If dropped on another card (over.id is a number), find its column
    if (!ETAPAS.includes(etapaDestino)) {
      for (const [etapa, col] of Object.entries(kanban)) {
        if ((col.leads || []).find(l => l.id === etapaDestino)) {
          etapaDestino = etapa
          break
        }
      }
    }
    const etapaOrigen = dragStartEtapa.current
    dragStartEtapa.current = null

    if (!ETAPAS.includes(etapaDestino) || etapaDestino === etapaOrigen) return

    // Si la tarjeta arrastrada es parte de la selección, se mueve toda la selección (con motivo)
    if (seleccion.size > 0 && seleccion.has(active.id)) {
      setModalMasivo({ etapaInicial: etapaDestino })
      return
    }

    if (etapaDestino === 'PERDIDO') {
      setModalPerdido({ leadId: active.id, etapaActual: etapaOrigen })
    } else {
      cambiarEtapa.mutate({ id: active.id, etapa: etapaDestino })
    }
  }

  const handleConfirmarPerdido = (values) => {
    if (!modalPerdido) return
    cambiarEtapa.mutate(
      { id: modalPerdido.leadId, etapa: 'PERDIDO', ...values },
      { onSettled: () => setModalPerdido(null) }
    )
  }

  if (isLoading) return <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div>

  return (
    <>
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={handleDragStart} onDragEnd={handleDragEnd} onDragCancel={handleDragCancel}>
      <div className="kanban-board">
        {ETAPAS.map(etapa => (
          <KanbanColumn
            key={etapa}
            etapa={etapa}
            leads={kanban[etapa]?.leads || []}
            total={kanban[etapa]?.total || 0}
            onPreview={onPreview}
            seleccion={seleccion}
            onToggle={toggleSeleccion}
            onToggleColumna={toggleColumna}
            isMobile={isMobile}
          />
        ))}
      </div>

      <DragOverlay>
        {activeLead ? (
          <Card size="small" style={{ width: 240, opacity: 0.85, boxShadow: '0 8px 20px rgba(0,0,0,0.2)', cursor: 'grabbing' }} styles={{ body: { padding: '8px 10px' } }}>
            <Text strong style={{ fontSize: 13 }}>{activeLead.contacto.nombre} {activeLead.contacto.apellido}</Text>
          </Card>
        ) : null}
      </DragOverlay>
    </DndContext>
    <ModalPerdido
      open={!!modalPerdido}
      etapaActual={modalPerdido?.etapaActual}
      onConfirm={handleConfirmarPerdido}
      onCancel={() => setModalPerdido(null)}
      loading={cambiarEtapa.isPending}
    />
    <ModalMoverMasivo
      open={!!modalMasivo}
      cantidad={seleccion.size}
      etapaInicial={modalMasivo?.etapaInicial}
      onConfirm={(values) => moverMasivo.mutate({ leadIds: [...seleccion], ...values })}
      onCancel={() => setModalMasivo(null)}
      loading={moverMasivo.isPending}
    />
    {seleccion.size > 0 && (
      <div style={{
        position: 'fixed', left: '50%', bottom: 24, transform: 'translateX(-50%)', zIndex: 1000,
        display: 'flex', alignItems: 'center', gap: isMobile ? 6 : 12, whiteSpace: 'nowrap', maxWidth: 'calc(100vw - 16px)',
        background: '#1f2937', color: '#fff', borderRadius: 12, padding: '10px 16px',
        boxShadow: '0 10px 30px rgba(0,0,0,0.3)'
      }}>
        <Text style={{ color: '#fff', fontWeight: 600 }}>{seleccion.size} {seleccion.size === 1 ? 'seleccionado' : 'seleccionados'}</Text>
        <Button type="primary" icon={<SwapOutlined />} onClick={() => setModalMasivo({ etapaInicial: null })}>
          Mover a…
        </Button>
        <Button type="text" icon={<CloseOutlined />} onClick={limpiarSeleccion} style={{ color: '#d1d5db' }}>
          Limpiar
        </Button>
      </div>
    )}
    </>
  )
}

// ─── Modal asignación masiva ────────────────────────────────────
function ModalAsignarMasivo({ open, onClose, selectedIds, vendedores, onSuccess }) {
  const [form] = Form.useForm()
  const { message } = App.useApp()
  const qc = useQueryClient()

  const asignar = useMutation({
    mutationFn: (data) => api.post('/leads/asignar-masivo', { leadIds: selectedIds, ...data }),
    onSuccess: (res) => {
      message.success(`${res.data.actualizados} lead(s) asignados correctamente${res.data.tareas ? ` · ${res.data.tareas} tarea(s) de llamada creadas (No gustó IA)` : ''}`)
      qc.invalidateQueries({ queryKey: ['leads'] })
      qc.invalidateQueries({ queryKey: ['leads-kanban'] })
      form.resetFields()
      onSuccess()
      onClose()
    },
    onError: err => message.error(err.response?.data?.error || 'Error al asignar leads')
  })

  const handleOk = () => {
    form.validateFields().then(values => {
      if (!values.asignadoId) {
        message.warning('Debe seleccionar una persona')
        return
      }
      asignar.mutate({ vendedorId: values.asignadoId })
    })
  }

  return (
    <Modal
      title={<><UserSwitchOutlined /> Asignar {selectedIds.length} lead(s)</>}
      open={open}
      onCancel={onClose}
      onOk={handleOk}
      okText="Asignar"
      cancelText="Cancelar"
      confirmLoading={asignar.isPending}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
        <Form.Item name="asignadoId" label="Asignar a" rules={[{ required: true, message: 'Selecciona una persona' }]}>
          <Select
            placeholder="Seleccionar vendedor..."
            showSearch
            filterOption={(input, option) => option.search.toLowerCase().includes(input.toLowerCase())}
            options={vendedores.map(v => {
              const rolLabel = v.rol === 'BROKER_EXTERNO' ? 'Broker' : v.rol === 'JEFE_VENTAS' ? 'Jefe ventas' : 'Vendedor'
              const nombre = `${v.nombre} ${v.apellido}`
              return {
                value: v.id,
                search: nombre,
                label: <span>{nombre} <Text type="secondary" style={{ fontSize: 11 }}>({rolLabel})</Text></span>
              }
            })}
          />
        </Form.Item>
      </Form>
    </Modal>
  )
}

// ─── Vista Lista ────────────────────────────────────────────────
function VistaLista({ filtros, onPreview, esGerenciaOJV, vendedores, selectedRowKeys, setSelectedRowKeys }) {
  const navigate = useNavigate()
  const isMobile = useIsMobile()

  const params = {
    ...(filtros.search && { search: filtros.search }),
    ...(filtros.etapa && { etapa: filtros.etapa }),
    ...(filtros.vendedorId && { vendedorId: filtros.vendedorId }),
    ...(filtros.edificioId && { edificioId: filtros.edificioId }),
    ...(filtros.origen && { origen: filtros.origen }),
    ...(filtros.tipoUnidad && { tipoUnidad: filtros.tipoUnidad }),
    ...(filtros.campana && { campana: filtros.campana }),
    ...(filtros.desde && { desde: filtros.desde }),
    ...(filtros.hasta && { hasta: filtros.hasta }),
    ...(filtros.sinActividad && { sinActividad: filtros.sinActividad }),
  }

  const [modalAsignar, setModalAsignar] = useState(false)

  const { data: leads = [], isLoading } = useQuery({
    queryKey: ['leads', params],
    queryFn: ({ queryKey }) => api.get('/leads', { params: queryKey[1] }).then(r => r.data)
  })

  const rowSelection = esGerenciaOJV ? {
    selectedRowKeys,
    onChange: setSelectedRowKeys,
    preserveSelectedRowKeys: false,
  } : undefined

  const columns = [
    {
      title: '', key: 'favorito', width: 44, align: 'center',
      render: (_, lead) => <BotonFavorito leadId={lead.id} />
    },
    {
      title: 'Contacto', key: 'contacto', width: 200,
      render: (_, lead) => (
        <div>
          <Text strong style={{ fontSize: 13 }}>{lead.contacto.nombre} {lead.contacto.apellido}</Text>
          <div style={{ display: 'flex', gap: 8, marginTop: 2, flexWrap: 'wrap' }}>
            {lead.contacto.telefono && <Text type="secondary" style={{ fontSize: 12 }}>{lead.contacto.telefono}</Text>}
            {lead.contacto.email && <Text type="secondary" style={{ fontSize: 12 }}>{lead.contacto.email}</Text>}
          </div>
        </div>
      )
    },
    {
      title: 'Etapa', dataIndex: 'etapa', key: 'etapa', width: 150,
      sorter: (a, b) => a.etapa.localeCompare(b.etapa),
      render: (e) => <Tag color={ETAPA_COLOR[e]}>{ETAPA_LABEL[e]}</Tag>
    },
    {
      title: 'Unidad de interés', key: 'unidad', width: 180,
      render: (_, lead) => lead.unidadInteres ? (
        <div>
          <div style={{ fontSize: 13 }}>{lead.unidadInteres.edificio?.nombre}</div>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {lead.unidadInteres.tipo === 'BODEGA' ? 'Bodega' : 'Est.'} {lead.unidadInteres.numero}
          </Text>
        </div>
      ) : <Text type="secondary">—</Text>
    },
    {
      title: 'Vendedor', key: 'vendedor', width: 140,
      sorter: (a, b) => {
        const na = a.vendedor ? `${a.vendedor.nombre} ${a.vendedor.apellido}` : ''
        const nb = b.vendedor ? `${b.vendedor.nombre} ${b.vendedor.apellido}` : ''
        return na.localeCompare(nb)
      },
      render: (_, lead) => lead.vendedor
        ? <span style={{ fontSize: 13 }}>{lead.vendedor.nombre} {lead.vendedor.apellido}</span>
        : <Text type="secondary">—</Text>
    },
    {
      title: 'Origen / Campaña', key: 'origen', width: 160,
      render: (_, lead) => (
        <div>
          {lead.contacto.origen && <Tag style={{ fontSize: 11 }}>{lead.contacto.origen.toLowerCase().replace(/_/g, ' ')}</Tag>}
          {lead.campana && <div><Text type="secondary" style={{ fontSize: 11 }}>{lead.campana}</Text></div>}
        </div>
      )
    },
    {
      title: 'Última actividad', key: 'fechas', width: 230,
      defaultSortOrder: 'descend',
      sorter: (a, b) => new Date(a.actualizadoEn || a.creadoEn) - new Date(b.actualizadoEn || b.creadoEn),
      render: (_, lead) => {
        const ult = lead.actividades?.[0]
        const esDefault = ult && ['Contestó', 'No contestó', 'WhatsApp enviado'].includes(ult.descripcion)
        return (
          <div>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {format(new Date(lead.actualizadoEn || lead.creadoEn), "d MMM yyyy", { locale: es })}
            </Text>
            {ult && (
              <div style={{ fontSize: 12, marginTop: 2, display: 'flex', gap: 4, alignItems: 'flex-start' }}>
                <span style={{ color: TIPO_COLOR_MAP[ult.tipo] || '#64748b', flexShrink: 0 }}>{TIPO_ICON[ult.tipo] || null}</span>
                {ult.tipo === 'LLAMADA' && ult.resultado === 'NO_CONTESTO' && <Tag color="red" style={{ fontSize: 10, lineHeight: '16px', padding: '0 4px', marginInlineEnd: 0 }}>No contestó</Tag>}
                {ult.tipo === 'LLAMADA' && ult.resultado === 'CONTESTO' && <Tag color="green" style={{ fontSize: 10, lineHeight: '16px', padding: '0 4px', marginInlineEnd: 0 }}>Contestó</Tag>}
                {!esDefault && (
                  <Tooltip title={ult.descripcion}>
                    <Text style={{ fontSize: 12, color: '#3a4452' }} ellipsis>{ult.descripcion}</Text>
                  </Tooltip>
                )}
              </div>
            )}
            {lead.actualizadoEn && lead.actualizadoEn !== lead.creadoEn && (
              <div style={{ fontSize: 11, color: '#cbd5e1' }}>
                Ingreso: {format(new Date(lead.creadoEn), "d MMM yyyy", { locale: es })}
              </div>
            )}
          </div>
        )
      }
    },
    {
      title: 'Actividades', dataIndex: '_count', key: 'acciones', width: 80, align: 'center',
      sorter: (a, b) => (a._count?.actividades || 0) - (b._count?.actividades || 0),
      render: (c) => <Text type="secondary" style={{ fontSize: 13 }}>{c?.actividades || 0}</Text>
    },
  ]

  if (isMobile) return <ListaMovil leads={leads} isLoading={isLoading} />

  return (
    <>
      {esGerenciaOJV && selectedRowKeys.length > 0 && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12,
          background: '#e6f4ff', border: '1px solid #91caff',
          borderRadius: 8, padding: '8px 14px', marginBottom: 12
        }}>
          <Text style={{ fontSize: 13 }}>
            <strong>{selectedRowKeys.length}</strong> lead(s) seleccionado(s)
          </Text>
          <Button
            type="primary"
            size="small"
            icon={<UserSwitchOutlined />}
            onClick={() => setModalAsignar(true)}
          >
            Asignar
          </Button>
          <Button
            size="small"
            icon={<CloseOutlined />}
            onClick={() => setSelectedRowKeys([])}
          >
            Limpiar selección
          </Button>
        </div>
      )}

      <Table
        dataSource={leads}
        columns={columns}
        rowKey="id"
        loading={isLoading}
        rowSelection={rowSelection}
        onRow={(lead) => ({
          onClick: (e) => {
            if (e.shiftKey) navigate(`/leads/${lead.id}`)
            else if (!esGerenciaOJV) onPreview(lead.id)
            else onPreview(lead.id)
          },
          style: { cursor: 'pointer' }
        })}
        size="small"
        locale={{ emptyText: 'Sin leads' }}
      />

      <ModalAsignarMasivo
        open={modalAsignar}
        onClose={() => setModalAsignar(false)}
        selectedIds={selectedRowKeys}
        vendedores={vendedores}
        onSuccess={() => setSelectedRowKeys([])}
      />
    </>
  )
}

// ─── Lista en celular: una tarjeta por lead, ordenada por última actividad ──
const POR_PAGINA_MOVIL = 30

function ListaMovil({ leads, isLoading }) {
  const navigate = useNavigate()
  const [visibles, setVisibles] = useState(POR_PAGINA_MOVIL)

  const ordenados = useMemo(
    () => [...leads].sort((a, b) => new Date(b.actualizadoEn || b.creadoEn) - new Date(a.actualizadoEn || a.creadoEn)),
    [leads]
  )

  if (isLoading) return <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div>
  if (!ordenados.length) return <Text type="secondary" style={{ display: 'block', textAlign: 'center', padding: 32 }}>Sin leads</Text>

  return (
    <div>
      <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
        {ordenados.length} lead{ordenados.length !== 1 ? 's' : ''}
      </Text>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {ordenados.slice(0, visibles).map(lead => {
          const ult = lead.actividades?.[0]
          return (
            <div
              key={lead.id}
              onClick={() => navigate(`/leads/${lead.id}`)}
              style={{
                background: lead.emailsNoLeidos > 0 ? '#fff7e6' : '#fff',
                border: `1px solid ${lead.emailsNoLeidos > 0 ? '#ffd591' : '#e8edf3'}`,
                borderRadius: 10, padding: '10px 12px', cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Text strong style={{ fontSize: 15, display: 'block' }} ellipsis>
                    {lead.contacto.nombre} {lead.contacto.apellido}
                  </Text>
                  <Text type="secondary" style={{ fontSize: 13 }}>
                    {lead.contacto.telefono || lead.contacto.email || '—'}
                  </Text>
                </div>
                <span onClick={e => e.stopPropagation()}><BotonFavorito leadId={lead.id} /></span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6, alignItems: 'center' }}>
                <Tag color={ETAPA_COLOR[lead.etapa]} style={{ margin: 0 }}>{ETAPA_LABEL[lead.etapa] || lead.etapa}</Tag>
                {lead.emailsNoLeidos > 0 && (
                  <Tag color="orange" icon={<MailOutlined />} style={{ margin: 0 }}>{lead.emailsNoLeidos}</Tag>
                )}
                {lead.unidadInteres && (
                  <Text style={{ fontSize: 12, color: '#1677ff' }}>
                    {lead.unidadInteres.edificio?.nombre} · {lead.unidadInteres.tipo === 'BODEGA' ? 'B' : 'E'}{lead.unidadInteres.numero}
                  </Text>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 6, fontSize: 12, color: '#8c8c8c' }}>
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {ult ? <><span style={{ color: TIPO_COLOR_MAP[ult.tipo] }}>{TIPO_ICON[ult.tipo]}</span> {ult.descripcion}</> : (lead.vendedor ? `${lead.vendedor.nombre} ${lead.vendedor.apellido}` : 'Sin actividad')}
                </span>
                <span style={{ flexShrink: 0 }}>
                  {formatDistanceToNow(new Date(lead.actualizadoEn || lead.creadoEn), { addSuffix: false, locale: es })}
                </span>
              </div>
            </div>
          )
        })}
      </div>
      {visibles < ordenados.length && (
        <Button block style={{ marginTop: 12 }} onClick={() => setVisibles(v => v + POR_PAGINA_MOVIL)}>
          Ver más ({ordenados.length - visibles} restantes)
        </Button>
      )}
    </div>
  )
}

// ─── Modal nuevo lead ───────────────────────────────────────────
function ModalNuevoLead({ open, onClose }) {
  const qc = useQueryClient()
  const { usuario } = useAuth()
  const [form] = Form.useForm()
  const { message } = App.useApp()

  const { data: vendedores = [] } = useQuery({
    queryKey: ['usuarios-vendedores'],
    queryFn: () => api.get('/usuarios').then(r => r.data.filter(u =>
      ['VENDEDOR', 'BROKER_EXTERNO', 'JEFE_VENTAS'].includes(u.rol)
    )),
    enabled: ['GERENTE', 'JEFE_VENTAS'].includes(usuario?.rol)
  })

  const crear = useMutation({
    mutationFn: async (data) => {
      const contacto = await api.post('/contactos', {
        nombre: data.nombre, apellido: data.apellido,
        telefono: data.telefono, email: data.email, origen: data.origen
      })
      return api.post('/leads', { contactoId: contacto.data.id, vendedorId: data.vendedorId || undefined, notas: data.notas, campana: data.campana || undefined })
    },
    onSuccess: () => {
      message.success('Lead creado')
      qc.invalidateQueries({ queryKey: ['leads-kanban'] })
      qc.invalidateQueries({ queryKey: ['leads'] })
      onClose()
      form.resetFields()
    },
    onError: err => message.error(err.response?.data?.error || 'Error al crear lead')
  })

  return (
    <Modal title="Nuevo Lead" open={open} onCancel={onClose}
      onOk={() => form.validateFields().then(crear.mutate)}
      okText="Crear Lead" cancelText="Cancelar" confirmLoading={crear.isPending}>
      <Form form={form} layout="vertical" style={{ marginTop: 16 }} initialValues={{ origen: 'OTRO' }}>
        <Space.Compact style={{ width: '100%' }}>
          <Form.Item name="nombre" label="Nombre" rules={[{ required: true }]} style={{ width: '50%', marginBottom: 12 }}>
            <Input />
          </Form.Item>
          <Form.Item name="apellido" label="Apellido" rules={[{ required: true }]} style={{ width: '50%', marginBottom: 12 }}>
            <Input />
          </Form.Item>
        </Space.Compact>
        <Space.Compact style={{ width: '100%' }}>
          <Form.Item name="telefono" label="Teléfono" style={{ width: '50%', marginBottom: 12 }}>
            <Input />
          </Form.Item>
          <Form.Item name="email" label="Email" style={{ width: '50%', marginBottom: 12 }}>
            <Input type="email" />
          </Form.Item>
        </Space.Compact>
        <Space.Compact style={{ width: '100%' }}>
          <Form.Item name="origen" label="Origen" style={{ width: '50%', marginBottom: 12 }}>
            <Select options={ORIGEN_OPTIONS} />
          </Form.Item>
          <Form.Item name="campana" label="Campaña" style={{ width: '50%', marginBottom: 12 }}>
            <Input placeholder="Ej: Google Ads Marzo" />
          </Form.Item>
        </Space.Compact>
        {['GERENTE', 'JEFE_VENTAS'].includes(usuario?.rol) && (
          <Form.Item name="vendedorId" label="Asignar a vendedor">
            <Select placeholder="Sin asignar" allowClear
              options={vendedores.map(v => ({ value: v.id, label: `${v.nombre} ${v.apellido}` }))} />
          </Form.Item>
        )}
        <Form.Item name="notas" label="Notas"><Input /></Form.Item>
      </Form>
    </Modal>
  )
}

// ─── Página principal ───────────────────────────────────────────
export default function Leads() {
  const isMobile = useIsMobile()
  // En celular parte en la lista de tarjetas: el kanban de 20 etapas no cabe
  const [vista, setVista] = useState(() => (window.matchMedia('(max-width: 767px)').matches ? 'lista' : 'kanban'))
  const [modalNuevo, setModalNuevo] = useState(false)
  const [filtros, setFiltros] = useState({})
  const [previewId, setPreviewId] = useState(null)
  const [selectedRowKeys, setSelectedRowKeys] = useState([])
  const { esGerenciaOJV } = useAuth()
  const navigate = useNavigate()

  const { data: vendedores = [] } = useQuery({
    queryKey: ['usuarios-vendedores'],
    queryFn: () => api.get('/usuarios').then(r => r.data.filter(u =>
      ['VENDEDOR', 'BROKER_EXTERNO', 'JEFE_VENTAS'].includes(u.rol)
    )),
    enabled: esGerenciaOJV
  })

  const { data: edificios = [] } = useQuery({
    queryKey: ['edificios-lista'],
    queryFn: () => api.get('/edificios').then(r => r.data)
  })

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
        <Title level={4} style={{ margin: 0 }}>{isMobile ? 'Leads' : 'Leads & Pipeline'}</Title>
        {isMobile && (
          <Segmented
            value={vista}
            onChange={(v) => { setVista(v); setSelectedRowKeys([]) }}
            options={[
              { value: 'lista', icon: <UnorderedListOutlined /> },
              { value: 'kanban', icon: <AppstoreOutlined /> },
            ]}
            style={{ marginLeft: 'auto' }}
          />
        )}
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalNuevo(true)}>
          {isMobile ? 'Nuevo' : 'Nuevo Lead'}
        </Button>
      </div>

      <div style={{ marginBottom: 12, display: isMobile ? 'none' : 'block' }}>
        <Segmented
          value={vista}
          onChange={(v) => { setVista(v); setSelectedRowKeys([]) }}
          options={[
            { value: 'kanban', label: 'Kanban', icon: <AppstoreOutlined /> },
            { value: 'lista', label: 'Lista', icon: <UnorderedListOutlined /> },
          ]}
        />
      </div>

      <FiltrosLeads
        filtros={filtros}
        onChange={setFiltros}
        vendedores={vendedores}
        edificios={edificios}
        esGerenciaOJV={esGerenciaOJV}
        vista={vista}
      />

      {vista === 'kanban'
        ? <VistaKanban filtros={filtros} onPreview={isMobile ? (leadId) => navigate(`/leads/${leadId}`) : setPreviewId} />
        : <VistaLista
            filtros={filtros}
            onPreview={setPreviewId}
            esGerenciaOJV={esGerenciaOJV}
            vendedores={vendedores}
            selectedRowKeys={selectedRowKeys}
            setSelectedRowKeys={setSelectedRowKeys}
          />
      }

      <ModalNuevoLead open={modalNuevo} onClose={() => setModalNuevo(false)} />
      <LeadPreviewDrawer leadId={previewId} onClose={() => setPreviewId(null)} />
    </div>
  )
}
