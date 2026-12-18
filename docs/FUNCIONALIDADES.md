# BodeParking CRM — Mapa completo de funcionalidades

> **AGENTE**: Leer este archivo SIEMPRE antes de implementar algo nuevo o modificar código existente.
> Si la funcionalidad que se pide ya existe (total o parcialmente), avisar y proponer modificar lo existente en vez de crear algo nuevo.
> Actualizar este archivo cada vez que se implemente algo nuevo.

---

## Stack

- **Backend**: Node.js + Express + Prisma + PostgreSQL (Railway)
- **Frontend**: React + Vite + Ant Design
- **Auth**: JWT (middleware en `backend/src/middleware/auth.js`)
- **PDF**: @react-pdf/renderer
- **Email**: Resend API (`backend/src/lib/mailer.js`)
- **Archivos**: multer (`backend/src/lib/upload.js`)

---

## Roles del sistema

| Rol | Acceso |
|-----|--------|
| GERENTE | Todo sin restricciones |
| JEFE_VENTAS | Todo excepto CRUD de usuarios |
| VENDEDOR | Solo sus leads asignados, sus comisiones, cotizaciones propias |
| BROKER_EXTERNO | Solo leads donde es broker |
| ABOGADO | Solo procesos legales y ventas en etapa legal |

---

## Módulos y funcionalidades

### AUTH — `/api/auth`
- Archivos: `routes/auth.js`, `controllers/authController.js`
- `POST /login` — login con JWT
- `GET /me` — usuario autenticado
- `PUT /cambiar-password` — cambiar contraseña

### USUARIOS — `/api/usuarios`
- Archivos: `routes/usuarios.js`, `controllers/usuariosController.js`
- `GET /` — listar (GERENTE, JEFE_VENTAS)
- `GET /:id` — detalle
- `POST /` — crear (GERENTE)
- `PUT /:id` — editar (GERENTE)
- `DELETE /:id` — desactivar/soft-delete (GERENTE)
- Campos clave: telefono, rol, comisionPorcentaje, comisionFijo, modulosVisibles, campanasFiltro, edificiosFiltro, leadsIndividualesFiltro
- Frontend: `pages/equipo/Equipo.jsx`

### CONTACTOS — `/api/contactos`
- Archivos: `routes/contactos.js`, `controllers/contactosController.js`
- `GET /` — buscar por nombre, email, teléfono, RUT, empresa
- `GET /:id` — detalle con leads y compras
- `POST /` — crear contacto
- `PUT /:id` — editar contacto (incluye campos extendidos)
- Campos extendidos (agregados abr 2026): fechaNacimiento, ciudadNacimiento, estadoCivil, profesion, nacionalidad, regimenMatrimonial, direccionParticular
- **Anti-duplicados (jul 2026)**: `POST /` rechaza con 409 si ya existe un contacto con el mismo email o teléfono (devuelve `contactoExistente`); Comuro reutiliza el contacto existente aunque su lead esté PERDIDO. Fusión histórica: `scripts/fusionar-contactos-duplicados.js` (dry-run por defecto, `--ejecutar` respalda en ~/backups/bodeparking/)
- **No tiene página dedicada** — se edita desde LeadDetalle

### EDIFICIOS — `/api/edificios`
- Archivos: `routes/edificios.js`, `controllers/edificiosController.js`
- Campos: nombre, dirección, región, comuna, inmobiliaria, contactoInmobiliaria, descripción, `fechaEscritura` (fecha de compra/escritura del proyecto), activo
- `GET /` — listar todos
- `GET /:id` — detalle
- `POST /` — crear (GERENTE, JEFE_VENTAS)
- `PUT /:id` — editar (GERENTE, JEFE_VENTAS)
- Galería del edificio: relación `fotos` → `FotoEdificio` (ver **FOTOS DEL CATÁLOGO**)
- Frontend: `pages/inventario/Inventario.jsx`

### UNIDADES — `/api/unidades`
- Archivos: `routes/unidades.js`, `controllers/unidadesController.js`
- `GET /` — listar con filtros (tipo, estado, edificio)
- `GET /:id` — detalle
- `POST /` — crear (GERENTE, JEFE_VENTAS)
- `PUT /:id` — editar (GERENTE, JEFE_VENTAS)
- `POST /:id/archivos` — subir archivo (`tipo`: "foto" | "plano")
- `DELETE /:id/archivos/:archivoId` — eliminar archivo
- `Archivo` tiene `urlMiniatura`, `orden` y `esPortada` (ver **FOTOS DEL CATÁLOGO**)
- Tipos: BODEGA, ESTACIONAMIENTO
- Estados: DISPONIBLE, RESERVADO, VENDIDO, ARRENDADO
- Campos: precioUF, precioVentaUF, precioMinimoUF, precioCostoUF, m2, piso, techado, acceso
- Frontend: `pages/inventario/Inventario.jsx`
- **Precio catálogo vs precio venta** (jul 2026): `precioUF` = precio de catálogo; `precioVentaUF` = precio pactado en la venta (con descuento), **congelado** al convertir la cotización (prorrateo del `precioFinalUF` proporcional al lista de cada unidad). Son independientes.
  - El catálogo (`precioUF`) se **bloquea** cuando la unidad está RESERVADO/VENDIDO (backend rechaza el cambio; input deshabilitado en el modal). Los descuentos van a la venta, nunca bajando el catálogo.
  - Al **anular** una venta las unidades vuelven a DISPONIBLE con `precioVentaUF = null`.
  - `GET /unidades` devuelve `precioVentaUF` (el congelado; para disponibles cae al catálogo). Oculto a roles fuera de GERENTE/JEFE_VENTAS.
  - Resuelve el descuadre cabecera↔suma-unidades (antes el precio de venta se calculaba al vuelo y se editaba el catálogo para descontar). Datos históricos migrados 2026-07-27.

### LEADS — `/api/leads`
- Archivos: `routes/leads.js`, `controllers/leadsController.js`
- `GET /` — listar con filtros (etapa, vendedor, edificio, origen, búsqueda, fechas, `sinAsignar=true`). Orden: actualizadoEn DESC
- `GET /kanban` — vista Kanban por etapa. Cada lead trae `emailsNoLeidos` (correos RECIBIDOS sin leer) y **los leads con correo sin leer van primero en su columna** (sep 2026); el orden se aplica antes del corte a 100 por columna, así que nunca quedan escondidos en la cola. Dentro de cada grupo se mantiene el orden por actividad más reciente. En la tarjeta se ven con borde y fondo naranja + tag "N sin leer"
- `GET /kanban/por-vendedor` — Kanban agrupado por vendedor
- `GET /campanas` — campañas disponibles
- `POST /fusionar-duplicados` — fusionar leads duplicados
- `POST /asignar-masivo` — asignar vendedor masivamente
- `GET /:id` — detalle completo
- `POST /` — crear lead
- `PUT /:id` — editar lead
- `PUT /:id/etapa` — cambiar etapa (con motivo si es PERDIDO; acepta `motivo` libre opcional que se agrega a la nota del historial)
- `POST /cambiar-etapa-masivo` — mover varios leads a una etapa en bloque (`{ leadIds, etapa, motivo, motivoPerdidaCat?, motivoPerdidaNota? }`). `motivo` es **obligatorio** y queda en la nota "Etapa cambiada: A → B. Motivo: …" de cada lead. Respeta `filtroAcceso` (un vendedor solo mueve sus leads; los demás se devuelven como `omitidos`); los que ya estaban en la etapa se cuentan en `sinCambio`. Comparte la lógica con el individual vía `aplicarCambioEtapa()` (nov 2026)
- `DELETE /:id` — eliminar (solo GERENTE)
- Etapas: NUEVO, REACTIVADO, NO_CONTESTA, NO_GUSTO_IA, CONTACTO_INICIAL, RECONTACTO_2, RECONTACTO_3, RECONTACTO_4, COTIZACION_ENVIADA, VISITA_AGENDADA, VISITA_REALIZADA, SEGUIMIENTO_POST_VISITA, NEGOCIACION, RESERVA, PROMESA, ESCRITURA, ENTREGA, POSTVENTA, PERDIDO
- (nov 2026) `SEGUIMIENTO` se reemplazó por **Contacto inicial → Recontacto 2 → 3 → 4**. El valor `SEGUIMIENTO` sigue en el enum de Postgres solo por compatibilidad (quitar un valor de enum exige recrear el tipo); ningún lead lo usa y no aparece en la UI. Migración `20261127120000_etapas_recontacto` (agrega valores) + `20261127120100_seguimiento_a_contacto_inicial` (mueve `etapa` y `etapaAntesDePerdido`).
- **Campañas (jul 2026)**: `lead.campana` (texto legacy) ahora se vincula automáticamente al catálogo `campanas` vía `lead.campanaId` (`lib/campanas.js: vincularCampana`, usado en leads/public/comuro). `Campana.esWebinar` define si las ventas comisionan como webinar — el motor de comisiones usa el flag del catálogo (fallback: el texto contiene "webinar"). Backfill: `scripts/backfill-campanas.js`
- Orígenes: INSTAGRAM, GOOGLE, REFERIDO, BROKER, VISITA_DIRECTA, WEB, META, ORIGEN, OTRO
- Acceso filtrado por rol: VENDEDOR/BROKER solo ven sus leads asignados o en sus filtros
- **Auto-asignación a JEFE_VENTAS** cuando ingresan por API sin vendedor asignado
- Frontend: `pages/leads/Leads.jsx`, `pages/leads/LeadDetalle.jsx`
- LeadDetalle muestra Select editable de vendedor para GERENTE/JEFE_VENTAS (usa `PUT /:id`)

### LEADS (API Comuro) — `POST /api/leads/upsert`
- Archivo: `routes/comuro.js`
- Auth: API Key
- Upsert de lead desde Comuro (chatbot externo)
- Deduplicación: por comuroUuid → teléfono+nombre → email → external_id
- Usa `lib/deduplication.js` (mismoNombre con Levenshtein)
- Usa `lib/notifications.js` (notificarLead)

### VISITAS — anidado en `/api/leads/:leadId/visitas`
- Archivos: `controllers/visitasController.js` (rutas en `leads.js`)
- `GET /` — listar visitas del lead
- `POST /` — agendar visita (cambia etapa a VISITA_AGENDADA). Campos: fechaHora, tipo, notas, edificioId, vendedorId, **enlace** (link Meet/Zoom)
- `PATCH /:id` — editar datos visita
- `PUT /:id` — marcar resultado. Pasa a VISITA_REALIZADA **solo si ASISTIO** y sin retroceder un lead más avanzado (17-dic-2026; antes también con NO_ASISTIO)
- `DELETE /:id` — eliminar visita
- También: `GET /api/visitas` — calendario global (página Visitas)
- Frontend: `pages/visitas/Visitas.jsx` (lista + calendario con actividades)

### ACTIVIDADES — anidado en `/api/leads/:leadId/actividades`
- Modelo `Actividad` (tabla `actividades`) — **separado de las Notas** (jun 2026)
- Archivo: `controllers/actividadesController.js` (rutas en `leads.js`)
- Tipos (`TipoActividad`): `REUNION_COMERCIAL`, `LLAMADA`, `WHATSAPP`, `EMAIL`, `OTRO`
- `GET /` — listar actividades del lead · `POST /` — crear (acepta `resultado`) · `PATCH /:id` — editar · `DELETE /:id` — eliminar
- **Acciones rápidas** (LeadDetalle, header): botón **WhatsApp** (abre wa.me + registra actividad WHATSAPP con hora) y botón **Llamar** (popover: ¿contestó? sí/no + qué dijo → registra LLAMADA con `resultado` CONTESTO/NO_CONTESTO). El resultado se muestra como tag en el timeline. Además, la lista de Leads (columna **Última actividad**) muestra la última actividad del lead: ícono por tipo, tag Contestó/No contestó y el texto de "qué dijo" truncado con tooltip (`GET /leads` incluye `actividades` con `take: 1`).
- Campo `fecha`: opcional, por defecto = now. **Las actividades aparecen en el calendario** de Visitas (pasadas y futuras según el mes visible)
- También: `GET /api/actividades` — listado global / calendario (filtros desde/hasta/usuarioId; GERENTE/JEFE_VENTAS ven todo)
- Las crean también: visitas (REUNION_COMERCIAL), Comuro (REUNION_COMERCIAL), email enviado/recibido (EMAIL)
- Fuente de actividad para: alerta `LEAD_SIN_ACTIVIDAD` (`lib/reportes.js`), reportes diario/semanal e IA
- **Pendientes del equipo** (dic 2026): `GET /api/actividades/pendientes` (`listarPendientes`) — actividades **agendadas** (fecha > creadoEn + 5 min) con responsable y `resultado` null, de −30 a +30 días, con `atrasada`. Gerencia/JV ven todas (filtro `usuarioId`), vendedor solo las suyas. Pestaña **Pendientes** (por defecto) en `pages/visitas/Visitas.jsx`: filtro responsable, Todas / Atrasadas / Hoy, botón **Hecha** = `PATCH /leads/:leadId/actividades/:id { resultado: 'HECHO' }`. Incluye las tareas que deja Marcela (IA)
- **Mi día** (dic 2026): `GET /api/actividades/mi-dia` → `datosMiDia` de `lib/asistente.js`; alimenta la pantalla Hoy del celular (ver "Vista celular")
- **NO confundir con Recordatorios** — las actividades son la fuente de verdad

### NOTAS — anidado en `/api/leads/:leadId/interacciones`
- Modelo `Interaccion` (tabla `interacciones`) — quedó **solo para comentarios** (tipo `NOTA`)
- Archivo: `controllers/interaccionesController.js`
- `GET /` — listar notas del lead · `POST /` — crear nota (fuerza tipo `NOTA`)
- También: `GET /api/interacciones` — listado global de notas (GERENTE, JEFE_VENTAS)
- Las notas **no** aparecen en el calendario
- Logs de sistema que quedan como NOTA: cambios de etapa, reingresos/altas vía API, automatizaciones, `PAGÓ reserva Webinar` (lo usan los reportes), resúmenes `📋`
- **Nota rápida inline** en LeadDetalle: cuadro dentro del cuadro "Notas", sin modal. Crea NOTA con descripción + contexto de edificio/unidades (opcionales). Cmd+Enter para guardar rápido.
- **@menciones**: escribir `@` etiqueta a un usuario (notificación `MENCION_NOTA` + email). Opciones desde `GET /usuarios/mencionables`.
- **Reacciones (emoji)**: `POST /api/interacciones/:id/reacciones` `{ emoji }` — toggle (agrega/quita). Modelo `ReaccionNota` (tabla `reacciones_nota`), único por (nota, usuario, emoji). Notifica al autor de la nota (`REACCION_NOTA`, solo in-app). UI: chips agrupados por emoji con tooltip de quién reaccionó + paleta `😊 +`.
- **Respuestas (comentarios anidados)**: `POST /api/interacciones/:id/respuestas` `{ descripcion, mencionados }` · `DELETE /api/interacciones/respuestas/:respuestaId` (autor o gerencia). Modelo `RespuestaNota` (tabla `respuestas_nota`), soporta @menciones. Notifica al autor de la nota (`RESPUESTA_NOTA` + email) y a mencionados. UI: hilo indentado bajo la nota con botón "Responder".
- Reacciones y respuestas vienen incluidas en el detalle del lead (`GET /api/leads/:id`).
- En LeadDetalle, tab "Actividades": cuadro **💬 Notas** (comentarios) separado del cuadro **📋 Actividades** (timeline con fecha).

### RECORDATORIOS — `/api/leads/:id/recordatorios` y `/api/recordatorios`
- Archivos: `routes/recordatorios.js`, `routes/recordatorios-completar.js`, `controllers/recordatoriosController.js`
- `GET /api/leads/:id/recordatorios` — listar recordatorios de lead
- `POST /api/leads/:id/recordatorios` — crear recordatorio
- `PATCH /api/recordatorios/:id/completar` — marcar como completado
- **Cron job** cada 15 min: genera notificaciones cuando fechaHora <= now
- **Frontend eliminado** — se unificó con el sistema de Actividades (abr 2026)
- Nota: El modelo sigue en BD pero la UI fue removida de LeadDetalle

### VENTAS — `/api/ventas`
- Archivos: `routes/ventas.js`, `controllers/ventasController.js`
- `GET /` — listar (GERENTE, JEFE_VENTAS, ABOGADO)
- `GET /:id` — detalle con legal, plan de pago, unidades, comisiones
- `PUT /:id/estado` — cambiar estado (GERENTE, JEFE_VENTAS)
- `PUT /:id/formas-pago` — reemplaza el set completo de formas de pago (GERENTE, JEFE_VENTAS y el vendedor/broker de la venta)
- `PUT /:id` — editar precios (solo GERENTE, bloqueado si ENTREGADO)
- Estados: RESERVA, PROMESA, ESCRITURA, ENTREGADO, ANULADO
- Campos precio: precioListaUF, descuentoPacksUF, descuentoAprobadoUF, precioFinalUF
- `conPromesa: Boolean` — se fija al crear venta desde cotización (afecta split de comisiones)
- **Forma de pago** (`venta_formas_pago`, ago 2026): TRANSFERENCIA, VALE_VISTA, TARJETA y CUOTAS, **combinables** (ej: pie por transferencia + saldo en cuotas). Cada forma se pacta **en UF o en pesos** (`moneda`, sep 2026): en pesos el monto real es `montoCLP` y su equivalente `montoUF` se congela con la UF del día (`valorUF`), que es el que cuadra contra el total. La suma no puede pasar el `precioFinalUF` (sí puede faltar: se asigna de a poco y la UI muestra cuánto falta). **Sin ninguna forma registrada la venta es AL CONTADO** — no hay fila que lo represente. La cantidad de cuotas sale del beneficio "cuotas sin interés" de la venta y solo se guarda en la forma cuando se pacta otra. Se define al convertir la cotización (modal "Convertir a venta") y se edita después en VentaDetalle (card "Forma de pago"), con un selector UF/$ por forma que además muestra el valor de cada cuota; el listado de ventas la muestra en una columna. Lógica pura en `lib/formasPago.js` (con tests). **Backfill histórico** (`scripts/backfill-formas-pago.js`, corrido el 31-ago-2026): las 37 ventas activas se completaron infiriendo la forma desde lo que ya había — CUOTAS si tenían beneficio de "cuotas sin interés" o 2+ cuotas tipo CUOTA en el plan; TRANSFERENCIA/VALE_VISTA/TARJETA según el método de las cuotas pagadas; sin evidencia queda al contado. **Los montos del backfill quedaron en null a propósito** (no existe el dato histórico), y la vista oculta el cuadre cuando ninguna forma tiene monto. El script es idempotente (solo toca ventas sin formas) y de paso completó `meses` en las promos/beneficios de cuotas que solo lo tenían en el nombre
- Al llegar a ESCRITURA: notificación COMISION_ESCRITURA a GERENTE+JV si hay comisiones pendientes
- Relaciones: Contacto (comprador), Usuario (vendedor/broker/gerente), Unidad[] (many-to-many)
- Frontend: `pages/ventas/Ventas.jsx`, `pages/ventas/VentaDetalle.jsx`

### LEGAL — `/api/legal`
- Archivos: `routes/legal.js`, `controllers/legalController.js`
- `GET /:ventaId` — proceso legal de una venta
- `PUT /:ventaId` — actualizar estado legal
- `POST /:ventaId/documentos` — subir documento
- Pasos con promesa (8): CONFECCION_PROMESA → FIRMA_CLIENTE_PROMESA → FIRMA_INMOBILIARIA_PROMESA → CONFECCION_ESCRITURA → FIRMA_CLIENTE_ESCRITURA → FIRMA_INMOBILIARIA_ESCRITURA → INSCRIPCION_CBR → ENTREGADO
- Pasos sin promesa (5): CONFECCION_ESCRITURA → FIRMA_CLIENTE_ESCRITURA → FIRMA_INMOBILIARIA_ESCRITURA → INSCRIPCION_CBR → ENTREGADO
- Al crear venta con promesa → estadoActual = CONFECCION_PROMESA; sin promesa → CONFECCION_ESCRITURA
- Auto-sincronización paso legal → estado de venta: la CONFECCIÓN **no** cambia el estado (la venta sigue en RESERVA/PROMESA); la promesa/escritura existe recién con la FIRMA_CLIENTE. Mapeo: FIRMA_CLIENTE_PROMESA y FIRMA_INMOBILIARIA_PROMESA → PROMESA; FIRMA_CLIENTE_ESCRITURA, FIRMA_INMOBILIARIA_ESCRITURA e INSCRIPCION_CBR → ESCRITURA; ENTREGADO → ENTREGADO
- Al pasar a PROMESA/ESCRITURA/ENTREGADO por firma, se setea automáticamente `venta.fechaPromesa`/`venta.fechaEscritura`/`venta.fechaEntrega` (si estaban vacías) — esa fecha define el mes de devengo de comisiones. Lo mismo aplica al cambiar el estado a mano en la venta sin pasar fecha
- **Historial legal** (`historial_legal`): cada cambio de paso queda registrado automáticamente con fecha y usuario que lo movió (también el paso inicial al convertir cotización). Se muestra en el timeline de VentaDetalle ("✓ fecha · usuario") y viene incluido en `GET /legal/:ventaId` y `GET /ventas/:id`
- **Chequeo de consistencia** (frontend, `Legal.jsx`): la página Legal muestra una alerta con las ventas donde el estado no calza con el paso legal (ej: venta en ESCRITURA con escritura recién en confección), con link a cada venta
- ProcesoLegal tiene 8 campos de fecha límite por paso (incluyendo fechaLimiteConfeccionPromesa y fechaLimiteFirmaInmobEscritura)
- Acceso: GERENTE, JEFE_VENTAS, ABOGADO
- Frontend: `pages/ventas/Legal.jsx`

### LEGAL — Integración externa (bot de emails) — `/api/legal` (API Key)
- Archivos: `routes/legalIntegracion.js`, `controllers/legalController.js` (montado ANTES del router JWT en `index.js`)
- Un proceso EXTERNO lee correos de notaría/inmobiliaria/CBR y envía resúmenes; el CRM solo recibe y guarda
- `GET /ventas-activas` — lista ventas en RESERVA/PROMESA/ESCRITURA (ventaId, comprador, unidades, estado legal, último resumen) para que el bot mapee cada correo a su venta. Auth: API Key de **lectura** (rechaza `soloEscritura`)
- `POST /resumenes` — recibe `[{ ventaId, resumen, semaforo?, proximaAccion?, fuente? }]` (o `{ resumenes: [...] }`). Crea una fila por resumen. Auth: API Key (acepta `soloEscritura`). Responde `{ recibidos, creados, noEncontrados, errores }`
- Modelo `ResumenLegal` (`resumenes_legales`): historial completo, una fila por resumen recibido (relación a Venta, `onDelete: Cascade`). `semaforo` enum `SemaforoLegal` = AL_DIA | ATENCION | ATRASADO
- El último resumen por venta se obtiene con `orderBy creadoEn desc take 1` (viene en `GET /ventas-activas`)
- **Frontend**: el resumen se muestra en 2 lugares (componente compartido `components/ResumenLegal.jsx`, semáforo en `components/ui.jsx:SEMAFORO_LEGAL`): (1) página **Legal** — columna "Situación (IA)" con badge de semáforo + resumen (tooltip) y el detalle en la fila expandida; (2) **VentaDetalle** — bloque "Resumen de la situación (IA)" dentro de la card Proceso Legal, con último resumen + historial colapsable. Los datos llegan en `GET /ventas` (último, `resumenesLegales take 1`) y `GET /ventas/:id` (historial completo)

### VENTAS — Integración externa (bot formas de pago) — `/api/integracion/ventas` (API Key)
- Archivos: `routes/ventasIntegracion.js`, `controllers/ventasIntegracionController.js`
- Un proceso EXTERNO (skill `formas-pago-crm`) lee los correos de pago y completa la forma de pago de las ventas; el CRM solo recibe y guarda
- `GET /formas-pago` — todas las ventas no anuladas con ventaId, comprador, unidades, precioFinalUF y sus `formasPago` actuales (el bot se enfoca en las vacías). Auth: API Key de **lectura** (rechaza `soloEscritura`)
- `POST /formas-pago` — recibe `{ items: [{ ventaId, formasPago: [...], sobrescribir? }] }` (o array directo). Reemplaza el set completo de formas de la venta con la misma validación que el endpoint JWT (`normalizarFormasPago`, UF vigente para montos en pesos). **Por defecto no toca una venta que ya tiene forma de pago** — hay que mandar `sobrescribir: true` explícito. Responde `{ guardadas, omitidas, errores }`. Auth: API Key (acepta `soloEscritura`), pasa por `logIntegracion`

### PAGOS — `/api/pagos`
- Archivos: `routes/pagos.js`, `controllers/pagosController.js`
- `POST /plan` — crear plan de pago
- `GET /plan/:ventaId` — obtener plan
- `PUT /cuotas/:id/pagar` — registrar pago de cuota (con comprobante)
- `POST /arriendos/:arriendoId/pagar` — pagar cuota de arriendo
- `GET /atrasados` — cuotas atrasadas
- Tipos de cuota: RESERVA, PIE, CUOTA, ESCRITURA
- Estados: PENDIENTE, PAGADO, ATRASADO, CONDONADO
- Acceso: GERENTE, JEFE_VENTAS
- Frontend: `pages/pagos/Pagos.jsx`

### COMISIONES — `/api/comisiones`
- Archivos: `routes/comisiones.js`, `controllers/comisionesController.js`
- `GET /` — listar (propias si VENDEDOR, todas si GERENTE/JV)
- `GET /resumen` — KPIs de comisiones (GERENTE, JEFE_VENTAS); devuelve `{totalPendienteUF, totalPagadoUF, porUsuario[]}`
- `GET /mensual?mes=YYYY-MM&usuarioId=` — tramos devengados del mes + resumen por usuario (vendedor ve solo lo suyo; usuarioId filtra para gerencia)
- `GET /export?mes=YYYY-MM&usuarioId=` — Excel .xlsx del mes (GERENTE, JEFE_VENTAS; hoja Resumen por usuario con fila TOTAL + hoja Detalle; librería `xlsx`)
- `POST /` — crear (solo GERENTE)
- `PUT /:id` — editar (solo GERENTE)
- `DELETE /:id` — eliminar (solo GERENTE)
- `PUT /:id/primera` — marcar primera cuota pagada (GERENTE, JEFE_VENTAS)
- `PUT /:id/segunda` — marcar segunda cuota pagada (GERENTE, JEFE_VENTAS)
- Cálculo automático al convertir cotización en venta vía **reglas de comisión** (`lib/comisiones.js` → `aplicarReglasComision`)
- Modelo: montoPrimera (promesa) + montoSegunda (escritura); si conPromesa=false → montoPrimera=0, montoSegunda=total
- `Comision.ventaId` es opcional: una comisión puede ser de venta O de arriendo (`arriendoId`)
- **Comisión de arriendo**: al crear/editar un arriendo con `vendedorId` + `montoMensualUF`, se genera automáticamente una comisión "Arriendo 1er mes" = canon del primer mes (tramo único, devengado en el mes de `fechaInicio`); ver `arrendosController`
- Devengo: tramo promesa se devenga en el mes de `venta.fechaPromesa`; tramo escritura en el mes de `venta.fechaEscritura` (fallback `creadoEn` si la venta ya está en ese estado sin fecha); tramo ARRIENDO en el mes de `arriendo.fechaInicio`
- Script `scripts/regenerar-comisiones-ventas.js <ids>` — borra y regenera comisiones de ventas según reglas vigentes (aborta si hay tramos PAGADOS)
- Frontend: `pages/comisiones/Comisiones.jsx` (vista mensual con export + tabla completa + reglas + plantillas)

### REGLAS DE COMISIÓN — `/api/reglas-comision`
- Archivos: `routes/reglasComision.js`, `controllers/reglasComisionController.js`, motor en `lib/comisiones.js`
- `GET /` — listar (GERENTE, JEFE_VENTAS); `POST /`, `PUT /:id`, `DELETE /:id` — solo GERENTE
- Modelo `ReglaComision`: nombre, usuarioId? XOR rol?, ambito (VENDE | VENTAS_DE_OTROS | TODAS), origen (CUALQUIERA | SOLO_WEBINAR | NO_WEBINAR), porcentaje, pctPromesa+pctEscritura (suman 100), activa
- Motor (`aplicarReglasComision`, se ejecuta al convertir cotización en venta):
  - Venta "webinar" = `lead.campana` contiene "webinar" (case-insensitive)
  - Ámbito VENDE: se aplica UNA regla al vendedor — regla por usuario > regla por rol; origen específico > CUALQUIERA
  - Ámbito VENTAS_DE_OTROS: aplica a todos los usuarios del rol/usuario cuando NO son el vendedor (ej: jefe de ventas 1%)
  - Ámbito TODAS: se suma siempre que el origen calce (ej: ChileParadise 4% en ventas webinar)
  - Broker asignado a la venta: comportamiento histórico (su `comisionPorcentaje` personal, split 50/50)
- Reglas vigentes (seed `scripts/seed-reglas-comision.js`): Vendedor 4% (100% promesa) · Christian Godoy 8% no-webinar / 4% webinar (100% promesa) · JV vende 4% (100% promesa) · JV 1% ventas del equipo (50/50) · ChileParadise (usuario 18, agencia webinar sin acceso) 4% ventas webinar (50/50)
- Frontend: sección "Reglas de comisión automáticas" en `pages/comisiones/Comisiones.jsx` (ver GERENTE/JV, editar solo GERENTE)

### PLANTILLAS DE COMISIÓN — `/api/plantillas-comision`
- Archivos: `routes/plantillasComision.js`, `controllers/plantillasComisionController.js`
- `GET /` — listar (GERENTE, JEFE_VENTAS)
- `POST /` — crear (solo GERENTE)
- `PUT /:id` — actualizar (solo GERENTE)
- `DELETE /:id` — eliminar (solo GERENTE)
- Campos: nombre, concepto, porcentaje?, montoFijo?, pctPromesa (%), pctEscritura (%), activa
- pctPromesa + pctEscritura debe sumar 100
- Uso: en VentaDetalle > Agregar comisión → selector de plantilla auto-rellena campos y calcula split según conPromesa
- Frontend: sección "Plantillas de comisión" en `pages/comisiones/Comisiones.jsx` (solo GERENTE)

### PROMOCIONES — `/api/promociones` ⭐ MODELO UNIFICADO (descuentos + packs + beneficios)
- Archivos: `routes/promociones.js`, `controllers/promocionesController.js`
- Unifica packs, beneficios y descuentos por unidad en un solo modelo `Promocion`. Reemplaza el uso de `/api/packs` y `/api/beneficios` (que siguen existiendo solo por compatibilidad con cotizaciones antiguas).
- `GET /` — listar (acepta `?activa=true`, `?campanaId=X`)
- `GET /:id` — obtener
- `POST /` — crear (GERENTE, JEFE_VENTAS)
- `PUT /:id` — editar
- `DELETE /:id` — desactivar
- `POST /:id/unidades` / `DELETE /:id/unidades/:unidadId` — asociar/quitar unidades a la promo
- **Categoría** (discriminador): `DESCUENTO` (afecta precio) | `BENEFICIO` (no afecta precio, es regalo, mantiene seguimiento post-venta)
- **Tipos**: `DESCUENTO_UF`, `DESCUENTO_PORCENTAJE`, `PAQUETE`, `BENEFICIO`, `ARRIENDO_ASEGURADO`, `GASTOS_NOTARIALES`, `CUOTAS_SIN_INTERES`, `OTRO`
- **DESCUENTO_UF con unidades asociadas = descuento POR UNIDAD** → se snapshotea en `CotizacionItem.descuentoUF` → habilita el **precio tachado por unidad** en la cotización (precio webinar). Sin unidades = descuento fijo por volumen (si items ≥ `minUnidades`).
- Campos: nombre, descripcion, categoria, tipo, valorUF, valorPorcentaje, minUnidades, meses, montoMensualUF, detalle, fechaInicio, fechaFin, activa, campanaId (nullable), unidades[]
- Alias para el frontend: `mesesArriendo` y `cuotasSinInteres` = `meses`
- Se aplican en cotizaciones: `CotizacionPromocion` (con `descuentoAplicadoUF` recalculado)
- Frontend: `pages/promociones/Promociones.jsx`

### CAMPAÑAS DE PROMOCIÓN — `/api/campanas` ⭐
- Archivos: `routes/campanas.js`, `controllers/campanasController.js`
- Agrupan promociones (ej: "Webinar Junio 2026"). `campanaId` es **opcional** en una promo: un beneficio permanente o de otra ocasión tiene `campanaId=null` y su vigencia vive en la propia `Promocion`.
- CRUD con `autorizar('GERENTE','JEFE_VENTAS')` para escrituras.
- Seeds de webinar: `backend/scripts/seed-webinar-ago2026.js` (el vigente: sube el precio de lista al **ancla** del excel comercial, crea los descuentos por tier con `precioObjetivoPesos`, reactiva el Pack 2+ y baja las promos del webinar anterior) · `backend/scripts/seedWebinar.js` (junio 2026, histórico). Migración packs/beneficios→promoción: `backend/scripts/migrarPromociones.js`.
- **Mecánica del precio webinar**: el precio de lista de la unidad se sube al ancla (el precio tachado) y la promo lleva el precio final al objetivo en $. Como el descuento se calcula con la UF vigente al cotizar (`precioObjetivoPesos / UF`), el precio final en pesos cae exacto aunque la UF cambie.

### PACKS — `/api/packs` (LEGACY, solo compat)
- Archivos: `routes/packs.js`, `controllers/packsController.js`. Migrados a `Promocion`. Crear nuevos vía `/api/promociones`.
- Tipos: COMBO_ESPECIFICO (unidades específicas), POR_CANTIDAD (por número de unidades)
- Se aplican en cotizaciones antiguas: `CotizacionPack`

### BENEFICIOS — `/api/beneficios` (LEGACY, solo compat)
- Archivos: `routes/beneficios.js`, `controllers/beneficiosController.js`. Migrados a `Promocion`. Crear nuevos vía `/api/promociones`.
- Tipos: ARRIENDO_ASEGURADO, GASTOS_NOTARIALES, CUOTAS_SIN_INTERES, OTRO
- Se aplican en cotizaciones antiguas: `CotizacionBeneficio`

### ARRIENDOS — `/api/arriendos`
- Archivos: `routes/arriendos.js`, `controllers/arrendosController.js`
- `GET /` — listar arriendos
- `GET /:id` — detalle
- `POST /` — crear arriendo
- `PUT /:id` — editar
- Estados: ACTIVO, TERMINADO
- Campo `vendedorId` (opcional): quien cerró el arriendo — al guardar con vendedor + canon se crea la comisión "Arriendo 1er mes" (100% del canon, si no existe ya para ese arriendo)
- Frontend: `pages/arriendos/Arriendos.jsx`

### LLAVES — `/api/llaves`
- Archivos: `routes/llaves.js`, `controllers/llavesController.js`
- `GET /` — listar llaves
- `GET /vencidas` — llaves prestadas sin devolver
- `POST /` — registrar llave
- `POST /:id/prestar` — prestar llave
- `PUT /:id/devolver` — devolver llave
- `GET /:id/historial` — historial de movimientos
- Estados: EN_OFICINA, PRESTADA, PERDIDA
- Frontend: `pages/llaves/Llaves.jsx`

### POSTVENTA — `/api/postventa`
- Archivos: `routes/postventa.js`, `controllers/postventaController.js`
- `GET /` — listar casos
- `POST /` — crear caso
- `PUT /:id` — actualizar
- Tipos: RECLAMO, CONSULTA, TRAMITE, GARANTIA
- Estados: ABIERTO, EN_PROCESO, CERRADO
- **Sin página frontend dedicada** actualmente

### UF — `/api/uf`
- Archivos: `routes/uf.js`, `controllers/ufController.js`
- `GET /` — UF del día
- `GET /:fecha` — UF de fecha específica
- **Cron job** diario 9:00 AM — actualiza desde mindicador.cl
- Componente: `components/UFDisplay.jsx`

### ALERTAS/NOTIFICACIONES — `/api/alertas`
- Archivos: `routes/alertas.js`, `controllers/alertasController.js`
- `GET /` — notificaciones del usuario. GERENTE acepta `?vendedorId=X` para ver de otro usuario (sin vendedorId = todas).
- `PUT /:id/leer` — marcar leída
- `PUT /leer-todas` — marcar todas leídas. GERENTE acepta `?vendedorId=X`.
- `GET /config`, `PUT /config/:tipo` — config de alertas (GERENTE)
- `GET /preferencias`, `PUT /preferencias` — preferencias del usuario
- `GET /leads-sin-atencion` — leads en CONTACTO_INICIAL/RECONTACTO_2-4/COTIZACION_ENVIADA/NO_CONTESTA/SEGUIMIENTO_POST_VISITA con >2 días sin interacción. Acepta `?vendedorId=X&dias=N`.
- Tipos de alerta: LLAVE_NO_DEVUELTA, CUOTA_VENCIDA, LEAD_SIN_ACTIVIDAD, LEAD_ESTANCADO, FECHA_LEGAL_PROXIMA, ARRIENDO_POR_VENCER, DESCUENTO_PENDIENTE, LEAD_ETAPA_CAMBIO, LEAD_NUEVO, RECORDATORIO_LEAD, COMISION_ESCRITURA, EMAIL_RECIBIDO, ACTIVIDAD_EN_LEAD, VISITA_PROXIMA, DESCUENTO_RESUELTO
- Notificaciones en tiempo real: EMAIL_RECIBIDO (webhook inbound email), ACTIVIDAD_EN_LEAD (crear interacción por otro usuario), DESCUENTO_RESUELTO (aprobar/rechazar solicitud)
- VISITA_PROXIMA: cron cada 15 min, ventana 23h–25h antes de la visita, anti-duplicado por 2h
- `GET /api/email/sin-responder` — EmailConversacion RECIBIDO + leido=false por vendedor. GERENTE acepta `?vendedorId=X`.
- Componentes: `components/NotificacionesBadge.jsx` (badge header), `pages/notificaciones/Notificaciones.jsx` (página /notificaciones con 4 tabs)

### DASHBOARD — `/api/dashboard`
- Archivos: `routes/dashboard.js`, `controllers/dashboardController.js`
- `GET /` — todos los KPIs del período
- KPIs: leads ingresados, ventas, unidades vendidas (con comparación período anterior)
- Embudo (9 pasos, sep 2026): Leads recibidos → Contactados → **Seguimiento** → **Cotización** → **Interesados** → Visitas → Reservas → Promesas → Escrituras. Cada paso cuenta los leads del período que **alcanzaron al menos** ese hito (etapa actual igual o posterior). Como `PERDIDO` borra el rastro del avance, los pasos intermedios suman además la evidencia dura —cotización creada, visita registrada, venta no anulada— para no perder al lead que avanzó y después se cayó. Constantes `DESDE_SEGUIMIENTO` / `DESDE_COTIZACION` / `DESDE_INTERESADO` en `dashboardController.js`
- Gráficos: ingresos por semana, ventas por mes, leads por campaña, inventario por edificio
- Datos: visitas del período, visitas próximas, cuotas pendientes, proceso legal activo
- Tabla "Ventas del período" (sep 2026): cliente, vendedor, unidades, proyecto, valor UF/CLP, costo UF, **margen UF** (precio − costo, con el % sobre el precio), múltiplo, estado y fecha de reserva. Costo, margen y múltiplo son sensibles: solo GERENTE/JEFE_VENTAS (el backend además no manda `precioCostoUF` al resto). Se sacaron las columnas Broker y Reserva pagada
- Frontend: `pages/dashboard/Dashboard.jsx`
- **Clientes favoritos** (nov 2026): cada usuario marca leads con estrella (`components/BotonFavorito.jsx`, en la tabla de Leads y en la ficha) y los ve en el bloque "Mis clientes favoritos" del dashboard, que no depende del período. Modelo `LeadFavorito` (`leads_favoritos`, único por usuario+lead). Endpoints `GET /api/leads/favoritos`, `PUT` y `DELETE /api/leads/:id/favorito` (`controllers/favoritosController.js`, respetan `filtroAcceso`). El GERENTE ve además "Favoritos del equipo", agrupados por persona (`GET /api/leads/favoritos/equipo`, solo GERENTE)

### REPORTES — `/api/reportes`
- Archivos: `routes/reportes.js`, `controllers/reportesController.js`
- `GET /leads` — reporte de leads
- `GET /ventas` — reporte de ventas
- `GET /inventario` — reporte de inventario
- `GET /pagos-atrasados` — cuotas atrasadas
- `GET /comisiones` — reporte de comisiones
- Acceso: GERENTE, JEFE_VENTAS
- Frontend: `pages/reportes/Reportes.jsx`, `pages/reportes/ReportesPDF.jsx`

### COTIZACIONES — `/api/cotizaciones`
- Archivos: `routes/cotizaciones.js`, `controllers/cotizacionesController.js`
- `GET /unidades-disponibles` — unidades disponibles para cotizar (con m2, precioUF, packs/beneficios/promos vigentes, **fotos de la unidad y del edificio**). Oculta `precioMinimoUF`/`precioCostoUF`/`precioVentaUF` fuera de GERENTE/JEFE_VENTAS. Lo usan el `CotizacionEditor` y el **modo reunión** — no crear otro endpoint de catálogo
- `GET /` — listar cotizaciones (propias si VENDEDOR)
- `GET /:id` — detalle completo
- `POST /` — crear cotización
- `PUT /:id` — editar
- `PUT /:id/estado` — cambiar estado (BORRADOR, ENVIADA, ACEPTADA, RECHAZADA)
- `DELETE /:id` — eliminar
- `POST /:id/convertir` — **convertir a venta** (crea Venta + PlanPago + Comisiones + `VentaPromocion` para seguimiento post-venta de beneficios)
- `POST /:id/promociones` / `DELETE /:id/promociones/:promocionId` — agregar/quitar promociones (modelo unificado) ⭐
- `POST /:id/packs` / `DELETE /:id/packs/:packId` — agregar/quitar packs (legacy)
- `POST /:id/beneficios` / `DELETE /:id/beneficios/:beneficioId` — agregar/quitar beneficios (legacy)
- Al cambiar items o promociones se llama `recalcularPromociones(cotizacionId)`: recalcula `CotizacionPromocion.descuentoAplicadoUF` y el snapshot por ítem `CotizacionItem.descuentoUF` (precio tachado).
- Totales calculados: precioListaUF − (Σ item.descuentoUF) − descuentoPromosUF − descuentoPacksUF − descuentoAprobadoUF = precioFinalUF
- ⚠️ **Sumar montos siempre con `num()` de `lib/precios.js`**: Prisma entrega los campos `@db.Decimal` como objetos, y `0 + Decimal` los concatena como texto. El middleware `decimalSerializer` solo convierte al serializar la respuesta, así que toda aritmética previa en el backend debe coercionar. Bug corregido en ago-2026 (los totales de cotizaciones de 2+ unidades salían absurdos); cubierto por tests en `tests/precios.test.js`.
- **Cotización vendedora**: el PDF (`CotizacionPDF.jsx`) muestra el precio lista **tachado** por unidad cuando hay descuento por-unidad, con el precio webinar destacado en verde. Las promos de volumen y beneficios se listan aparte.
- PDF incluye: m2 de bodegas, teléfono y email del ejecutivo de ventas
- Frontend: `pages/cotizaciones/CotizacionEditor.jsx`, `pages/cotizaciones/CotizacionPDF.jsx`

### DESCUENTOS — `/api/descuentos`
- Archivos: `routes/descuentos.js`, `controllers/descuentosController.js`
- `GET /` — listar solicitudes
- `GET /cotizacion/:id` — solicitudes de una cotización
- `POST /` — crear solicitud
- `PUT /:id/revisar` — aprobar/rechazar
- `PUT /cotizacion/:id/directo` — descuento directo
- Estados: PENDIENTE, APROBADA, RECHAZADA
- **Tipos de solicitud** (`SolicitudDescuento.tipo`): `UF`, `PESOS`, `PORCENTAJE` (monto de descuento) y `TOTAL_UF`, `TOTAL_PESOS` (precio final deseado). El vendedor elige modo (descuento o total) y moneda (UF o pesos) en el formulario.
- Conversión centralizada en `calcularDescuentoUF(tipo, valor, cotizacion)`: pesos se convierten con la **UF vigente al momento de aprobar** (tabla `uf_diaria`); los tipos TOTAL_* se comparan contra el **total actual** de la cotización (base − packs − promos − descuentos previos) y se rechazan si el precio pedido no es menor.
- `SolicitudDescuento.descuentoAplicadoUF`: monto en UF efectivamente aplicado al aprobar (auditoría — el valor pedido en pesos/% queda separado del resultado en UF). Se valida al crear (rechazo temprano de solicitudes imposibles) y se recalcula al aprobar.
- Frontend: `pages/descuentos/Descuentos.jsx` (revisión gerente: total actual, equivalencias en pesos con `useUF`, nota "estimado con UF de hoy" para pesos) y `PanelDescuento` en `pages/cotizaciones/CotizacionEditor.jsx` (radio modo/moneda, preview del total con descuento, `fmtSolicitudDescuento`)

### API PÚBLICA — `/api/public`
- Archivo: `routes/public.js`
- Auth: API Key (header `X-Api-Key` o `Authorization`). **La key por query param `?api_key=` se eliminó (2026-08-10)**: quedaba en texto plano en `logs_integraciones.endpoint` y en logs de proxy. `middleware/logIntegraciones.js: redactarUrl` además enmascara cualquier secreto que llegue en la query.
- **Rate limit** (`middleware/rateLimit.js`, en memoria — el backend es un solo proceso): 60 req/min por key en escritura (`/leads`, `/webhooks/webinar`), 120 en lectura (`/disponibilidad`). Excedido → `429` con `reintentar_en_segundos`. Identifica por API Key, o por IP si la key es inválida.
- `POST /leads` — crear lead desde sistema externo (formato nombre+apellido, legacy/Comuro)
  - **Conector Meta de la agencia (nov 2026):** se limpia el prefijo `p:` del teléfono (`lib/rrss.js: limpiarPrefijoConector`) y se extrae `Meta ID: l:<id>` de las notas a `Lead.metaLeadId` (en creación y en reingreso si no lo tenía). Antes el teléfono quedaba guardado como `p:+569…` (456 contactos entre sep y nov 2026).
  - Si el contacto ya tiene lead y estaba frío (PERDIDO/NO_CONTESTA), reingreso lo pasa a etapa `REACTIVADO` (magenta en Kanban). La notificación de reactivación/reingreso va **solo al vendedor asignado** (`soloAVendedor` — gerencia pidió no recibirla, 2026-07-10); la señal para el resto es la etapa en el Kanban.
- **Reingreso: fechas y campaña** (2026-08-25)
  - El reingreso **no crea un lead nuevo**: `creadoEn` mantiene la fecha de la primera vez y solo cambia `actualizadoEn`. Efecto que confunde: en la lista (ordenada por `actualizadoEn`) el lead salta arriba como reciente, pero los filtros por fecha van contra `creadoEn` y lo dejan fuera del rango nuevo. Ambos son correctos; juntos parecen un bug
  - **La campaña pasa a ser la última que lo trajo** (`lib/campanas.js: campanaTrasReingreso`, con tests). Antes solo se escribía si el lead no tenía ninguna, así que quien entró por el webinar de junio y se reinscribió en agosto seguía contando como lead de junio: no salía en el informe de la campaña nueva y su venta **no comisionaba como venta de webinar** (el motor mira `Campana.esWebinar`). El cambio queda escrito en el timeline (`Campaña: Webinar Junio 2026 → Webinar Agosto 2026`), así que el origen no se pierde
  - Aplica a `POST /leads` y al webhook del webinar. **Comuro queda fuera a propósito**: ahí la campaña es parte de la identidad del lead (`comuroController` busca el lead por `contactoId` + `campana`, o sea un lead por proyecto)
- `POST /webhooks/webinar` — **Webhook único del lanzamiento (tipo Calendly)** ⭐ enruta por `estado`
  - Payload: `nombre` (completo, req), `correo`/`email`, `telefono`, `estado` (`formulario-rellenado` | `agenda` | `cancela`), `inicio`/`fechaHora` o `fecha` "DD/MM/YYYY" + `hora` "HH:MM" (solo agenda), opcionales `vendedorId`, `campana`, `notas`, `tipo`
  - `estado: formulario-rellenado` → un lead **nuevo normal** (etapa NUEVO, campaña "Webinar"), notifica LEAD_NUEVO. Dedup. Si el lead existente estaba frío (PERDIDO/NO_CONTESTA) pasa a **`REACTIVADO`** con aviso `soloAVendedor` (misma regla que `POST /leads`); además mergea `campana`/`notas` nuevas del reingreso
  - `estado: agenda` → busca/crea el lead + **agenda la reunión como `Visita`** (aparece destacada en el calendario y en la lista de Visitas), etapa `VISITA_AGENDADA`, deja una NOTA en el timeline y notifica (`ACTIVIDAD_EN_LEAD`)
  - `estado: cancela` → **borra la Visita** (con `inicio` cancela esa; sin él, las futuras sin resultado), NOTA en el timeline, notifica, y la etapa vuelve a `CONTACTO_INICIAL` solo si estaba en `VISITA_AGENDADA`. Antes caía en la rama "formulario" y la cita quedaba viva en el calendario disparando el recordatorio de 24h
  - Acepta `enlace` (o `meetUrl`/`link`) → link del Meet/Zoom, se guarda en `Visita.enlace`
  - Hora: se interpreta **siempre como hora de Chile** (ignora Z/offset del ISO)
  - Usa el **modelo Visita** (no interacción REUNION) para que se vea/comporte como las visitas; el recordatorio 24h lo da el cron de visitas existente
  - Idempotente: no duplica la Visita si llega el mismo lead + fecha/hora. **Reagendamiento**: si llega otra fecha y ya había cita futura pendiente (`tipo reunion_comercial`, `resultado: null`), se **mueve** esa visita en vez de crear una segunda
  - **La etapa no retrocede** (`lib/webinar.js: etapaTrasAgendar`): un lead en NEGOCIACION/RESERVA/PROMESA/ESCRITURA… que agenda otra reunión mantiene su etapa. PERDIDO sí se mueve a VISITA_AGENDADA (agendar = revivió)
  - `vendedorId` inexistente → `400` (antes reventaba con error de FK → 500)
  - La entrada de timeline es NOTA (sin fecha futura) para no duplicar el evento en el calendario
  - Si no llega fecha/hora: deja el lead en VISITA_AGENDADA y notifica para coordinar
  - Vendedor fallback: Felix (ID 8) si el lead no tiene asignado
  - Doc para el proveedor: `docs/API_WEBHOOKS_LANZAMIENTO.html` · Test e2e: `backend/scripts/testWebhookWebinar.js` (22 checks) · Unitarios: `backend/tests/webinar.test.js`
  - ⚠️ **`Visita.tipo` es un enum de Prisma**: los valores válidos son `presencial | virtual | reunion_comercial`. El `@map("Reunión comercial")` es el valor en la BD, **no** el que acepta el cliente — mandarlo tiraba `PrismaClientValidationError` → 500 en toda agenda (bug 2026-08-10, ninguna agenda del webinar llegó a registrarse). Usar `lib/webinar.js: tipoVisita()`
- **Agente de voz Lucía (ElevenLabs ElevenAgents) — nov 2026** (`controllers/vozController.js`, funciones puras en `lib/voz.js`, tests `tests/voz.test.js`)
  - `POST /voz/inicio` — *conversation initiation webhook* de ElevenLabs (`caller_id`, `called_number`). Busca el contacto por teléfono (últimos 9 dígitos; saliente = `called_number`, entrante = `caller_id`) y devuelve `dynamic_variables`: `primer_mensaje` (saludo con el primer nombre), `nombre_cliente`, `cliente_conocido`, `interes_previo`. **Solo la key llamada `ElevenLabs Lucía`** (`config.VOZ_API_KEY_NOMBRE`) puede usarla (`soloKeyVoz`): es un lookup teléfono→nombre y otra key de lectura podría enumerar la base. Si falla, responde saludo genérico (si el webhook falla la llamada no parte)
  - `POST /voz/post-llamada` — *post-call webhook*. Sin API Key: firma HMAC `ElevenLabs-Signature: t=…,v0=hex` con `ELEVENLABS_WEBHOOK_SECRET` (mismo esquema que `constructEvent` del SDK). `post_call_transcription` → `Actividad` **LLAMADA** en el lead (resumen + datos recolectados + duración, `resultado` CONTESTO/NO_CONTESTO, sin usuario; desde 1-dic-2026 además `categoria` (interesado | reunion_agendada | rellamar | no_interesado | no_contactar | numero_equivocado | sin_respuesta) y `categoriaFuente` (reglas | ia | respaldo) en columnas propias de `actividades`, aditivo a la línea "Categoría: …" del texto; `respaldo` = Groq falló y se asumió interesado, por eso CAPI no lo cuenta. Backfill de las llamadas viejas: `scripts/marcela-backfill-categoria.js` (solo lectura; `--ejecutar` escribe `categoriaFuente='texto'`, requiere OK de Juan)) y aviso `soloAVendedor`; `call_initiation_failure` → LLAMADA NO_CONTESTO (ocupado/no contestó). Número desconocido que contesta → crea contacto + lead NUEVO (campaña `Llamada IA Marcela`; el agente se presenta como `VOZ_NOMBRE_AGENTE` (default Marcela)). Idempotente por `conversation_id` (marca `[ElevenLabs <id>]` en la descripción)
  - `POST /voz/agendar` — la herramienta `agendar_reunion` del agente. Delega en `webhookWebinar` (`estado=agenda`), pero **identifica al cliente por el teléfono de la llamada** y manda nombre/correo tal como están en el CRM. Bug 30-nov-2026: el agente mandaba el nombre como lo entendió ("Juan Valdez" vs "Juan") y la dedup del webinar (teléfono + nombre parecido) creaba contacto y lead duplicados. Solo la key del agente (`soloKeyVoz`)
  - **Reglas de agenda** (`lib/agendaReuniones.js`, tests en `agendaReuniones.test.js`, 7-dic-2026): `/voz/agendar` rechaza con `ok:false` + `alternativas` (próximos días libres) si la hora cae en **feriado** (lista fija 2026–2027 de api.boostr.cl; otros años se consultan a la API y se cachean), sábado/domingo, fuera de L-V 10:00–18:00 (hora de inicio), con **menos de 2 h de anticipación**, o si **choca con otra reunión** del vendedor del lead (o Felix): cada reunión bloquea 1 hora, se permiten varias por día (cambio del 9-dic; antes era 1 por día). Las visitas del mismo lead no cuentan porque se reagenda. Antes se juntaban 4–6 reuniones a la misma hora
  - `POST /voz/horarios` — herramienta `consultar_horarios` de Marcela: devuelve los próximos 5 días agendables con sus horas libres en punto (`dias:[{fecha, dia, horas:['10:00',…]}]`), aplicando las mismas reglas. Body: `telefono`, `telefono_entrante`. Solo key del agente
  - `POST /voz/rellamada` — herramienta `agendar_llamada_de_vuelta` ("llámame el jueves en la tarde"): crea una **Actividad LLAMADA futura** (aparece en el calendario) del vendedor asignado, o de Felix (`VENDEDOR_FALLBACK_ID`) si el lead no tiene — **sin asignar el lead** — y le manda notificación. Body: `telefono`, `inicio` "AAAA-MM-DDTHH:MM" hora Chile, `notas`. Idempotente por lead+fecha
  - `POST /voz/enviar-info` (18-dic-2026) — herramienta `enviar_informacion` ("mándamelo por correo / WhatsApp"). Body: `telefono`, `telefono_entrante`, `canal` (`correo`|`whatsapp`), `correo` (el que dictó el cliente; se guarda en el contacto si no tenía), `interes`. Contenido (`lib/infoCliente.js`, tests `infoCliente.test.js`): proyectos con stock según interés, rango de m² y precio en pesos/UF desde `calcularDisponibilidad` (misma función de `GET /disponibilidad`), reunión futura si la hay; **nunca arriendo ni rentabilidad**. Correo vía Resend desde el `smtpEmail` del vendedor (o Felix) con Reply-To `lead-<id>@INBOUND_DOMAIN` (la respuesta cae en el CRM) + `EmailConversacion` + Actividad EMAIL. WhatsApp: plantilla `WHATSAPP_PLANTILLA_INFO` ({{1}} nombre, {{2}} resumen en una línea) por ElevenLabs outbound; sin la variable responde `ok:false` y Marcela ofrece el correo. Marca `[Marcela-info-<canal>]`, no repite el canal en 10 min. Solo key del agente
  - `/voz/inicio` también devuelve `nombre_completo` (para que el agente no vuelva a preguntarlo)
  - La key del agente se configura con `VOZ_API_KEY_NOMBRE` (en prod: `Evenlabs`). Si el nombre no calza, `/voz/inicio` responde 403 y **la llamada no parte** (ElevenLabs exige `primer_mensaje`)
  - Los rangos de precio salen de `GET /disponibilidad` — no se duplicaron
- **Llamada automática de Marcela a leads nuevos** (`lib/autollamada.js`, job `jobs/autollamadas.js` cada 10 min, tests `tests/autollamada.test.js`) — dic 2026
  - Al crear un lead NUEVO por `POST /leads` (formulario web, conector Meta) se dispara la llamada saliente por ElevenLabs al instante (`autollamarEnSegundoPlano`, no bloquea la respuesta). **Webinar y Comuro no se llaman** (no están cableados)
  - Solo en horario de Chile: L-V 9-20, sáb 10-14 (`HORARIO`). Fuera de horario, el job los llama al abrir la ventana (leads NUEVO de los últimos 3 días, máx 3 por vuelta, 1 min entre llamadas)
  - Solo celulares chilenos y nombres reales (`esTelefonoChileno`/`esNombreBasura` de `lib/rrss.js`); solo etapa NUEVO
  - **Una sola llamada por lead**: antes de marcar deja una NOTA con `[Marcela-auto]` (candado, visible en el timeline) y luego la actualiza con el resultado del disparo. El resultado de la conversación lo registra `/voz/post-llamada`
  - Env: `VOZ_AUTOLLAMADA=on` (interruptor), `ELEVENLABS_API_KEY`, `ELEVENLABS_AGENT_ID`, `ELEVENLABS_PHONE_NUMBER_ID`, `VOZ_AUTOLLAMADA_DESDE` (ISO: no llama leads creados antes — evita llamar el backlog al activar)
- **Dashboard de Marcela** — `GET /api/voz/dashboard?desde&hasta` (JWT, GERENTE/JEFE_VENTAS; `controllers/vozDashboardController.js`) + página `/marcela` (`pages/marcela/Marcela.jsx`, módulo `marcela`, menú Admin). Todo sale del CRM: llamadas = Actividad LLAMADA con `[ElevenLabs …]` (duración parseada del texto), reuniones = NOTA "Cita … vía <VOZ_API_KEY_NOMBRE>", tiempo de respuesta = NOTA `[Marcela-auto]` − `lead.creadoEn`. KPIs: llamadas, % contacto, reuniones (% sobre contestadas), duración promedio, minutos usados, mediana de respuesta; serie diaria; tablas de reuniones y llamadas con link al lead
- **Botón "Llamar con Marcela"** (ícono robot morado en las acciones rápidas de `LeadDetalle`, junto a WhatsApp/Llamar) — **solo GERENTE** por ahora. `POST /api/voz/llamar/:leadId` (`routes/voz.js` → `lib/autollamada.js: llamarManual`): sin filtro de etapa ni horario (el front avisa si está fuera de horario), exige celular chileno, no repite si ya se llamó hace < 5 min. Deja NOTA `[Marcela-manual]` con quién la pidió; el resultado lo registra `/voz/post-llamada`
- **Categoría de cada llamada la decide el CRM** (`lib/clasificarLlamada.js`, tests `clasificarLlamada.test.js`) — no ElevenLabs. Reglas primero (falla/no habló → `sin_respuesta`; `agendar_reunion` ok → `reunion_agendada`; `agendar_llamada_de_vuelta` ok → `rellamar`); solo si hubo conversación sin señal, **Groq** (`lib/groq.js`) lee la transcripción y elige `interesado | rellamar | no_interesado | no_contactar | numero_equivocado | corto_ia | sin_respuesta` + motivo (timeout 15 s; si falla → `interesado`). Queda en la actividad ("🤖 Llamada de Marcela (IA) · 2 min 7 s · 👍 Interesado" + línea "Categoría: … — motivo"), mueve la etapa (`etapaTrasLlamada`) y el dashboard la desglosa (`porCategoria`, columna filtrable)
- ⚠️ Groq dio de baja `llama-3.3-70b-versatile` (detectado 30-nov-2026): `lib/groq.js` ahora usa `openai/gpt-oss-120b` (sobrescribible con `GROQ_MODEL`). Afectaba también los reportes IA diario/semanal
- **Reintentos (hasta 3 llamadas automáticas por entrada)** — `lib/autollamada.js: reintentarNoContesta` (lo corre el job `autollamadas`, máx 2 por vuelta). Lead en NO_CONTESTA con intentos `[Marcela-auto]` de los últimos 5 días: intento 2 ≥ 3 h después del 1º, intento 3 ≥ 20 h después del 2º, siempre en horario. Se detiene si el cliente conversó (LLAMADA CONTESTO), si un vendedor registró actividad propia o si el lead cambió de etapa. Las notas dicen "(intento N/3)". Códigos SIP del teléfono del cliente se traducen (`motivoMarcado`: 480 apagado/sin señal, 486 ocupado, 603 rechazó, 404 no existe); "⚠️" queda solo para errores reales del sistema. Si el CRM clasifica `sin_respuesta`, la actividad queda NO_CONTESTO aunque haya dicho "aló"
- **Horarios (1-dic-2026)** — `lib/autollamada.js: HORARIOS`: **directo** (llamada 1) L-V 9–20 · sáb 10–19; **recontacto** (llamadas 2 y 3) L-V 9–20 · sáb 11–15; domingo nunca. Fuera del horario directo el lead nuevo recibe el WhatsApp al instante. El botón morado avisa fuera del horario directo
- **WhatsApp de Marcela** (`lib/whatsapp.js`, tests `whatsapp.test.js`) — número de Zadarma +56 2 3385 7509 conectado a ElevenLabs (WABA 2257095658485241, phone_number_id 1442564638949026). Plantilla `primer_llamada` (Utilidad, es_CL): "Hola {{1}} 👋 Soy Marcela, asesora de BodeParking. Recibimos tu consulta…". Se envía **una vez por entrada** (marca `[Marcela-wa]`) por `POST /v1/convai/whatsapp/outbound-message` en dos momentos: lead NUEVO/REACTIVADO que entra **fuera de horario** (desde `autollamarLead`) y **tras la llamada 1 sin respuesta** (desde `/voz/post-llamada`). Solo en etapas NUEVO/REACTIVADO/NO_CONTESTA/CONTACTO_INICIAL. Las variables del agente van en la request (el webhook de inicio no corre en WhatsApp saliente; `primer_mensaje` vacío). Si responde, el chat llega como Actividad **WHATSAPP** y cancela las llamadas 2 y 3. WhatsApp entrante: `/voz/inicio` recibe `caller_id` = 569… y `called_number` = phone_number_id (se ignora; `pareceTelefono` + `VOZ_NUMEROS_PROPIOS`). Env: `VOZ_WHATSAPP=on`, `ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_PLANTILLA`, `WHATSAPP_PLANTILLA_IDIOMA`
- **Ciclo de 3 intentos en el Kanban (1-dic-2026)**: sin respuesta ya no va a NO_CONTESTA; avanza por intento → intento 1 **Contacto inicial**, intento 2 **Recontacto 2**, intento 3 sin respuesta → **PERDIDO** (motivo NO_CONTESTA, "No contestó 3 llamadas de Marcela (IA)") (`lib/voz.js: ETAPA_POR_INTENTO`, nunca retrocede). Intento = notas `[Marcela-auto]` + `[Marcela-manual]` de los últimos 5 días. Los reintentos toman leads en Contacto inicial / Recontacto 2 (y NO_CONTESTA heredados) solo si la etapa calza con el n° de intentos (si alguien movió el lead, se respeta) y si no se le mandó WhatsApp hace menos de 3 h (puede estar chateando: el chat llega al CRM 15 min después de cerrarse). No interesado / no llamar / número equivocado mueven a PERDIDO también desde Contacto inicial y Recontacto 2-3
- **Columna "No gustó IA" (`NO_GUSTO_IA`, dic-2026)**: lead que **contestó la llamada de Marcela y cortó sin hablar** (categoría `corto_ia` "🙅 Cortó a la IA", regla en `lib/clasificarLlamada.js`: llamada contestada, sin palabras del cliente, sin `voicemail_detection` y no es WhatsApp; si dijo solo "aló"/"hasta luego" lo decide Groq). Se separa de "no contesta" (no atendió, buzón de voz, falla). `etapaTrasLlamada`: desde NUEVO/REACTIVADO/NO_CONTESTA/CONTACTO_INICIAL/RECONTACTO_2-3 o PERDIDO → NO_GUSTO_IA; sale del ciclo de Marcela (no se reintenta, no se le manda WhatsApp). La actividad queda CONTESTO. **Sin notificación** (16-dic-2026, pedido de Juan: de Marcela gerencia y JV solo reciben agendamientos); se ven en la columna del Kanban. El jefe de ventas asigna desde el Kanban (selección + barra flotante) o el Centro de Asignación (filtro rápido "No gustó IA"); al asignar (`asignar-masivo` o cambio de vendedor en `PUT /leads/:id`), `lib/noGustoIA.js: tareasAlAsignar` crea al vendedor la **Actividad LLAMADA** "📞 Llamar al cliente — contestó la llamada de Marcela (IA) y cortó…" (`proximoSeguimiento`, marca `[no-gusto-ia]`, idempotente) + notificación. También aparece en el reporte del JV de leads sin asignar y cuenta como etapa fría para el webhook del webinar. Backfill: `scripts/marcela-backfill-no-gusto-ia.js [--ejecutar]`
- **Tarea de seguimiento para el vendedor** (`vozController.js: crearSeguimientoVendedor`, `lib/voz.js: necesitaSeguimiento` + `proximoSeguimiento`): si la llamada quedó en `interesado`, o en `rellamar` sin fecha agendada por la herramienta, se crea una **Actividad LLAMADA futura** "📞 Llamar al cliente — habló con Marcela (IA) y …" para el vendedor asignado o Felix (sin asignar el lead) + notificación. Fecha: en 1 h si cabe en L-V 9–19 (hora Chile); si no, el siguiente día hábil 10:00. Idempotente por conversación (`[seguimiento <conv>]`)
- **Etapa del Kanban según la llamada** (`/voz/post-llamada` → `lib/voz.js: resultadoLlamada` + `etapaTrasLlamada`, tests en `voz.test.js`). ElevenLabs clasifica `resultado_llamada` (data collection): `reunion_agendada | rellamar | interesado | no_interesado | no_contactar | sin_respuesta` (si falta: habló → interesado, no habló/falló → sin_respuesta). Solo mueve etapas tempranas (NUEVO, REACTIVADO, NO_CONTESTA): sin_respuesta → NO_CONTESTA (desde NUEVO/REACTIVADO) · interesado/rellamar → CONTACTO_INICIAL (también revive PERDIDO) · no_interesado → PERDIDO (PERDIO_INTERES) · no_contactar → PERDIDO (OTRO). Etapas avanzadas no se tocan; reunión ya la mueve `/voz/agendar`. Deja la nota estándar "Etapa cambiada: X → Y. Motivo: llamada de Marcela (IA) — …" (`perdidaAutomatica=true` en los PERDIDO)
- **Estado en vivo de la llamada manual**: `GET /api/voz/llamada/:leadId` (GERENTE) → `marcando | sonando | en_curso | procesando | terminada | fallo | ninguna` (+ `contesto`, `duracionSeg`, `resumen`). Busca en ElevenLabs las conversaciones iniciadas después de la nota `[Marcela-manual]` y matchea por `phone_call.external_number`. El botón muestra un Tag que se actualiza cada 4 s (`EstadoLlamadaMarcela` en `LeadDetalle.jsx`). `POST /voz/llamar` responde al instante: la API de ElevenLabs recién contesta cuando el cliente contesta (timeout de 90 s ya no es falla)
- ⚠️ ElevenLabs: el agente necesita la herramienta de sistema **`end_call`** (y `voicemail_detection`) — sin ella la línea queda abierta hasta `max_duration_seconds` (pasó el 30-nov: 600 s). Máximo actual: 420 s
- Autollamada también llama a los **REACTIVADOS** (lead PERDIDO/NO_CONTESTA que vuelve a dejar sus datos por `POST /leads`): una llamada por cada reactivación (no se repite si ya hay `[Marcela-auto]` después de la última nota "Lead REACTIVADO"). El job toma reactivados cuya nota de reactivación sea de los últimos 3 días
- Autollamada **excluye leads de webinar** (`campana` contiene "webinar" o `Campana.esWebinar`)
- `GET /disponibilidad` además devuelve `direccion` del edificio, `valorUF` y `precioCLP` {min,max} (UF vigente de `uf_diaria`, redondeado a $10.000) por tipo y por edificio
- Deduplicación: por email/teléfono + similitud nombre (Levenshtein ≥ 0.6). El **teléfono se compara normalizado** (solo dígitos, últimos 9) vía `regexp_replace` en Postgres: el proveedor manda el mismo número como "9 7641 7336" y "+56976417336"
- `lib/webinar.js` — funciones puras del webhook (nombre "Apellido, Nombre", teléfono, parseo de fecha independiente de la TZ del proceso, enlace, tipo de visita, enrutado por `estado`, etapas). Testeadas sin BD en `tests/webinar.test.js`
- Auto-asigna a JEFE_VENTAS si no se especifica vendedor
- Usa `lib/deduplication.js`
- Gestión de API Keys: `pages/configuracion/ApiKeys.jsx`
- **`soloEscritura`**: una key así marcada solo puede crear leads; en las rutas de **lectura** la corta `middleware/apiKey.js: bloquearSoloEscritura` → `403`. ⚠️ El middleware existía desde antes pero **no estaba cableado a ninguna ruta**, así que el flag no hacía nada y una key de solo escritura podía leer `/disponibilidad` con precios (detectado y corregido el 2026-08-24 al probar la key nueva). Toda ruta de lectura que se agregue debe llevarlo
- Doc para entregar a integradores externos: `docs/API_LEADS_AGENCIA.html` (sin credenciales; el PDF se genera con `chromium --headless --no-pdf-header-footer --print-to-pdf`)
- **Log de integraciones** (`middleware/logIntegraciones.js` → tabla `logs_integraciones`): registra cada request a `/api/leads/upsert` y `/api/public/*` con status, key usada, IP, payload y error devuelto. Va antes de `autenticarApiKey` para capturar también los 401. Diagnóstico de caídas del flujo de leads (agregado 2026-07-09 tras el corte del 7 jul).

### BÚSQUEDA UNIVERSAL — `/api/buscar`
- Archivo: `routes/buscar.js`
- `GET /?q=texto` — busca en leads, unidades, ventas, contactos simultáneamente
- Retorna hasta 5 resultados por categoría
- Componente: `components/BuscadorUniversal.jsx`

### EMAIL — `/api/email`
- Archivo: `routes/email.js`
- `POST /enviar` — enviar email (con adjuntos). Adjunta firma HTML del usuario al pie.
- `GET /verificar`, `GET /config`, `PUT /config` — configuración SMTP + plantillas por usuario
- `GET /firma`, `PUT /firma` — firma HTML personal por usuario
- Config incluye: `smtpEmail`, `plantillaEmail`, `plantillaCotizacion` (variable `{nombre}` reemplazada en frontend)
- Registra interacción automática en el lead si se pasa `leadId`
- Componente: `components/ModalEmail.jsx` (muestra preview de firma, carga plantilla del usuario)
- Configuración en `pages/perfil/MiPerfil.jsx`: email, plantillas (2 tabs), firma (editor HTML + preview)
- `POST /respuesta` — webhook de Resend (`email.received` y `email.opened`)
- **Seguridad del HTML (nov 2026)** — los correos de clientes son HTML de afuera:
  - Backend: `lib/htmlSeguro.js` (`sanitize-html`) limpia el correo entrante, la firma al guardarla y el cuerpo saliente; `escaparHtml` en los correos de notificación (`lib/notifications.js`)
  - Frontend: `utils/htmlSeguro.js` (DOMPurify) limpia **todo** HTML antes de `dangerouslySetInnerHTML` (EmailCard, preview de firma). Nunca usar `dangerouslySetInnerHTML` sin `htmlSeguro()`
  - Webhook: verifica la firma Svix con `RESEND_WEBHOOK_SECRETS` (signing secrets de los 2 webhooks, separados por coma; `lib/firmaWebhook.js`). Sin la variable acepta sin verificar y lo avisa en el log. El contenido se lee **siempre** desde la API de Resend por `email_id` (nunca del payload) y se exige que el `to` real sea el mismo `lead-{id}@`; reintentos con el mismo `messageId` se ignoran
  - Tests: `tests/seguridadHtml.test.js`

### PLANTILLAS DE EMAIL PERSONALES — `/api/plantillas-email`
- Archivos: `routes/plantillasEmail.js`, `controllers/plantillasEmailController.js`
- Modelo `PlantillaEmail` (tabla `plantillas_email`): id, usuarioId, nombre, asunto, cuerpo, orden. **Personales** — cada usuario solo ve/edita las suyas.
- `GET /` — mis plantillas · `POST /` — crear · `PUT /:id` — editar · `DELETE /:id` — eliminar · `POST /sembrar-base` — cargar 5 plantillas de ejemplo (solo si no tiene ninguna)
- Frontend: página `pages/plantillas/PlantillasEmail.jsx` (ruta `/plantillas-email`, menú General). Variable `{nombre}` = nombre del lead.
- **Compositor** (`EmailCard.jsx`): las plantillas rápidas ahora salen de las del usuario; si no tiene ninguna, usa las 5 de ejemplo hardcodeadas como fallback.

### CENTRO DE ASIGNACIÓN — `/asignacion`
- Archivo: `pages/asignacion/CentroAsignacion.jsx`
- Acceso: GERENTE y JEFE_VENTAS únicamente
- Filtros: campaña (multiselect), origen, fecha (Hoy/Ayer/Esta semana/rango), toggle "solo sin asignar"
- **Kanban: selección múltiple** (nov 2026): checkbox en cada tarjeta (no inicia drag ni abre la vista previa) y checkbox "seleccionar todos" en la cabecera de cada columna (muestra `sel/total`). Con selección activa aparece una barra flotante abajo: "N seleccionados · Mover a… · Limpiar". Arrastrar una tarjeta seleccionada mueve **toda la selección**. En ambos casos se abre `ModalMoverMasivo` (etapa destino + **motivo obligatorio**; si el destino es PERDIDO pide además la categoría) → `POST /leads/cambiar-etapa-masivo`.
- Tabla con selección múltiple (checkbox)
- Barra flotante al seleccionar: elegir vendedor → `POST /api/leads/asignar-masivo`
- Usa endpoints existentes: `GET /api/leads`, `GET /api/leads/campanas`, `GET /api/usuarios`

### Reporte semanal del gerente (`/reporte-semanal`)
- Solo GERENTE. Cubre semana anterior (lun-dom, hora Chile UTC-4).
- Cron lunes 11 UTC (7 AM Chile) genera para todos los gerentes activos.
- Tabla de actividad diaria por vendedor (lun a dom con totales).
- KPIs por vendedor: llamadas/emails/wsp/reuniones/cambios etapa/cotizaciones enviadas/perdidos/ventas/UF vendido.
- Pipeline snapshot al cierre (cuántos leads en cada etapa).
- IA genera: resumen ejecutivo, vendedor destacado, vendedor en caída, patrones, alertas (warning/info/critico), plan recomendado.
- Tabla `reportes_semanales` (unique gerenteId+fechaInicio).
- Endpoints:
  - `GET /api/reportes-semanal/mi-reporte` — más reciente
  - `GET /api/reportes-semanal` — histórico
  - `POST /api/reportes-semanal/generar` — manual

### Mi reporte IA (`/mi-reporte`)
- Reporte diario personalizado generado con Groq (Llama 3.3 70B, gratis: 14.400 req/día)
- Agrega leads parados (≥3 días) en CONTACTO_INICIAL, RECONTACTO_2-4, COTIZACION_ENVIADA, etc.
- IA genera: saludo, insights (warning/info/ok), cotizaciones urgentes con sugerencias por lead, promesas vencidas, otros seguimientos, plan recomendado del día
- Tabla `reportes_diarios` (unique vendedorId+fecha) — un reporte por vendedor por día
- Cron: 11 UTC genera para todos los vendedores activos (VENDEDOR, JEFE_VENTAS)
- Endpoints:
  - `GET /api/reportes-ia/mi-reporte` — propio (hoy o el más reciente)
  - `GET /api/reportes-ia/vendedor/:id` — específico (GERENTE/JEFE_VENTAS)
  - `POST /api/reportes-ia/generar` — manual, body `{ vendedorId? }` (GERENTE)
- Variable de entorno requerida: `GROQ_API_KEY` (en Railway)
- Vista: gerentes/jefes pueden cambiar de vendedor con selector en el header

### MODO REUNIÓN (`/reunion` y `/reunion/:leadId`) — ago 2026
- Archivo: `pages/reunion/ModoReunion.jsx`. Entradas: botón en el header (`components/Layout.jsx: BotonModoReunion`) y botón en `LeadDetalle`
- **Ruta fuera del `Layout`**: va a pantalla completa, sin menú, sin notificaciones, sin badges
- Acceso: GERENTE, JEFE_VENTAS, VENDEDOR, BROKER_EXTERNO
- Para qué: es la vista que el vendedor le muestra al cliente en la reunión. Solo catálogo disponible, fotos y precios; nada de gestión interna
- **Siempre se entra con un cliente**: `/reunion` sin lead muestra un buscador ("¿Con quién es la reunión?") y no deja pasar hasta elegirlo, porque la reunión se registra contra alguien. Desde `/leads/:id` entra directo con ese cliente
- **No tiene endpoint propio**: usa `GET /api/cotizaciones/unidades-disponibles`, que ya filtra DISPONIBLE y oculta `precioMinimoUF`/`precioCostoUF`/`precioVentaUF` a quien no es GERENTE/JEFE_VENTAS
- Flujo: filtrar (tipo/edificio) → tocar unidades → panel "Su propuesta" con total en UF y pesos (UF del día) → **Crear cotización** hace `POST /api/cotizaciones` y navega al `CotizacionEditor`
- **Portada del edificio**: al filtrar por un edificio aparece arriba, en **dos columnas** — la foto grande a la izquierda (limpia, sin texto ni degradado encima, con tira de miniaturas) y los datos a la derecha sobre blanco: comuna, dirección, cuántas quedan, rango de m² y desde cuánto (en UF y pesos). Se probó primero con la foto de fondo y el texto encima, pero tapaba justo el edificio, que es lo que el vendedor quiere mostrar
- **Ilustraciones** (`pages/reunion/ilustraciones.jsx`): isométricas, armadas por composición de cajas sobre una proyección propia (no hay dependencia de dibujo). Bodega con cajas y muebles, estacionamiento con auto, y edificio para la portada sin fotos. Se usan cuando la unidad **no tiene foto propia**: rellenar con fotos del edificio hacía que veinte bodegas distintas se vieran como la misma. Vista de apoyo para revisarlas: `/reunion-ilustraciones`
- Elegir un edificio **resetea el filtro de tipo a "Todas"**: quedarse con "Bodegas" del edificio anterior escondía los estacionamientos del nuevo (entrar a Brasil mostraba cero)
- **Beneficios** (el vendedor elige cuáles van, sin exhibirle el menú al cliente):
  - En el panel se ve **solo una línea**: "Incluye <los que van>". La lista completa está detrás de un lápiz discreto que abre un popover — tenerla desplegada le mostraba al cliente todo lo que podía pedir
  - *Beneficios que aplican*: los que la unidad trae asociados (los "Precio Webinar" de cada edificio). Vienen marcados y se pueden desmarcar
  - *Puedes agregar*: el resto del catálogo vigente (`GET /promociones`, `/packs`, `/beneficios`) — cuotas sin interés, gastos operacionales, notariales, CBR, repisas… Se muestran **solo los generales** (`_count.unidades === 0`): los que están amarrados a unidades concretas no se ofrecen para otra unidad (no tiene sentido dar el "Precio Webinar Trinitarias" a una bodega de Temuco). Los que exigen 2+ unidades (`minUnidades`) no aparecen con una sola
  - El catálogo arrastra el modelo viejo (packs/beneficios) junto al nuevo (promociones) con varios nombres repetidos: se deduplica por nombre, con preferencia por la promoción, para no mostrarle "Gastos Operacionales" dos veces al cliente
  - `POST /cotizaciones` **no aplica nada solo**, así que sin esto la cotización salía a precio de lista — 34 de 38 unidades disponibles tienen precio webinar cargado. Se agregan con `POST /cotizaciones/:id/{promociones|packs|beneficios}`, que dispara `recalcularPromociones`; el frontend **no estima** el descuento: recarga la cotización y muestra los totales reales. Verificado: Bodega 2 de 122,17 UF a 97,68 UF, y los beneficios elegidos salen en el PDF bajo "Beneficios incluidos"
- **Comparador** (`Comparador` en el mismo archivo): con 2 o más unidades elegidas aparece "Comparar las N". Muestra precio, superficie, precio por m², ubicación y beneficios lado a lado, y marca cuál gana en cada fila (menor entrada / la más grande / mejor valor). El precio por m² se omite si la unidad no tiene m² cargados (los tándem). "Elegir esta" deja esa sola en la propuesta
- Muestra precios de **lista**. Los descuentos por volumen y promociones los aplica el backend al crear la cotización (`recalcularPromociones`) — la pantalla no los estima para no prometer un número que después no cuadre
- **La cotización se ve y se manda sin salir de la reunión** (`ModalCotizacion` en el mismo archivo): al crearla se recarga completa (`GET /cotizaciones/:id`, ya con promociones aplicadas) y se muestra el PDF en pantalla con `PDFViewer`. Al lado: destinatario prellenado con el correo del contacto **y editable**, asunto y mensaje sugeridos (usa `plantillaCotizacion` del vendedor si la tiene). "Enviar por correo" adjunta el PDF (`POST /email/enviar` con `pdfBase64` + `leadId`) y marca la cotización como ENVIADA. También se puede descargar. El botón "Seguir en la reunión" cierra el modal y devuelve al catálogo — no se navega al editor
  - Si el vendedor no tiene `smtpEmail` configurado se le avisa **al abrir** el modal y el botón queda deshabilitado (antes reventaba con un 400 recién al apretar, en plena reunión). Hoy 3 de 5 vendedores no lo tienen puesto
- `cotizacionParaPDF` vive en `pages/cotizaciones/cotizacionParaPDF.js` — estaba duplicada en `CotizacionEditor` y `EmailCard`; ahora la comparten los tres
- El selector de cliente busca contra el servidor (`GET /leads?search=`, mínimo 2 letras, tope 50): hay más de 1.000 leads y cargarlos todos colgaba el modal
- Visor de fotos: galería de la unidad y, a continuación, la del edificio

### SESIONES DE REUNIÓN — `/api/reuniones` — ago 2026
- Archivos: `routes/reuniones.js`, `controllers/reunionesController.js`. Modelo **`SesionReunion`** (tabla `sesiones_reunion`)
- Deja registro de qué se le mostró al cliente en el modo reunión, qué quedó en la propuesta y si terminó en cotización
- `POST /` — abre la reunión (`{ leadId }`). Si el vendedor ya tenía una abierta con ese cliente **la retoma**: recargar la página en plena reunión no debe abrir una segunda
- `PATCH /:id` — `unidadesVistas` se **acumulan** (lo mostrado no se desmuestra), `unidadesPropuestas` se reemplaza (refleja el estado actual)
- `POST /:id/cerrar` — marca `fin` y crea una **`Actividad` REUNION_COMERCIAL** en el lead: `descripcion` con el resumen ("Reunión de 12 min · 8 unidades mostradas · 2 en la propuesta · cotización #41") y `resultado` con el detalle ("Bodega 209 (Plus) · Estac. E2-E4 (Brasil)"). Es idempotente: cerrar dos veces no duplica la actividad. Una reunión donde no se mostró nada no ensucia el historial
- `GET /?leadId=` — historial de reuniones (acotado por `filtroAcceso`)
- Se cierra sola al salir del modo reunión y al crear la cotización
- Acceso por `puedeAccederLead` (lib/acceso.js); el ABOGADO queda fuera
- `LeadDetalle` muestra el `resultado` bajo la actividad cuando el tipo es REUNION_COMERCIAL

### FOTOS DEL CATÁLOGO — ago 2026
- `Edificio.fotos` → modelo **`FotoEdificio`** (tabla `fotos_edificio`): url, urlMiniatura, nombre, categoria (fachada/acceso/interior/plano), orden
- `Archivo` (fotos de unidad) sumó `urlMiniatura`, `orden` y `esPortada`
- **Jerarquía de la foto que se muestra**: portada de la unidad → primera foto del edificio → marcador "sin foto". Cuando cae al edificio, la ficha lo dice con una etiqueta ("FOTO DEL EDIFICIO") para no hacer pasar una foto genérica por la de la unidad
- Import masivo: `scripts/importarFotos.js --origen <carpeta> [--ejecutar]`
  - Sin `--ejecutar` es **simulación**: no escribe ni archivos ni BD
  - Convierte todo a **WebP** (1600px + miniatura cuadrada de 480px) con ImageMagick. **Los HEIC de iPhone no los muestra ningún navegador**: convertir no es opcional. La conversión baja el peso ~10x (129 MB → ~15 MB)
  - Mapea `Bodegas|Estacionamiento/<Edificio>/<Bodega N>` a la unidad, y las sueltas a la galería del edificio. En Brasil el número va en el nombre del archivo (`E2-E4.jpg`, `E14.jpg` → tándem `E14-E16`)
  - Idempotente: no reimporta una foto ya cargada (compara por nombre original)
  - `--reordenar` recalcula orden y categoría sin reconvertir (⚠️ pisa las portadas fijadas a mano). `--portada "Edificio=parte-del-archivo"` fija la portada: la detección por cielo acierta con día despejado, pero con cielo nublado una fachada se parece a un pasillo iluminado (Trinitarias) y con un árbol encima queda oscura (Vicuña Mackenna). `--asignar "parte-del-archivo=numeroUnidad"` mueve una foto de la galería del edificio a una unidad, reutilizando el WebP ya convertido — para cuando recién después se sabe de qué unidad era
- ⚠️ Las fotos se guardan en `backend/uploads/catalogo/`, que en Railway es **disco efímero**: se pierden en cada deploy si no se monta un volumen

### SALA DE REUNIONES (`/sala`) — `/api/sala` — oct 2026
- Calendario de reserva de la sala de reuniones de la oficina. **Página pública sin login** (`backend/public/sala.html`, autocontenida, mobile-first): se comparte el link y listo; no usa el frontend React
- No es el "Modo Reunión" comercial (`/reunion`): esto es logística interna de la sala física
- Modelo **`ReservaSala`** (tabla `reservas_sala`): fecha/inicio/fin como strings (`YYYY-MM-DD`, `HH:MM` en pasos de 30 min) — sin líos de timezone; `fin` es exclusivo (reuniones pegadas no topan)
- Reglas en `lib/sala.js` (`validarReserva`, `seSolapan`, con tests): horario 08:00–19:00, nombre obligatorio. El servidor rechaza topones con 409 y el nombre de quien tiene la sala
- Endpoints públicos con rate limit por IP (sin API key: solo nombres y horarios, nada sensible): `GET /reservas?desde&hasta`, `POST /reservas`, `DELETE /reservas/:id` — **cualquiera puede liberar la sala** (equipo chico, confianza total)
- UI: tira de 10 días hábiles, timeline del día con bloques de 30 min, línea de "ahora" con auto-scroll, hoja inferior para reservar (nombre recordado en localStorage) y liberar; se refresca sola cada 60 s

---

### ASISTENTE IA DEL VENDEDOR — `/api/asistente` — dic 2026 (piloto Felix)
- Chat con IA dentro del CRM: botón flotante 🤖 abajo a la derecha (`components/AsistenteChat.jsx`, montado en `Layout`). Solo lo ven los usuarios de `ASISTENTE_USUARIOS` (env, default `8,7` = Felix + Juan para probar); `GET /estado` responde `{habilitado}`
- Motivo: Felix leía ~10% de las notificaciones (195 en 14 días) y de 62 leads calientes avisados solo 8 tuvieron acción. El chat le dice qué hacer y registra lo que cuenta
- `lib/asistente.js`: el LLM nunca toca la BD, pide **herramientas** y el CRM las ejecuta con los permisos del usuario (`filtroAcceso`/`puedeAccederLead`):
  - Lectura (al tiro): `mi_dia` (reuniones de hoy, reuniones pasadas sin resultado, tareas agendadas pendientes, leads calientes avisados en 7 días sin acción humana posterior), `buscar_lead`, `ver_lead` (incluye resúmenes de Marcela), `agenda`
  - Inventario (lectura): `consultar_disponibilidad` (stock por edificio/tipo, disponibles + reservadas, m2, rango UF y pesos con `ufVigente`, promociones vigentes), `buscar_unidades` (unidades concretas ordenadas por precio, filtros tipo/comuna/región/edificio/precio máx/m2 mín/estado, precio de lista y con promo vía `calcularDescuentoPromocion`), `ver_unidad`. **Nunca expone `precioCostoUF` ni `precioMinimoUF`**
  - Escritura (**solo con botón Confirmar**): `registrar_llamada` (Actividad LLAMADA CONTESTO/NO_CONTESTO, opcional cierra la tarea), `registrar_resultado_reunion` (ASISTIO/NO_ASISTIO; pasa a VISITA_REALIZADA solo si asistió y sin retroceder), `crear_tarea`, `agregar_nota`, `completar_tarea` (resultado HECHO). Quedan como propuesta en memoria 30 min (`POST /confirmar {id, aceptar}`); solo la confirma su dueño y una vez
  - No asigna, no borra, no toca precios ni descuentos
- **Ver como (gerencia)**: un GERENTE (siempre habilitado) elige "Ver como: Felix" en el chat (`GET /estado` le devuelve `vendedores`; `POST /chat {comoUsuarioId}`) y el asistente responde con los datos y permisos de ese vendedor, en tercera persona. **Solo lectura**: las herramientas de escritura devuelven error en modo vista (nada queda a nombre del vendedor). Valida en `usuarioParaSimular` (solo GERENTE, usuario activo, no a sí mismo)
- `lib/llmChat.js`: cliente OpenAI-compatible con tool calling, cambiable por env (`ASISTENTE_LLM_URL`, `ASISTENTE_LLM_MODEL` lista separada por comas, `ASISTENTE_LLM_KEY`). **Producción: Cloudflare Workers AI `@cf/zai-org/glm-4.7-flash`** (gratis 10.000 neurons/día ≈ 140 preguntas, sin límite por minuto, 7–17 s por pregunta, Cloudflare no entrena con los datos; cuenta de Juan, token "Workers AI"). Si el principal falla (cuota, caída, 5xx), **respaldo automático Groq** `qwen/qwen3.8-27b` → `openai/gpt-oss-20b` (`proveedores()`). Sin variables = solo Groq. **No usa `gpt-oss-120b`** para no comerle la cuota a la clasificación de llamadas de Marcela (`lib/groq.js`). Groq gratis = 8K tokens/min por modelo y un turno usa ~7–8K → ~1 turno por minuto y unos 25–50 turnos/día; espera hasta 40 s si topa
- Límite 60 mensajes/hora por usuario (controller). Log `[Asistente] usuario=… ms · tokens=…`
- Historial solo en el navegador (`sessionStorage`), el backend es stateless (recibe los últimos 14 mensajes). Tests: `asistente.test.js`

### RRSS — marketing digital (Meta Ads) — nov 2026 (branch `rrss`, fase 1: datos)
Informe didáctico de pauta/redes/web con embudo hasta la venta. Spec completa: `~/Documentos/bodeparking-rrss/spec-modulo-rrss.md`.
**Regla de oro: el módulo solo escribe en sus tablas `rrss_*`. Nunca crea ni modifica leads ni contactos del CRM.**
- **Cómo entran hoy los leads de Meta (ATAK):** por `POST /api/public/leads` con la key "Agencia Marketing" (id 7), en tiempo casi real desde un conector tipo Make/Zapier (IPs Google Cloud). El payload trae `origen: META` (se mapea a INSTAGRAM), `campana` con el nombre exacto de la campaña de Meta y en `notas` "Formulario: … | Anuncio: … | Meta ID: l:<id>". El conector antepone `p:` al teléfono y `l:` al id.
- **Tablas** (`prisma/schema.prisma`, sección "MÓDULO RRSS"): `rrss_meta_diario` (una fila por día × nivel CAMPANA/CONJUNTO/ANUNCIO × objeto: gasto CLP, impresiones, alcance, frecuencia, clics, clics enlace, leads, cpm, ctr, ctrEnlace, cpc, rankings, json crudo), `rrss_meta_desglose` (día × campaña × REGION / EDAD_GENERO / UBICACION), `rrss_meta_leads` (cada lead que entregó Meta — Meta solo deja bajarlos ~90 días, acá quedan para siempre; `leadId` + `metodoCruce` = con qué lead del CRM calzó), `rrss_campanas_mapa` (campaña Meta ↔ `Campana` del CRM; `vinculoManual` protege lo que fije una persona), `rrss_umbrales` (semáforos + texto "qué es / por qué importa / cuánto está bien", configurable), `rrss_sync_log` (bitácora de corridas). Columnas nuevas: `Lead.metaLeadId` (unique, lo setea solo el ingreso público) y `Contacto.comuna` / `Contacto.region` (para el mapa; hoy vacías).
- **Cliente Meta** `lib/meta.js` (Graph `META_API_VERSION`, solo lectura): campañas/conjuntos/anuncios, `insights` por nivel con `time_increment=1` y breakdowns, `leadsDeAnuncio` (permiso leads_retrieval). Token: `META_ACCESS_TOKEN`; en local sin env lee `~/.meta_token`. Env: `META_AD_ACCOUNT_ID`, `META_PAGE_ID`, `META_IG_ID`.
- **Job** `jobs/rrssSync.js: rrssSyncMeta({dias=28})` — cron diario 06:00 UTC (03:00 Chile verano). Pasos: campañas → mapa (autovínculo por nombre exacto; si no calza, por la **mayoría de sus leads cruzados**, ≥60% y ≥5 leads — así "CONCEPCIÓN | SEP 2026" de Meta quedó unida a "CONCEPCIÓN | SEPTIEMBRE 2026" del CRM) → insights 3 niveles (upsert, ventana rodante de 28 días porque Meta corrige atribución) → desgloses → leads por anuncio (solo anuncios con leads>0 en la ventana) → cruce. Manual: `node scripts/rrss-sync.js --dias 90`.
- **Cruce lead Meta ↔ lead CRM** (`lib/rrss.js: cruzarLeadsMeta`): `Lead.metaLeadId` → últimos 8 dígitos del teléfono (misma regla del dedup) → email; si el contacto tiene varios leads prefiere el de la campaña vinculada, si no el más reciente. Resultado 25-nov (backup local, 90 días): 847 leads Meta, 838 cruzados (99%), 9 sin cruce = leads que el conector nunca entregó al CRM (KPI "leads perdidos en la entrega") + los de hoy posteriores al backup.
- **Normalización de formularios** (`lib/rrss.js: normalizarFieldData`): ATAK usa nombres de campo distintos por formulario (phone | phone_number | número_de_teléfono…) → alias. Ningún formulario pregunta comuna.
- **Backfill opcional** `scripts/rrss-backfill-meta-id.js` (dry-run; `--ejecutar`): escribe `Lead.metaLeadId` desde las notas (228 leads) y quita el `p:` del teléfono (456 contactos). **Toca leads/contactos: solo correrlo en producción si Juan lo autoriza.**
- **Fase 2 — informe (`/api/rrss`, `routes/rrss.js`, `controllers/rrssController.js`; roles GERENTE y JEFE_VENTAS; página `/rrss`, `pages/rrss/Rrss.jsx`, menú Admin "RRSS · Marketing", módulo `rrss`):**
  - `GET /informe?desde&hasta` → `totales`, `campanas[]` (una por campaña de Meta con datos en el período), `serie` diaria, `desgloses` (REGION / EDAD_GENERO / UBICACION), `umbrales`, `medianas90d`, `ultimoSync`, `metaConfigurada`. Fechas en UTC puro (`rrss_meta_diario.fecha` es DATE).
  - **Embudo por campaña** (`embudoCRM`, un solo SQL, por campaña de Meta): la base son los **leads que Meta registró en el período y cruzaron con un lead del CRM** (`rrss_meta_leads.leadId`, 30-nov-2026; antes eran los leads del CRM con `campanaId`, lo que daba "103% del paso anterior" por reingresos y otros orígenes) → contactados (≥1 actividad no-EMAIL o "Email enviado", o nota con `usuarioId` — las notas del sistema "Lead ingresado vía API", "Plataforma: ig", cambios de etapa NO cuentan) → cotizados (≥1 cotización) → visitas presenciales agendadas / realizadas (`tipo='presencial'`, `resultado='ASISTIO'`) → ventas no anuladas + UF. Además mediana de horas al primer contacto, % sin gestión a 48 h y leads perdidos en la entrega (`rrss_meta_leads.leadId IS NULL`).
  - **Costos:** CPL = gasto/leads Meta; costo por cotización ★ = gasto/cotizados; costo por visita; CAC = gasto/ventas; ROAS = UF vendidas × UF del día / gasto (null si la campaña no está vinculada al CRM). CPM, CTR enlace, conversión del formulario (leads/clics enlace), frecuencia 7/30 d (ponderada por impresiones), % gasto en Audience Network, % impresiones/leads 65+.
  - **Semáforos** (`semaforo()`): umbrales de `rrss_umbrales`; los de unidad "x mediana" se evalúan contra la mediana de la cuenta en los últimos 90 días (`medianasCuenta()`, que reconstruye el informe a 90 días). Seed: `scripts/seed-rrss-umbrales.js` (20 KPIs con texto didáctico, referencia de la sesión "facebook").
  - Otros endpoints: `GET /leads-perdidos`, `GET/PUT /umbrales/:id` (GERENTE), `GET/PUT /mapa/:id` (vínculo manual, GERENTE), `GET /sync-log`, `POST /sync` (GERENTE, "Actualizar desde Meta ahora").
  - **Pantalla** (4 pestañas): Embudo y costos (6 KPI cards con semáforo punto+texto y popover "qué es / por qué importa / cuánto está bien", embudo en escala log, calidad del anuncio, tabla por campaña expandible), Pauta Meta (gasto y leads por día, gasto por ubicación con Audience Network en naranjo, impresiones edad×género, tabla por región), Salud de los leads (tiempo al 1er contacto, sin gestión 48 h, lista de leads de Meta que no llegaron al CRM), Configuración (solo GERENTE: vínculo campañas, umbrales editables, bitácora, botón sync). Capturas: `~/Documentos/bodeparking-rrss/capturas/`.
  - **Embudo en lenguaje simple (30-nov-2026, `lib/rrssEmbudo.js`, puro y testeado):** `datosInforme` devuelve `embudo[]` (lo usan pantalla y PDF). Cada paso dice "7 de cada 100 dejaron sus datos" (base = potencia de 10 desde 100 que deja un entero ≥ 1: tasas < 1% van "de cada 1.000"), compara con el **período anterior de igual duración** pegado al actual (`periodoAnterior`, `embudoResumen`): ▲ mejor / ▼ peor / = igual si la diferencia relativa es < 10% (verde/rojo/gris, "antes 5 de cada 100"), y lleva el semáforo del KPI que ya existe (CTR, conversión del formulario, lead→cotización, cotización→visita; los demás pasos sin semáforo). Tooltip con el porcentaje exacto y la definición ("De las 3.280 personas que hicieron clic, 236 dejaron sus datos = 7,2%"). Si la base del paso es menor a `minMuestra` del umbral (20 si no tiene) → "Muestra chica" y sin comparación. El paso "Leads en Meta" del embudo usa `leadsMetaForm` (formularios de `rrss_meta_leads` en el período) y no el conteo de Ads Manager (`leadsMeta`, que atribuye por fecha del clic), para que "Leads en el CRM" sea siempre un subconjunto. Se quitó "→ X% del paso anterior".
  - **Conversions API, CRM → Meta (1-dic-2026, `lib/metaCapi.js` puro + `jobs/rrssCapi.js`):** el CRM le devuelve a Meta los leads que avanzaron de verdad, para que la pauta se optimice hacia quien se interesa/cotiza/visita/compra. Eventos, una vez por lead y la primera vez que ocurre: **Interesado** (etapa llegó a INTERESADO / COTIZACION_ENVIADA o posterior según las notas "Etapa cambiada: X → Y" del historial, o llamada de Marcela CONTESTO con `actividades.categoria` interesado / reunion_agendada y fuente reglas|ia (nunca `respaldo`; llamadas sin el campo: regex sobre "Categoría: 👍 Interesado" / "📅 Reunión agendada" en la descripción, `lib/metaCapi.esLlamadaInteres`), o hubo cotización enviada/visita/venta aunque haya saltado etapas; **nunca** por NUEVO, REACTIVADO, NO_CONTESTA, CONTACTO_INICIAL, RECONTACTO_2..4, SEGUIMIENTO ni PERDIDO), **Cotizó** (cotización con estado distinto de BORRADOR —`ESTADOS_COTIZACION_ENVIADA`—, actividad EMAIL `Email enviado: "…Cotizaci…"` mandada desde el CRM —`esEmailCotizacion`, porque en la práctica los vendedores mandan la cotización por correo sin pasarla a ENVIADA—, o etapa COTIZACION_ENVIADA; un borrador nunca cuenta), **Visitó** (visita presencial ASISTIO o etapa VISITA_REALIZADA), **Compró** (venta no anulada, `value` = UF × UF del día de la reserva, `currency` CLP). `event_time` = fecha del hecho (no del envío); solo se mandan hechos de los últimos 7 días (Meta rechaza más viejos). `event_id` determinístico `${leadId}-interesado|cotizo|visito|compro` (dedup en Meta y en `rrss_capi_log`, única por `[eventId, test]`). `user_data`: `lead_id` = metaLeadId de `rrss_meta_leads` (entero de 64 bits, serializado sin perder precisión) + email/teléfono en SHA-256 normalizados (nunca en claro). `action_source` system_generated, `custom_data.lead_event_source` "BodeParking CRM", `event_source` "crm". Leads sin lead de Meta (web, referidos): `META_CAPI_SIN_META_ID=saltar` (defecto, no se mandan) o `hash` (solo con em/ph). Cron cada hora (`20 * * * *`; `META_CAPI_CRON=off` lo apaga y queda solo el envío manual); lo rechazado se reintenta en la próxima corrida mientras tenga < 7 días (`intentos`). Variables: `META_CAPI_TOKEN` (en local `~/.meta_capi_token`), `META_DATASET_ID`. Endpoints `GET /api/rrss/capi` (estado: último envío, aceptados/rechazados 7 d, pendientes, bitácora) y `POST /api/rrss/capi/enviar { testEventCode?, dryRun?, leadId? }` (gerente). Pantalla: tarjeta "Conversions API" en Configuración con Simular / Enviar prueba (código TEST… de Events Manager) / Enviar ahora. Script `scripts/rrss-capi.js [--dry-run] [--test-code X] [--lead N]`. Sigue la regla del módulo: solo escribe en `rrss_capi_log`, nunca en leads/contactos. Tests en `tests/rrssCapi.test.js`.
- **Ajustes tras revisión de la sesión "facebook" (25-nov):** alcance y frecuencia del período son los REALES de Meta (`meta.insightsPeriodo`, sin `time_increment`, 1 llamada por nivel, caché 1 h por período); "leads perdidos en la entrega" excluye las últimas 2 h (`GRACIA_MS`) y separa los de relleno (`lib/rrss.js: esLeadBasura` = teléfono no chileno o nombre inventado); ROAS y CAC sin ventas → "Sin dato", no "Mal". "Contactado" se mantiene como está (validado).
- **Fase 3 — mapa (`pages/rrss/MapaRrss.jsx`, react-leaflet + tiles OSM sin API key):** coroplético de las 16 regiones (GeoJSON estático `frontend/public/geo/regiones.json`, 58 KB, origen BCN vía caracena/chile-geojson simplificado con mapshaper — ver `public/geo/FUENTE.md`) con selector de métrica (gasto, leads Meta, CPL, leads CRM, cotizaciones, ventas) + círculos de segmentación de cada conjunto (ciudad + radio o ubicación personalizada; Meta no entrega lat/lng de ciudades → tabla `CIUDADES` en el controlador) + tabla por región + lista de conjuntos con edad/género/Advantage+/intereses.
  - `GET /api/rrss/mapa-datos?desde&hasta`: gasto/impresiones/leads Meta por región (breakdown REGION) + leads CRM, cotizaciones y ventas por región. **Ubicación de un lead del CRM:** región del edificio de interés si lo tiene; si no (la mayoría de los leads de Meta llegan sin unidad), la región a la que apunta la pauta de su campaña (`regionPorCampanaMeta`: voto de las ciudades/regiones de sus conjuntos; Temuco+Villarrica+Valdivia → Araucanía). 'Unknown' se reporta aparte (`sinRegion`). Nota automática "Meta reporta Ñuble dentro de Biobío" cuando Ñuble viene vacío.
  - `GET /api/rrss/segmentacion`: conjuntos de anuncios con geo (live desde Meta, caché 1 h).
  - `lib/regiones.js: normalizarRegion()` — nombres de Meta ("Araucanía Region"), GA4 ("Araucania") y del CRM ("Metropolitana", "Biobío") → código INE + nombre canónico. Reutilizar para GA4 (fase 4).
- **Mapa, ajustes (25-nov):** estado real de campaña `ACTIVA | FINALIZADA | PAUSADA` (`estadoCampana`: Meta deja `effective_status=ACTIVE` aunque pasó `stop_time`) en tabla, mapa y segmentación; encuadre automático a las regiones con datos (mínimo Valparaíso→Los Lagos, `Encuadre` con `fitBounds`); basemap CARTO Positron (sin key); círculos con relleno 0,15 y borde 2 px.
- **Fase 4 — sitio web (`pages/rrss/SitioWeb.jsx`, `GET /api/rrss/web`, `POST /api/rrss/sync-web`):**
  - **GA4** (`lib/ga4.js`, `@google-analytics/data`; credencial `GA4_SA_JSON_B64` o en local `~/.config/bodeparking/ga-service-account.json`; propiedad `GA4_PROPERTY_ID`=565903812, creada el 25-nov-2026 → sin historia previa). Tabla `rrss_ga4_diario` (día × tipo TOTAL/FUENTE/CAMPANA/REGION/DISPOSITIVO/PAGINA/EVENTO × clave). Job `jobs/rrssSyncWeb.js: sincronizarGa4` re-sincroniza 3 días (7 reportes). KPIs: sesiones, usuarios, engagement, conversión web = generate_lead/sesiones, abandono = 1 − generate_lead/form_start, clics tel/WhatsApp/email, simulador; fuentes, páginas, dispositivos, regiones (normalizadas con `lib/regiones.js`).
  - **Clarity** (`lib/clarity.js`, Data Export API, token `CLARITY_API_TOKEN` o `~/.clarity_token`). **Solo entrega 1-3 días y 10 llamadas/día** → `sincronizarClarity` guarda cada noche la foto de AYER con 4 llamadas (sin desglose, Device, Source, URL) en `rrss_clarity_diario` (día × dimensión × métrica × clave, aplanado `Metrica.campo`). Contador diario en `rrss_sync_log` (fuente CLARITY, `detalle.llamadas`), tope 8. Se muestran: sesiones reales vs bots, tiempo activo, scroll, % rage/dead/quickback/errores JS, dispositivos.
  - **AWStats histórico** (`lib/awstats.js` + `scripts/rrss-import-awstats.js`, import ÚNICO): lee `tmp/awstats/ssl/awstatsMMYYYY.bodeparking.cl.txt` de cPanel vía UAPI `Fileman/get_file_content` (credenciales `CPANEL_HOST/USER/TOKEN`, en local `~/.bodeparking-cpanel`; el token NO sirve para /download). Secciones: GENERAL (TotalVisits/TotalUnique), DAY, PAGEREFS (facebook/instagram → refsFbIg), SEREFERRALS (google → refsGoogle), SIDER, DOMAIN. 15 meses sep-2025→nov-2026 en `rrss_web_historico`; validado contra el resumen de juanv-2e (calza exacto). Se rotula "histórico aproximado (AWStats)" y va en barras grises separadas de GA4; hitos marcados: caída de Google jul-2026 (1.688 → 106 referidos/mes) e inicio de GA4 nov-2026.
  - Cron: 06:10 UTC (`rrssSyncWeb`), después del de Meta. Manual: `node scripts/rrss-sync.js --web`.
- **Ajustes fase 4 (25-nov):** `RrssUmbral.minMuestra` (configurable en la pestaña Configuración): si la base del KPI (sesiones, leads, impresiones… tabla `MUESTRA` del controlador) es menor, el semáforo dice **"Muestra chica"** (gris) en vez de juzgar; defaults en el seed (30 sesiones para web/Clarity, 10 leads para tasas del embudo, 1.000 impresiones para CTR/CPM). Clarity indica "foto del día · no usa el período".
- **Fase 5 — informe PDF (`lib/rrssInforme.js`, `GET /api/rrss/informe.html?desde&hasta`, `scripts/rrss-informe-pdf.js`):** el controlador expone los constructores de datos (`datosInforme`, `datosMapa`, `datosWeb`, `datosLeadsPerdidos`, `obtenerSegmentacion`) y el informe los reúne en un HTML autocontenido con el mismo estilo del informe del webinar. Orden: portada con período → 6 KPIs con semáforo → embudo + calidad → tabla por campaña → pauta Meta (gasto diario SVG, ubicación, edad, segmentación) → mapa (SVG proyectado desde `geo/regiones.json` + círculos) → sitio web (KPIs, histórico mensual, fuentes/páginas GA4) → salud de leads (lista de perdidos, sin basura). Cada KPI lleva "qué es / cuánto está bien" en una línea. **Sin conclusiones ni recomendaciones** (pedido de Juan). Botón "Informe PDF" en la pantalla: baja el HTML por la API (JWT) y lo abre en una pestaña con botón "Imprimir / guardar PDF". CLI: `node scripts/rrss-informe-pdf.js --desde … --hasta … --salida DIR` genera HTML + PDF con chromium headless.
- Pendiente: Conversions API; pines de edificios (falta lat/lng) y comuna del contacto.

## Librerías compartidas (backend/src/lib/)

| Archivo | Propósito |
|---------|-----------|
| `prisma.js` | Cliente Prisma singleton |
| `meta.js` | Cliente Meta Marketing API (solo lectura) — módulo RRSS |
| `rrss.js` | RRSS: normalizar field_data de Meta, extraer Meta ID de notas, limpiar prefijos del conector, cruce lead Meta↔CRM |
| `auth.js` (middleware) | JWT + verificación de rol |
| `upload.js` | Multer para archivos |
| `mailer.js` | Resend API para emails |
| `deduplication.js` | `mismoNombre()` + Levenshtein — usado en comuro.js y public.js |
| `webinar.js` | Utilidades puras del webhook del webinar: `splitNombre`, `normalizarTelefono`, `parsearFechaHoraCita`, `detectarEnlaceReunion`, `tipoVisita`, `clasificarEstado`, `etapaTrasAgendar`, `esFrio` (con tests) |
| `rateLimit.js` (middleware) | `rateLimit({max, ventanaMs, nombre})` — tope de requests en memoria para la API pública |
| `notifications.js` | `notificarLead()` — usado en leadsController.js y comuro.js |
| `groq.js` | Wrapper REST a Groq API — Llama 3.3 70B (`GROQ_API_KEY`) — usado por reportes IA |
| `reportes.js` | Generador de reportes diarios con IA (agrega datos + llama a Groq) |
| `reportesSemanal.js` | Generador de reporte semanal del gerente (lunes a domingo, agrega datos por vendedor + IA) |
| `precios.js` | `calcularTotalesVenta`, `prorratearPrecioVenta`, `verificarCuadratura` — lógica de precios/cuadratura (con tests) |
| `formasPago.js` | `normalizarFormasPago` (valida el set, convierte a UF lo pactado en pesos y verifica que no exceda el total), `cuotasPactadas`, `resumenFormasPago` — formas de pago combinables de una venta (con tests) |
| `uf.js` | `ufVigente` — última UF de `uf_diaria`; la usan los descuentos en pesos y las formas de pago en pesos |
| `comisiones.js` | `aplicarReglasComision` (acepta `tx`), `esVentaWebinar`, `montoComision` (cálculo por tramos, con tests) |
| `acceso.js` | `filtroAcceso` + `puedeAccederLead` — control de acceso por rol reutilizable; base para cerrar IDOR (con tests) |
| `fechaChile.js` | `desdeHoraChile` / `offsetSantiagoMin` — interpreta hora local de Chile con DST (con tests) |

## Calidad (tests + lint)
- **Tests**: `cd backend && npm test` (node:test). Cubren precios/prorrateo/cuadratura, formas de pago, dedup, acceso por rol, fecha Chile y cálculo de comisiones. También un e2e cotización→venta (`tests/e2e/`).
- **Lint**: `npm run lint` en `backend/` y `frontend/` (ESLint 9 flat config). Frontend sin errores; reglas nuevas de hooks (`set-state-in-effect`, `refs`) y `react-refresh` quedan como *warning*.
- **Acceso/seguridad**: los endpoints con `:id` o subrecursos de lead verifican pertenencia vía `lib/acceso`. Roles GERENTE/JEFE_VENTAS ven precios de costo/mínimo/venta; el resto no (backend los quita y la UI los oculta).

---

## Cron jobs (backend/src/jobs/ — registrados desde index.js)

| Schedule | Acción |
|----------|--------|
| Diario 9:00 AM | Actualizar UF desde mindicador.cl |
| Cada 15 min | Procesar recordatorios vencidos → crear notificaciones |
| Diario 12:00 UTC | Chequeo de alertas (LEAD_SIN_ACTIVIDAD, LEAD_ESTANCADO) |
| Diario 11:00 UTC (7-8 AM Chile) | Generar reportes IA del día para vendedores activos |
| Lunes 11:00 UTC (7 AM Chile) | Generar reporte semanal del gerente (cubre lun-dom anterior) |
| Diario 06:00 UTC (3 AM Chile) | RRSS: sincronizar Meta Ads últimos 28 días + leads + cruce (se omite si no hay `META_ACCESS_TOKEN`) |

---

## Componentes reutilizables (frontend)

| Componente | Uso |
|-----------|-----|
| `BuscadorUniversal.jsx` | Búsqueda en header |
| `NotificacionesBadge.jsx` | Badge de notificaciones en header |
| `UFDisplay.jsx` | Valor UF actual |
| `ModalEmail.jsx` | Enviar email desde cualquier contexto |
| `Layout.jsx` | Wrapper con sidebar + header; incluye `BotonModoReunion` |
| `ui.jsx` | ETAPA_COLOR, ETAPA_LABEL y constantes UI compartidas |
| `FormasPago.jsx` | `EditorFormasPago` (checkboxes + monto por forma en UF o en pesos y control contra el total), `DetalleFormasPago`, `resumenFormasPago`, `cuotasDelBeneficio` — usado en VentaDetalle, Ventas y el modal de convertir cotización |
| `hooks/useIsMobile.js` | `true` bajo 768 px (matchMedia, sin parpadeo). Base de la vista celular |

### Vista celular (< 768 px) — dic-2026
- **Global (`index.css`, bloque "Vista celular")**: tablas con desplazamiento lateral, modales/drawers ≤ ancho de pantalla, tarjetas compactas, encabezados de Card que bajan los botones, inputs a 16 px (sin zoom en iPhone). Clases utilitarias: `grid-movil-1` / `grid-movil-2` (rejillas inline que caen a 1–2 columnas), `acciones-scroll-movil` (fila de botones deslizable), `barra-inferior-movil` + `con-barra-inferior` (barra fija abajo).
- **App en el celular (17-dic, 2ª vuelta, patrones de Pipedrive/HubSpot mobile)**:
  - **Barra de pestañas abajo** (`components/movil/TabsMovil.jsx`): Hoy · Leads · **+** (nuevo lead) · Visitas · Más (abre el menú completo). Respeta `modulosVisibles`. Globo en "Hoy" = visitas de hoy sin resultado + calientes + tareas atrasadas. No se muestra en pantallas de detalle (`/leads/:id`, `/ventas/:id`, `/cotizaciones/*`), que llevan **flecha atrás** en el header; en las demás el header muestra el logo BP (→ Hoy). El widget de calendario del header no va en celular (está la pestaña Visitas).
  - **Pantalla Hoy** (`pages/hoy/Hoy.jsx`, ruta `/hoy`, inicio en celular: `/` y el login llevan ahí): saludo + 3 contadores; secciones Visitas de hoy (Cómo llegar → Google Maps con la dirección del edificio / Entrar si es online con enlace; si ya pasó, Asistió / No asistió), Clientes calientes, Tareas (Llamar o WhatsApp + Hecha), Leads nuevos sin contactar (NUEVO/REACTIVADO asignados), Visitas sin resultado. Datos: `GET /api/actividades/mi-dia` → `lib/asistente.js: datosMiDia(usuario)` (la misma consulta que usa la herramienta `mi_dia` del asistente IA; siempre lo propio del usuario).
  - **Hoja de llamada** (`components/movil/HojaLlamada.jsx`, usada en Hoy y en la barra de la ficha): "Llamar" abre el marcador y deja abierta la hoja; al volver: Contestó / No contestó / Buzón de voz / Que llame después → "¿Volver a llamar?" (Nada / Hoy más tarde = +2 h / Mañana / En 3 días / En una semana, 10:00 saltando fin de semana) + nota → crea la Actividad LLAMADA con resultado y, si corresponde, la tarea futura "📞 Volver a llamar"; si venía de una tarea la marca HECHO.
  - **Nuevo lead** (`components/ModalNuevoLead.jsx`, sacado de Leads.jsx; único formulario): en celular es hoja inferior con un campo por fila, teclado de teléfono, origen por defecto "Visita directa", y al crear abre la ficha.
  - **Instalar app**: botón en el menú del celular (`hooks/useInstalarApp.js`: usa `beforeinstallprompt` en Android; en iPhone o si el navegador no avisa, muestra los pasos).
- **Layout**: en celular no se monta el Sider; el menú completo sale en Drawer desde "Más". "Modo reunión" solo ícono.
- **Leads**: parte en *Lista* como tarjetas (tocar → ficha; "Ver más" de a 30). Filtros en panel inferior. Kanban: una etapa por pantalla con imán; arrastrar = mantener presionada la tarjeta ~¼ s (TouchSensor).
- **Ficha del lead**: sin miga de pan; barra fija abajo con WhatsApp / Llamar (hoja de llamada)  / Marcela (gerente) / Actividad / Visita / Etapa. Se oculta la tarjeta Pipeline.
- **Visitas**: Pendientes y Lista como tarjetas (botón Llamar y Hecha); Calendario se muestra como agenda por día.
- **PWA**: `manifest.webmanifest` + íconos (`icon-192/512.png`, `apple-touch-icon.png`) → "Agregar a pantalla de inicio" abre el CRM como app.
- Pendiente (fase 2): Ventas/VentaDetalle, Inventario, Cotizador, Comisiones, Reportes y Rrss solo tienen los arreglos globales (tablas deslizables), no vista propia.

---

## Páginas sin módulo backend dedicado

- `pages/automatizaciones/Automatizaciones.jsx` — página de automatizaciones (UI solamente)
- `pages/promociones/Promociones.jsx` — gestión de promociones unificadas (descuentos, packs y beneficios; usa `/api/promociones` y `/api/campanas`)
- `pages/perfil/MiPerfil.jsx` — perfil propio: email de envío, plantillas de email (general + cotización), firma HTML, notificaciones

---

## Decisiones de diseño importantes

1. **Precio en ventas**: `precioFinalUF` (NO `precioUF` que fue eliminado). Los campos son: `precioListaUF`, `descuentoPacksUF`, `descuentoAprobadoUF`, `precioFinalUF`
2. **Actividades vs Recordatorios**: Las actividades (Interaccion) son la fuente de verdad. Tienen campo `fecha` que puede ser futuro. El modelo Recordatorio existe en BD pero su UI fue eliminada.
3. **Embudo de ventas**: Todos los pasos cuentan leads por etapa, no mezcla con ventas.
4. **Deduplicación**: Centralizada en `lib/deduplication.js` (Levenshtein, similitud ≥ 0.6)
5. **Notificaciones**: Centralizadas en `lib/notifications.js`
6. **Schema migrations**: Se usa `prisma db push` (no `migrate dev`) por historial de migraciones con drift.
7. **Montos en Decimal**: Los campos de dinero (UF/pesos) son `Decimal` (`@db.Decimal(18,6)` UF, `(18,2)` pesos), no Float. El middleware `middleware/decimalSerializer.js` convierte `Prisma.Decimal → number` antes de `res.json`, así el frontend recibe números como siempre. Hacer aritmética en backend coerciona bien; al escribir se aceptan `Number(...)`.
8. **Integridad referencial**: FKs con `@@index`; `onDelete: Cascade` en hijos efímeros del lead (interaccion/actividad/visita/recordatorio/email) — ventas y cotizaciones quedan protegidas (Restrict). Uniques de negocio: `Unidad(edificioId,numero)`, `Contacto.rut`, `Llave.codigo` (errores P2002 → 409 con mensaje).
9. **Enums de integridad**: `Visita.tipo` (TipoVisita), `EmailConversacion.direction` (DireccionEmail), `Postventa.prioridad` (PrioridadPostventa), `MovimientoLlave.tipo` (TipoMovimientoLlave). Los nombres de los enums coinciden con los valores históricos para no migrar datos ni tocar el frontend.
10. **Filtros de acceso por usuario**: `Usuario.edificiosFiltro` / `leadsIndividualesFiltro` / `campanasFiltro` son arrays usados por `leadsController.filtroAcceso` (control de visibilidad de leads, cargados en `auth.js` por request). Se mantienen como arrays a propósito (un ID obsoleto es inofensivo; migrar a tablas puente agregaría overhead por request sin beneficio real).

---

*Última actualización: 17 Diciembre 2026 — app en el celular: pestañas, pantalla Hoy, hoja de llamada (ver "Vista celular")*
*Actualizar este archivo después de cada cambio significativo.*
