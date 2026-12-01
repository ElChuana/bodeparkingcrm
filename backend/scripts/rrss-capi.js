// Conversions API a mano. Uso:
//   node scripts/rrss-capi.js --dry-run                 → muestra qué mandaría, sin tocar Meta ni la bitácora
//   node scripts/rrss-capi.js --test-code TEST12345     → manda a "Eventos de prueba" de Events Manager (test=true)
//   node scripts/rrss-capi.js --lead 12524 --test-code X → solo ese lead
//   node scripts/rrss-capi.js                           → envío real (lo mismo que hace el cron cada hora)
// Usa DATABASE_URL del entorno. Token: META_CAPI_TOKEN o ~/.meta_capi_token en local.
require('dotenv').config()
const { rrssCapiEnviar } = require('../src/jobs/rrssCapi')

const arg = (k, def) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : def }
rrssCapiEnviar({ dryRun: process.argv.includes('--dry-run'), testEventCode: arg('--test-code', null), leadId: arg('--lead', null) })
  .then(d => { console.log(JSON.stringify(d, null, 2)); process.exit(0) })
  .catch(e => { console.error(e.message); process.exit(1) })
