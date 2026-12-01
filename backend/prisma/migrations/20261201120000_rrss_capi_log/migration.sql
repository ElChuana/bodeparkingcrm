-- RRSS: bitácora de la Conversions API (eventos del CRM devueltos a Meta). Tabla nueva, no toca nada existente.
CREATE TABLE "rrss_capi_log" (
    "id" SERIAL NOT NULL,
    "eventId" TEXT NOT NULL,
    "evento" TEXT NOT NULL,
    "leadId" INTEGER,
    "metaLeadId" TEXT,
    "eventTime" TIMESTAMP(3) NOT NULL,
    "enviadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ok" BOOLEAN NOT NULL,
    "test" BOOLEAN NOT NULL DEFAULT false,
    "intentos" INTEGER NOT NULL DEFAULT 1,
    "valorCLP" INTEGER,
    "respuesta" JSONB,
    "error" TEXT,

    CONSTRAINT "rrss_capi_log_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "rrss_capi_log_eventId_test_key" ON "rrss_capi_log"("eventId", "test");
CREATE INDEX "rrss_capi_log_leadId_idx" ON "rrss_capi_log"("leadId");
CREATE INDEX "rrss_capi_log_enviadoEn_idx" ON "rrss_capi_log"("enviadoEn");

ALTER TABLE "rrss_capi_log" ADD CONSTRAINT "rrss_capi_log_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;
