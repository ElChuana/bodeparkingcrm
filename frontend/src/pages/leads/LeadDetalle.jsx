import { useState, useEffect, useMemo } from 'react'
import dayjs from 'dayjs'
import EmailCard from '../../components/EmailCard'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { formatDistanceToNow, format } from 'date-fns'
import { es } from 'date-fns/locale'
import { fechaHoraChile } from '../../utils/fechaChile'
import api from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import { ETAPA_COLOR, ETAPA_LABEL, MOTIVO_PERDIDA_LABEL } from '../../components/ui'
import ModalPerdido from '../../components/ModalPerdido'
import BotonFavorito from '../../components/BotonFavorito'
import useIsMobile from '../../hooks/useIsMobile'
import {
  Card, Button, Tag, Modal, Form, Input, Select, Typography,
  Space, Spin, Row, Col, Descriptions, App, DatePicker, Alert, Tabs, Avatar, Mentions, Tooltip, Popover, Popconfirm, Drawer
} from 'antd'
import {
  PhoneOutlined, MailOutlined, MessageOutlined, CalendarOutlined,
  EditOutlined, ArrowRightOutlined, ShoppingOutlined, UserOutlined,
  FileTextOutlined, PlusOutlined, DeleteOutlined, RobotOutlined,
  ExpandOutlined, ClockCircleOutlined, WhatsAppOutlined
} from '@ant-design/icons'
import { linkWhatsApp } from '../../utils/whatsapp'

const { Title, Text } = Typography

const ETAPAS_PIPELINE = [
  'NUEVO', 'REACTIVADO', 'NO_CONTESTA', 'NO_GUSTO_IA', 'CONTACTO_INICIAL', 'RECONTACTO_2', 'RECONTACTO_3', 'RECONTACTO_4', 'COTIZACION_ENVIADA', 'INTERESADO',
  'VISITA_AGENDADA', 'VISITA_REALIZADA', 'SEGUIMIENTO_POST_VISITA',
  'NEGOCIACION', 'RESERVA', 'PROMESA', 'ESCRITURA', 'ENTREGA', 'POSTVENTA', 'PERDIDO'
]

function limpiarContext(text) {
  if (!text) return ''
  return text.replace(/\|\s*Fecha Reuni[oó]n:.*$/s, '').trim()
}

function parsearFechaComuro(context) {
  const match = context?.match(/Fecha Reuni[oó]n:\s*(\d{2}\/\d{2}\/\d{4})\|Hora Reunion:\s*(\d{2}:\d{2})/)
  if (!match) return null
  const [, fecha, hora] = match
  const [dia, mes, anio] = fecha.split('/')
  const dt = new Date(`${anio}-${mes}-${dia}T${hora}:00`)
  return isNaN(dt.getTime()) ? null : { fecha, hora, dt }
}

const TIPO_ICON = {
  LLAMADA: <PhoneOutlined />, EMAIL: <MailOutlined />,
  WHATSAPP: <MessageOutlined />, REUNION: <CalendarOutlined />, REUNION_COMERCIAL: <CalendarOutlined />,
  OTRO: <ClockCircleOutlined />, NOTA: <EditOutlined />,
}
const TIPO_COLOR = {
  LLAMADA: '#1677ff', EMAIL: '#722ed1', WHATSAPP: '#52c41a',
  REUNION: '#fa8c16', REUNION_COMERCIAL: '#fa8c16', OTRO: '#8c8c8c', NOTA: '#8c8c8c',
}
const TIPO_LABEL = {
  LLAMADA: 'Llamada', EMAIL: 'Email', WHATSAPP: 'WhatsApp',
  REUNION: 'Reunión', REUNION_COMERCIAL: 'Reunión comercial', OTRO: 'Otra', NOTA: 'Nota',
}

const TIPO_EMOJI = {
  LLAMADA: '📞', EMAIL: '✉️', WHATSAPP: '💬',
  REUNION: '📅', REUNION_COMERCIAL: '📅', OTRO: '📌', NOTA: '📝',
}

const AVATAR_COLORS = ['#1677ff', '#7c3aed', '#16a34a', '#f59e0b', '#0ea5e9', '#e11d48', '#0891b2', '#64748b']
const inicialesDe = (u) => {
  if (!u) return '·'
  const s = `${(u.nombre || '')[0] || ''}${(u.apellido || '')[0] || ''}`.toUpperCase()
  return s || '·'
}
const colorAvatar = (id) => AVATAR_COLORS[(Number(id) || 0) % AVATAR_COLORS.length]

// ─── Modal cambiar etapa ─────────────────────────────────────────
function ModalCambiarEtapa({ open, onClose, lead, onPerdido }) {
  const qc = useQueryClient()
  const [form] = Form.useForm()
  const { message } = App.useApp()

  const cambiar = useMutation({
    mutationFn: (d) => api.put(`/leads/${lead.id}/etapa`, d),
    onSuccess: () => {
      message.success('Etapa actualizada')
      qc.invalidateQueries({ queryKey: ['lead', lead.id] })
      qc.invalidateQueries({ queryKey: ['leads-kanban'] })
      onClose()
    },
    onError: err => message.error(err.response?.data?.error || 'Error')
  })

  const handleOk = () => {
    form.validateFields().then(values => {
      if (values.etapa === 'PERDIDO') {
        onClose()
        onPerdido()
      } else {
        cambiar.mutate(values)
      }
    })
  }

  return (
    <Modal title="Cambiar Etapa" open={open} onCancel={onClose}
      onOk={handleOk}
      okText="Guardar" cancelText="Cancelar" confirmLoading={cambiar.isPending}>
      <Form form={form} layout="vertical" style={{ marginTop: 16 }} initialValues={{ etapa: lead?.etapa }}>
        <Form.Item name="etapa" label="Nueva etapa" rules={[{ required: true }]}>
          <Select options={ETAPAS_PIPELINE.map(e => ({ value: e, label: ETAPA_LABEL[e] }))} />
        </Form.Item>
      </Form>
    </Modal>
  )
}

// ─── Modal registrar interacción ──────────────────────────────────
function ModalInteraccion({ open, onClose, leadId }) {
  const qc = useQueryClient()
  const [form] = Form.useForm()
  const { message } = App.useApp()

  const crear = useMutation({
    mutationFn: (d) => api.post(`/leads/${leadId}/actividades`, {
      leadId,
      tipo: d.tipo,
      descripcion: d.descripcion,
      ...(d.fecha && { fecha: d.fecha.toISOString() })
    }),
    onSuccess: () => {
      message.success('Actividad registrada')
      qc.invalidateQueries({ queryKey: ['lead', leadId] })
      qc.invalidateQueries({ queryKey: ['actividades-cal'] })
      onClose()
      form.resetFields()
    },
    onError: err => message.error(err.response?.data?.error || 'Error')
  })

  return (
    <Modal title="Registrar Actividad" open={open} onCancel={onClose}
      onOk={() => form.validateFields().then(crear.mutate)}
      okText="Registrar" cancelText="Cancelar" confirmLoading={crear.isPending}>
      <Form form={form} layout="vertical" style={{ marginTop: 16 }} initialValues={{ tipo: 'LLAMADA' }}>
        <Form.Item name="tipo" label="Tipo">
          <Select options={[
            { value: 'LLAMADA', label: '📞 Llamada' },
            { value: 'WHATSAPP', label: '💬 WhatsApp' },
            { value: 'EMAIL', label: '✉️ Email' },
            { value: 'REUNION_COMERCIAL', label: '📅 Reunión comercial' },
            { value: 'OTRO', label: '📌 Otra' },
          ]} />
        </Form.Item>
        <Form.Item name="fecha" label="Fecha y hora (dejar vacío = ahora)">
          <DatePicker showTime={{ format: 'HH:mm' }} format="DD/MM/YYYY HH:mm" style={{ width: '100%' }} placeholder="Seleccionar fecha/hora" />
        </Form.Item>
        <Form.Item name="descripcion" label="Descripción" rules={[{ required: true }]}>
          <Input.TextArea rows={3} placeholder="Ej: Llamar a las 5pm, Reunión de seguimiento, etc." />
        </Form.Item>
      </Form>
    </Modal>
  )
}

// ─── Acciones rápidas: WhatsApp + Llamada ─────────────────────────
// Horario de llamadas de Marcela (igual que backend/src/lib/autollamada.js)
function enHorarioMarcela() {
  const ahora = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Santiago' }))
  const d = ahora.getDay(), m = ahora.getHours() * 60 + ahora.getMinutes()
  if (d >= 1 && d <= 5) return m >= 540 && m < 1200
  if (d === 6) return m >= 600 && m < 1140
  return false
}

// Estado de la llamada de Marcela, en vivo (consulta cada 4 s mientras dura)
const ESTADO_MARCELA = {
  marcando:   { color: 'processing', texto: 'Marcando…' },
  sonando:    { color: 'processing', texto: 'Sonando…' },
  en_curso:   { color: 'green',      texto: 'En conversación' },
  procesando: { color: 'gold',       texto: 'Terminó · generando resumen…' },
  terminada:  { color: 'default',    texto: 'Terminó' },
  fallo:      { color: 'red',        texto: 'No se pudo llamar' },
  desconocido:{ color: 'default',    texto: 'Sin información' },
}
const FINALES = ['terminada', 'fallo', 'ninguna']
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function EstadoLlamadaMarcela({ leadId, activo, onFin }) {
  const qc = useQueryClient()
  const [ahora, setAhora] = useState(() => Date.now())
  const { data } = useQuery({
    queryKey: ['marcela-estado', leadId],
    queryFn: () => api.get(`/voz/llamada/${leadId}`).then(r => r.data),
    enabled: activo,
    refetchInterval: (q) => (FINALES.includes(q.state.data?.estado) ? false : 4000),
  })
  useEffect(() => {
    if (data?.estado !== 'en_curso') return
    const t = setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(t)
  }, [data?.estado])
  useEffect(() => {
    if (data && FINALES.includes(data.estado)) {
      qc.invalidateQueries({ queryKey: ['lead', leadId] })
      qc.invalidateQueries({ queryKey: ['actividades-cal'] })
    }
  }, [data?.estado])
  if (!activo || !data || data.estado === 'ninguna') return null
  const e = ESTADO_MARCELA[data.estado] || ESTADO_MARCELA.desconocido
  let texto = e.texto
  if (data.estado === 'en_curso' && data.inicio) texto += ` · ${mmss(Math.max(0, Math.round((ahora - data.inicio) / 1000)))}`
  if (data.estado === 'terminada') texto += data.contesto ? ` · contestó (${mmss(data.duracionSeg)})` : ' · no contestó'
  return (
    <Tooltip title={data.resumen || data.mensaje || 'Marcela (IA)'}>
      <Tag color={e.color} closable={FINALES.includes(data.estado)} onClose={onFin} style={{ marginInlineEnd: 0, padding: '4px 8px', fontSize: 13 }}>
        🤖 {texto}
      </Tag>
    </Tooltip>
  )
}

// Botón "Llamar con Marcela" (agente de voz) — por ahora solo GERENTE
function BotonMarcela({ lead }) {
  const qc = useQueryClient()
  const { message } = App.useApp()
  const [seguir, setSeguir] = useState(false)
  const tel = lead.contacto?.telefono
  const llamar = useMutation({
    mutationFn: () => api.post(`/voz/llamar/${lead.id}`),
    onSuccess: (r) => {
      message.success(`Marcela está llamando a ${r.data.numero}`)
      qc.removeQueries({ queryKey: ['marcela-estado', lead.id] })
      setSeguir(true)
      qc.invalidateQueries({ queryKey: ['lead', lead.id] })
    },
    onError: err => message.error(err.response?.data?.error || 'No se pudo iniciar la llamada'),
  })
  const fuera = !enHorarioMarcela()
  return (
    <Space size={8}>
      <Popconfirm
        title="¿Llamar con Marcela?"
        description={<div style={{ maxWidth: 260 }}>
          Marcela (IA) llamará ahora a {lead.contacto?.nombre} al {tel || 'teléfono del lead'}.
          {fuera && <div style={{ color: '#d97706', marginTop: 6 }}>⚠️ Estás fuera del horario de llamadas (L-V 9–20, sáb 10–19).</div>}
        </div>}
        okText="Llamar"
        cancelText="Cancelar"
        onConfirm={() => llamar.mutate()}
        disabled={!tel}
      >
        <Tooltip title={tel ? 'Llamar con Marcela (IA)' : 'El lead no tiene teléfono'}>
          <Button
            shape="circle"
            size="large"
            disabled={!tel}
            loading={llamar.isPending}
            icon={<RobotOutlined style={{ fontSize: 22 }} />}
            style={{
              width: 'var(--boton-accion, 48px)', height: 'var(--boton-accion, 48px)',
              background: tel ? '#7c3aed' : undefined, borderColor: tel ? '#7c3aed' : undefined, color: tel ? '#fff' : undefined,
              boxShadow: tel ? '0 4px 12px -2px #7c3aed88' : undefined
            }}
          />
        </Tooltip>
      </Popconfirm>
      <EstadoLlamadaMarcela leadId={lead.id} activo={seguir} onFin={() => setSeguir(false)} />
    </Space>
  )
}

function AccionesRapidas({ lead, enBarra = false }) {
  const { usuario } = useAuth()
  const qc = useQueryClient()
  const { message } = App.useApp()
  const [popLlamada, setPopLlamada] = useState(false)
  const [queDijo, setQueDijo] = useState('')
  const leadId = lead.id
  const tel = lead.contacto?.telefono
  const waHref = tel ? linkWhatsApp(tel, `Hola ${lead.contacto.nombre}, te contacto de BodeParking.`) : null

  const crear = useMutation({
    mutationFn: (d) => api.post(`/leads/${leadId}/actividades`, { leadId, ...d }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lead', leadId] })
      qc.invalidateQueries({ queryKey: ['actividades-cal'] })
    },
    onError: err => message.error(err.response?.data?.error || 'Error')
  })

  const registrarWhatsApp = () => {
    if (waHref) window.open(waHref, '_blank', 'noopener,noreferrer')
    crear.mutate({ tipo: 'WHATSAPP', descripcion: 'WhatsApp enviado' }, {
      onSuccess: () => message.success('WhatsApp registrado')
    })
  }

  const registrarLlamada = (contesto) => {
    const dijo = queDijo.trim()
    crear.mutate({
      tipo: 'LLAMADA',
      resultado: contesto ? 'CONTESTO' : 'NO_CONTESTO',
      descripcion: contesto ? (dijo || 'Contestó') : (dijo || 'No contestó')
    }, {
      onSuccess: () => {
        message.success(contesto ? 'Llamada registrada' : 'Marcado: no contestó')
        setQueDijo(''); setPopLlamada(false)
      }
    })
  }

  // En celular el registro de llamada abre como panel desde abajo: con un botón
  // grande para marcar y los dos resultados al alcance del pulgar
  const panelLlamada = (
    <div>
      {tel && (
        <Button type="primary" size="large" block icon={<PhoneOutlined />} href={`tel:${tel}`} style={{ marginBottom: 12 }}>
          Llamar a {tel}
        </Button>
      )}
      <Input.TextArea
        rows={3}
        value={queDijo}
        onChange={e => setQueDijo(e.target.value)}
        placeholder="¿Qué dijo? (opcional)"
        style={{ marginBottom: 12 }}
      />
      <div style={{ display: 'flex', gap: 10 }}>
        <Button danger size="large" style={{ flex: 1 }} onClick={() => registrarLlamada(false)} loading={crear.isPending}>No contestó</Button>
        <Button type="primary" size="large" style={{ flex: 1, background: '#16a34a' }} onClick={() => registrarLlamada(true)} loading={crear.isPending}>✓ Contestó</Button>
      </div>
    </div>
  )

  const contenidoLlamada = (
    <div style={{ width: 260 }}>
      {tel && (
        <a href={`tel:${tel}`} style={{ display: 'inline-block', marginBottom: 8, fontSize: 13 }}>
          <PhoneOutlined /> Llamar a {tel}
        </a>
      )}
      <Input.TextArea
        rows={2}
        value={queDijo}
        onChange={e => setQueDijo(e.target.value)}
        placeholder="¿Qué dijo? (opcional)"
        style={{ marginBottom: 8 }}
        autoFocus
      />
      <Space style={{ width: '100%', justifyContent: 'space-between' }}>
        <Button danger size="small" onClick={() => registrarLlamada(false)} loading={crear.isPending}>No contestó</Button>
        <Button type="primary" size="small" onClick={() => registrarLlamada(true)} loading={crear.isPending}>✓ Contestó</Button>
      </Space>
    </div>
  )

  return (
    <Space size={enBarra ? 8 : 10}>
      <Tooltip title="Enviar WhatsApp y registrar">
        <Button
          shape="circle"
          size="large"
          icon={<WhatsAppOutlined style={{ fontSize: 22 }} />}
          onClick={registrarWhatsApp}
          loading={crear.isPending}
          style={{
            width: 'var(--boton-accion, 48px)', height: 'var(--boton-accion, 48px)',
            background: '#25D366', borderColor: '#25D366', color: '#fff',
            boxShadow: '0 4px 12px -2px #25D36688'
          }}
        />
      </Tooltip>
      {enBarra ? (
        <>
          <Button
            shape="circle"
            size="large"
            aria-label="Llamar y registrar"
            icon={<PhoneOutlined style={{ fontSize: 22 }} />}
            onClick={() => setPopLlamada(true)}
            style={{
              width: 'var(--boton-accion, 48px)', height: 'var(--boton-accion, 48px)',
              background: '#1677ff', borderColor: '#1677ff', color: '#fff',
              boxShadow: '0 4px 12px -2px #1677ff88'
            }}
          />
          <Drawer
            placement="bottom"
            open={popLlamada}
            onClose={() => setPopLlamada(false)}
            title="Registrar llamada"
            size="auto"
            styles={{ body: { padding: 16 } }}
            destroyOnHidden
          >
            {panelLlamada}
          </Drawer>
        </>
      ) : (
      <Popover
        open={popLlamada}
        onOpenChange={setPopLlamada}
        trigger="click"
        title="Registrar llamada"
        content={contenidoLlamada}
        placement="bottomLeft"
        destroyTooltipOnHide
      >
        <Tooltip title="Registrar llamada">
          <Button
            shape="circle"
            size="large"
            icon={<PhoneOutlined style={{ fontSize: 22 }} />}
            style={{
              width: 'var(--boton-accion, 48px)', height: 'var(--boton-accion, 48px)',
              background: '#1677ff', borderColor: '#1677ff', color: '#fff',
              boxShadow: '0 4px 12px -2px #1677ff88'
            }}
          />
        </Tooltip>
      </Popover>
      )}
      {usuario?.rol === 'GERENTE' && <BotonMarcela lead={lead} />}
    </Space>
  )
}

// ─── Modal agendar visita ─────────────────────────────────────────
function ModalVisita({ open, onClose, leadId }) {
  const qc = useQueryClient()
  const [form] = Form.useForm()
  const { message } = App.useApp()

  const { data: edificios = [] } = useQuery({
    queryKey: ['edificios-activos'],
    queryFn: () => api.get('/edificios').then(r => r.data),
    enabled: open
  })
  const { data: vendedores = [] } = useQuery({
    queryKey: ['usuarios-vendedores'],
    queryFn: () => api.get('/usuarios').then(r => r.data.filter(u => ['VENDEDOR', 'JEFE_VENTAS', 'BROKER_EXTERNO'].includes(u.rol))),
    enabled: open
  })

  const crear = useMutation({
    mutationFn: (d) => api.post(`/leads/${leadId}/visitas`, d),
    onSuccess: () => {
      message.success('Visita agendada')
      qc.invalidateQueries({ queryKey: ['lead', leadId] })
      qc.invalidateQueries({ queryKey: ['leads-kanban'] })
      qc.invalidateQueries({ queryKey: ['visitas-todas'] })
      onClose()
      form.resetFields()
    },
    onError: err => message.error(err.response?.data?.error || 'Error')
  })

  return (
    <Modal title="Agendar Visita" open={open} onCancel={onClose}
      onOk={() => form.validateFields().then(v => crear.mutate({ leadId, ...v, fechaHora: new Date(v.fechaHora).toISOString() }))}
      okText="Agendar" cancelText="Cancelar" confirmLoading={crear.isPending}>
      <Form form={form} layout="vertical" style={{ marginTop: 16 }} initialValues={{ tipo: 'presencial' }}>
        <Form.Item name="fechaHora" label="Fecha y hora" rules={[{ required: true }]}>
          <Input type="datetime-local" />
        </Form.Item>
        <Form.Item name="tipo" label="Tipo">
          <Select options={[{ value: 'presencial', label: 'Presencial' }, { value: 'virtual', label: 'Virtual' }]} />
        </Form.Item>
        <Form.Item name="enlace" label="Link de la reunión (Meet/Zoom)">
          <Input placeholder="https://meet.google.com/..." />
        </Form.Item>
        <Form.Item name="vendedorId" label="Quién realiza la visita">
          <Select allowClear placeholder="Seleccionar..." options={vendedores.map(v => ({ value: v.id, label: `${v.nombre} ${v.apellido}` }))} />
        </Form.Item>
        <Form.Item name="edificioId" label="Proyecto / Edificio">
          <Select allowClear placeholder="Seleccionar proyecto..." options={edificios.map(e => ({ value: e.id, label: e.nombre }))} />
        </Form.Item>
        <Form.Item name="notas" label="Notas">
          <Input.TextArea rows={3} placeholder="Observaciones..." />
        </Form.Item>
      </Form>
    </Modal>
  )
}

// ─── Modal registrar resultado de visita ──────────────────────────
function ModalResultadoVisita({ open, onClose, visita, leadId }) {
  const qc = useQueryClient()
  const [form] = Form.useForm()
  const { message } = App.useApp()

  const registrar = useMutation({
    mutationFn: (d) => api.put(`/leads/${leadId}/visitas/${visita.id}`, d),
    onSuccess: () => {
      message.success('Resultado registrado')
      qc.invalidateQueries({ queryKey: ['lead', String(leadId)] })
      qc.invalidateQueries({ queryKey: ['visitas-todas'] })
      onClose()
      form.resetFields()
    },
    onError: err => message.error(err.response?.data?.error || 'Error')
  })

  return (
    <Modal
      title="Registrar resultado de visita"
      open={open}
      onCancel={onClose}
      onOk={() => form.validateFields().then(registrar.mutate)}
      okText="Guardar"
      cancelText="Cancelar"
      confirmLoading={registrar.isPending}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
        <Form.Item name="resultado" label="¿Asistió el cliente?" rules={[{ required: true, message: 'Indica si asistió' }]}>
          <Select
            options={[
              { value: 'ASISTIO', label: '✅ Sí asistió' },
              { value: 'NO_ASISTIO', label: '❌ No asistió' },
            ]}
          />
        </Form.Item>
        <Form.Item name="notas" label="Notas de la visita" rules={[{ required: true, message: 'Agrega una nota' }]}>
          <Input.TextArea rows={4} placeholder="¿Cómo resultó la visita? ¿Próximos pasos?" />
        </Form.Item>
      </Form>
    </Modal>
  )
}

// ─── Modal editar visita ──────────────────────────────────────────
function ModalEditarVisita({ open, onClose, visita, leadId }) {
  const qc = useQueryClient()
  const { message } = App.useApp()
  const [loading, setLoading] = useState(false)
  const [fechaHora, setFechaHora] = useState('')
  const [tipo, setTipo] = useState('presencial')
  const [notas, setNotas] = useState('')
  const [enlace, setEnlace] = useState('')
  const [vendedorId, setVendedorId] = useState(undefined)
  const [edificioId, setEdificioId] = useState(undefined)

  const toLocalDatetime = (iso) => {
    if (!iso) return ''
    const d = new Date(iso)
    const pad = n => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  useEffect(() => {
    if (visita) {
      setFechaHora(toLocalDatetime(visita.fechaHora))
      setTipo(visita.tipo || 'presencial')
      setNotas(visita.notas || '')
      setEnlace(visita.enlace || '')
      setVendedorId(visita.vendedor?.id || undefined)
      setEdificioId(visita.edificioId || undefined)
    }
  }, [visita?.id])

  const { data: edificios = [] } = useQuery({
    queryKey: ['edificios-activos'],
    queryFn: () => api.get('/edificios').then(r => r.data),
    enabled: open
  })
  const { data: vendedores = [] } = useQuery({
    queryKey: ['usuarios-vendedores'],
    queryFn: () => api.get('/usuarios').then(r => r.data.filter(u => ['VENDEDOR', 'JEFE_VENTAS', 'BROKER_EXTERNO'].includes(u.rol))),
    enabled: open
  })

  const handleSave = async () => {
    if (!fechaHora) { message.error('La fecha y hora son requeridas'); return }
    if (!visita?.id) return
    setLoading(true)
    try {
      const fechaHoraUTC = new Date(fechaHora).toISOString()
      await api.patch(`/leads/${leadId}/visitas/${visita.id}`, { fechaHora: fechaHoraUTC, tipo, notas, enlace, vendedorId, edificioId })
      await qc.refetchQueries({ queryKey: ['lead', String(leadId)], type: 'active' })
      qc.invalidateQueries({ queryKey: ['visitas-todas'] })
      message.success('Visita actualizada')
      onClose()
    } catch (err) {
      message.error(err.response?.data?.error || 'Error al actualizar visita')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal
      title="Editar visita"
      open={open}
      onCancel={onClose}
      onOk={handleSave}
      okText="Guardar"
      cancelText="Cancelar"
      confirmLoading={loading}
    >
      <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <div style={{ marginBottom: 4, fontSize: 13 }}>Fecha y hora</div>
          <Input type="datetime-local" value={fechaHora} onChange={e => setFechaHora(e.target.value)} />
        </div>
        <div>
          <div style={{ marginBottom: 4, fontSize: 13 }}>Tipo</div>
          <Select value={tipo} onChange={setTipo} style={{ width: '100%' }}
            options={[{ value: 'presencial', label: 'Presencial' }, { value: 'virtual', label: 'Virtual' }]} />
        </div>
        <div>
          <div style={{ marginBottom: 4, fontSize: 13 }}>Link de la reunión (Meet/Zoom)</div>
          <Input value={enlace} onChange={e => setEnlace(e.target.value)} placeholder="https://meet.google.com/..." />
        </div>
        <div>
          <div style={{ marginBottom: 4, fontSize: 13 }}>Quién realiza la visita</div>
          <Select allowClear value={vendedorId} onChange={v => setVendedorId(v)} style={{ width: '100%' }}
            placeholder="Seleccionar..." options={vendedores.map(v => ({ value: v.id, label: `${v.nombre} ${v.apellido}` }))} />
        </div>
        <div>
          <div style={{ marginBottom: 4, fontSize: 13 }}>Proyecto / Edificio</div>
          <Select allowClear value={edificioId} onChange={v => setEdificioId(v)} style={{ width: '100%' }}
            placeholder="Seleccionar proyecto..." options={edificios.map(e => ({ value: e.id, label: e.nombre }))} />
        </div>
        <div>
          <div style={{ marginBottom: 4, fontSize: 13 }}>Notas</div>
          <Input.TextArea rows={3} value={notas} onChange={e => setNotas(e.target.value)} placeholder="Observaciones..." />
        </div>
      </div>
    </Modal>
  )
}


// Renderiza el texto de una nota resaltando las @menciones (nombre completo) en azul.
function TextoConMenciones({ texto, usuarios = [], style }) {
  if (!texto) return null
  const nombres = usuarios
    .map(u => `${u.nombre} ${u.apellido || ''}`.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length) // más largos primero, evita matches parciales
  if (!nombres.length) return <Text style={style}>{texto}</Text>

  const escapar = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const patron = new RegExp(`@(${nombres.map(escapar).join('|')})`, 'g')
  const partes = []
  let last = 0, m, i = 0
  while ((m = patron.exec(texto)) !== null) {
    if (m.index > last) partes.push(texto.slice(last, m.index))
    partes.push(
      <span key={`m${i++}`} style={{ color: '#1677ff', fontWeight: 600 }}>@{m[1]}</span>
    )
    last = m.index + m[0].length
  }
  if (last < texto.length) partes.push(texto.slice(last))
  return <Text style={style}>{partes}</Text>
}

// ─── Nota rápida inline ───────────────────────────────────────────
function NotaRapida({ leadId }) {
  const qc = useQueryClient()
  const { message } = App.useApp()
  const [descripcion, setDescripcion] = useState('')
  const [edificioId, setEdificioId] = useState(undefined)
  const [unidadesIds, setUnidadesIds] = useState([])
  const [loading, setLoading] = useState(false)

  const { data: edificios = [] } = useQuery({
    queryKey: ['edificios-activos'],
    queryFn: () => api.get('/edificios').then(r => r.data)
  })
  const { data: unidades = [] } = useQuery({
    queryKey: ['unidades-edificio', edificioId],
    queryFn: () => api.get('/unidades', { params: { edificioId } }).then(r => r.data),
    enabled: !!edificioId
  })
  const { data: equipo = [] } = useQuery({
    queryKey: ['usuarios-mencionables'],
    queryFn: () => api.get('/usuarios/mencionables').then(r => r.data),
    staleTime: 300000,
  })

  // Opciones de mención: el valor es el nombre completo (nombre + apellido)
  const { opciones, nombreAId } = useMemo(() => {
    const map = {}
    const opts = []
    for (const u of equipo) {
      const full = `${u.nombre} ${u.apellido || ''}`.trim()
      map[full] = u.id
      opts.push({ value: full, label: full })
    }
    return { opciones: opts, nombreAId: map }
  }, [equipo])

  const handleSubmit = async () => {
    if (!descripcion.trim()) return
    setLoading(true)
    try {
      // Extraer @menciones del texto → ids de usuario (match por nombre completo)
      const mencionados = Object.entries(nombreAId)
        .filter(([full]) => descripcion.includes(`@${full}`))
        .map(([, id]) => id)

      // Construir descripción con contexto de interés
      let texto = descripcion.trim()
      const partes = []
      if (edificioId) {
        const edif = edificios.find(e => e.id === edificioId)
        if (edif) partes.push(`📍 ${edif.nombre}`)
      }
      if (unidadesIds.length > 0) {
        const nums = unidades.filter(u => unidadesIds.includes(u.id)).map(u => u.numero)
        if (nums.length) partes.push(`Unidades: ${nums.join(', ')}`)
      }
      if (partes.length) texto = `${texto}\n${partes.join(' · ')}`

      await api.post(`/leads/${leadId}/interacciones`, { leadId, tipo: 'NOTA', descripcion: texto, mencionados })
      message.success(mencionados.length ? `Nota guardada · ${mencionados.length} persona(s) notificada(s)` : 'Nota guardada')
      qc.invalidateQueries({ queryKey: ['lead', leadId] })
      setDescripcion('')
      setEdificioId(undefined)
      setUnidadesIds([])
    } catch {
      message.error('Error al guardar nota')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ padding: '12px 0 16px', borderBottom: '1px solid #f0f0f0', marginBottom: 12 }}>
      <Mentions
        rows={2}
        value={descripcion}
        onChange={setDescripcion}
        options={opciones}
        prefix="@"
        placeholder="Agregar nota... (escribí @ para etiquetar a alguien)"
        style={{ marginBottom: 8, width: '100%' }}
        onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleSubmit() }}
      />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Select
          allowClear
          placeholder="Edificio de interés"
          value={edificioId}
          onChange={v => { setEdificioId(v); setUnidadesIds([]) }}
          style={{ flex: 1, minWidth: 140 }}
          options={edificios.map(e => ({ value: e.id, label: e.nombre }))}
          size="small"
        />
        <Select
          mode="multiple"
          allowClear
          placeholder="Unidades"
          value={unidadesIds}
          onChange={setUnidadesIds}
          disabled={!edificioId}
          style={{ flex: 1, minWidth: 140 }}
          options={unidades.map(u => ({ value: u.id, label: `${u.tipo === 'BODEGA' ? '🏪' : '🚗'} ${u.numero}` }))}
          size="small"
          maxTagCount={2}
        />
        <Button
          type="primary"
          size="small"
          loading={loading}
          disabled={!descripcion.trim()}
          onClick={handleSubmit}
        >
          Guardar nota
        </Button>
      </div>
      <div style={{ fontSize: 11, color: '#bbb', marginTop: 4 }}>Cmd+Enter para guardar rápido · Edificio y unidades son opcionales</div>
    </div>
  )
}

// ─── Nota individual: texto + reacciones + respuestas ──────────────
const EMOJIS_REACCION = ['👍', '❤️', '😂', '🎉', '👀', '✅', '🔥', '🙏']

function NotaItem({ nota, leadId, equipo, usuarioActual }) {
  const qc = useQueryClient()
  const { message } = App.useApp()
  const [mostrarResponder, setMostrarResponder] = useState(false)
  const [respuesta, setRespuesta] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [popoverAbierto, setPopoverAbierto] = useState(false)

  // Opciones de @mención (valor = nombre completo)
  const { opciones, nombreAId } = useMemo(() => {
    const map = {}; const opts = []
    for (const u of equipo) {
      const full = `${u.nombre} ${u.apellido || ''}`.trim()
      map[full] = u.id; opts.push({ value: full, label: full })
    }
    return { opciones: opts, nombreAId: map }
  }, [equipo])

  // Agrupar reacciones por emoji
  const grupos = useMemo(() => {
    const g = {}
    for (const r of (nota.reacciones || [])) {
      if (!g[r.emoji]) g[r.emoji] = []
      g[r.emoji].push(r.usuario)
    }
    return g
  }, [nota.reacciones])

  const toggleReaccion = async (emoji) => {
    setPopoverAbierto(false)
    try {
      await api.post(`/interacciones/${nota.id}/reacciones`, { emoji })
      qc.invalidateQueries({ queryKey: ['lead', leadId] })
    } catch {
      message.error('No se pudo reaccionar')
    }
  }

  const enviarRespuesta = async () => {
    if (!respuesta.trim()) return
    setEnviando(true)
    try {
      const mencionados = Object.entries(nombreAId)
        .filter(([full]) => respuesta.includes(`@${full}`))
        .map(([, id]) => id)
      await api.post(`/interacciones/${nota.id}/respuestas`, { descripcion: respuesta.trim(), mencionados })
      qc.invalidateQueries({ queryKey: ['lead', leadId] })
      setRespuesta(''); setMostrarResponder(false)
    } catch {
      message.error('No se pudo responder')
    } finally {
      setEnviando(false)
    }
  }

  const paletaEmojis = (
    <div style={{ display: 'flex', gap: 4 }}>
      {EMOJIS_REACCION.map(e => (
        <span
          key={e}
          onClick={() => toggleReaccion(e)}
          style={{ cursor: 'pointer', fontSize: 20, padding: '2px 4px', borderRadius: 6, lineHeight: 1 }}
          onMouseEnter={ev => ev.currentTarget.style.background = '#f0f0f0'}
          onMouseLeave={ev => ev.currentTarget.style.background = 'transparent'}
        >{e}</span>
      ))}
    </div>
  )

  return (
    <div style={{ display: 'flex', gap: 12, padding: '12px 0' }}>
      <Avatar
        shape="square"
        style={{ background: colorAvatar(nota.usuario?.id), flex: 'none', borderRadius: 9, fontSize: 12, fontWeight: 600 }}
        size={34}
      >
        {inicialesDe(nota.usuario)}
      </Avatar>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <Text strong style={{ fontSize: 13 }}>
            {nota.usuario ? `${nota.usuario.nombre} ${nota.usuario.apellido || ''}` : 'Sistema'}
          </Text>
          <Text type="secondary" style={{ fontSize: 11.5, whiteSpace: 'nowrap', flexShrink: 0 }}>
            {formatDistanceToNow(new Date(nota.fecha), { addSuffix: true, locale: es })}
          </Text>
        </div>
        <TextoConMenciones texto={nota.descripcion} usuarios={equipo} style={{ fontSize: 13, color: '#3a4452', whiteSpace: 'pre-wrap', display: 'block', marginTop: 2 }} />

        {/* Barra de reacciones + acciones */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
          {Object.entries(grupos).map(([emoji, usuarios]) => {
            const yoReaccione = usuarios.some(u => u.id === usuarioActual?.id)
            const nombres = usuarios.map(u => `${u.nombre} ${u.apellido || ''}`.trim()).join(', ')
            return (
              <Tooltip key={emoji} title={nombres}>
                <span
                  onClick={() => toggleReaccion(emoji)}
                  style={{
                    cursor: 'pointer', fontSize: 12.5, lineHeight: 1, padding: '3px 8px', borderRadius: 12,
                    border: `1px solid ${yoReaccione ? '#1496c9' : '#e8e8e8'}`,
                    background: yoReaccione ? '#e6f4fb' : '#fafafa',
                    color: yoReaccione ? '#0e6a91' : '#555', fontWeight: 500,
                    display: 'inline-flex', alignItems: 'center', gap: 4
                  }}
                >
                  <span style={{ fontSize: 14 }}>{emoji}</span>{usuarios.length}
                </span>
              </Tooltip>
            )
          })}
          <Popover
            open={popoverAbierto}
            onOpenChange={setPopoverAbierto}
            trigger="click"
            content={paletaEmojis}
            placement="topLeft"
          >
            <span style={{ cursor: 'pointer', fontSize: 12.5, color: '#999', padding: '3px 8px', borderRadius: 12, border: '1px dashed #e0e0e0' }}>
              😊 +
            </span>
          </Popover>
          <span
            onClick={() => setMostrarResponder(v => !v)}
            style={{ cursor: 'pointer', fontSize: 12, color: '#1496c9', fontWeight: 500, marginLeft: 2 }}
          >
            Responder
          </span>
        </div>

        {/* Respuestas existentes */}
        {(nota.respuestas || []).length > 0 && (
          <div style={{ marginTop: 8, paddingLeft: 12, borderLeft: '2px solid #f0f0f0', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {nota.respuestas.map(r => (
              <div key={`r-${r.id}`} style={{ display: 'flex', gap: 8 }}>
                <Avatar shape="square" size={24} style={{ background: colorAvatar(r.usuario?.id), flex: 'none', borderRadius: 7, fontSize: 10, fontWeight: 600 }}>
                  {inicialesDe(r.usuario)}
                </Avatar>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                    <Text strong style={{ fontSize: 12 }}>{r.usuario ? `${r.usuario.nombre} ${r.usuario.apellido || ''}` : 'Sistema'}</Text>
                    <Text type="secondary" style={{ fontSize: 11 }}>{formatDistanceToNow(new Date(r.fecha), { addSuffix: true, locale: es })}</Text>
                  </div>
                  <TextoConMenciones texto={r.descripcion} usuarios={equipo} style={{ fontSize: 12.5, color: '#3a4452', whiteSpace: 'pre-wrap', display: 'block', marginTop: 1 }} />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Input de respuesta */}
        {mostrarResponder && (
          <div style={{ marginTop: 8, paddingLeft: 12 }}>
            <Mentions
              rows={2}
              value={respuesta}
              onChange={setRespuesta}
              options={opciones}
              prefix="@"
              placeholder="Escribí una respuesta... (@ para etiquetar)"
              style={{ width: '100%', marginBottom: 6 }}
              onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) enviarRespuesta() }}
            />
            <Space>
              <Button type="primary" size="small" loading={enviando} disabled={!respuesta.trim()} onClick={enviarRespuesta}>Responder</Button>
              <Button size="small" onClick={() => { setMostrarResponder(false); setRespuesta('') }}>Cancelar</Button>
            </Space>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Cotizaciones del lead ─────────────────────────────────────────
const ESTADO_COT_COLOR = { BORRADOR: 'default', ENVIADA: 'blue', ACEPTADA: 'green', RECHAZADA: 'red' }
const ESTADO_COT_LABEL = { BORRADOR: 'Borrador', ENVIADA: 'Enviada', ACEPTADA: 'Aceptada', RECHAZADA: 'Rechazada' }
const ESTADO_VENTA_COLOR = { RESERVA: 'cyan', PROMESA: 'gold', ESCRITURA: 'purple', ENTREGADO: 'green', ANULADO: 'red' }
const ESTADO_VENTA_LABEL = { RESERVA: 'Reserva', PROMESA: 'Promesa', ESCRITURA: 'Escritura', ENTREGADO: 'Entregado', ANULADO: 'Caída' }

function CotizacionesLead({ leadId }) {
  const navigate = useNavigate()
  const { data: cotizaciones = [], isLoading } = useQuery({
    queryKey: ['cotizaciones', leadId],
    queryFn: () => api.get('/cotizaciones', { params: { leadId } }).then(r => r.data)
  })

  const totalUF = (items) => items.reduce((s, i) => s + i.precioListaUF, 0)

  return (
    <Card
      title={<><FileTextOutlined /> Cotizaciones ({cotizaciones.length})</>}
      extra={
        <Button size="small" icon={<PlusOutlined />} onClick={() => navigate(`/cotizaciones/nueva?leadId=${leadId}`)}>
          Nueva
        </Button>
      }
      loading={isLoading}
    >
      {cotizaciones.length === 0 ? (
        <Text type="secondary" style={{ display: 'block', textAlign: 'center', padding: '16px 0' }}>
          Sin cotizaciones. Crea una con el botón "Nueva".
        </Text>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {cotizaciones.map(c => (
            <div
              key={c.id}
              onClick={() => navigate(`/cotizaciones/${c.id}`)}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '10px 14px', borderRadius: 8,
                background: '#fafafa', border: '1px solid #f0f0f0',
                cursor: 'pointer', transition: 'border-color 0.2s',
              }}
              onMouseEnter={e => e.currentTarget.style.borderColor = '#adc6ff'}
              onMouseLeave={e => e.currentTarget.style.borderColor = '#f0f0f0'}
            >
              <div>
                <Space size={8}>
                  <Text strong style={{ fontSize: 13 }}>Cotización #{c.id}</Text>
                  <Tag color={ESTADO_COT_COLOR[c.estado]} style={{ fontSize: 11 }}>{ESTADO_COT_LABEL[c.estado]}</Tag>
                  {c.ventaOrigen && (
                    <Tag color={ESTADO_VENTA_COLOR[c.ventaOrigen.estado] || 'default'} style={{ fontSize: 11 }}>
                      Venta: {ESTADO_VENTA_LABEL[c.ventaOrigen.estado] || c.ventaOrigen.estado}
                    </Tag>
                  )}
                </Space>
                <div>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    {c._count.items} unidad{c._count.items !== 1 ? 'es' : ''} · {totalUF(c.items).toFixed(2)} UF base
                    {' · '}{format(new Date(c.creadoEn), "d MMM yyyy", { locale: es })}
                  </Text>
                </div>
              </div>
              <Button size="small" type="link" icon={<FileTextOutlined />}>Ver</Button>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

// ─── Modal editar contacto ─────────────────────────────────────────
function ModalEditarContacto({ open, onClose, lead }) {
  const qc = useQueryClient()
  const [form] = Form.useForm()
  const { message } = App.useApp()

  const editar = useMutation({
    mutationFn: (d) => api.put(`/contactos/${lead.contacto.id}`, d),
    onSuccess: () => {
      message.success('Contacto actualizado')
      qc.invalidateQueries({ queryKey: ['lead', String(lead.id)] })
      onClose()
    },
    onError: err => message.error(err.response?.data?.error || 'Error')
  })

  const c = lead?.contacto
  return (
    <Modal
      title="Editar contacto"
      open={open}
      onCancel={onClose}
      onOk={() => form.validateFields().then(vals => editar.mutate({
        ...vals,
        fechaNacimiento: vals.fechaNacimiento ? vals.fechaNacimiento.toISOString() : null,
      }))}
      okText="Guardar"
      cancelText="Cancelar"
      confirmLoading={editar.isPending}
      width={600}
      afterOpenChange={(o) => {
        if (o && c) form.setFieldsValue({
          nombre: c.nombre,
          apellido: c.apellido,
          rut: c.rut || '',
          telefono: c.telefono || '',
          email: c.email || '',
          empresa: c.empresa || '',
          fechaNacimiento: c.fechaNacimiento ? dayjs(c.fechaNacimiento) : null,
          ciudadNacimiento: c.ciudadNacimiento || '',
          estadoCivil: c.estadoCivil || '',
          profesion: c.profesion || '',
          nacionalidad: c.nacionalidad || '',
          regimenMatrimonial: c.regimenMatrimonial || '',
          direccionParticular: c.direccionParticular || '',
        })
      }}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="nombre" label="Nombre" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="apellido" label="Apellido">
              <Input />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="rut" label="RUT">
              <Input placeholder="12.345.678-9" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="telefono" label="Teléfono">
              <Input />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="email" label="Email">
              <Input type="email" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="empresa" label="Empresa">
              <Input />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="fechaNacimiento" label="Fecha de nacimiento">
              <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="ciudadNacimiento" label="Ciudad de nacimiento">
              <Input placeholder="Ej: Santiago, Chile" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="estadoCivil" label="Estado civil">
              <Select allowClear options={[
                { value: 'Soltero/a', label: 'Soltero/a' },
                { value: 'Casado/a', label: 'Casado/a' },
                { value: 'Divorciado/a', label: 'Divorciado/a' },
                { value: 'Viudo/a', label: 'Viudo/a' },
                { value: 'Conviviente civil', label: 'Conviviente civil' },
              ]} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="regimenMatrimonial" label="Régimen matrimonial">
              <Select allowClear options={[
                { value: 'Sociedad conyugal', label: 'Sociedad conyugal' },
                { value: 'Separación Total de Bienes', label: 'Separación Total de Bienes' },
                { value: 'Participación en los gananciales', label: 'Participación en los gananciales' },
              ]} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="profesion" label="Profesión">
              <Input />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="nacionalidad" label="Nacionalidad">
              <Input />
            </Form.Item>
          </Col>
          <Col span={24}>
            <Form.Item name="direccionParticular" label="Dirección particular">
              <Input placeholder="Ej: Radal 1225, Quinta Normal. Depto 908" />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  )
}

// ─── Modal editar datos del lead (notas, campaña) ─────────────────
function ModalEditarLead({ open, onClose, lead }) {
  const qc = useQueryClient()
  const [form] = Form.useForm()
  const { message } = App.useApp()

  const editar = useMutation({
    mutationFn: (d) => api.put(`/leads/${lead.id}`, d),
    onSuccess: () => {
      message.success('Lead actualizado')
      qc.invalidateQueries({ queryKey: ['lead', String(lead.id)] })
      onClose()
    },
    onError: err => message.error(err.response?.data?.error || 'Error')
  })

  return (
    <Modal
      title="Editar lead"
      open={open}
      onCancel={onClose}
      onOk={() => form.validateFields().then(editar.mutate)}
      okText="Guardar"
      cancelText="Cancelar"
      confirmLoading={editar.isPending}
      afterOpenChange={(o) => {
        if (o) form.setFieldsValue({
          campana: lead?.campana || '',
          presupuestoAprox: lead?.presupuestoAprox || '',
        })
      }}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
        <Form.Item name="campana" label="Campaña">
          <Input placeholder="Nombre de la campaña..." />
        </Form.Item>
        <Form.Item name="presupuestoAprox" label="Presupuesto aprox. (UF)">
          <Input type="number" />
        </Form.Item>
      </Form>
    </Modal>
  )
}


// ─── Página principal ──────────────────────────────────────────────
// Botón con ícono y texto debajo, para la barra de acciones del celular
function BotonBarra({ icono, texto, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
        background: 'none', border: 'none', padding: '4px 2px', flex: 1, minWidth: 0,
        color: '#334155', fontSize: 11, cursor: 'pointer',
      }}
    >
      <span style={{ fontSize: 19, lineHeight: 1 }}>{icono}</span>
      {texto}
    </button>
  )
}

export default function LeadDetalle() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { esGerenciaOJV, usuario } = useAuth()

  const [modalEtapa, setModalEtapa] = useState(false)
  const [modalPerdido, setModalPerdido] = useState(false)
  const [modalInteraccion, setModalInteraccion] = useState(false)
  const [modalVisita, setModalVisita] = useState(false)
  const [modalEditarContacto, setModalEditarContacto] = useState(false)
  const [modalEditarLead, setModalEditarLead] = useState(false)
  const [visitaEditando, setVisitaEditando] = useState(null)
  const [visitaResultando, setVisitaResultando] = useState(null)
  const [modalComuro, setModalComuro] = useState(false)

  const qc = useQueryClient()
  const { message, modal } = App.useApp()
  const isMobile = useIsMobile()

  const cambiarEtapa = useMutation({
    mutationFn: ({ etapa, motivoPerdidaCat, motivoPerdidaNota }) =>
      api.put(`/leads/${id}/etapa`, { etapa, motivoPerdidaCat, motivoPerdidaNota }),
    onSuccess: () => {
      message.success('Etapa actualizada')
      qc.invalidateQueries({ queryKey: ['lead', Number(id)] })
      qc.invalidateQueries({ queryKey: ['leads-kanban'] })
    },
    onError: err => message.error(err.response?.data?.error || 'Error al cambiar etapa')
  })

  // Registrar actividad de WhatsApp (usado al tocar el número de teléfono)
  const registrarWhatsApp = useMutation({
    mutationFn: () => api.post(`/leads/${id}/actividades`, { leadId: Number(id), tipo: 'WHATSAPP', descripcion: 'WhatsApp enviado' }),
    onSuccess: () => {
      message.success('WhatsApp registrado')
      qc.invalidateQueries({ queryKey: ['lead', Number(id)] })
      qc.invalidateQueries({ queryKey: ['actividades-cal'] })
    },
    onError: err => message.error(err.response?.data?.error || 'Error')
  })

  const handleConfirmarPerdido = (values) => {
    cambiarEtapa.mutate(
      { etapa: 'PERDIDO', ...values },
      { onSettled: () => setModalPerdido(false) }
    )
  }

  const mutEliminarVisita = useMutation({
    mutationFn: (visitaId) => api.delete(`/leads/${id}/visitas/${visitaId}`),
    onSuccess: () => {
      message.success('Visita eliminada')
      qc.invalidateQueries({ queryKey: ['lead', id] })
      qc.invalidateQueries({ queryKey: ['visitas-todas'] })
    },
    onError: err => message.error(err.response?.data?.error || 'Sin permiso para eliminar')
  })

  const confirmarEliminarVisita = (visita) => {
    modal.confirm({
      title: 'Eliminar visita',
      content: `¿Seguro que quieres eliminar la visita del ${format(new Date(visita.fechaHora), "d MMM yyyy 'a las' HH:mm", { locale: es })}?`,
      okText: 'Eliminar',
      okType: 'danger',
      cancelText: 'Cancelar',
      onOk: () => mutEliminarVisita.mutate(visita.id)
    })
  }

  const { data: todosVendedores = [] } = useQuery({
    queryKey: ['usuarios-todos-activos'],
    queryFn: () => api.get('/usuarios').then(r => r.data.filter(u => u.activo)),
    enabled: esGerenciaOJV,
  })

  const cambiarVendedor = useMutation({
    mutationFn: (vendedorId) => api.put(`/leads/${id}`, { vendedorId: vendedorId || null }),
    onSuccess: () => {
      message.success('Vendedor actualizado')
      qc.invalidateQueries({ queryKey: ['lead', id] })
    },
    onError: err => message.error(err.response?.data?.error || 'Error al cambiar vendedor'),
  })

  const { data: lead, isLoading } = useQuery({
    queryKey: ['lead', id],
    queryFn: () => api.get(`/leads/${id}`).then(r => r.data)
  })

  // Equipo (para resaltar @menciones en azul dentro de las notas)
  const { data: equipoMenciones = [] } = useQuery({
    queryKey: ['usuarios-mencionables'],
    queryFn: () => api.get('/usuarios/mencionables').then(r => r.data),
    staleTime: 300000,
  })

  if (isLoading) return <div style={{ textAlign: 'center', padding: 60 }}><Spin size="large" /></div>
  if (!lead) return <Text type="secondary" style={{ padding: 24, display: 'block' }}>Lead no encontrado.</Text>

  // Actividades = acciones con fecha (van al calendario): actividades + visitas
  const actividades = [
    ...(lead.actividades || []).map(a => ({ ...a, _tipo: 'actividad' })),
    ...(lead.visitas || []).map(v => ({ ...v, _tipo: 'visita', fecha: v.fechaHora }))
  ].sort((a, b) => new Date(b.fecha) - new Date(a.fecha))

  // Notas = comentarios libres (interacciones tipo NOTA)
  const notas = (lead.interacciones || [])
    .toSorted((a, b) => new Date(b.fecha) - new Date(a.fecha))

  // Timeline custom: badge cuadrado con emoji + línea conectora
  const renderActividad = (item, i, total) => {
    const esVisita = item._tipo === 'visita'
    const color = esVisita ? '#f59e0b' : (TIPO_COLOR[item.tipo] || '#64748b')
    const emoji = esVisita ? '📅' : (TIPO_EMOJI[item.tipo] || '📌')
    const last = i === total - 1
    return (
      <div key={esVisita ? `v-${item.id}` : `a-${item.id}`} style={{ position: 'relative', padding: `0 0 ${last ? 2 : 18}px 34px` }}>
        {!last && (
          <span style={{ position: 'absolute', left: 13, top: 26, bottom: 0, width: 2, background: 'linear-gradient(#e7eaf0,#f3f4f7)' }} />
        )}
        <span style={{
          position: 'absolute', left: 0, top: 1, width: 26, height: 26, borderRadius: 8,
          background: color, color: '#fff', display: 'grid', placeItems: 'center', fontSize: 13,
          boxShadow: `0 2px 6px -1px ${color}66`
        }}>{emoji}</span>

        {esVisita ? (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
              <Space wrap size={6}>
                <Text strong style={{ fontSize: 13.5 }}>Visita {item.tipo}</Text>
                {item.resultado === 'ASISTIO'
                  ? <Tag color="green" style={{ marginInlineEnd: 0 }}>Asistió</Tag>
                  : item.resultado === 'NO_ASISTIO'
                  ? <Tag color="red" style={{ marginInlineEnd: 0 }}>No asistió</Tag>
                  : <Tag color="default" style={{ marginInlineEnd: 0 }}>Pendiente</Tag>}
              </Space>
              <Space size={2}>
                {!item.resultado && (
                  <Button size="small" type="primary" ghost onClick={() => setVisitaResultando(item)}>Registrar resultado</Button>
                )}
                <Button type="text" size="small" icon={<EditOutlined />} onClick={() => setVisitaEditando(item)} />
                {(esGerenciaOJV || item.vendedor?.id === usuario?.id) && (
                  <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => confirmarEliminarVisita(item)} />
                )}
              </Space>
            </div>
            <div><Text type="secondary" style={{ fontSize: 12 }}>{fechaHoraChile(item.fechaHora)}</Text></div>
            {item.vendedor && <div><Text type="secondary" style={{ fontSize: 12 }}>👤 {item.vendedor.nombre} {item.vendedor.apellido}</Text></div>}
            {item.enlace && (
              <div style={{ marginTop: 2 }}>
                <a href={item.enlace} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12 }}>🔗 Unirse a la reunión</a>
              </div>
            )}
            {item.notas && <Text style={{ fontSize: 13, display: 'block', marginTop: 4, color: '#3a4452' }}>{item.notas}</Text>}
          </div>
        ) : (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <Space size={6} wrap>
                <Text strong style={{ fontSize: 13.5 }}>{TIPO_LABEL[item.tipo] || item.tipo}</Text>
                {item.tipo === 'LLAMADA' && item.resultado === 'CONTESTO' && <Tag color="green" style={{ marginInlineEnd: 0 }}>Contestó</Tag>}
                {item.tipo === 'LLAMADA' && item.resultado === 'NO_CONTESTO' && <Tag color="red" style={{ marginInlineEnd: 0 }}>No contestó</Tag>}
              </Space>
              <Text type="secondary" style={{ fontSize: 12, whiteSpace: 'nowrap', flexShrink: 0 }}>
                {formatDistanceToNow(new Date(item.fecha), { addSuffix: true, locale: es })}
              </Text>
            </div>
            {item.usuario && <div><Text type="secondary" style={{ fontSize: 12 }}>{item.usuario.nombre} {item.usuario.apellido}</Text></div>}
            <TextoConMenciones texto={item.descripcion} usuarios={equipoMenciones} style={{ fontSize: 13, color: '#3a4452', whiteSpace: 'pre-wrap', display: 'block', marginTop: 1 }} />
            {/* Las reuniones guardan en resultado qué unidades se le mostraron */}
            {item.tipo === 'REUNION_COMERCIAL' && item.resultado && (
              <Text type="secondary" style={{ fontSize: 12.5, display: 'block', marginTop: 3 }}>{item.resultado}</Text>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 960, margin: '0 auto' }} className={isMobile ? 'con-barra-inferior' : undefined}>
      {/* Breadcrumb */}
      <Space style={{ marginBottom: isMobile ? 10 : 16 }}>
        <Button type="link" style={{ padding: 0 }} onClick={() => navigate('/leads')}>← Leads</Button>
        <Text type="secondary">/</Text>
        <Text type="secondary">{lead.contacto.nombre} {lead.contacto.apellido}</Text>
      </Space>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: isMobile ? 14 : 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
          {!isMobile && <AccionesRapidas lead={lead} />}
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <Title level={4} style={{ margin: 0 }}>{lead.contacto.nombre} {lead.contacto.apellido}</Title>
              <BotonFavorito leadId={lead.id} />
            </div>
            <Space style={{ marginTop: 6 }}>
              <Tag color={ETAPA_COLOR[lead.etapa]}>{ETAPA_LABEL[lead.etapa]}</Tag>
              {lead.contacto.origen && <Tag>{lead.contacto.origen.toLowerCase().replace('_', ' ')}</Tag>}
            </Space>
          </div>
        </div>
        <Space wrap className="acciones-scroll-movil">
          <Button
            size="small"
            onClick={() => navigate(`/reunion/${id}`)}
            style={{ borderColor: '#0091C3', color: '#0091C3', fontWeight: 600 }}
          >
            Modo reunión
          </Button>
          {!isMobile && <Button size="small" onClick={() => setModalInteraccion(true)}>+ Actividad</Button>}
          {!isMobile && <Button size="small" icon={<CalendarOutlined />} onClick={() => setModalVisita(true)}>Agendar visita</Button>}
          <Button size="small" icon={<FileTextOutlined />} onClick={() => navigate(`/cotizaciones/nueva?leadId=${id}`)}>
            Nueva cotización
          </Button>
          {!isMobile && <Button size="small" icon={<ArrowRightOutlined />} onClick={() => setModalEtapa(true)}>Cambiar etapa</Button>}
          {lead.ventas?.length === 1 && (
            <Button type="primary" size="small" icon={<ShoppingOutlined />} onClick={() => navigate(`/ventas/${lead.ventas[0].id}`)}>
              Ver Venta
            </Button>
          )}
          {lead.ventas?.length > 1 && (
            lead.ventas.map(v => (
              <Button key={v.id} size="small" icon={<ShoppingOutlined />} onClick={() => navigate(`/ventas/${v.id}`)}>
                Venta #{v.id} — {v.estado}
              </Button>
            ))
          )}
        </Space>
      </div>

      <Row gutter={[16, 16]}>
        {/* Columna izquierda */}
        <Col xs={24} md={8}>
          <Space direction="vertical" style={{ width: '100%' }} size={12}>
            {/* Banners pérdida */}
            {lead.perdidaAutomatica && (
              <Alert
                type="info"
                showIcon
                icon={<span>🤖</span>}
                message="Perdido automáticamente"
                description={`Estaba en ${ETAPA_LABEL[lead.etapaAntesDePerdido] || lead.etapaAntesDePerdido || '—'} sin actividad. Regla aplicada el ${dayjs(lead.perdidaAutomaticaEn).format('DD/MM/YYYY HH:mm')}.`}
                style={{ marginBottom: 12 }}
              />
            )}
            {lead.etapa === 'PERDIDO' && lead.motivoPerdidaCat && (
              <Alert
                type="error"
                showIcon
                message={
                  <span>
                    Motivo: <Tag color="red" style={{ margin: '0 4px' }}>{MOTIVO_PERDIDA_LABEL[lead.motivoPerdidaCat] || lead.motivoPerdidaCat}</Tag>
                    {lead.etapaAntesDePerdido && (
                      <> · Desde: <Tag style={{ margin: '0 4px' }}>{ETAPA_LABEL[lead.etapaAntesDePerdido] || lead.etapaAntesDePerdido}</Tag></>
                    )}
                  </span>
                }
                description={lead.motivoPerdidaNota || undefined}
                style={{ marginBottom: 12 }}
              />
            )}

            {/* Contacto */}
            <Card
              size="small"
              title={<><UserOutlined /> Contacto</>}
              extra={<Button type="text" size="small" icon={<EditOutlined />} onClick={() => setModalEditarContacto(true)} />}
            >
              <Space direction="vertical" size={4} style={{ width: '100%' }}>
                {lead.contacto.telefono && (
                  <Space size={4}>
                    {linkWhatsApp(lead.contacto.telefono, `Hola ${lead.contacto.nombre}, te contacto de BodeParking.`) ? (
                      <a
                        href={linkWhatsApp(lead.contacto.telefono, `Hola ${lead.contacto.nombre}, te contacto de BodeParking.`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir WhatsApp y registrar"
                        onClick={() => registrarWhatsApp.mutate()}
                      >
                        <Space size={6}><WhatsAppOutlined style={{ color: '#25D366' }} /><Text style={{ fontSize: 13 }}>{lead.contacto.telefono}</Text></Space>
                      </a>
                    ) : (
                      <Space size={6}><PhoneOutlined /><Text style={{ fontSize: 13 }}>{lead.contacto.telefono}</Text></Space>
                    )}
                    <a href={`tel:${lead.contacto.telefono}`} title="Llamar">
                      <PhoneOutlined style={{ color: '#8c8c8c' }} />
                    </a>
                  </Space>
                )}
                {lead.contacto.email && (
                  <Space>
                    <MailOutlined />
                    <Text style={{ fontSize: 13 }}>{lead.contacto.email}</Text>
                  </Space>
                )}
                {lead.contacto.rut && <Text type="secondary" style={{ fontSize: 13 }}>RUT: {lead.contacto.rut}</Text>}
                {lead.contacto.empresa && <Text type="secondary" style={{ fontSize: 13 }}>🏢 {lead.contacto.empresa}</Text>}
                {lead.contacto.fechaNacimiento && <Text type="secondary" style={{ fontSize: 13 }}>📅 {format(new Date(lead.contacto.fechaNacimiento), 'dd/MM/yyyy')}</Text>}
                {lead.contacto.ciudadNacimiento && <Text type="secondary" style={{ fontSize: 13 }}>🌍 {lead.contacto.ciudadNacimiento}</Text>}
                {lead.contacto.estadoCivil && <Text type="secondary" style={{ fontSize: 13 }}>💍 {lead.contacto.estadoCivil}</Text>}
                {lead.contacto.regimenMatrimonial && <Text type="secondary" style={{ fontSize: 13 }}>📄 {lead.contacto.regimenMatrimonial}</Text>}
                {lead.contacto.profesion && <Text type="secondary" style={{ fontSize: 13 }}>💼 {lead.contacto.profesion}</Text>}
                {lead.contacto.nacionalidad && <Text type="secondary" style={{ fontSize: 13 }}>🏳️ {lead.contacto.nacionalidad}</Text>}
                {lead.contacto.direccionParticular && <Text type="secondary" style={{ fontSize: 13 }}>📍 {lead.contacto.direccionParticular}</Text>}
              </Space>
            </Card>

            {/* Unidad de interés */}
            {lead.unidadInteres && (
              <Card size="small" title="Unidad de interés">
                <Text strong style={{ display: 'block' }}>
                  {lead.unidadInteres.tipo === 'BODEGA' ? '📦 Bodega' : '🚗 Estacionamiento'} {lead.unidadInteres.numero}
                </Text>
                <Text type="secondary" style={{ fontSize: 13 }}>{lead.unidadInteres.edificio?.nombre}</Text>
                <div><Text strong style={{ color: '#1677ff' }}>{lead.unidadInteres.precioUF} UF</Text></div>
              </Card>
            )}

            {/* Vendedor */}
            <Card size="small" title="Vendedor asignado">
              {esGerenciaOJV ? (
                <Select
                  style={{ width: '100%' }}
                  size="small"
                  allowClear
                  placeholder="Sin vendedor asignado"
                  value={lead.vendedor?.id || undefined}
                  onChange={(val) => cambiarVendedor.mutate(val)}
                  loading={cambiarVendedor.isPending}
                  options={todosVendedores.map(v => ({ value: v.id, label: `${v.nombre} ${v.apellido}` }))}
                />
              ) : (
                lead.vendedor
                  ? <Text style={{ fontSize: 13 }}><Text strong>{lead.vendedor.nombre} {lead.vendedor.apellido}</Text></Text>
                  : <Text type="secondary" style={{ fontSize: 13 }}>Sin vendedor asignado</Text>
              )}
            </Card>

            {(lead.campana || lead.presupuestoAprox) && (
              <Card size="small" title="Info del lead" extra={<Button type="text" size="small" icon={<EditOutlined />} onClick={() => setModalEditarLead(true)} />}>
                {lead.campana && <div><Text type="secondary" style={{ fontSize: 12 }}>📣 Campaña: {lead.campana}</Text></div>}
                {lead.presupuestoAprox && <div><Text type="secondary" style={{ fontSize: 12 }}>💰 Presupuesto: {lead.presupuestoAprox} UF</Text></div>}
              </Card>
            )}

            {/* Pipeline (en celular sobra: la etapa ya está en el encabezado) */}
            {!isMobile && <Card size="small" title="Pipeline">
              {ETAPAS_PIPELINE.filter(e => e !== 'PERDIDO').map(etapa => {
                const indiceActual = ETAPAS_PIPELINE.indexOf(lead.etapa)
                const i = ETAPAS_PIPELINE.indexOf(etapa)
                const completada = i < indiceActual
                const actual = etapa === lead.etapa
                return (
                  <div key={etapa} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 0' }}>
                    <span style={{ fontSize: 12, color: completada ? '#52c41a' : actual ? '#1677ff' : '#d9d9d9' }}>
                      {completada ? '✓' : actual ? '●' : '○'}
                    </span>
                    <Text style={{ fontSize: 12, color: actual ? '#1677ff' : completada ? '#52c41a' : '#bfbfbf', fontWeight: actual ? 600 : 400 }}>
                      {ETAPA_LABEL[etapa]}
                    </Text>
                  </div>
                )
              })}
              {lead.etapa === 'PERDIDO' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                  <Text style={{ fontSize: 12, color: '#ff4d4f', fontWeight: 600 }}>✗ Perdido</Text>
                  {lead.motivoPerdidaCat && <Tag color="red" style={{ fontSize: 11, margin: 0 }}>{MOTIVO_PERDIDA_LABEL[lead.motivoPerdidaCat] || lead.motivoPerdidaCat}</Tag>}
                  {lead.perdidaAutomatica && <Tag color="blue" style={{ fontSize: 11, margin: 0 }}>🤖 Auto</Tag>}
                </div>
              )}
            </Card>}
          </Space>
        </Col>

        {/* Columna derecha: tabs Actividades / Emails */}
        <Col xs={24} md={16}>
          <Tabs
            defaultActiveKey="actividades"
            type="card"
            size="small"
            items={[
              {
                key: 'actividades',
                label: `Actividades (${actividades.length})`,
                children: (
                  <Space direction="vertical" style={{ width: '100%' }} size={12}>
                    {/* ACTIVIDADES — acciones con fecha (calendario) */}
                    <Card
                      title={<span>📋 Actividades <Text type="secondary" style={{ fontWeight: 400 }}>({actividades.length})</Text></span>}
                      extra={<Button type="link" size="small" onClick={() => setModalInteraccion(true)}>+ Agregar</Button>}
                    >
                      {actividades.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '32px 0', color: '#aaa' }}>
                          <Text type="secondary">Sin actividades registradas.</Text>
                        </div>
                      ) : (
                        <div style={{ marginTop: 6 }}>
                          {actividades.map((it, i) => renderActividad(it, i, actividades.length))}
                        </div>
                      )}
                    </Card>

                    {/* NOTAS — comentarios libres (lista con avatar) */}
                    <Card title={<span>💬 Notas <Text type="secondary" style={{ fontWeight: 400 }}>({notas.length})</Text></span>}>
                      <NotaRapida leadId={id} />
                      {notas.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '20px 0', color: '#aaa' }}>
                          <Text type="secondary">Sin notas.</Text>
                        </div>
                      ) : (
                        <div style={{ marginTop: 4 }}>
                          {notas.map((n, i) => (
                            <div key={`n-${n.id}`} style={{ borderTop: i === 0 ? 'none' : '1px solid #f0f0f0' }}>
                              <NotaItem nota={n} leadId={id} equipo={equipoMenciones} usuarioActual={usuario} />
                            </div>
                          ))}
                        </div>
                      )}
                    </Card>

            <CotizacionesLead leadId={id} />

            {/* Comuro — debajo de cotizaciones */}
            {lead.comuroData && (() => {
              const reunion = parsearFechaComuro(lead.comuroData.context)
              const contextoLimpio = limpiarContext(lead.comuroData.context)
              return (
                <Card
                  style={{ marginTop: 16, borderColor: '#ede9fe', borderTop: '3px solid #7c3aed' }}
                  title={
                    <Space>
                      <RobotOutlined style={{ color: '#7c3aed', fontSize: 16 }} />
                      <Text strong style={{ color: '#7c3aed' }}>Datos Comuro</Text>
                      {lead.comuroThreadId && (
                        <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>· Thread: {lead.comuroThreadId}</Text>
                      )}
                    </Space>
                  }
                  extra={
                    lead.comuroData.conversation_url
                      ? <a href={lead.comuroData.conversation_url} target="_blank" rel="noreferrer" style={{ fontSize: 13 }}>Ver conversación →</a>
                      : null
                  }
                >
                  {/* Reunión agendada — destacada arriba */}
                  {reunion && (
                    <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: '10px 14px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 20 }}>📅</span>
                      <div>
                        <Text strong style={{ fontSize: 13, color: '#15803d' }}>
                          Reunión agendada — {reunion.fecha} · {reunion.hora}
                        </Text>
                        {contextoLimpio && (
                          <div style={{ fontSize: 12, color: '#166534', marginTop: 2 }}>
                            {contextoLimpio.split('\n')[0].slice(0, 120)}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Grid datos estructurados */}
                  <Row gutter={[16, 8]}>
                    {(lead.comuroData.interes_tipo_activo || lead.comuroData.interes_ubicacion || lead.comuroData.interes_superficie || lead.comuroData.interes_presupuesto || lead.comuroData.value_deal) && (
                      <Col xs={24} sm={12} md={6}>
                        <Text type="secondary" style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, display: 'block', marginBottom: 6 }}>INTERÉS</Text>
                        {lead.comuroData.interes_tipo_activo && <div style={{ fontSize: 13 }}>📦 {lead.comuroData.interes_tipo_activo}</div>}
                        {lead.comuroData.interes_ubicacion && <div style={{ fontSize: 13 }}>📍 {lead.comuroData.interes_ubicacion}</div>}
                        {lead.comuroData.interes_superficie && <div style={{ fontSize: 13 }}>📐 {lead.comuroData.interes_superficie}</div>}
                        {lead.comuroData.interes_presupuesto && lead.comuroData.interes_presupuesto !== 'false' && <div style={{ fontSize: 13 }}>💰 {lead.comuroData.interes_presupuesto}</div>}
                        {lead.comuroData.value_deal && <div style={{ fontSize: 13, color: '#059669', fontWeight: 600 }}>{lead.comuroData.value_deal}</div>}
                      </Col>
                    )}

                    {(lead.comuroData.lead_prospect !== undefined || lead.comuroData.cumple_requisitos !== undefined || lead.comuroData.opportunity_prospect !== undefined) && (
                      <Col xs={24} sm={12} md={6}>
                        <Text type="secondary" style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, display: 'block', marginBottom: 6 }}>CALIFICACIÓN</Text>
                        {lead.comuroData.lead_prospect !== undefined && (
                          <div style={{ fontSize: 13 }}>{lead.comuroData.lead_prospect ? '✅' : '❌'} Prospecto: <Text strong>{lead.comuroData.lead_prospect ? 'Sí' : 'No'}</Text></div>
                        )}
                        {lead.comuroData.cumple_requisitos !== undefined && (
                          <div style={{ fontSize: 13 }}>{lead.comuroData.cumple_requisitos ? '✅' : '❌'} Cumple req.: <Text strong>{lead.comuroData.cumple_requisitos ? 'Sí' : 'No'}</Text></div>
                        )}
                        {lead.comuroData.opportunity_prospect !== undefined && (
                          <div style={{ fontSize: 13 }}>{lead.comuroData.opportunity_prospect ? '✅' : '❌'} Oportunidad: <Text strong>{lead.comuroData.opportunity_prospect ? 'Sí' : 'No'}</Text></div>
                        )}
                      </Col>
                    )}

                    {(lead.comuroData.coordinar_reunion !== undefined || lead.comuroData.tipo_contacto || lead.comuroData.fecha_visita || lead.comuroData.solicito_imagenes || lead.comuroData.pregunta_direccion) && (
                      <Col xs={24} sm={12} md={6}>
                        <Text type="secondary" style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, display: 'block', marginBottom: 6 }}>CONTACTO</Text>
                        {lead.comuroData.tipo_contacto && <div style={{ fontSize: 13 }}>📱 {lead.comuroData.tipo_contacto}</div>}
                        {lead.comuroData.coordinar_reunion !== undefined && (
                          <div style={{ fontSize: 13 }}>{lead.comuroData.coordinar_reunion ? '✅' : '❌'} Quiere visita</div>
                        )}
                        {lead.comuroData.fecha_visita && <div style={{ fontSize: 13 }}>📅 {lead.comuroData.fecha_visita} {lead.comuroData.hora_visita || ''}</div>}
                        {lead.comuroData.solicito_imagenes && <div style={{ fontSize: 13 }}>🖼 Solicitó imágenes</div>}
                        {lead.comuroData.pregunta_direccion && <div style={{ fontSize: 13 }}>📍 Preguntó dirección</div>}
                      </Col>
                    )}

                    {(lead.comuroData.utm_source || lead.comuroData.utm_campaign || lead.comuroData.source_type || lead.comuroData.campaign) && (
                      <Col xs={24} sm={12} md={6}>
                        <Text type="secondary" style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, display: 'block', marginBottom: 6 }}>ORIGEN</Text>
                        {lead.comuroData.source_type && <div style={{ fontSize: 13 }}>🔗 {lead.comuroData.source_type}</div>}
                        {lead.comuroData.utm_source && <div style={{ fontSize: 13 }}>Fuente: {lead.comuroData.utm_source}</div>}
                        {lead.comuroData.utm_medium && <div style={{ fontSize: 13 }}>Medio: {lead.comuroData.utm_medium}</div>}
                        {lead.comuroData.utm_campaign && <div style={{ fontSize: 12, color: '#6b7280' }}>{lead.comuroData.utm_campaign}</div>}
                        {lead.comuroData.campaign && <div style={{ fontSize: 12, color: '#6b7280' }}>{lead.comuroData.campaign}</div>}
                      </Col>
                    )}
                  </Row>

                  {/* Contexto limpio abajo */}
                  {contextoLimpio && (
                    <div style={{ background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8, padding: '10px 14px', marginTop: 16 }}>
                      <Text type="secondary" style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, display: 'block', marginBottom: 4 }}>RESUMEN CONVERSACIÓN</Text>
                      <Text style={{ fontSize: 12, color: '#374151', whiteSpace: 'pre-wrap' }}>{contextoLimpio}</Text>
                    </div>
                  )}
                </Card>
              )
            })()}
                  </Space>
                ),
              },
              {
                key: 'emails',
                label: (
                  <span>
                    Emails
                    {lead.emailsNoLeidos > 0 && (
                      <Tag color="orange" style={{ marginLeft: 6, fontSize: 11, fontWeight: 600 }}>
                        {lead.emailsNoLeidos} sin leer
                      </Tag>
                    )}
                  </span>
                ),
                children: (
                  <EmailCard
                    leadId={parseInt(id)}
                    emailPara={lead.contacto.email}
                    nombreLead={`${lead.contacto.nombre} ${lead.contacto.apellido}`.trim()}
                  />
                ),
              },
            ]}
          />
        </Col>
      </Row>
      {isMobile && (
        <div className="barra-inferior-movil">
          <AccionesRapidas lead={lead} enBarra />
          <BotonBarra icono={<PlusOutlined />} texto="Actividad" onClick={() => setModalInteraccion(true)} />
          <BotonBarra icono={<CalendarOutlined />} texto="Visita" onClick={() => setModalVisita(true)} />
          <BotonBarra icono={<ArrowRightOutlined />} texto="Etapa" onClick={() => setModalEtapa(true)} />
        </div>
      )}
      <ModalCambiarEtapa   open={modalEtapa}          onClose={() => setModalEtapa(false)}          lead={lead} onPerdido={() => setModalPerdido(true)} />
      <ModalPerdido
        open={modalPerdido}
        etapaActual={lead?.etapa}
        onConfirm={handleConfirmarPerdido}
        onCancel={() => setModalPerdido(false)}
        loading={cambiarEtapa.isPending}
      />
      <ModalInteraccion    open={modalInteraccion}    onClose={() => setModalInteraccion(false)}    leadId={id} />
      <ModalVisita         open={modalVisita}         onClose={() => setModalVisita(false)}         leadId={id} />
      <ModalEditarContacto open={modalEditarContacto} onClose={() => setModalEditarContacto(false)} lead={lead} />
      <ModalEditarLead     open={modalEditarLead}     onClose={() => setModalEditarLead(false)}     lead={lead} />
      <Modal
        title={<><RobotOutlined style={{ color: '#7c3aed' }} /> Datos Comuro</>}
        open={modalComuro}
        onCancel={() => setModalComuro(false)}
        footer={null}
        width={640}
      >
        {lead.comuroData && (
          <div style={{ maxHeight: 500, overflowY: 'auto' }}>
            {Object.entries(lead.comuroData)
              .filter(([, v]) => v !== null && v !== undefined && v !== '')
              .map(([k, v]) => (
                <div key={k} style={{ display: 'flex', gap: 8, padding: '4px 0', borderBottom: '1px solid #f0f0f0' }}>
                  <Text type="secondary" style={{ fontSize: 12, minWidth: 180, flexShrink: 0 }}>{k}</Text>
                  <Text style={{ fontSize: 13, wordBreak: 'break-word' }}>{String(v)}</Text>
                </div>
              ))}
          </div>
        )}
      </Modal>

      <ModalEditarVisita
        open={!!visitaEditando}
        onClose={() => setVisitaEditando(null)}
        visita={visitaEditando}
        leadId={id}
      />
      <ModalResultadoVisita
        open={!!visitaResultando}
        onClose={() => setVisitaResultando(null)}
        visita={visitaResultando}
        leadId={id}
      />
    </div>
  )
}
