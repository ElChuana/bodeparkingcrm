import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Card, Button, Tag, Modal, Form, Input, Select, Row, Col, Spin, Empty,
  Typography, Space, App, InputNumber, Table, Segmented, Tooltip, DatePicker
} from 'antd'
import dayjs from 'dayjs'
import { useNavigate } from 'react-router-dom'
import {
  PlusOutlined, HomeOutlined, AppstoreOutlined, BarsOutlined, SearchOutlined, FileExcelOutlined
} from '@ant-design/icons'
import * as XLSX from 'xlsx'
import api from '../../services/api'
import { useUF } from '../../hooks/useUF'
import { useAuth } from '../../context/AuthContext'
import {
  ESTADO_UNIDAD_LABEL as ESTADO_LABEL,
  ESTADO_UNIDAD_COLOR as ESTADO_COLOR,
  ESTADOS_UNIDAD,
  estadoUnidad,
  ESTADO_VENTA_LABEL,
  ESTADO_VENTA_COLOR,
} from '../../components/ui'

const { Title, Text } = Typography

// Tag de estado. Si la unidad tiene venta detrás es pinchable y abre el detalle
// de quién la compró; si está disponible es solo informativo.
function TagEstado({ unidad, onVer }) {
  const estado = estadoUnidad(unidad)
  const tag = <Tag color={ESTADO_COLOR[estado]} style={{ margin: 0 }}>{ESTADO_LABEL[estado] || estado}</Tag>
  if (!unidad?.venta) return tag
  return (
    <Tooltip title="Ver quién compró esta unidad">
      <span
        style={{ cursor: 'pointer' }}
        onClick={(e) => { e.stopPropagation(); onVer(unidad) }}
      >
        <Tag color={ESTADO_COLOR[estado]} style={{ margin: 0, cursor: 'pointer', borderStyle: 'dashed' }}>
          {ESTADO_LABEL[estado] || estado}
        </Tag>
      </span>
    </Tooltip>
  )
}


// Quién compró la unidad. Se abre desde el tag de estado en las dos vistas.
function ModalVentaUnidad({ open, onClose, unidad }) {
  const { formatUF, ufAPesos, formatPesos } = useUF()
  const { esGerenciaOJV } = useAuth()
  const navigate = useNavigate()
  const v = unidad?.venta
  if (!v) return null

  const c = v.comprador
  const nombre = c ? `${c.nombre} ${c.apellido || ''}`.trim() : '—'
  const fecha = (f) => f ? dayjs(f).format('DD/MM/YYYY') : null

  const hitos = [
    ['Reserva', v.fechaReserva],
    ['Promesa', v.fechaPromesa],
    ['Escritura', v.fechaEscritura],
    ['Entrega', v.fechaEntrega],
  ].filter(([, f]) => f)

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={`${unidad.tipo === 'BODEGA' ? 'Bodega' : 'Estacionamiento'} ${unidad.numero} — ${unidad.edificio?.nombre || ''}`}
      footer={[
        <Button key="cerrar" onClick={onClose}>Cerrar</Button>,
        ...(esGerenciaOJV ? [
          <Button key="venta" type="primary" onClick={() => navigate(`/ventas/${v.id}`)}>
            Ver venta #{v.id}
          </Button>
        ] : []),
      ]}
    >
      <div style={{ marginBottom: 16 }}>
        <Text type="secondary" style={{ fontSize: 12 }}>Comprador</Text>
        <div><Text strong style={{ fontSize: 16 }}>{nombre}</Text></div>
        {c?.empresa && <div><Text type="secondary">{c.empresa}</Text></div>}
        {esGerenciaOJV && (
          <Space direction="vertical" size={0} style={{ marginTop: 4 }}>
            {c?.rut && <Text type="secondary" style={{ fontSize: 12 }}>RUT {c.rut}</Text>}
            {c?.email && <Text type="secondary" style={{ fontSize: 12 }}>{c.email}</Text>}
            {c?.telefono && <Text type="secondary" style={{ fontSize: 12 }}>{c.telefono}</Text>}
          </Space>
        )}
      </div>

      <div style={{ marginBottom: 16 }}>
        <Text type="secondary" style={{ fontSize: 12 }}>Estado de la venta</Text>
        <div style={{ marginTop: 4 }}>
          <Tag color={ESTADO_VENTA_COLOR[v.estado]}>{ESTADO_VENTA_LABEL[v.estado] || v.estado}</Tag>
          <Text type="secondary" style={{ fontSize: 12 }}>Venta #{v.id}</Text>
        </div>
      </div>

      {hitos.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>Hitos</Text>
          {hitos.map(([label, f]) => (
            <div key={label}>
              <Text style={{ fontSize: 13 }}>{label}: </Text>
              <Text strong style={{ fontSize: 13 }}>{fecha(f)}</Text>
            </div>
          ))}
        </div>
      )}

      {esGerenciaOJV && unidad.precioVentaUF != null && (
        <div style={{ marginBottom: 16 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>Precio pactado de esta unidad</Text>
          <div>
            <Text strong style={{ color: '#16a34a' }}>{formatUF(unidad.precioVentaUF)}</Text>
            {ufAPesos(unidad.precioVentaUF) && (
              <Text type="secondary" style={{ fontSize: 12 }}> · {formatPesos(ufAPesos(unidad.precioVentaUF))}</Text>
            )}
          </div>
        </div>
      )}

      {v.vendedor && (
        <div>
          <Text type="secondary" style={{ fontSize: 12 }}>Vendedor</Text>
          <div><Text style={{ fontSize: 13 }}>{v.vendedor.nombre} {v.vendedor.apellido || ''}</Text></div>
        </div>
      )}
    </Modal>
  )
}

function ModalEdificio({ open, onClose, edificio }) {
  const qc = useQueryClient()
  const [form] = Form.useForm()
  const { message } = App.useApp()

  const guardar = useMutation({
    mutationFn: (d) => edificio ? api.put(`/edificios/${edificio.id}`, d) : api.post('/edificios', d),
    onSuccess: () => {
      message.success(edificio ? 'Edificio actualizado' : 'Edificio creado')
      qc.invalidateQueries({ queryKey: ['edificios'] })
      onClose()
    },
    onError: err => message.error(err.response?.data?.error || 'Error')
  })

  return (
    <Modal
      title={edificio ? 'Editar Edificio' : 'Nuevo Edificio'}
      open={open}
      onCancel={onClose}
      onOk={() => form.validateFields().then(guardar.mutate)}
      okText="Guardar"
      cancelText="Cancelar"
      confirmLoading={guardar.isPending}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={edificio ? { ...edificio, fechaEscritura: edificio.fechaEscritura ? dayjs(edificio.fechaEscritura) : null } : {}}
        style={{ marginTop: 16 }}
      >
        <Form.Item name="nombre" label="Nombre" rules={[{ required: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name="direccion" label="Dirección" rules={[{ required: true }]}>
          <Input />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="region" label="Región" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="comuna" label="Comuna" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="inmobiliaria" label="Inmobiliaria">
          <Input />
        </Form.Item>
        <Form.Item name="contactoInmobiliaria" label="Contacto inmobiliaria">
          <Input />
        </Form.Item>
        <Form.Item name="fechaEscritura" label="Fecha de compra / escritura">
          <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} placeholder="Seleccionar fecha" />
        </Form.Item>
      </Form>
    </Modal>
  )
}

function ModalUnidad({ open, onClose, edificioId, unidad, onSuccess }) {
  const qc = useQueryClient()
  const { usuario } = useAuth()
  const esGerente = usuario?.rol === 'GERENTE'
  const esGerenciaOJV = ['GERENTE', 'JEFE_VENTAS'].includes(usuario?.rol)
  const [form] = Form.useForm()
  const { message } = App.useApp()

  const tipo = Form.useWatch('tipo', form) || unidad?.tipo || 'BODEGA'

  const guardar = useMutation({
    mutationFn: (d) => unidad ? api.put(`/unidades/${unidad.id}`, d) : api.post('/unidades', { ...d, edificioId }),
    onSuccess: () => {
      message.success(unidad ? 'Unidad actualizada' : 'Unidad creada')
      if (edificioId) qc.invalidateQueries({ queryKey: ['edificio', edificioId] })
      qc.invalidateQueries({ queryKey: ['unidades-lista'] })
      onSuccess?.()
      onClose()
    },
    onError: err => message.error(err.response?.data?.error || 'Error')
  })

  return (
    <Modal
      title={unidad ? 'Editar Unidad' : 'Nueva Unidad'}
      open={open}
      onCancel={onClose}
      onOk={() => form.validateFields().then(guardar.mutate)}
      okText="Guardar"
      cancelText="Cancelar"
      confirmLoading={guardar.isPending}
      width={560}
    >
      <Form form={form} layout="vertical" initialValues={unidad || { tipo: 'BODEGA' }} style={{ marginTop: 16 }}>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="tipo" label="Tipo" rules={[{ required: true }]}>
              <Select options={[{ value: 'BODEGA', label: 'Bodega' }, { value: 'ESTACIONAMIENTO', label: 'Estacionamiento' }]} />
            </Form.Item>
          </Col>
          {tipo === 'ESTACIONAMIENTO' && (
            <Col span={12}>
              <Form.Item name="subtipo" label="Subtipo">
                <Select options={[{ value: '', label: 'Normal' }, { value: 'TANDEM', label: 'Tándem' }]} />
              </Form.Item>
            </Col>
          )}
        </Row>
        <Row gutter={12}>
          <Col span={8}><Form.Item name="numero" label="Número" rules={[{ required: true }]}><Input /></Form.Item></Col>
          <Col span={8}><Form.Item name="piso" label="Piso"><Input /></Form.Item></Col>
          <Col span={8}><Form.Item name="m2" label="M²"><Input type="number" /></Form.Item></Col>
        </Row>
        {tipo === 'ESTACIONAMIENTO' && (
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="techado" label="Techado">
                <Select options={[{ value: '', label: 'Sin especificar' }, { value: 'true', label: 'Techado' }, { value: 'false', label: 'Descubierto' }]} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="acceso" label="Acceso">
                <Select options={[{ value: '', label: 'Sin especificar' }, { value: 'NIVEL', label: 'Nivel' }, { value: 'SUBTERRANEO', label: 'Subterráneo' }]} />
              </Form.Item>
            </Col>
          </Row>
        )}
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              name="precioUF"
              label="Precio UF (catálogo)"
              rules={[{ required: true }]}
              extra={['RESERVADO', 'VENDIDO'].includes(unidad?.estado) ? 'Bloqueado: la unidad está vendida. El precio pactado se ajusta desde la venta.' : undefined}
            >
              <Input type="number" step="0.01" disabled={['RESERVADO', 'VENDIDO'].includes(unidad?.estado)} />
            </Form.Item>
          </Col>
          {esGerenciaOJV && (
            <Col span={12}>
              <Form.Item name="precioMinimoUF" label="Precio mínimo UF"><Input type="number" step="0.01" /></Form.Item>
            </Col>
          )}
        </Row>
        {esGerente && (
          <Form.Item name="precioCostoUF" label="Precio de costo UF"><Input type="number" step="0.01" /></Form.Item>
        )}
        <Form.Item name="notas" label="Notas"><Input /></Form.Item>
      </Form>
    </Modal>
  )
}

function DetalleEdificio({ edificioId, onBack }) {
  const { formatUF, ufAPesos, formatPesos } = useUF()
  const { esGerenciaOJV } = useAuth()
  const [modalUnidad, setModalUnidad] = useState(false)
  const [unidadEditar, setUnidadEditar] = useState(null)
  const [ventaVer, setVentaVer] = useState(null)
  const [filtroTipo, setFiltroTipo] = useState(undefined)
  const [filtroEstado, setFiltroEstado] = useState(undefined)
  const [filtroPrecioMin, setFiltroPrecioMin] = useState(undefined)
  const [filtroPrecioMax, setFiltroPrecioMax] = useState(undefined)

  const { data: edificio, isLoading } = useQuery({
    queryKey: ['edificio', edificioId],
    queryFn: () => api.get(`/edificios/${edificioId}`).then(r => r.data)
  })

  if (isLoading) return <div style={{ textAlign: 'center', padding: 60 }}><Spin /></div>

  const unidadesFiltradas = (edificio?.unidades || []).filter(u => {
    if (filtroTipo && u.tipo !== filtroTipo) return false
    if (filtroEstado && estadoUnidad(u) !== filtroEstado) return false
    if (filtroPrecioMin && u.precioUF < filtroPrecioMin) return false
    if (filtroPrecioMax && u.precioUF > filtroPrecioMax) return false
    return true
  })

  const hayFiltros = filtroTipo || filtroEstado || filtroPrecioMin || filtroPrecioMax

  const porEstado = (edificio?.unidades || []).reduce((acc, u) => {
    const e = estadoUnidad(u)
    acc[e] = (acc[e] || 0) + 1; return acc
  }, {})

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <Button type="link" onClick={onBack} style={{ padding: 0 }}>← Volver</Button>
        <Title level={4} style={{ margin: 0 }}>{edificio?.nombre}</Title>
        <Tag>{edificio?.region}, {edificio?.comuna}</Tag>
        {edificio?.fechaEscritura && (
          <Tooltip title="Fecha de compra / escritura del proyecto">
            <Tag color="blue">Escriturado {dayjs(edificio.fechaEscritura).format('DD/MM/YYYY')}</Tag>
          </Tooltip>
        )}
      </div>

      {edificio?.inmobiliaria && (
        <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
          Inmobiliaria: {edificio.inmobiliaria}
          {edificio.contactoInmobiliaria && ` — ${edificio.contactoInmobiliaria}`}
        </Text>
      )}

      <Row gutter={[8, 8]} style={{ marginBottom: 16 }}>
        {ESTADOS_UNIDAD.map(key => (
          <Col key={key}>
            <Tag
              color={filtroEstado === key ? ESTADO_COLOR[key] : undefined}
              style={{ cursor: 'pointer', fontSize: 12 }}
              onClick={() => setFiltroEstado(filtroEstado === key ? undefined : key)}
            >
              {ESTADO_LABEL[key]}: {porEstado[key] || 0}
            </Tag>
          </Col>
        ))}
      </Row>

      <Space style={{ marginBottom: 16, flexWrap: 'wrap' }}>
        <Select
          placeholder="Tipo"
          value={filtroTipo}
          onChange={setFiltroTipo}
          allowClear size="small" style={{ width: 160 }}
          options={[{ value: 'BODEGA', label: '📦 Bodega' }, { value: 'ESTACIONAMIENTO', label: '🚗 Estacionamiento' }]}
        />
        <Select
          placeholder="Estado"
          value={filtroEstado}
          onChange={setFiltroEstado}
          allowClear size="small" style={{ width: 140 }}
          options={ESTADOS_UNIDAD.map(k => ({ value: k, label: ESTADO_LABEL[k] }))}
        />
        <InputNumber
          placeholder="Precio mín (UF)"
          value={filtroPrecioMin}
          onChange={setFiltroPrecioMin}
          min={0} size="small" style={{ width: 150 }}
        />
        <InputNumber
          placeholder="Precio máx (UF)"
          value={filtroPrecioMax}
          onChange={setFiltroPrecioMax}
          min={0} size="small" style={{ width: 150 }}
        />
        {esGerenciaOJV && (
          <Button type="primary" icon={<PlusOutlined />} size="small"
            onClick={() => { setUnidadEditar(null); setModalUnidad(true) }}>
            Nueva unidad
          </Button>
        )}
        {hayFiltros && (
          <Button size="small" onClick={() => {
            setFiltroTipo(undefined); setFiltroEstado(undefined)
            setFiltroPrecioMin(undefined); setFiltroPrecioMax(undefined)
          }}>Limpiar</Button>
        )}
      </Space>

      <Text type="secondary" style={{ display: 'block', marginBottom: 12, fontSize: 13 }}>
        {unidadesFiltradas.length} de {edificio?.unidades?.length || 0} unidades
      </Text>

      <Row gutter={[12, 12]}>
        {unidadesFiltradas.map(u => (
          <Col key={u.id} xs={24} sm={12} lg={8}>
            <Card
              size="small"
              hoverable
              onClick={() => { setUnidadEditar(u); setModalUnidad(true) }}
              extra={<TagEstado unidad={{ ...u, edificio }} onVer={setVentaVer} />}
              title={
                <Space>
                  <span>{u.tipo === 'BODEGA' ? '📦' : '🚗'}</span>
                  <span>{u.tipo === 'BODEGA' ? 'Bodega' : 'Est.'} {u.numero}</span>
                  {u.subtipo === 'TANDEM' && <Tag color="purple">Tándem</Tag>}
                </Space>
              }
            >
              {u.piso && <div><Text type="secondary" style={{ fontSize: 12 }}>Piso {u.piso}</Text></div>}
              {u.m2 && <div><Text type="secondary" style={{ fontSize: 12 }}>{u.m2} m²</Text></div>}
              <div style={{ marginTop: 8 }}>
                <Text strong style={{ color: '#1677ff' }}>{formatUF(u.precioUF)}</Text>
                {ufAPesos(u.precioUF) && (
                  <div><Text type="secondary" style={{ fontSize: 11 }}>{formatPesos(ufAPesos(u.precioUF))}</Text></div>
                )}
              </div>
            </Card>
          </Col>
        ))}
      </Row>

      <ModalVentaUnidad
        open={!!ventaVer}
        onClose={() => setVentaVer(null)}
        unidad={ventaVer}
      />

      <ModalUnidad
        open={modalUnidad}
        onClose={() => setModalUnidad(false)}
        edificioId={edificioId}
        unidad={unidadEditar}
      />
    </div>
  )
}

function VistaLista({ edificios }) {
  const { formatUF, ufAPesos, formatPesos } = useUF()
  const { esGerenciaOJV } = useAuth()
  const [unidadEditar, setUnidadEditar] = useState(null)
  const [modalUnidad, setModalUnidad] = useState(false)
  const [ventaVer, setVentaVer] = useState(null)

  // Filtros múltiples (arrays). El filtrado es client-side: el inventario es chico.
  const [filtroEdificio, setFiltroEdificio] = useState([])
  const [filtroTipo, setFiltroTipo] = useState([])
  const [filtroEstado, setFiltroEstado] = useState([])
  const [filtroPrecioMin, setFiltroPrecioMin] = useState(undefined)
  const [filtroPrecioMax, setFiltroPrecioMax] = useState(undefined)
  const [busqueda, setBusqueda] = useState('')

  const { data: unidades = [], isLoading } = useQuery({
    queryKey: ['unidades-lista'],
    queryFn: () => api.get('/unidades').then(r => r.data)
  })

  const hayFiltros = filtroEdificio.length || filtroTipo.length || filtroEstado.length ||
    filtroPrecioMin || filtroPrecioMax || busqueda

  const datos = unidades.filter(u => {
    if (filtroEdificio.length && !filtroEdificio.includes(u.edificio?.id)) return false
    if (filtroTipo.length && !filtroTipo.includes(u.tipo)) return false
    if (filtroEstado.length && !filtroEstado.includes(estadoUnidad(u))) return false
    if (filtroPrecioMin && (u.precioUF || 0) < filtroPrecioMin) return false
    if (filtroPrecioMax && (u.precioUF || 0) > filtroPrecioMax) return false
    if (busqueda) {
      const q = busqueda.toLowerCase()
      if (!u.numero.toLowerCase().includes(q) && !u.edificio?.nombre?.toLowerCase().includes(q)) return false
    }
    return true
  })

  const exportarExcel = () => {
    const filas = datos.map(u => ({
      Edificio: u.edificio?.nombre || '',
      Dirección: u.edificio?.direccion || '',
      Comuna: u.edificio?.comuna || '',
      Región: u.edificio?.region || '',
      Tipo: u.tipo === 'BODEGA' ? 'Bodega' : 'Estacionamiento',
      Subtipo: u.subtipo === 'TANDEM' ? 'Tándem' : '',
      Número: u.numero,
      Piso: u.piso || '',
      'm²': u.m2 ? Number(u.m2) : '',
      Estado: ESTADO_LABEL[estadoUnidad(u)] || u.estado,
      Comprador: u.venta?.comprador ? `${u.venta.comprador.nombre} ${u.venta.comprador.apellido || ''}`.trim() : '',
      'Precio UF': u.precioUF ? Number(u.precioUF) : '',
      ...(esGerenciaOJV ? {
        'Precio venta UF': u.precioVentaUF ? Number(u.precioVentaUF) : '',
        'Precio compra UF': u.precioCostoUF ? Number(u.precioCostoUF) : '',
        'Múltiplo': u.precioCostoUF ? Number((Number(u.precioVentaUF) / Number(u.precioCostoUF)).toFixed(2)) : '',
      } : {}),
      Notas: u.notas || '',
    }))
    const ws = XLSX.utils.json_to_sheet(filas)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Inventario')
    XLSX.writeFile(wb, `inventario_bodeparking_${new Date().toISOString().slice(0,10)}.xlsx`)
  }

  const columns = [
    {
      title: 'Edificio',
      dataIndex: ['edificio', 'nombre'],
      key: 'edificio',
      sorter: (a, b) => (a.edificio?.nombre || '').localeCompare(b.edificio?.nombre || ''),
      render: (_, u) => (
        <div>
          <Text strong style={{ fontSize: 13 }}>{u.edificio?.nombre}</Text>
          <div><Text type="secondary" style={{ fontSize: 11 }}>{u.edificio?.region} — {u.edificio?.comuna}</Text></div>
        </div>
      )
    },
    {
      title: 'Tipo',
      dataIndex: 'tipo',
      key: 'tipo',
      sorter: (a, b) => a.tipo.localeCompare(b.tipo),
      render: (tipo, u) => (
        <Space size={4}>
          <span>{tipo === 'BODEGA' ? '📦' : '🚗'}</span>
          <Text style={{ fontSize: 13 }}>{tipo === 'BODEGA' ? 'Bodega' : 'Est.'}</Text>
          {u.subtipo === 'TANDEM' && <Tag color="purple" style={{ fontSize: 10 }}>Tándem</Tag>}
        </Space>
      )
    },
    {
      title: 'Número',
      dataIndex: 'numero',
      key: 'numero',
      sorter: (a, b) => a.numero.localeCompare(b.numero, undefined, { numeric: true }),
    },
    {
      title: 'Piso',
      dataIndex: 'piso',
      key: 'piso',
      sorter: (a, b) => (a.piso || '').localeCompare(b.piso || '', undefined, { numeric: true }),
      render: v => v || <Text type="secondary">—</Text>
    },
    {
      title: 'M²',
      dataIndex: 'm2',
      key: 'm2',
      sorter: (a, b) => (Number(a.m2) || 0) - (Number(b.m2) || 0),
      render: v => v ? `${v} m²` : <Text type="secondary">—</Text>
    },
    {
      title: 'Estado',
      dataIndex: 'estado',
      key: 'estado',
      // Ordena por el ciclo comercial (disponible → reservado → promesa → …),
      // no alfabéticamente, que dejaba "Vendido" antes que "Reservado".
      sorter: (a, b) => ESTADOS_UNIDAD.indexOf(estadoUnidad(a)) - ESTADOS_UNIDAD.indexOf(estadoUnidad(b)),
      render: (_, u) => <TagEstado unidad={u} onVer={setVentaVer} />
    },
    {
      title: 'Comprador',
      key: 'comprador',
      sorter: (a, b) => (a.venta?.comprador?.apellido || '').localeCompare(b.venta?.comprador?.apellido || ''),
      render: (_, u) => {
        const c = u.venta?.comprador
        if (!c) return <Text type="secondary">—</Text>
        return (
          <Button type="link" size="small" style={{ padding: 0, height: 'auto' }} onClick={() => setVentaVer(u)}>
            {c.nombre} {c.apellido || ''}
          </Button>
        )
      }
    },
    {
      title: 'Precio UF',
      dataIndex: 'precioUF',
      key: 'precioUF',
      sorter: (a, b) => (a.precioUF || 0) - (b.precioUF || 0),
      render: (v) => (
        <div>
          <Text strong style={{ color: '#1677ff' }}>{formatUF(v)}</Text>
          {ufAPesos(v) && <div><Text type="secondary" style={{ fontSize: 11 }}>{formatPesos(ufAPesos(v))}</Text></div>}
        </div>
      )
    },
    ...(esGerenciaOJV ? [{
      title: 'P. venta UF',
      dataIndex: 'precioVentaUF',
      key: 'precioVentaUF',
      sorter: (a, b) => (a.precioVentaUF || 0) - (b.precioVentaUF || 0),
      render: (v, u) => {
        if (v == null) return <Text type="secondary">—</Text>
        const lista = Number(u.precioUF) || 0
        const desc = lista > 0 ? Math.round((1 - v / lista) * 100) : 0
        return (
          <div>
            <Text strong style={{ color: '#16a34a' }}>{formatUF(v)}</Text>
            {desc > 0 && <div><Text type="secondary" style={{ fontSize: 11 }}>-{desc}% vs lista</Text></div>}
          </div>
        )
      }
    }] : []),
    ...(esGerenciaOJV ? [{
      title: 'P. compra UF',
      dataIndex: 'precioCostoUF',
      key: 'precioCostoUF',
      sorter: (a, b) => (a.precioCostoUF || 0) - (b.precioCostoUF || 0),
      render: v => v ? <Text type="secondary" style={{ fontSize: 12 }}>{formatUF(v)}</Text> : <Text type="secondary">—</Text>
    }] : []),
    ...(esGerenciaOJV ? [{
      title: 'Múlt.',
      key: 'multiplo',
      sorter: (a, b) => {
        const ma = a.precioCostoUF > 0 ? (a.precioVentaUF || 0) / a.precioCostoUF : 0
        const mb = b.precioCostoUF > 0 ? (b.precioVentaUF || 0) / b.precioCostoUF : 0
        return ma - mb
      },
      render: (_, u) => {
        const costo = Number(u.precioCostoUF) || 0
        const venta = Number(u.precioVentaUF) || 0
        if (!costo) return <Text type="secondary">—</Text>
        return <Text strong style={{ fontSize: 12 }}>{(venta / costo).toFixed(2)}×</Text>
      }
    }] : []),
    ...(esGerenciaOJV ? [{
      title: '',
      key: 'acciones',
      render: (_, u) => (
        <Button
          size="small"
          type="link"
          onClick={() => { setUnidadEditar(u); setModalUnidad(true) }}
        >
          Editar
        </Button>
      )
    }] : [])
  ]

  return (
    <div>
      {/* Filtros */}
      <Space style={{ marginBottom: 16, flexWrap: 'wrap' }}>
        <Input
          placeholder="Buscar edificio o número..."
          prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
          value={busqueda}
          onChange={e => setBusqueda(e.target.value)}
          allowClear
          style={{ width: 220 }}
          size="small"
        />
        <Select
          mode="multiple"
          placeholder="Edificio"
          value={filtroEdificio}
          onChange={setFiltroEdificio}
          allowClear size="small" style={{ minWidth: 180, maxWidth: 340 }}
          maxTagCount="responsive"
          showSearch
          filterOption={(v, o) => o.label.toLowerCase().includes(v.toLowerCase())}
          options={edificios.map(e => ({ value: e.id, label: e.nombre }))}
        />
        <Select
          mode="multiple"
          placeholder="Tipo"
          value={filtroTipo}
          onChange={setFiltroTipo}
          allowClear size="small" style={{ minWidth: 160, maxWidth: 300 }}
          maxTagCount="responsive"
          options={[{ value: 'BODEGA', label: '📦 Bodega' }, { value: 'ESTACIONAMIENTO', label: '🚗 Estacionamiento' }]}
        />
        <Select
          mode="multiple"
          placeholder="Estado"
          value={filtroEstado}
          onChange={setFiltroEstado}
          allowClear size="small" style={{ minWidth: 140, maxWidth: 300 }}
          maxTagCount="responsive"
          options={ESTADOS_UNIDAD.map(k => ({ value: k, label: ESTADO_LABEL[k] }))}
        />
        <InputNumber
          placeholder="Precio mín (UF)"
          value={filtroPrecioMin}
          onChange={setFiltroPrecioMin}
          min={0} size="small" style={{ width: 150 }}
        />
        <InputNumber
          placeholder="Precio máx (UF)"
          value={filtroPrecioMax}
          onChange={setFiltroPrecioMax}
          min={0} size="small" style={{ width: 150 }}
        />
        {hayFiltros && (
          <Button size="small" onClick={() => {
            setFiltroEdificio([]); setFiltroTipo([]); setFiltroEstado([])
            setFiltroPrecioMin(undefined); setFiltroPrecioMax(undefined); setBusqueda('')
          }}>Limpiar</Button>
        )}
        <Button
          size="small"
          icon={<FileExcelOutlined />}
          onClick={exportarExcel}
          disabled={datos.length === 0}
        >
          Exportar Excel
        </Button>
      </Space>

      <Text type="secondary" style={{ display: 'block', marginBottom: 12, fontSize: 13 }}>
        {datos.length} unidad{datos.length !== 1 ? 'es' : ''}
      </Text>

      {/* Resumen (solo gerencia/JV): totales y múltiplo sobre lo filtrado */}
      {esGerenciaOJV && (() => {
        const totVenta = datos.reduce((s, u) => s + (Number(u.precioVentaUF) || 0), 0)
        const totCompra = datos.reduce((s, u) => s + (Number(u.precioCostoUF) || 0), 0)
        const mult = totCompra > 0 ? totVenta / totCompra : null
        const margen = totVenta - totCompra
        const margenPct = totCompra > 0 ? (margen / totCompra) * 100 : null
        const card = (label, main, sub) => (
          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 12 }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 6 }}>{label}</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: '#0f172a', lineHeight: 1 }}>{main}</div>
            {sub && <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>{sub}</div>}
          </div>
        )
        return (
          <div className="grid-movil-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10, marginBottom: 14 }}>
            {card('Unidades', datos.length)}
            {card('Venta total', formatUF(totVenta), ufAPesos(totVenta) ? formatPesos(ufAPesos(totVenta)) : null)}
            {card('Compra total', formatUF(totCompra), ufAPesos(totCompra) ? formatPesos(ufAPesos(totCompra)) : null)}
            {card('Margen', formatUF(margen), margenPct != null ? `+${margenPct.toFixed(0)}% s/ compra` : null)}
            {card('Múltiplo', mult ? `${mult.toFixed(2)}×` : '—', 'venta ÷ compra')}
          </div>
        )
      })()}

      <Table
        dataSource={datos}
        columns={columns}
        rowKey="id"
        loading={isLoading}
        size="small"
        pagination={{ pageSize: 50, showSizeChanger: true, pageSizeOptions: ['25', '50', '100', '200'], showTotal: (t) => `${t} unidades` }}
        locale={{ emptyText: 'Sin unidades' }}
        scroll={{ x: 800 }}
      />

      <ModalVentaUnidad
        open={!!ventaVer}
        onClose={() => setVentaVer(null)}
        unidad={ventaVer}
      />

      <ModalUnidad
        open={modalUnidad}
        onClose={() => { setModalUnidad(false); setUnidadEditar(null) }}
        edificioId={unidadEditar?.edificioId}
        unidad={unidadEditar}
      />
    </div>
  )
}

export default function Inventario() {
  const { esGerenciaOJV } = useAuth()
  const [modalEdificio, setModalEdificio] = useState(false)
  const [edificioSeleccionado, setEdificioSeleccionado] = useState(null)
  const [vista, setVista] = useState('edificios')

  const { data: edificios = [], isLoading } = useQuery({
    queryKey: ['edificios'],
    queryFn: () => api.get('/edificios').then(r => r.data)
  })

  if (edificioSeleccionado) {
    return <DetalleEdificio edificioId={edificioSeleccionado} onBack={() => setEdificioSeleccionado(null)} />
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <Title level={4} style={{ margin: 0 }}>Inventario</Title>
          <Text type="secondary">Edificios y unidades</Text>
        </div>
        <Space>
          <Segmented
            value={vista}
            onChange={setVista}
            options={[
              { value: 'edificios', icon: <AppstoreOutlined />, label: 'Edificios' },
              { value: 'lista', icon: <BarsOutlined />, label: 'Lista' },
            ]}
          />
          {esGerenciaOJV && vista === 'edificios' && (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalEdificio(true)}>
              Nuevo edificio
            </Button>
          )}
        </Space>
      </div>

      {vista === 'lista' ? (
        <VistaLista edificios={edificios} />
      ) : isLoading ? (
        <div style={{ textAlign: 'center', padding: 60 }}><Spin size="large" /></div>
      ) : edificios.length === 0 ? (
        <Empty description="No hay edificios registrados" />
      ) : (
        <Row gutter={[16, 16]}>
          {edificios.map(e => (
            <Col key={e.id} xs={24} sm={12} lg={8}>
              <Card
                hoverable
                onClick={() => setEdificioSeleccionado(e.id)}
                style={{ cursor: 'pointer' }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                  <div style={{ width: 40, height: 40, borderRadius: 10, background: '#e6f4ff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <HomeOutlined style={{ color: '#1677ff', fontSize: 18 }} />
                  </div>
                  <div style={{ flex: 1, overflow: 'hidden' }}>
                    <Text strong style={{ display: 'block' }}>{e.nombre}</Text>
                    <Text type="secondary" style={{ fontSize: 13 }}>{e.region} — {e.comuna}</Text>
                    {e.inmobiliaria && <div><Text type="secondary" style={{ fontSize: 12 }}>{e.inmobiliaria}</Text></div>}
                  </div>
                </div>
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <Text type="secondary" style={{ fontSize: 13 }}>{e._count?.unidades || 0} unidades</Text>
                  {e.fechaEscritura && (
                    <Tooltip title="Fecha de compra / escritura">
                      <Text type="secondary" style={{ fontSize: 12 }}>📄 {dayjs(e.fechaEscritura).format('DD/MM/YYYY')}</Text>
                    </Tooltip>
                  )}
                </div>
              </Card>
            </Col>
          ))}
        </Row>
      )}

      <ModalEdificio open={modalEdificio} onClose={() => setModalEdificio(false)} />
    </div>
  )
}
