import { useNavigate, useLocation } from 'react-router-dom'
import { HomeOutlined, TeamOutlined, CalendarOutlined, AppstoreOutlined, PlusOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import api from '../../services/api'
import { useAuth } from '../../context/AuthContext'

// Barra de pestañas fija abajo (celular), como en las apps de Pipedrive o HubSpot:
// Hoy · Leads · [+] · Visitas · Más. El "+" crea un lead; "Más" abre el menú completo.
export default function TabsMovil({ onNuevo, onMas }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { usuario } = useAuth()
  const modulos = usuario?.modulosVisibles || []
  const puede = (m) => !modulos.length || modulos.includes(m)

  // Mismo dato (y misma caché) que la pantalla Hoy: el globo muestra lo pendiente
  const { data } = useQuery({
    queryKey: ['mi-dia'],
    queryFn: () => api.get('/actividades/mi-dia').then(r => r.data),
    refetchInterval: 120000,
    staleTime: 60000,
  })
  const pendientesHoy = data
    ? data.reunionesHoy.filter(v => !v.resultado).length + data.calientes.length + data.tareas.filter(t => new Date(t.fecha) < new Date()).length
    : 0

  const tabs = [
    { key: '/hoy', label: 'Hoy', icon: <HomeOutlined />, badge: pendientesHoy },
    puede('leads') && { key: '/leads', label: 'Leads', icon: <TeamOutlined /> },
    puede('leads') && { key: 'nuevo' },
    puede('visitas') && { key: '/visitas', label: 'Visitas', icon: <CalendarOutlined /> },
    { key: 'mas', label: 'Más', icon: <AppstoreOutlined /> },
  ].filter(Boolean)

  const raiz = '/' + pathname.split('/')[1]
  const esTab = tabs.some(t => t.key === raiz)

  return (
    <nav className="tabs-movil" aria-label="Navegación principal">
      {tabs.map(t => {
        if (t.key === 'nuevo') {
          return (
            <button key="nuevo" type="button" className="tab-movil" onClick={onNuevo} aria-label="Nuevo lead">
              <span className="tab-movil-mas"><PlusOutlined /></span>
            </button>
          )
        }
        const activa = t.key === 'mas' ? !esTab : raiz === t.key
        return (
          <button
            key={t.key}
            type="button"
            className={`tab-movil ${activa ? 'activa' : ''}`}
            aria-current={activa ? 'page' : undefined}
            onClick={() => (t.key === 'mas' ? onMas() : navigate(t.key))}
          >
            {t.icon}
            <span>{t.label}</span>
            {t.badge > 0 && <span className="tab-movil-badge">{t.badge > 99 ? '99+' : t.badge}</span>}
          </button>
        )
      })}
    </nav>
  )
}
