import { useState } from 'react'
import { Drawer, Button, Input, App } from 'antd'
import { PhoneOutlined, CheckOutlined, CloseOutlined, AudioOutlined, ClockCircleOutlined } from '@ant-design/icons'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../../services/api'

// Hoja de abajo para registrar una llamada desde el celular (estilo "call summary"
// de Pipedrive): se abre junto con el marcador, y al volver al CRM el vendedor
// elige el resultado con un toque y, si quiere, deja agendado el próximo llamado.

const RESULTADOS = [
  { key: 'contesto', label: 'Contestó', icono: <CheckOutlined />, clase: 'verde', resultado: 'CONTESTO', texto: 'Contestó', seguimiento: null },
  { key: 'no', label: 'No contestó', icono: <CloseOutlined />, clase: 'roja', resultado: 'NO_CONTESTO', texto: 'No contestó', seguimiento: 1 },
  { key: 'buzon', label: 'Buzón de voz', icono: <AudioOutlined />, clase: '', resultado: 'NO_CONTESTO', texto: 'Buzón de voz', seguimiento: 1 },
  { key: 'despues', label: 'Que llame después', icono: <ClockCircleOutlined />, clase: '', resultado: 'CONTESTO', texto: 'Contestó: pidió que lo llamen más tarde', seguimiento: 0 },
]

const SEGUIMIENTOS = [
  { dias: null, label: 'Nada' },
  { dias: 0, label: 'Hoy más tarde' },
  { dias: 1, label: 'Mañana' },
  { dias: 3, label: 'En 3 días' },
  { dias: 7, label: 'En una semana' },
]

// Fecha del próximo llamado: hoy en 2 h, o el día pedido a las 10:00 (saltando fin de semana)
function fechaSeguimiento(dias) {
  const d = new Date()
  if (dias === 0) { d.setHours(d.getHours() + 2, 0, 0, 0); return d }
  d.setDate(d.getDate() + dias)
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1)
  d.setHours(10, 0, 0, 0)
  return d
}

export default function HojaLlamada({ open, onClose, lead, tareaId = null }) {
  const qc = useQueryClient()
  const { message } = App.useApp()
  const [elegido, setElegido] = useState(null)
  const [seguimiento, setSeguimiento] = useState(null)
  const [nota, setNota] = useState('')

  const contacto = lead?.contacto || {}
  const nombre = `${contacto.nombre || ''} ${contacto.apellido || ''}`.trim() || 'cliente'
  const tel = contacto.telefono

  const cerrar = () => { setElegido(null); setSeguimiento(null); setNota(''); onClose() }

  const guardar = useMutation({
    mutationFn: async () => {
      const r = RESULTADOS.find(x => x.key === elegido)
      const dijo = nota.trim()
      await api.post(`/leads/${lead.id}/actividades`, {
        leadId: lead.id, tipo: 'LLAMADA', resultado: r.resultado,
        descripcion: dijo ? `${r.texto} — ${dijo}` : r.texto,
      })
      if (seguimiento !== null) {
        await api.post(`/leads/${lead.id}/actividades`, {
          leadId: lead.id, tipo: 'LLAMADA', fecha: fechaSeguimiento(seguimiento).toISOString(),
          descripcion: `📞 Volver a llamar${r.resultado === 'NO_CONTESTO' ? ' (no contestó)' : ''}${dijo ? ` — ${dijo}` : ''}`,
        })
      }
      if (tareaId) await api.patch(`/leads/${lead.id}/actividades/${tareaId}`, { resultado: 'HECHO' })
    },
    onSuccess: () => {
      message.success(seguimiento !== null ? 'Llamada registrada y próximo llamado agendado' : 'Llamada registrada')
      qc.invalidateQueries()
      cerrar()
    },
    onError: err => message.error(err.response?.data?.error || 'No se pudo guardar'),
  })

  const elegir = (r) => { setElegido(r.key); setSeguimiento(r.seguimiento) }

  return (
    <Drawer
      placement="bottom"
      open={open}
      onClose={cerrar}
      title={`Llamada a ${nombre}`}
      size="auto"
      styles={{ body: { padding: 16 } }}
      destroyOnHidden
    >
      {tel && (
        <Button type="primary" size="large" block icon={<PhoneOutlined />} href={`tel:${tel}`} className="btn-movil" style={{ marginBottom: 16 }}>
          Llamar a {tel}
        </Button>
      )}

      <div style={{ fontSize: 13, fontWeight: 600, color: '#475569', marginBottom: 8 }}>¿Cómo te fue?</div>
      <div className="opciones-grandes">
        {RESULTADOS.map(r => (
          <button
            key={r.key}
            type="button"
            className={`opcion-grande ${elegido === r.key ? r.clase || 'verde' : ''}`}
            style={elegido && elegido !== r.key ? { opacity: 0.55 } : undefined}
            onClick={() => elegir(r)}
          >
            {r.icono}
            {r.label}
          </button>
        ))}
      </div>

      {elegido && (
        <>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#475569', margin: '16px 0 8px' }}>¿Volver a llamar?</div>
          <div className="chips-movil">
            {SEGUIMIENTOS.map(s => (
              <button
                key={s.label}
                type="button"
                className={`chip-movil ${seguimiento === s.dias ? 'activo' : ''}`}
                onClick={() => setSeguimiento(s.dias)}
              >
                {s.label}
              </button>
            ))}
          </div>
          <Input.TextArea
            rows={2}
            value={nota}
            onChange={e => setNota(e.target.value)}
            placeholder="¿Qué dijo? (opcional)"
            style={{ margin: '16px 0 12px' }}
          />
          <Button type="primary" size="large" block className="btn-movil" loading={guardar.isPending} onClick={() => guardar.mutate()}>
            Guardar
          </Button>
        </>
      )}
    </Drawer>
  )
}
