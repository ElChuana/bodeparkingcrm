import { useState } from 'react'
import { useNavigate, useLocation, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Layout as AntLayout, Button, Drawer, Modal } from 'antd'
import {
  DashboardOutlined, AppstoreOutlined, TeamOutlined,
  ShoppingOutlined, AuditOutlined, CreditCardOutlined,
  DollarOutlined, TagOutlined, CarOutlined, KeyOutlined,
  BarChartOutlined, UserSwitchOutlined, ThunderboltOutlined,
  LogoutOutlined, CalendarOutlined, PercentageOutlined, ApiOutlined, SettingOutlined,
  BellOutlined, FileTextOutlined, MailOutlined, FundOutlined, PhoneOutlined,
  ArrowLeftOutlined, HomeOutlined, DownloadOutlined
} from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import api from '../services/api'
import NotificacionesBadge from './NotificacionesBadge'
import CalendarioWidget from './CalendarioWidget'
import UFDisplay from './UFDisplay'
import BuscadorUniversal from './BuscadorUniversal'
import AsistenteChat from './AsistenteChat'
import useIsMobile from '../hooks/useIsMobile'
import useInstalarApp from '../hooks/useInstalarApp'
import TabsMovil from './movil/TabsMovil'
import ModalNuevoLead from './ModalNuevoLead'

const { Sider, Header, Content } = AntLayout

function SidebarContent({ selectedKey, onNavigate }) {
  const { usuario, logout } = useAuth()
  const navigate = useNavigate()
  const isMobile = useIsMobile()

  const { data: solicitudesPendientes = [] } = useQuery({
    queryKey: ['solicitudes-descuento-pendientes-nav'],
    queryFn: () => api.get('/descuentos', { params: { estado: 'PENDIENTE' } }).then(r => r.data),
    refetchInterval: 30000,
    staleTime: 20000,
  })
  const nPendientes = solicitudesPendientes.length

  const handleLogout = () => { logout(); navigate('/login') }

  const NAV_SECTIONS = [
    {
      label: 'General',
      items: [
        ...(isMobile ? [{ key: '/hoy', label: 'Hoy', icon: <HomeOutlined />, roles: null, modulo: null }] : []),
        { key: '/dashboard',  label: 'Dashboard',   icon: <DashboardOutlined />, roles: null,                              modulo: 'dashboard' },
        { key: '/inventario', label: 'Inventario',  icon: <AppstoreOutlined />,  roles: ['GERENTE','JEFE_VENTAS'],          modulo: 'inventario' },
        { key: '/leads',          label: 'Leads',          icon: <TeamOutlined />,   roles: null,                     modulo: 'leads' },
        { key: '/notificaciones', label: 'Notificaciones', icon: <BellOutlined />,   roles: null,                     modulo: null },
        { key: '/mi-reporte',     label: 'Mi reporte IA',  icon: <FileTextOutlined />, roles: null,                   modulo: 'mi-reporte' },
        { key: '/plantillas-email', label: 'Plantillas email', icon: <MailOutlined />, roles: null,                  modulo: null },
        { key: '/asignacion', label: 'Asignación',  icon: <UserSwitchOutlined />, roles: ['GERENTE','JEFE_VENTAS'],         modulo: 'asignacion' },
        { key: '/visitas',    label: 'Visitas',     icon: <CalendarOutlined />,  roles: null,                              modulo: 'visitas' },
      ]
    },
    {
      label: 'Ventas',
      items: [
        { key: '/ventas',      label: 'Ventas',     icon: <ShoppingOutlined />,   roles: ['GERENTE','JEFE_VENTAS','ABOGADO'], modulo: 'ventas' },
        { key: '/legal',       label: 'Legal',      icon: <AuditOutlined />,      roles: ['GERENTE','JEFE_VENTAS','ABOGADO'], modulo: 'legal' },
        { key: '/pagos',       label: 'Pagos',      icon: <CreditCardOutlined />, roles: ['GERENTE','JEFE_VENTAS'],           modulo: 'pagos' },
        { key: '/comisiones',  label: 'Comisiones', icon: <DollarOutlined />,     roles: null,                               modulo: 'comisiones' },
      ]
    },
    {
      label: 'Gestión',
      items: [
        { key: '/promociones', label: 'Promociones', icon: <TagOutlined />, roles: ['GERENTE','JEFE_VENTAS'], modulo: 'promociones' },
        { key: '/descuentos',  label: 'Descuentos',   icon: <PercentageOutlined />, roles: null,                     modulo: 'descuentos',     badge: nPendientes },
        { key: '/arriendos',   label: 'Arriendos',    icon: <CarOutlined />,        roles: ['GERENTE','JEFE_VENTAS'], modulo: 'arriendos' },
        { key: '/llaves',      label: 'Llaves',       icon: <KeyOutlined />,        roles: ['GERENTE','JEFE_VENTAS'], modulo: 'llaves' },
      ]
    },
    {
      label: 'Admin',
      items: [
        { key: '/equipo',                label: 'Equipo',           icon: <UserSwitchOutlined />,  roles: ['GERENTE'],              modulo: 'equipo' },
        { key: '/reporte-semanal',       label: 'Reporte semanal',  icon: <BarChartOutlined />,    roles: ['GERENTE'],              modulo: 'reporte-semanal' },
        { key: '/rrss',                  label: 'RRSS · Marketing', icon: <FundOutlined />,        roles: ['GERENTE','JEFE_VENTAS'], modulo: 'rrss' },
        { key: '/marcela',               label: 'Marcela · Bot de voz', icon: <PhoneOutlined />,   roles: ['GERENTE','JEFE_VENTAS'], modulo: 'marcela' },
        { key: '/automatizaciones',      label: 'Automatizaciones', icon: <ThunderboltOutlined />, roles: ['GERENTE','JEFE_VENTAS'], modulo: 'automatizaciones' },
        { key: '/configuracion/api-keys',label: 'API Keys',         icon: <ApiOutlined />,         roles: ['GERENTE'],              modulo: 'api-keys' },
      ]
    },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff' }}>
      {/* Logo */}
      <div style={{ padding: '16px 18px', borderBottom: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{
          width: 30, height: 30, borderRadius: 7,
          background: 'linear-gradient(135deg, #1d4ed8, #3b82f6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 12, color: '#fff', fontWeight: 800,
          fontFamily: "'Plus Jakarta Sans', sans-serif", flexShrink: 0,
        }}>BP</div>
        <div>
          <div style={{ fontFamily: "'Plus Jakarta Sans', sans-serif", fontSize: 13, fontWeight: 700, color: '#0f172a', letterSpacing: '-0.3px' }}>BodeParking</div>
          <div style={{ fontSize: 9, color: '#94a3b8' }}>CRM Inmobiliario</div>
        </div>
      </div>

      {/* UF pill */}
      <div style={{ margin: '8px 12px' }}>
        <UFDisplay />
      </div>

      {/* Nav */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 8px' }}>
        {NAV_SECTIONS.map(section => {
          const modulosActivos = usuario?.modulosVisibles || []
          const visibles = section.items.filter(item => {
            if (modulosActivos.length > 0) return item.modulo === null || modulosActivos.includes(item.modulo)
            return !item.roles || item.roles.includes(usuario?.rol)
          })
          if (!visibles.length) return null
          return (
            <div key={section.label}>
              <div style={{ fontSize: 9, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '1.2px', padding: '8px 8px 3px' }}>
                {section.label}
              </div>
              {visibles.map(item => {
                const isActive = selectedKey === item.key
                return (
                  <div
                    key={item.key}
                    className="nav-item"
                    onClick={() => onNavigate(item.key)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 8,
                      padding: '7px 9px', borderRadius: 7, cursor: 'pointer',
                      fontSize: 12, fontWeight: isActive ? 600 : 500,
                      color: isActive ? '#1d4ed8' : '#475569',
                      background: isActive ? '#eff6ff' : 'transparent',
                      marginBottom: 1, transition: 'all 0.15s',
                    }}
                    onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = '#f8fafc' }}
                    onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = 'transparent' }}
                  >
                    <span style={{ fontSize: 13, color: isActive ? '#1d4ed8' : '#94a3b8', width: 16, textAlign: 'center', flexShrink: 0 }}>
                      {item.icon}
                    </span>
                    <span style={{ flex: 1 }}>{item.label}</span>
                    {item.badge > 0 && (
                      <span style={{ background: '#ef4444', color: '#fff', fontSize: 8, fontWeight: 700, padding: '1px 5px', borderRadius: 99 }}>
                        {item.badge}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>

      {isMobile && <BotonInstalar />}

      {/* Usuario */}
      <div style={{ padding: '10px 12px', borderTop: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{
          width: 28, height: 28, borderRadius: '50%',
          background: 'linear-gradient(135deg, #1d4ed8, #60a5fa)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 10, fontWeight: 700, color: '#fff', flexShrink: 0,
        }}>
          {usuario?.nombre?.[0]}{usuario?.apellido?.[0]}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {usuario?.nombre} {usuario?.apellido}
          </div>
          <div style={{ fontSize: 9, color: '#94a3b8' }}>{usuario?.rol?.replace(/_/g, ' ')}</div>
        </div>
        <Button
          type="text"
          size="small"
          icon={<SettingOutlined />}
          onClick={() => navigate('/perfil')}
          title="Mi perfil / Configurar correo"
          style={{ color: '#cbd5e1', padding: '0 4px', minWidth: 0 }}
        />
        <Button
          type="text"
          size="small"
          icon={<LogoutOutlined />}
          onClick={handleLogout}
          style={{ color: '#cbd5e1', padding: '0 4px', minWidth: 0 }}
        />
      </div>
    </div>
  )
}

// "Instalar app" en el menú del celular: Android con el aviso del navegador,
// iPhone (y Android si el navegador no avisa) con los pasos a mano
function BotonInstalar() {
  const { puedeInstalar, instalar, instalada, ios } = useInstalarApp()
  const [ayuda, setAyuda] = useState(false)
  if (instalada) return null
  return (
    <div style={{ padding: '8px 12px 0' }}>
      <Button block icon={<DownloadOutlined />} className="btn-movil" onClick={() => (puedeInstalar ? instalar() : setAyuda(true))}>
        Instalar app en el teléfono
      </Button>
      <Modal open={ayuda} onCancel={() => setAyuda(false)} footer={null} title="Instalar BodeParking CRM" centered>
        {ios ? (
          <ol style={{ paddingLeft: 20, fontSize: 15, lineHeight: 1.7 }}>
            <li>Abre el CRM en <b>Safari</b>.</li>
            <li>Toca el botón <b>Compartir</b> (cuadrado con flecha hacia arriba).</li>
            <li>Elige <b>Agregar a inicio</b> y toca <b>Agregar</b>.</li>
          </ol>
        ) : (
          <ol style={{ paddingLeft: 20, fontSize: 15, lineHeight: 1.7 }}>
            <li>Abre el CRM en <b>Chrome</b>.</li>
            <li>Toca el menú <b>⋮</b> arriba a la derecha.</li>
            <li>Elige <b>Instalar app</b> o <b>Agregar a pantalla principal</b>.</li>
          </ol>
        )}
        <div style={{ fontSize: 13, color: '#64748b' }}>Queda un ícono "BP" en tu pantalla que abre el CRM como app, sin la barra del navegador.</div>
      </Modal>
    </div>
  )
}

// Entra al modo reunión: la vista limpia para mostrarle el catálogo al cliente.
// Si se está viendo un lead, arrastra ese cliente a la reunión.
function BotonModoReunion() {
  const navigate = useNavigate()
  const location = useLocation()
  const { usuario } = useAuth()
  const isMobile = useIsMobile()

  if (!['GERENTE', 'JEFE_VENTAS', 'VENDEDOR', 'BROKER_EXTERNO'].includes(usuario?.rol)) return null

  const enLead = location.pathname.match(/^\/leads\/(\d+)/)

  return (
    <Button
      icon={<PresentationIcon />}
      title="Modo reunión"
      onClick={() => navigate(enLead ? `/reunion/${enLead[1]}` : '/reunion')}
      style={{
        borderRadius: 999, borderColor: '#0091C3', color: '#0091C3',
        fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6,
      }}
    >
      {!isMobile && <span className="texto-modo-reunion">Modo reunión</span>}
    </Button>
  )
}

const PresentationIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 3h20M4 3v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V3M9 21l3-4 3 4" />
  </svg>
)

export default function Layout() {
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [nuevoLead, setNuevoLead] = useState(false)
  const isMobile = useIsMobile()

  const selectedKey = '/' + location.pathname.split('/')[1]
  // Pantallas "de detalle" en el celular: flecha atrás arriba y sin pestañas abajo
  // (la ficha del lead tiene su propia barra de acciones)
  const esDetalle = /^\/(leads|ventas)\/\d+|^\/cotizaciones\//.test(location.pathname)
  const conTabs = isMobile && !esDetalle
  const volver = () => (window.history.length > 1 ? navigate(-1) : navigate('/hoy'))

  const handleNavigate = (key) => {
    navigate(key)
    setMobileOpen(false)
  }

  return (
    <AntLayout style={{ minHeight: '100vh' }}>
      {/* Desktop sidebar */}
      {!isMobile && (
        <Sider
          width={220}
          style={{ background: '#fff', boxShadow: '2px 0 12px rgba(0,0,0,0.04)' }}
          trigger={null}
        >
          <SidebarContent selectedKey={selectedKey} onNavigate={handleNavigate} />
        </Sider>
      )}

      {/* Mobile drawer */}
      {isMobile && (
        <Drawer
          placement="left"
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          size={264}
          styles={{ body: { padding: 0 }, header: { display: 'none' } }}
        >
          <SidebarContent selectedKey={selectedKey} onNavigate={handleNavigate} />
        </Drawer>
      )}

      <AntLayout style={{ minWidth: 0 }}>
        {/* Header */}
        <Header style={{
          background: '#fff',
          padding: isMobile ? '0 8px' : '0 20px',
          display: 'flex',
          alignItems: 'center',
          gap: isMobile ? 4 : 10,
          borderBottom: '1px solid #e2e8f0',
          height: 52,
          lineHeight: '52px',
          position: 'sticky',
          top: 0,
          zIndex: 100,
        }}>
          {isMobile && (esDetalle ? (
            <Button
              type="text"
              icon={<ArrowLeftOutlined style={{ fontSize: 18 }} />}
              onClick={volver}
              aria-label="Volver"
              style={{ width: 44, height: 44, flexShrink: 0 }}
            />
          ) : (
            <div
              onClick={() => navigate('/hoy')}
              role="link"
              aria-label="Ir a Hoy"
              style={{
                width: 32, height: 32, borderRadius: 8, margin: '0 6px 0 4px', flexShrink: 0, cursor: 'pointer',
                background: 'linear-gradient(135deg, #1d4ed8, #3b82f6)', color: '#fff', fontSize: 12, fontWeight: 800,
                display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1,
                fontFamily: "'Plus Jakarta Sans', sans-serif",
              }}
            >BP</div>
          ))}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: 'center', padding: isMobile ? 0 : '0 16px' }}>
            <BuscadorUniversal />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 2 : 6, flexShrink: 0 }}>
            <BotonModoReunion />
            {!isMobile && <CalendarioWidget />}
            <NotificacionesBadge />
          </div>
        </Header>

        {/* Content */}
        <Content
          className={conTabs ? 'con-tabs-movil' : undefined}
          style={{ padding: isMobile ? '12px' : '24px', background: '#f0f4f8', minHeight: 'calc(100vh - 52px)', minWidth: 0 }}
        >
          <Outlet />
        </Content>
        <AsistenteChat />
        {conTabs && <TabsMovil onNuevo={() => setNuevoLead(true)} onMas={() => setMobileOpen(true)} />}
        {isMobile && <ModalNuevoLead open={nuevoLead} onClose={() => setNuevoLead(false)} />}
      </AntLayout>
    </AntLayout>
  )
}
