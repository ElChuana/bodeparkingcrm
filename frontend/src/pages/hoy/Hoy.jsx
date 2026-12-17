import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Button, Skeleton, App, Tag } from 'antd'
import {
  PhoneOutlined, WhatsAppOutlined, EnvironmentOutlined, CheckOutlined, CloseOutlined,
  FireOutlined, CalendarOutlined, UserAddOutlined, ClockCircleOutlined, VideoCameraOutlined,
  RightOutlined, CheckCircleOutlined, ReloadOutlined,
} from '@ant-design/icons'
import { format, isToday, formatDistanceToNowStrict } from 'date-fns'
import { es } from 'date-fns/locale'
import api from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import { linkWhatsApp } from '../../utils/whatsapp'
import { ETAPA_LABEL } from '../../components/ui'
import HojaLlamada from '../../components/movil/HojaLlamada'

// "Hoy": la pantalla de inicio del vendedor en el celular. Junta lo que tiene que
// hacer en el día (visitas, clientes calientes, llamadas agendadas, leads nuevos)
// con los botones para resolverlo sin entrar a cada ficha.

const nombreDe = (c) => `${c?.nombre || ''} ${c?.apellido || ''}`.trim() || 'Sin nombre'
const hora = (d) => format(new Date(d), 'HH:mm')
const cuando = (d) => {
  const f = new Date(d)
  return isToday(f) ? `hoy ${hora(f)}` : format(f, "EEE d MMM, HH:mm", { locale: es })
}
const mapa = (e) => e && `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${e.direccion}, ${e.comuna}`)}`

function Seccion({ icono, titulo, cuenta, children }) {
  return (
    <section>
      <div className="hoy-seccion">{icono}{titulo}<span className="cuenta">{cuenta}</span></div>
      {children}
    </section>
  )
}

function Cliente({ lead, extra }) {
  const navigate = useNavigate()
  return (
    <div className="hoy-cliente" onClick={() => navigate(`/leads/${lead.id}`)} role="link">
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nombreDe(lead.contacto)}</span>
      {extra}
      <RightOutlined style={{ fontSize: 12, color: '#94a3b8' }} />
    </div>
  )
}

export default function Hoy() {
  const { usuario } = useAuth()
  const qc = useQueryClient()
  const { message } = App.useApp()
  const [llamada, setLlamada] = useState(null) // { lead, tareaId }

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['mi-dia'],
    queryFn: () => api.get('/actividades/mi-dia').then(r => r.data),
    refetchInterval: 120000,
  })

  const registrar = useMutation({
    mutationFn: ({ url, body, metodo = 'post' }) => api[metodo](url, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['mi-dia'] }),
    onError: err => message.error(err.response?.data?.error || 'No se pudo guardar'),
  })

  // Llamar: abre el marcador y deja lista la hoja para anotar el resultado al volver
  const llamar = (lead, tareaId = null) => setLlamada({ lead, tareaId })

  const whatsapp = (lead) => {
    const href = linkWhatsApp(lead.contacto?.telefono, `Hola ${lead.contacto?.nombre || ''}, te contacto de BodeParking.`)
    if (href) window.open(href, '_blank', 'noopener,noreferrer')
    registrar.mutate({ url: `/leads/${lead.id}/actividades`, body: { leadId: lead.id, tipo: 'WHATSAPP', descripcion: 'WhatsApp enviado' } })
  }

  const resultadoVisita = (v, asistio) => registrar.mutate(
    { url: `/leads/${v.lead.id}/visitas/${v.id}`, metodo: 'put', body: { resultado: asistio ? 'ASISTIO' : 'NO_ASISTIO' } },
    { onSuccess: () => message.success(asistio ? 'Visita marcada: asistió' : 'Visita marcada: no asistió') }
  )

  const tareaHecha = (t) => registrar.mutate(
    { url: `/leads/${t.lead.id}/actividades/${t.id}`, metodo: 'patch', body: { resultado: 'HECHO' } },
    { onSuccess: () => message.success('Tarea hecha') }
  )

  const BotonLlamar = ({ lead, tareaId, primario = true }) => (
    <Button
      type={primario ? 'primary' : 'default'}
      icon={<PhoneOutlined />}
      className="btn-movil"
      href={lead.contacto?.telefono ? `tel:${lead.contacto.telefono}` : undefined}
      disabled={!lead.contacto?.telefono}
      onClick={() => llamar(lead, tareaId)}
    >
      Llamar
    </Button>
  )
  const BotonWsp = ({ lead }) => (
    <Button
      icon={<WhatsAppOutlined />}
      className="btn-movil"
      style={{ color: '#16a34a', borderColor: '#86efac' }}
      disabled={!lead.contacto?.telefono}
      onClick={() => whatsapp(lead)}
      aria-label="WhatsApp"
    >
      WhatsApp
    </Button>
  )

  const saludo = (() => {
    const h = new Date().getHours()
    return h < 12 ? 'Buenos días' : h < 20 ? 'Buenas tardes' : 'Buenas noches'
  })()

  if (isLoading) return <div style={{ padding: 4 }}><Skeleton active /><Skeleton active /></div>
  if (isError) return (
    <div style={{ textAlign: 'center', padding: '48px 16px' }}>
      <div style={{ marginBottom: 12, color: '#475569' }}>No pude cargar tu día.</div>
      <Button icon={<ReloadOutlined />} onClick={() => refetch()} className="btn-movil">Reintentar</Button>
    </div>
  )

  const ahora = new Date()
  const idsHoy = new Set(data.reunionesHoy.map(v => v.id))
  const sinResultado = data.reunionesSinResultado.filter(v => !idsHoy.has(v.id))
  const atrasadas = data.tareas.filter(t => new Date(t.fecha) < ahora).length
  const total = data.reunionesHoy.length + data.calientes.length + data.tareas.length + data.nuevos.length + sinResultado.length

  return (
    <div style={{ maxWidth: 640, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 4 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 22, fontWeight: 700, color: '#0f172a', fontFamily: "'Plus Jakarta Sans', sans-serif", letterSpacing: '-0.3px' }}>
            {saludo}, {usuario?.nombre}
          </div>
          <div style={{ fontSize: 14, color: '#64748b' }}>
            {(f => f[0].toUpperCase() + f.slice(1))(format(ahora, "EEEE d 'de' MMMM", { locale: es }))}
          </div>
        </div>
        <Button type="text" shape="circle" icon={<ReloadOutlined spin={isFetching} />} onClick={() => refetch()} aria-label="Actualizar" style={{ width: 44, height: 44 }} />
      </div>

      {/* Resumen del día */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, margin: '14px 0 4px' }}>
        {[
          { n: data.reunionesHoy.length, t: 'Visitas hoy', c: '#1d4ed8' },
          { n: data.tareas.length, t: atrasadas ? `Tareas (${atrasadas} atrasadas)` : 'Tareas', c: atrasadas ? '#dc2626' : '#0f172a' },
          { n: data.nuevos.length + data.calientes.length, t: 'Por contactar', c: '#ea580c' },
        ].map(k => (
          <div key={k.t} style={{ background: '#fff', borderRadius: 12, padding: '10px 10px', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: 24, fontWeight: 700, color: k.c, lineHeight: 1.1 }}>{k.n}</div>
            <div style={{ fontSize: 12, color: '#64748b', lineHeight: 1.3 }}>{k.t}</div>
          </div>
        ))}
      </div>

      {total === 0 && (
        <div style={{ textAlign: 'center', padding: '48px 16px', color: '#475569' }}>
          <CheckCircleOutlined style={{ fontSize: 44, color: '#16a34a', marginBottom: 12 }} />
          <div style={{ fontSize: 17, fontWeight: 600, color: '#0f172a' }}>Todo al día</div>
          <div style={{ fontSize: 14, marginTop: 4 }}>No tienes visitas, tareas ni leads pendientes para hoy.</div>
        </div>
      )}

      {data.reunionesHoy.length > 0 && (
        <Seccion icono={<CalendarOutlined />} titulo="Visitas de hoy" cuenta={data.reunionesHoy.length}>
          {data.reunionesHoy.map(v => {
            const pasada = new Date(v.fechaHora) < ahora
            const virtual = v.tipo === 'virtual'
            return (
              <div key={v.id} className={`hoy-tarjeta ${!pasada ? 'ahora' : ''}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <span style={{ fontSize: 15, fontWeight: 700, color: '#1d4ed8' }}>{hora(v.fechaHora)}</span>
                  <Tag style={{ margin: 0 }} color={virtual ? 'purple' : 'blue'}>{virtual ? 'Online' : 'Presencial'}</Tag>
                  {v.resultado && <Tag style={{ margin: 0 }} color={v.resultado === 'ASISTIO' ? 'green' : 'red'}>{v.resultado === 'ASISTIO' ? 'Asistió' : 'No asistió'}</Tag>}
                </div>
                <Cliente lead={v.lead} />
                {v.edificio && <div className="hoy-sub"><EnvironmentOutlined /> {v.edificio.nombre} · {v.edificio.direccion}, {v.edificio.comuna}</div>}
                {!v.resultado && (pasada ? (
                  <div className="hoy-acciones">
                    <Button className="btn-movil" icon={<CloseOutlined />} danger onClick={() => resultadoVisita(v, false)}>No asistió</Button>
                    <Button className="btn-movil" icon={<CheckOutlined />} type="primary" style={{ background: '#16a34a' }} onClick={() => resultadoVisita(v, true)}>Asistió</Button>
                  </div>
                ) : (
                  <div className="hoy-acciones">
                    {virtual && v.enlace
                      ? <Button className="btn-movil" type="primary" icon={<VideoCameraOutlined />} href={v.enlace} target="_blank">Entrar</Button>
                      : v.edificio && <Button className="btn-movil" type="primary" icon={<EnvironmentOutlined />} href={mapa(v.edificio)} target="_blank">Cómo llegar</Button>}
                    <BotonLlamar lead={v.lead} primario={false} />
                  </div>
                ))}
              </div>
            )
          })}
        </Seccion>
      )}

      {data.calientes.length > 0 && (
        <Seccion icono={<FireOutlined style={{ color: '#ea580c' }} />} titulo="Clientes calientes" cuenta={data.calientes.length}>
          {data.calientes.map(c => (
            <div key={c.leadId} className="hoy-tarjeta caliente">
              <Cliente lead={c.lead} />
              <div className="hoy-sub">{c.aviso.replace(/^🔥\s*/, '')}</div>
              <div className="hoy-sub" style={{ fontSize: 12 }}>Avisado {formatDistanceToNowStrict(new Date(c.avisadoEn), { locale: es, addSuffix: true })}</div>
              <div className="hoy-acciones">
                <BotonLlamar lead={c.lead} />
                <BotonWsp lead={c.lead} />
              </div>
            </div>
          ))}
        </Seccion>
      )}

      {data.tareas.length > 0 && (
        <Seccion icono={<ClockCircleOutlined />} titulo="Tareas" cuenta={data.tareas.length}>
          {data.tareas.map(t => {
            const atrasada = new Date(t.fecha) < ahora
            return (
              <div key={t.id} className={`hoy-tarjeta ${atrasada ? 'alerta' : ''}`}>
                <div style={{ fontSize: 12, fontWeight: 600, color: atrasada ? '#dc2626' : '#64748b', marginBottom: 2 }}>
                  {atrasada ? 'Atrasada · ' : ''}{cuando(t.fecha)}
                </div>
                <Cliente lead={t.lead} />
                <div className="hoy-sub" style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{t.descripcion}</div>
                <div className="hoy-acciones">
                  {t.tipo === 'WHATSAPP' ? <BotonWsp lead={t.lead} /> : <BotonLlamar lead={t.lead} tareaId={t.id} />}
                  <Button className="btn-movil" icon={<CheckOutlined />} onClick={() => tareaHecha(t)}>Hecha</Button>
                </div>
              </div>
            )
          })}
        </Seccion>
      )}

      {data.nuevos.length > 0 && (
        <Seccion icono={<UserAddOutlined />} titulo="Leads nuevos sin contactar" cuenta={data.nuevos.length}>
          {data.nuevos.map(l => (
            <div key={l.id} className="hoy-tarjeta">
              <Cliente lead={l} extra={<Tag style={{ margin: 0 }} color="blue">{ETAPA_LABEL[l.etapa] || l.etapa}</Tag>} />
              <div className="hoy-sub">
                {l.campana ? `${l.campana} · ` : ''}llegó {formatDistanceToNowStrict(new Date(l.creadoEn), { locale: es, addSuffix: true })}
              </div>
              <div className="hoy-acciones">
                <BotonLlamar lead={l} />
                <BotonWsp lead={l} />
              </div>
            </div>
          ))}
        </Seccion>
      )}

      {sinResultado.length > 0 && (
        <Seccion icono={<CalendarOutlined />} titulo="Visitas sin resultado" cuenta={sinResultado.length}>
          {sinResultado.map(v => (
            <div key={v.id} className="hoy-tarjeta alerta">
              <div style={{ fontSize: 12, fontWeight: 600, color: '#64748b', marginBottom: 2 }}>{cuando(v.fechaHora)}</div>
              <Cliente lead={v.lead} />
              <div className="hoy-sub">¿El cliente asistió?</div>
              <div className="hoy-acciones">
                <Button className="btn-movil" icon={<CloseOutlined />} danger onClick={() => resultadoVisita(v, false)}>No asistió</Button>
                <Button className="btn-movil" icon={<CheckOutlined />} type="primary" style={{ background: '#16a34a' }} onClick={() => resultadoVisita(v, true)}>Asistió</Button>
              </div>
            </div>
          ))}
        </Seccion>
      )}

      <HojaLlamada
        open={!!llamada}
        lead={llamada?.lead}
        tareaId={llamada?.tareaId}
        onClose={() => setLlamada(null)}
      />
    </div>
  )
}
