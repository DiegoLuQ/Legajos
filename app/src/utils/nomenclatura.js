const MAX_BASE_LENGTH = 160;

/**
 * Limpia caracteres prohibidos en sistemas de archivos y clientes de correo.
 */
function sanitizeMailSegment(text) {
  return String(text || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[/\\:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Construye la nomenclatura estandarizada FACEL para asuntos de correo y nombres de archivo PDF.
 * Formato: FACEL - {PROVEEDOR} - {N_FACTURA} - {COLEGIO} [- COMPLEMENTO]
 */
function buildLegajoNomenclatura({
  proveedorNombre,
  numeroFactura,
  colegioNombre,
  esComplemento = false,
  sufijoExtra = ''
}) {
  const colegioClean = sanitizeMailSegment(colegioNombre) || 'Colegio';
  const facturaRaw = sanitizeMailSegment(numeroFactura);
  const facturaClean = facturaRaw || 'SIN FACTURA';
  let proveedorClean = (sanitizeMailSegment(proveedorNombre) || 'SIN PROVEEDOR').toUpperCase();

  const extraClean = sanitizeMailSegment(sufijoExtra);
  const suffixParts = [];
  if (extraClean) suffixParts.push(extraClean);
  if (esComplemento) suffixParts.push('COMPLEMENTO');
  const suffix = suffixParts.length > 0 ? ` - ${suffixParts.join(' - ')}` : '';

  const fixedPrefix = 'FACEL - ';
  const fixedRest = ` - ${facturaClean} - ${colegioClean}${suffix}`;

  const maxProveedorLen = Math.max(20, MAX_BASE_LENGTH - fixedPrefix.length - fixedRest.length);
  if (proveedorClean.length > maxProveedorLen) {
    proveedorClean = proveedorClean.slice(0, maxProveedorLen).trim();
  }

  const baseTitle = `${fixedPrefix}${proveedorClean}${fixedRest}`;
  const cleanFilenameBase = baseTitle.replace(/[. ]+$/, '');

  return {
    subject: baseTitle,
    filename: `${cleanFilenameBase}.pdf`
  };
}

module.exports = {
  sanitizeMailSegment,
  buildLegajoNomenclatura
};
