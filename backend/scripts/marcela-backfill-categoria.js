// Rellena actividades.categoria / categoriaFuente en las llamadas de Marcela (IA) anteriores a dic-2026, leyendo la línea
// "Categoría: <emoji> <etiqueta> — motivo" de la descripción. La fuente queda 'texto' (no se sabe si fue reglas, IA o respaldo).
// Uso: node scripts/marcela-backfill-categoria.js            → SOLO LEE y muestra el conteo (no escribe nada)
//      node scripts/marcela-backfill-categoria.js --ejecutar → escribe (solo con OK de Juan: modifica actividades)
require('dotenv').config()
const prisma = require('../src/lib/prisma')
const { CATEGORIAS } = require('../src/lib/clasificarLlamada')

const porEtiqueta = Object.fromEntries(Object.entries(CATEGORIAS).map(([k, v]) => [v.etiqueta.replace(/^\S+\s/, ''), k]))

async function main() {
  const ejecutar = process.argv.includes('--ejecutar')
  const filas = await prisma.actividad.findMany({
    where: { categoria: null, descripcion: { contains: 'Categoría: ' } },
    select: { id: true, leadId: true, tipo: true, resultado: true, descripcion: true },
  })
  const conteo = {}, sinMatch = []
  const cambios = []
  for (const a of filas) {
    const m = /Categoría:\s*\S+\s+([^\n—]+?)(?:\s+—|\s*\n|$)/.exec(a.descripcion)
    const cat = m ? porEtiqueta[m[1].trim()] : null
    if (!cat) { sinMatch.push(a.id); continue }
    conteo[cat] = (conteo[cat] || 0) + 1
    cambios.push({ id: a.id, categoria: cat })
  }
  console.log(JSON.stringify({ revisadas: filas.length, porCategoria: conteo, sinMatch: sinMatch.length, idsSinMatch: sinMatch.slice(0, 10), modo: ejecutar ? 'ESCRIBE' : 'solo lectura' }, null, 2))
  if (!ejecutar) return
  let n = 0
  for (const c of cambios) { await prisma.actividad.update({ where: { id: c.id }, data: { categoria: c.categoria, categoriaFuente: 'texto' } }); n++ }
  console.log(`Actualizadas ${n} actividades (categoriaFuente='texto')`)
}
main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1) })
