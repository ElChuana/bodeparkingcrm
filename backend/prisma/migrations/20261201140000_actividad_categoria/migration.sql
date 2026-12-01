-- Marcela (IA): categoría de la llamada y de dónde salió (reglas | ia | respaldo) en campos propios. Columnas opcionales, aditivo.
ALTER TABLE "actividades" ADD COLUMN "categoria" TEXT;
ALTER TABLE "actividades" ADD COLUMN "categoriaFuente" TEXT;
