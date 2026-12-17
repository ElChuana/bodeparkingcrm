import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Modal, Drawer, Form, Input, Select, Space, Button, App } from 'antd'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import useIsMobile from '../hooks/useIsMobile'

export const ORIGEN_OPTIONS = [
  { value: 'INSTAGRAM', label: 'Instagram' }, { value: 'GOOGLE', label: 'Google' },
  { value: 'REFERIDO', label: 'Referido' }, { value: 'BROKER', label: 'Broker' },
  { value: 'VISITA_DIRECTA', label: 'Visita directa' }, { value: 'WEB', label: 'Web' },
  { value: 'META', label: 'Meta' }, { value: 'ORIGEN', label: 'Origen' },
  { value: 'OTRO', label: 'Otro' },
]

// Crear lead. En escritorio es un modal; en el celular sube como hoja desde abajo,
// con un campo por fila y teclado numérico para el teléfono, y al crear abre la ficha.
export default function ModalNuevoLead({ open, onClose }) {
  const qc = useQueryClient()
  const { usuario } = useAuth()
  const [form] = Form.useForm()
  const { message } = App.useApp()
  const isMobile = useIsMobile()
  const navigate = useNavigate()
  const esGerencia = ['GERENTE', 'JEFE_VENTAS'].includes(usuario?.rol)

  const { data: vendedores = [] } = useQuery({
    queryKey: ['usuarios-vendedores'],
    queryFn: () => api.get('/usuarios').then(r => r.data.filter(u =>
      ['VENDEDOR', 'BROKER_EXTERNO', 'JEFE_VENTAS'].includes(u.rol)
    )),
    enabled: esGerencia && open,
  })

  const crear = useMutation({
    mutationFn: async (data) => {
      const contacto = await api.post('/contactos', {
        nombre: data.nombre, apellido: data.apellido,
        telefono: data.telefono, email: data.email, origen: data.origen
      })
      return api.post('/leads', { contactoId: contacto.data.id, vendedorId: data.vendedorId || undefined, notas: data.notas, campana: data.campana || undefined })
    },
    onSuccess: (r) => {
      message.success('Lead creado')
      qc.invalidateQueries({ queryKey: ['leads-kanban'] })
      qc.invalidateQueries({ queryKey: ['leads'] })
      qc.invalidateQueries({ queryKey: ['mi-dia'] })
      onClose()
      form.resetFields()
      if (isMobile && r?.data?.id) navigate(`/leads/${r.data.id}`)
    },
    onError: err => message.error(err.response?.data?.error || 'Error al crear lead')
  })

  const enviar = () => form.validateFields().then(crear.mutate)
  const mitad = isMobile ? { width: '100%' } : { width: '50%' }
  const Fila = isMobile ? 'div' : Space.Compact

  const campos = (
    <Form form={form} layout="vertical" style={{ marginTop: isMobile ? 0 : 16 }} initialValues={{ origen: isMobile ? 'VISITA_DIRECTA' : 'OTRO' }}>
      <Fila style={{ width: '100%' }}>
        <Form.Item name="nombre" label="Nombre" rules={[{ required: true, message: 'Falta el nombre' }]} style={{ ...mitad, marginBottom: 12 }}>
          <Input autoComplete="off" autoCapitalize="words" />
        </Form.Item>
        <Form.Item name="apellido" label="Apellido" rules={[{ required: true, message: 'Falta el apellido' }]} style={{ ...mitad, marginBottom: 12 }}>
          <Input autoComplete="off" autoCapitalize="words" />
        </Form.Item>
      </Fila>
      <Fila style={{ width: '100%' }}>
        <Form.Item name="telefono" label="Teléfono" style={{ ...mitad, marginBottom: 12 }}>
          <Input type="tel" inputMode="tel" placeholder={isMobile ? '+56 9 …' : undefined} />
        </Form.Item>
        <Form.Item name="email" label="Email" style={{ ...mitad, marginBottom: 12 }}>
          <Input type="email" inputMode="email" autoCapitalize="none" />
        </Form.Item>
      </Fila>
      <Fila style={{ width: '100%' }}>
        <Form.Item name="origen" label="Origen" style={{ ...mitad, marginBottom: 12 }}>
          <Select options={ORIGEN_OPTIONS} />
        </Form.Item>
        <Form.Item name="campana" label="Campaña" style={{ ...mitad, marginBottom: 12 }}>
          <Input placeholder="Ej: Google Ads Marzo" />
        </Form.Item>
      </Fila>
      {esGerencia && (
        <Form.Item name="vendedorId" label="Asignar a vendedor">
          <Select placeholder="Sin asignar" allowClear
            options={vendedores.map(v => ({ value: v.id, label: `${v.nombre} ${v.apellido}` }))} />
        </Form.Item>
      )}
      <Form.Item name="notas" label="Notas"><Input.TextArea rows={isMobile ? 2 : 1} autoSize={{ minRows: 1, maxRows: 4 }} /></Form.Item>
    </Form>
  )

  if (isMobile) {
    return (
      <Drawer
        placement="bottom"
        open={open}
        onClose={onClose}
        title="Nuevo lead"
        size="auto"
        styles={{ body: { padding: 16, maxHeight: '80dvh', overflowY: 'auto' } }}
        footer={
          <Button type="primary" size="large" block className="btn-movil" loading={crear.isPending} onClick={enviar}>
            Crear lead
          </Button>
        }
      >
        {campos}
      </Drawer>
    )
  }

  return (
    <Modal title="Nuevo Lead" open={open} onCancel={onClose}
      onOk={enviar}
      okText="Crear Lead" cancelText="Cancelar" confirmLoading={crear.isPending}>
      {campos}
    </Modal>
  )
}
