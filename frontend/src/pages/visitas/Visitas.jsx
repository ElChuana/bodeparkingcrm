import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Table, Tag, Typography, Select, Space, DatePicker,
  Button, Tabs, Calendar, Badge, Tooltip, App, Popconfirm, Segmented
} from 'antd'
import { useNavigate } from 'react-router-dom'
import { CalendarOutlined, UnorderedListOutlined, LeftOutlined, RightOutlined, CheckOutlined, ScheduleOutlined } from '@ant-design/icons'
import { format, startOfMonth, endOfMonth, addMonths, subMonths } from 'date-fns'
import { es } from 'date-fns/locale'
import dayjs from 'dayjs'
import api from '../../services/api'
import { horaChile, diaChile, fechaHoraChile } from '../../utils/fechaChile'

const { Title, Text } = Typography
const { RangePicker } = DatePicker

const RESULTADO_COLOR = { ASISTIO: 'green', NO_ASISTIO: 'red' }
const RESULTADO_LABEL = { ASISTIO: 'Asistió', NO_ASISTIO: 'No asistió' }

const TIPO_COLOR = {
  LLAMADA: '#1677ff', EMAIL: '#722ed1', WHATSAPP: '#52c41a',
  REUNION: '#fa8c16', REUNION_COMERCIAL: '#fa8c16', OTRO: '#8c8c8c', NOTA: '#8c8c8c',
}
const TIPO_BADGE = {
  LLAMADA: 'processing', EMAIL: 'error', WHATSAPP: 'success',
  REUNION: 'warning', REUNION_COMERCIAL: 'warning', OTRO: 'default', NOTA: 'default',
}
const TIPO_LABEL = {
  LLAMADA: 'Llamada', EMAIL: 'Email', WHATSAPP: 'WhatsApp',
  REUNION: 'Reunión', REUNION_COMERCIAL: 'Reunión comercial', OTRO: 'Otra',
}

// ─── Vista Pendientes del equipo ──────────────────────────────────
// Tareas agendadas sin cerrar (llamar de vuelta, llamar al cliente, reuniones…),
// incluidas las que deja Marcela (IA). Gerencia ve todas; un vendedor, las suyas.
function VistaPendientes({ vendedorId, setVendedorId, vendedores }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { message } = App.useApp()
  const [cuando, setCuando] = useState('todas')

  const { data: tareas = [], isLoading } = useQuery({
    queryKey: ['actividades-pendientes', vendedorId],
    queryFn: () => api.get('/actividades/pendientes', { params: vendedorId ? { usuarioId: vendedorId } : {} }).then(r => r.data),
    refetchInterval: 60_000,
  })

  const cerrar = useMutation({
    mutationFn: (t) => api.patch(`/leads/${t.leadId}/actividades/${t.id}`, { resultado: 'HECHO' }),
    onSuccess: () => {
      message.success('Tarea marcada como hecha')
      qc.invalidateQueries({ queryKey: ['actividades-pendientes'] })
      qc.invalidateQueries({ queryKey: ['actividades-cal'] })
    },
    onError: err => message.error(err.response?.data?.error || 'No se pudo cerrar la tarea'),
  })

  const hoyDia = diaChile(new Date())
  const visibles = tareas.filter(t =>
    cuando === 'atrasadas' ? t.atrasada
      : cuando === 'hoy' ? diaChile(t.fecha) === hoyDia
        : true)
  const nAtrasadas = tareas.filter(t => t.atrasada).length

  const columns = [
    { title: 'Cuándo', dataIndex: 'fecha', width: 150,
      render: (f, t) => <Space direction="vertical" size={0}>
        <Text strong={t.atrasada} type={t.atrasada ? 'danger' : undefined}>{fechaHoraChile(f)}</Text>
        {t.atrasada && <Tag color="red" style={{ marginInlineEnd: 0 }}>Atrasada</Tag>}
      </Space> },
    { title: 'Responsable', dataIndex: 'responsable', width: 150 },
    { title: 'Cliente', dataIndex: 'cliente', width: 190,
      render: (c, t) => <Space direction="vertical" size={0}>
        <a onClick={() => navigate(`/leads/${t.leadId}`)}>{c || 'Sin nombre'}</a>
        <Text type="secondary" style={{ fontSize: 12 }}>{t.telefono}</Text>
      </Space> },
    { title: 'Tipo', dataIndex: 'tipo', width: 120,
      render: tipo => <Tag color={TIPO_BADGE[tipo] === 'processing' ? 'blue' : TIPO_BADGE[tipo] === 'success' ? 'green' : TIPO_BADGE[tipo] === 'warning' ? 'orange' : 'default'}>{TIPO_LABEL[tipo] || tipo}</Tag> },
    { title: 'Qué hacer', dataIndex: 'descripcion',
      render: d => <Typography.Paragraph style={{ margin: 0 }} ellipsis={{ rows: 2, expandable: true, symbol: 'más' }}>{d}</Typography.Paragraph> },
    { title: '', key: 'acciones', width: 90,
      render: (_, t) => <Popconfirm title="¿Marcar como hecha?" okText="Hecha" cancelText="Cancelar" onConfirm={() => cerrar.mutate(t)}>
        <Button size="small" icon={<CheckOutlined />} loading={cerrar.isPending && cerrar.variables?.id === t.id}>Hecha</Button>
      </Popconfirm> },
  ]

  return (
    <>
      <Space wrap style={{ marginBottom: 16 }}>
        <Select
          allowClear
          placeholder="Todos los responsables"
          style={{ width: 200 }}
          value={vendedorId}
          onChange={setVendedorId}
          options={vendedores.map(u => ({ value: u.id, label: `${u.nombre} ${u.apellido}` }))}
        />
        <Segmented value={cuando} onChange={setCuando} options={[
          { value: 'todas', label: `Todas (${tareas.length})` },
          { value: 'atrasadas', label: `Atrasadas (${nAtrasadas})` },
          { value: 'hoy', label: 'Hoy' },
        ]} />
        <Text type="secondary" style={{ fontSize: 12 }}>Tareas agendadas sin cerrar, de los últimos 30 días y los próximos 30.</Text>
      </Space>
      <Table
        dataSource={visibles}
        columns={columns}
        rowKey="id"
        loading={isLoading}
        size="small"
        pagination={{ pageSize: 25, showSizeChanger: false }}
        scroll={{ x: 900 }}
        locale={{ emptyText: 'No hay tareas pendientes' }}
      />
    </>
  )
}

// ─── Vista Calendario ─────────────────────────────────────────────
function VistaCalendario({ vendedorId, edificioId }) {
  const [mesActual, setMesActual] = useState(new Date())

  const desde = startOfMonth(mesActual).toISOString()
  const hasta  = endOfMonth(mesActual).toISOString()

  const { data: visitas = [] } = useQuery({
    queryKey: ['visitas-cal', desde, hasta, vendedorId, edificioId],
    queryFn: () => api.get('/visitas', {
      params: {
        desde, hasta,
        ...(vendedorId && { vendedorId }),
        ...(edificioId && { edificioId })
      }
    }).then(r => r.data)
  })

  const { data: actividades = [] } = useQuery({
    queryKey: ['actividades-cal', desde, hasta, vendedorId],
    queryFn: () => api.get('/actividades', {
      params: {
        desde, hasta,
        ...(vendedorId && { usuarioId: vendedorId })
      }
    }).then(r => r.data)
  })

  // Agrupar por fecha ISO (YYYY-MM-DD)
  const eventosPorDia = useMemo(() => {
    const mapa = {}

    for (const v of visitas) {
      const dia = diaChile(v.fechaHora)
      if (!mapa[dia]) mapa[dia] = []
      mapa[dia].push({
        tipo: 'visita',
        hora: horaChile(v.fechaHora),
        label: `${v.lead?.contacto?.nombre} ${v.lead?.contacto?.apellido}`,
        subtitulo: v.edificio?.nombre || v.tipo,
        color: '#fa8c16',
        leadId: v.lead?.id,
        resultado: v.resultado,
      })
    }

    for (const a of actividades) {
      if (a.tipo === 'NOTA') continue
      const dia = diaChile(a.fecha)
      if (!mapa[dia]) mapa[dia] = []
      mapa[dia].push({
        tipo: 'actividad',
        hora: horaChile(a.fecha),
        label: `${a.lead?.contacto?.nombre} ${a.lead?.contacto?.apellido}`,
        subtitulo: TIPO_LABEL[a.tipo] || a.tipo,
        color: TIPO_COLOR[a.tipo] || '#8c8c8c',
        badgeStatus: TIPO_BADGE[a.tipo] || 'default',
        leadId: a.lead?.id,
      })
    }

    // Ordenar cada día por hora
    for (const dia of Object.keys(mapa)) {
      mapa[dia].sort((a, b) => a.hora.localeCompare(b.hora))
    }

    return mapa
  }, [visitas, actividades])

  const navigate = useNavigate()

  const cellRender = (current, info) => {
    if (info.type !== 'date') return info.originNode
    const dia = current.format('YYYY-MM-DD')
    const eventos = eventosPorDia[dia] || []
    if (eventos.length === 0) return null

    return (
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {eventos.slice(0, 5).map((ev, i) => (
          <li key={i}
            style={{ cursor: ev.leadId ? 'pointer' : 'default', marginBottom: 1 }}
            onClick={ev.leadId ? (e) => { e.stopPropagation(); navigate(`/leads/${ev.leadId}`) } : undefined}
          >
            <Tooltip title={`${ev.hora} · ${ev.label}${ev.subtitulo ? ` · ${ev.subtitulo}` : ''}`}>
              <Badge
                status={ev.tipo === 'visita' ? 'warning' : (ev.badgeStatus || 'default')}
                text={
                  <span style={{ fontSize: 11, color: ev.color }}>
                    {ev.hora} {ev.label}
                  </span>
                }
              />
            </Tooltip>
          </li>
        ))}
        {eventos.length > 5 && (
          <li style={{ fontSize: 11, color: '#8c8c8c' }}>+{eventos.length - 5} más</li>
        )}
      </ul>
    )
  }

  return (
    <div>
      {/* Navegación de mes */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <Button size="small" icon={<LeftOutlined />} onClick={() => setMesActual(subMonths(mesActual, 1))} />
        <Text strong style={{ fontSize: 15, minWidth: 160, textAlign: 'center' }}>
          {format(mesActual, 'MMMM yyyy', { locale: es })}
        </Text>
        <Button size="small" icon={<RightOutlined />} onClick={() => setMesActual(addMonths(mesActual, 1))} />
        <Button size="small" onClick={() => setMesActual(new Date())}>Hoy</Button>
        <Space size={4} style={{ marginLeft: 8 }}>
          <Badge status="warning" text={<Text style={{ fontSize: 12 }}>Visita</Text>} />
          <Badge status="processing" text={<Text style={{ fontSize: 12 }}>Llamada</Text>} />
          <Badge status="success" text={<Text style={{ fontSize: 12 }}>WhatsApp</Text>} />
          <Badge status="error" text={<Text style={{ fontSize: 12 }}>Email</Text>} />
          <Badge status="warning" text={<Text style={{ fontSize: 12, color: '#fa8c16' }}>Reunión</Text>} />
        </Space>
      </div>
      <Calendar
        value={dayjs(mesActual)}
        cellRender={cellRender}
        headerRender={() => null}
        onPanelChange={(val) => setMesActual(val.toDate())}
        style={{ border: '1px solid #f0f0f0', borderRadius: 8 }}
      />
    </div>
  )
}

// ─── Vista Lista ──────────────────────────────────────────────────
function VistaLista({ rango, setRango, vendedorId, setVendedorId, edificioId, setEdificioId, resultado, setResultado, vendedores, edificios }) {
  const navigate = useNavigate()

  const params = {
    ...(vendedorId && { vendedorId }),
    ...(edificioId && { edificioId }),
    ...(resultado && { resultado }),
    desde: rango[0].toISOString(),
    hasta:  rango[1].toISOString(),
  }

  const { data: visitas = [], isLoading } = useQuery({
    queryKey: ['visitas-todas', params],
    queryFn: ({ queryKey }) => api.get('/visitas', { params: queryKey[1] }).then(r => r.data)
  })

  const columns = [
    {
      title: 'Cliente', key: 'cliente',
      render: (_, v) => (
        <div>
          <Text strong style={{ fontSize: 13 }}>
            {v.lead?.contacto?.nombre} {v.lead?.contacto?.apellido}
          </Text>
          {v.lead?.contacto?.telefono && (
            <div><Text type="secondary" style={{ fontSize: 12 }}>{v.lead.contacto.telefono}</Text></div>
          )}
        </div>
      )
    },
    {
      title: 'Proyecto', key: 'edificio', width: 160,
      render: (_, v) => v.edificio
        ? <Text style={{ fontSize: 13 }}>{v.edificio.nombre}</Text>
        : <Text type="secondary" style={{ fontSize: 12 }}>—</Text>
    },
    {
      title: 'Fecha', key: 'fecha', width: 160,
      render: (_, v) => (
        <Text style={{ fontSize: 13 }}>
          {fechaHoraChile(v.fechaHora)}
        </Text>
      ),
      sorter: (a, b) => new Date(a.fechaHora) - new Date(b.fechaHora),
      defaultSortOrder: 'ascend',
    },
    {
      title: 'Tipo', key: 'tipo', width: 110,
      render: (_, v) => (
        <Tag color={v.tipo === 'presencial' || v.tipo === 'PRESENCIAL' ? 'blue' : 'purple'}>
          {v.tipo?.charAt(0).toUpperCase() + v.tipo?.slice(1).toLowerCase()}
        </Tag>
      )
    },
    {
      title: 'Resultado', key: 'resultado', width: 120,
      render: (_, v) => v.resultado
        ? <Tag color={RESULTADO_COLOR[v.resultado]}>{RESULTADO_LABEL[v.resultado] || v.resultado}</Tag>
        : <Tag color="default">Sin resultado</Tag>
    },
    {
      title: 'Vendedor', key: 'vendedor', width: 150,
      render: (_, v) => v.vendedor
        ? <Text style={{ fontSize: 13 }}>{v.vendedor.nombre} {v.vendedor.apellido}</Text>
        : <Text type="secondary" style={{ fontSize: 12 }}>—</Text>
    },
    {
      title: '', key: 'accion', width: 90,
      render: (_, v) => v.lead?.id && (
        <Button size="small" type="primary" ghost onClick={() => navigate(`/leads/${v.lead.id}`)}>
          Ver lead
        </Button>
      )
    }
  ]

  const limpiar = () => {
    const hoy = dayjs()
    setRango([hoy, hoy.add(7, 'day')])
    setVendedorId(null)
    setEdificioId(null)
    setResultado(null)
  }

  const hayFiltros = vendedorId || edificioId || resultado

  return (
    <>
      <Space wrap style={{ marginBottom: 16 }}>
        <RangePicker
          value={rango}
          onChange={(val) => val && setRango(val)}
          format="DD/MM/YYYY"
          style={{ width: 240 }}
        />
        <Select
          allowClear
          placeholder="Vendedor"
          style={{ width: 180 }}
          value={vendedorId}
          onChange={setVendedorId}
          options={vendedores.map(u => ({ value: u.id, label: `${u.nombre} ${u.apellido}` }))}
        />
        <Select
          allowClear
          placeholder="Proyecto"
          style={{ width: 200 }}
          value={edificioId}
          onChange={setEdificioId}
          options={edificios.map(e => ({ value: e.id, label: e.nombre }))}
        />
        <Select
          allowClear
          placeholder="Resultado"
          style={{ width: 140 }}
          value={resultado}
          onChange={setResultado}
          options={[
            { value: 'ASISTIO', label: 'Asistió' },
            { value: 'NO_ASISTIO', label: 'No asistió' },
            { value: 'SIN_RESULTADO', label: 'Sin resultado' },
          ]}
        />
        {hayFiltros && <Button size="small" onClick={limpiar}>Limpiar</Button>}
      </Space>

      <Table
        dataSource={visitas}
        columns={columns}
        rowKey="id"
        loading={isLoading}
        size="small"
        pagination={{ pageSize: 20, showSizeChanger: false }}
        locale={{ emptyText: 'Sin visitas en este rango' }}
      />
    </>
  )
}

// ─── Página principal ─────────────────────────────────────────────
export default function Visitas() {
  const hoy = dayjs()
  const [rango, setRango] = useState([hoy, hoy.add(7, 'day')])
  const [vendedorId, setVendedorId] = useState(null)
  const [edificioId, setEdificioId] = useState(null)
  const [resultado, setResultado] = useState(null)

  const { data: vendedores = [] } = useQuery({
    queryKey: ['usuarios-vendedores'],
    queryFn: () => api.get('/usuarios').then(r => r.data)
  })

  const { data: edificios = [] } = useQuery({
    queryKey: ['edificios-activos'],
    queryFn: () => api.get('/edificios').then(r => r.data)
  })

  const tabs = [
    {
      key: 'pendientes',
      label: <span><ScheduleOutlined /> Pendientes</span>,
      children: <VistaPendientes vendedorId={vendedorId} setVendedorId={setVendedorId} vendedores={vendedores} />
    },
    {
      key: 'lista',
      label: <span><UnorderedListOutlined /> Lista</span>,
      children: (
        <VistaLista
          rango={rango} setRango={setRango}
          vendedorId={vendedorId} setVendedorId={setVendedorId}
          edificioId={edificioId} setEdificioId={setEdificioId}
          resultado={resultado} setResultado={setResultado}
          vendedores={vendedores} edificios={edificios}
        />
      )
    },
    {
      key: 'calendario',
      label: <span><CalendarOutlined /> Calendario</span>,
      children: (
        <VistaCalendario vendedorId={vendedorId} edificioId={edificioId} />
      )
    }
  ]

  return (
    <div>
      <Title level={4} style={{ marginBottom: 16 }}>Visitas y Actividades</Title>
      <Tabs items={tabs} defaultActiveKey="pendientes" />
    </div>
  )
}
