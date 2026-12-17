// Chat "Asistente" del vendedor (IA). Piloto: solo usuarios habilitados en el
// backend (ASISTENTE_USUARIOS). Las acciones que escriben en el CRM llegan como
// "propuestas" con botón Confirmar: nada se guarda sin que el usuario lo apriete.
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FloatButton, Drawer, Input, Button, Space, Typography, Tag, Spin, Tooltip, Select, Alert } from 'antd'
import { RobotOutlined, SendOutlined, CheckOutlined, CloseOutlined, ReloadOutlined } from '@ant-design/icons'
import api from '../services/api'
import useIsMobile from '../hooks/useIsMobile'

const CLAVE = 'asistente-conversacion'
const SUGERENCIAS = ['¿Qué tengo hoy?', '¿Qué tengo mañana?', '¿Qué reuniones me faltan por cerrar?', '¿Qué leads calientes no he tocado?']

const leer = (k = CLAVE, def = []) => { try { return JSON.parse(sessionStorage.getItem(k)) ?? def } catch { return def } }
const guardar = (m, k = CLAVE) => { try { sessionStorage.setItem(k, JSON.stringify(m)) } catch { /* sin storage */ } }
const CLAVE_COMO = 'asistente-como'

// Markdown mínimo: **negrita**, [texto](/ruta-interna), listas "- " / "1. ". Sin HTML crudo.
function Texto({ texto, onLink }) {
  const enLinea = (linea, k) => {
    const partes = []
    const re = /\*\*(.+?)\*\*|\[([^\]]+)\]\((\/[^)\s]*)\)/g
    let ultimo = 0, m, i = 0
    while ((m = re.exec(linea))) {
      if (m.index > ultimo) partes.push(linea.slice(ultimo, m.index))
      // El texto en negrita puede traer un link adentro (**[Nombre](/leads/1)**): se procesa de nuevo
      if (m[1]) partes.push(<strong key={`${k}-${i++}`}>{enLinea(m[1], `${k}-b${i}`)}</strong>)
      else {
        const ruta = m[3] // copiar: `m` cambia en el loop y al hacer clic ya es null
        partes.push(<a key={`${k}-${i++}`} href={ruta} onClick={(e) => { e.preventDefault(); onLink(ruta) }}>{m[2]}</a>)
      }
      ultimo = re.lastIndex
    }
    if (ultimo < linea.length) partes.push(linea.slice(ultimo))
    return partes
  }
  return (
    <div style={{ fontSize: 13.5, lineHeight: 1.5 }}>
      {String(texto || '').split('\n').map((l, k) => {
        const lista = l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/)
        if (!l.trim()) return <div key={k} style={{ height: 6 }} />
        return lista
          ? <div key={k} style={{ paddingLeft: 14, textIndent: -10 }}>• {enLinea(lista[1], k)}</div>
          : <div key={k}>{enLinea(l.replace(/^#+\s*/, ''), k)}</div>
      })}
    </div>
  )
}

function Propuesta({ p, onResolver }) {
  const [estado, setEstado] = useState(p.estado || null)
  const [cargando, setCargando] = useState(false)
  const resolver = async (aceptar) => {
    setCargando(true)
    try {
      const { data } = await api.post('/asistente/confirmar', { id: p.id, aceptar })
      const nuevo = aceptar ? 'confirmada' : 'descartada'
      setEstado(nuevo); onResolver(p, nuevo, data.mensaje)
    } catch (err) {
      setEstado('expirada'); onResolver(p, 'expirada', err.response?.data?.error || 'No se pudo guardar.')
    } finally { setCargando(false) }
  }
  return (
    <div style={{ border: '1px solid #d9e2ec', background: '#fff', borderRadius: 8, padding: '8px 10px', marginTop: 6 }}>
      <div style={{ fontSize: 13, marginBottom: estado ? 0 : 8 }}>{p.resumen}</div>
      {estado
        ? <Tag color={estado === 'confirmada' ? 'green' : estado === 'descartada' ? 'default' : 'red'} style={{ marginTop: 6 }}>
            {estado === 'confirmada' ? 'Guardado' : estado === 'descartada' ? 'Descartado' : 'Expiró'}
          </Tag>
        : <Space>
            <Button size="small" type="primary" icon={<CheckOutlined />} loading={cargando} onClick={() => resolver(true)}>Confirmar</Button>
            <Button size="small" icon={<CloseOutlined />} disabled={cargando} onClick={() => resolver(false)}>Descartar</Button>
          </Space>}
    </div>
  )
}

export default function AsistenteChat() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [abierto, setAbierto] = useState(false)
  const isMobile = useIsMobile()
  const [mensajes, setMensajes] = useState(leer)
  const [texto, setTexto] = useState('')
  const [pensando, setPensando] = useState(false)
  // Gerencia: "ver como" un vendedor (solo lectura). null = yo mismo
  const [como, setComo] = useState(() => leer(CLAVE_COMO, null))
  const fondo = useRef(null)

  const { data: estado } = useQuery({
    queryKey: ['asistente-estado'],
    queryFn: () => api.get('/asistente/estado').then(r => r.data),
    staleTime: 10 * 60_000,
  })

  useEffect(() => { guardar(mensajes) }, [mensajes])
  useEffect(() => { guardar(como, CLAVE_COMO) }, [como])
  useEffect(() => { fondo.current?.scrollIntoView({ behavior: 'smooth' }) }, [mensajes, pensando, abierto])

  if (!estado?.habilitado) return null

  const enviar = async (contenido) => {
    const t = (contenido ?? texto).trim()
    if (!t || pensando) return
    const conPregunta = [...mensajes, { role: 'user', content: t }]
    setMensajes(conPregunta); setTexto(''); setPensando(true)
    try {
      const historial = conPregunta.map(m => ({ role: m.role, content: m.content }))
      const { data } = await api.post('/asistente/chat', { mensajes: historial, ...(como ? { comoUsuarioId: como } : {}) })
      setMensajes(m => [...m, { role: 'assistant', content: data.respuesta, propuestas: data.propuestas || [] }])
    } catch (err) {
      setMensajes(m => [...m, { role: 'assistant', content: `⚠️ ${err.response?.data?.error || 'No pude responder. Intenta de nuevo.'}`, error: true }])
    } finally { setPensando(false) }
  }

  // Al confirmar/descartar: marcar la propuesta y dejar constancia en el historial
  // (como mensaje del asistente) para que la IA sepa qué quedó guardado.
  const alResolver = (p, nuevoEstado, mensaje) => {
    setMensajes(ms => [
      ...ms.map(m => m.propuestas ? { ...m, propuestas: m.propuestas.map(x => x.id === p.id ? { ...x, estado: nuevoEstado } : x) } : m),
      { role: 'assistant', content: nuevoEstado === 'confirmada' ? `${mensaje} (${p.resumen})` : `${mensaje}`, nota: true },
    ])
    if (nuevoEstado === 'confirmada') qc.invalidateQueries()
  }

  const irA = (ruta) => {
    navigate(ruta)
    if (window.innerWidth < 768) setAbierto(false)
  }

  return (
    <>
      <FloatButton
        icon={<RobotOutlined />}
        type="primary"
        tooltip="Asistente"
        // En celular sube para no tapar la barra de acciones de la ficha del lead
        style={isMobile ? { insetInlineEnd: 14, insetBlockEnd: 90, width: 46, height: 46 } : { insetInlineEnd: 24, insetBlockEnd: 24, width: 52, height: 52 }}
        onClick={() => setAbierto(true)}
      />
      <Drawer
        open={abierto}
        onClose={() => setAbierto(false)}
        width={Math.min(440, window.innerWidth)}
        title={<Space><RobotOutlined /> Asistente <Tag color="blue" style={{ marginLeft: 4 }}>beta</Tag></Space>}
        extra={<Space size={4}>
          {estado.puedeSimular && (
            <Select
              size="small"
              style={{ width: 150 }}
              value={como ?? 0}
              onChange={(v) => { setComo(v || null); setMensajes([]) }}
              options={[{ value: 0, label: 'Ver como: yo' }, ...(estado.vendedores || []).map(v => ({ value: v.id, label: `Ver como: ${v.nombre}` }))]}
            />
          )}
          <Tooltip title="Nueva conversación"><Button type="text" icon={<ReloadOutlined />} onClick={() => setMensajes([])} /></Tooltip>
        </Space>}
        styles={{ body: { padding: 0, display: 'flex', flexDirection: 'column', background: '#f5f7fa' } }}
      >
        <div style={{ flex: 1, overflowY: 'auto', padding: 14 }}>
          {como && (
            <Alert type="info" showIcon style={{ marginBottom: 10 }}
              message={`Viendo como ${(estado.vendedores || []).find(v => v.id === como)?.nombre || 'vendedor'}: ves lo mismo que él. Solo lectura, no se registra nada a su nombre.`} />
          )}
          {!mensajes.length && (
            <div style={{ color: '#475569' }}>
              <Typography.Paragraph style={{ marginBottom: 10 }}>
                Pregúntame qué tienes pendiente o cuéntame qué hiciste ("llamé a Juan y no contestó, lo llamo mañana a las 11") y lo dejo listo para guardar.
              </Typography.Paragraph>
              <Space wrap>
                {SUGERENCIAS.map(s => <Button key={s} size="small" onClick={() => enviar(s)}>{s}</Button>)}
              </Space>
            </div>
          )}
          {mensajes.map((m, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start', marginBottom: 10 }}>
              <div style={{
                maxWidth: '88%', padding: m.nota ? '4px 10px' : '8px 12px', borderRadius: 10,
                background: m.role === 'user' ? '#0091C3' : m.nota ? 'transparent' : '#fff',
                color: m.role === 'user' ? '#fff' : m.error ? '#b91c1c' : m.nota ? '#64748b' : '#1f2937',
                border: m.role === 'user' || m.nota ? 'none' : '1px solid #e2e8f0',
                fontSize: m.nota ? 12 : undefined,
              }}>
                {m.role === 'user' ? <div style={{ fontSize: 13.5, whiteSpace: 'pre-wrap' }}>{m.content}</div> : <Texto texto={m.content} onLink={irA} />}
                {(m.propuestas || []).map(p => <Propuesta key={p.id} p={p} onResolver={alResolver} />)}
              </div>
            </div>
          ))}
          {pensando && <div style={{ color: '#64748b', fontSize: 13 }}><Spin size="small" /> &nbsp;Revisando el CRM…</div>}
          <div ref={fondo} />
        </div>
        <div style={{ padding: 10, borderTop: '1px solid #e2e8f0', background: '#fff', display: 'flex', gap: 8 }}>
          <Input.TextArea
            value={texto}
            onChange={e => setTexto(e.target.value)}
            onPressEnter={e => { if (!e.shiftKey) { e.preventDefault(); enviar() } }}
            placeholder="Escribe aquí…"
            autoSize={{ minRows: 1, maxRows: 4 }}
            disabled={pensando}
          />
          <Button type="primary" icon={<SendOutlined />} onClick={() => enviar()} loading={pensando} />
        </div>
      </Drawer>
    </>
  )
}
