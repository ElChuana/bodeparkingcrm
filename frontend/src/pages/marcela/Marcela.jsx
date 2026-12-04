// Dashboard del agente de voz Marcela (ElevenLabs): llamadas, contacto,
// reuniones agendadas y tiempo de respuesta a leads nuevos.
// Datos: GET /api/voz/dashboard (todo sale del CRM, ver vozDashboardController.js)
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Card, Row, Col, Table, Tag, Spin, Typography, DatePicker, Statistic, Empty, Alert, Space, Tooltip } from 'antd'
import { PhoneOutlined, CheckCircleOutlined, CalendarOutlined, ClockCircleOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip as RTooltip, Legend, CartesianGrid } from 'recharts'
import dayjs from 'dayjs'
import 'dayjs/locale/es'
import api from '../../services/api'

dayjs.locale('es')
const { Title, Text, Paragraph } = Typography

const COLOR_CAT = {
  reunion_agendada: 'purple', rellamar: 'blue', interesado: 'green',
  no_interesado: 'orange', no_contactar: 'red', numero_equivocado: 'volcano', corto_ia: 'gold', sin_respuesta: 'default',
}
const pct = (v) => (v == null ? '—' : `${Math.round(v * 100)}%`)
const dur = (s) => (s == null ? '—' : s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`)
const minutosTxt = (m) => (m == null ? '—' : m < 1 ? '< 1 min' : m < 60 ? `${Math.round(m)} min` : `${(m / 60).toFixed(1)} h`)

function Kpi({ titulo, valor, sufijo, icono, ayuda, color }) {
  return (
    <Card size="small" style={{ height: '100%', borderLeft: `4px solid ${color}` }}>
      <Statistic
        title={<Tooltip title={ayuda}><span>{titulo}</span></Tooltip>}
        value={valor}
        suffix={sufijo}
        prefix={icono}
        valueStyle={{ fontSize: 24 }}
      />
    </Card>
  )
}

export default function Marcela() {
  const navigate = useNavigate()
  const [rango, setRango] = useState([dayjs().subtract(30, 'day'), dayjs()])

  const { data, isLoading, error } = useQuery({
    queryKey: ['voz-dashboard', rango[0].format('YYYY-MM-DD'), rango[1].format('YYYY-MM-DD')],
    queryFn: () => api.get('/voz/dashboard', {
      params: { desde: rango[0].format('YYYY-MM-DD'), hasta: rango[1].format('YYYY-MM-DD') },
    }).then(r => r.data),
    refetchInterval: 60_000,
  })

  if (isLoading) return <div style={{ padding: 48, textAlign: 'center' }}><Spin size="large" /></div>
  if (error) return <Alert type="error" showIcon message="No se pudo cargar el dashboard de Marcela" description={error.response?.data?.error || error.message} />

  const k = data.kpis
  const etiquetaCat = Object.fromEntries((data.porCategoria || []).map(c => [c.categoria, c.etiqueta]))
  const columnasLlamadas = [
    { title: 'Fecha', dataIndex: 'fecha', width: 120, render: f => dayjs(f).format('D MMM HH:mm') },
    { title: 'Cliente', dataIndex: 'cliente', width: 180, render: (c, r) => <a onClick={() => navigate(`/leads/${r.leadId}`)}>{c || 'Sin nombre'}</a> },
    { title: 'Canal', dataIndex: 'canal', width: 110,
      filters: [{ text: 'Llamada', value: 'llamada' }, { text: 'WhatsApp', value: 'whatsapp' }],
      onFilter: (v, r) => r.canal === v,
      render: c => c === 'whatsapp' ? <Tag color="green">💬 WhatsApp</Tag> : <Tag color="blue">📞 Llamada</Tag> },
    { title: 'Categoría', dataIndex: 'categoria', width: 190,
      filters: (data.porCategoria || []).map(c => ({ text: c.etiqueta, value: c.categoria })),
      onFilter: (v, r) => r.categoria === v,
      render: (c, r) => c
        ? <Tooltip title={r.motivoCategoria}><Tag color={COLOR_CAT[c] || 'default'}>{r.canal === 'whatsapp' && c === 'sin_respuesta' ? '💬 Sin conversación' : (etiquetaCat[c] || c)}</Tag></Tooltip>
        : <Text type="secondary">sin clasificar</Text> },
    { title: 'Duración', dataIndex: 'duracionSeg', width: 100, render: (d, r) => r.canal === 'whatsapp' ? '—' : dur(d) },
    { title: 'Campaña', dataIndex: 'campana', width: 180, ellipsis: true },
    { title: 'Resumen', dataIndex: 'resumen', render: r => <Paragraph style={{ margin: 0 }} ellipsis={{ rows: 2, expandable: true, symbol: 'más' }}>{r}</Paragraph> },
  ]
  const columnasReuniones = [
    { title: 'Agendada', dataIndex: 'fecha', width: 120, render: f => dayjs(f).format('D MMM HH:mm') },
    { title: 'Cliente', dataIndex: 'cliente', render: (c, r) => <a onClick={() => navigate(`/leads/${r.leadId}`)}>{c}</a> },
    { title: 'Reunión', dataIndex: 'cita', width: 160, render: f => f ? dayjs(f).format('ddd D MMM HH:mm') : 'por coordinar' },
    { title: 'Tipo', dataIndex: 'tipo', width: 110, render: t => t === 'virtual' ? 'Online' : t === 'presencial' ? 'Presencial' : t || '—' },
    { title: 'Vendedor', dataIndex: 'vendedor', width: 120, render: v => v || <Text type="secondary">sin asignar</Text> },
    { title: 'Etapa', dataIndex: 'etapa', width: 150, render: e => <Tag>{e}</Tag> },
  ]

  return (
    <div style={{ padding: 16 }}>
      <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 12 }} wrap>
        <div>
          <Title level={4} style={{ margin: 0 }}>Marcela · agente de voz</Title>
          <Text type="secondary">
            Llamada automática a leads nuevos: {data.config.autollamadaActiva ? <Tag color="green">activa</Tag> : <Tag color="red">apagada</Tag>}
            {data.config.horario}
          </Text>
        </div>
        <DatePicker.RangePicker size="small" value={rango} onChange={v => v && setRango(v)} allowClear={false}
          format="D MMM YYYY" disabledDate={d => d.isAfter(dayjs(), 'day')} />
      </Space>

      <Row gutter={[12, 12]}>
        <Col xs={12} md={8} xl={4}><Kpi titulo="Llamadas" valor={k.llamadas} icono={<PhoneOutlined />} color="#0091C3" ayuda="Llamadas de Marcela registradas en los leads (contestadas o no)" /></Col>
 <Col xs={12} md={8} xl={4}><Kpi titulo="Chats de WhatsApp" valor={k.chatsWhatsapp ?? 0} sufijo={<Text type="secondary" style={{ fontSize: 14 }}>{k.chatsConRespuesta ?? 0} con respuesta</Text>} icono={<span>💬</span>} color="#16a34a" ayuda="Conversaciones de WhatsApp con Marcela" /></Col>
        <Col xs={12} md={8} xl={4}><Kpi titulo="Contestadas" valor={k.contestadas} sufijo={<Text type="secondary" style={{ fontSize: 14 }}>{pct(k.tasaContacto)}</Text>} icono={<CheckCircleOutlined />} color="#16a34a" ayuda="El cliente habló al menos una vez" /></Col>
        <Col xs={12} md={8} xl={4}><Kpi titulo="Reuniones agendadas" valor={k.reuniones} sufijo={<Text type="secondary" style={{ fontSize: 14 }}>{pct(k.tasaReunion)}</Text>} icono={<CalendarOutlined />} color="#7c3aed" ayuda="Reuniones que agendó Marcela · % sobre llamadas contestadas" /></Col>
        <Col xs={12} md={8} xl={4}><Kpi titulo="Duración promedio" valor={dur(k.duracionPromedioSeg)} icono={<ClockCircleOutlined />} color="#f59e0b" ayuda="Promedio de las llamadas contestadas" /></Col>
        <Col xs={12} md={8} xl={4}><Kpi titulo="Minutos usados" valor={k.minutos} icono={<ClockCircleOutlined />} color="#64748b" ayuda="Suma de la duración de las llamadas (lo que consume el plan de ElevenLabs)" /></Col>
        <Col xs={12} md={8} xl={4}><Kpi titulo="Respuesta a lead nuevo" valor={minutosTxt(k.respuestaMedianaMin)} icono={<ThunderboltOutlined />} color="#0ea5e9" ayuda={`Mediana entre que entra el lead y Marcela lo llama · ${k.autollamadas} llamadas automáticas${k.autollamadasFallidas ? `, ${k.autollamadasFallidas} no partieron` : ''}`} /></Col>
      </Row>

      {(data.porCategoria || []).length > 0 && (
        <Card size="small" title="¿Cómo terminaron las llamadas?" style={{ marginTop: 12 }}
          extra={<Text type="secondary" style={{ fontSize: 12 }}>Clasificación del CRM (reglas + IA)</Text>}>
          <Space wrap size={[8, 8]}>
            {data.porCategoria.map(c => (
              <Tag key={c.categoria} color={COLOR_CAT[c.categoria] || 'default'} style={{ fontSize: 14, padding: '4px 10px' }}>
                {c.etiqueta}: <b>{c.cantidad}</b> <Text type="secondary" style={{ fontSize: 12 }}>({pct(c.cantidad / (k.llamadas || 1))})</Text>
              </Tag>
            ))}
          </Space>
        </Card>
      )}

      <Card size="small" title="Llamadas y reuniones por día" style={{ marginTop: 12 }}>
        {data.serie.length ? (
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart data={data.serie.map(d => ({ ...d, diaTxt: dayjs(d.dia).format('D MMM') }))}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="diaTxt" fontSize={12} />
              <YAxis allowDecimals={false} fontSize={12} />
              <RTooltip />
              <Legend />
              <Bar dataKey="llamadas" name="Llamadas" fill="#93c5fd" />
              <Bar dataKey="contestadas" name="Contestadas" fill="#0091C3" />
              <Line dataKey="reuniones" name="Reuniones" stroke="#7c3aed" strokeWidth={2} />
            </ComposedChart>
          </ResponsiveContainer>
        ) : <Empty description="Sin llamadas en el período" />}
      </Card>

      <Card size="small" title={`Reuniones agendadas por Marcela (${data.reuniones.length})`} style={{ marginTop: 12 }}>
        <Table size="small" rowKey={(r, i) => `${r.leadId}-${i}`} dataSource={data.reuniones} columns={columnasReuniones} pagination={false} scroll={{ x: 800 }}
          locale={{ emptyText: 'Todavía no agenda reuniones en este período' }} />
      </Card>

      <Card size="small" title={`Llamadas y chats (${data.llamadas.length})`} style={{ marginTop: 12 }}>
        <Table size="small" rowKey="id" dataSource={data.llamadas} columns={columnasLlamadas} pagination={{ pageSize: 20 }} scroll={{ x: 900 }} />
      </Card>
    </div>
  )
}
