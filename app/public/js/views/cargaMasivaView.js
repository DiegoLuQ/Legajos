import { apiRequest } from '../api.js';
import {
  closeModal,
  escapeHtml,
  formatBytes,
  formatDate,
  openModal,
  showToast,
  todayIsoDate
} from '../utils.js';

function normalizeText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function parseFacelFilename(filename, colegios, proveedores) {
  const base = String(filename || '').replace(/\.pdf$/i, '').trim();
  const parts = base.split(/\s+-\s+/).map((p) => p.trim());

  let proveedorRaw = '';
  let facturaRaw = '';
  let colegioRaw = '';

  if (parts.length >= 2 && normalizeText(parts[0]) === 'facel') {
    proveedorRaw = parts[1] || '';
    facturaRaw = parts[2] || '';
    colegioRaw = parts.slice(3).join(' - ') || '';
  } else {
    proveedorRaw = parts[0] || '';
    facturaRaw = parts[1] || '';
    colegioRaw = parts[2] || '';
  }

  const normFactura = normalizeText(facturaRaw);
  const numeroFactura =
    !facturaRaw || normFactura === 'sin factura' || normFactura === 's/f' || normFactura === 'sf'
      ? ''
      : facturaRaw;

  const normCol = normalizeText(colegioRaw);
  let matchedColegio = null;
  if (normCol) {
    matchedColegio =
      colegios.find((c) => normalizeText(c.nombre).includes(normCol) || normCol.includes(normalizeText(c.prefijo).replace('_', ' '))) ||
      colegios.find((c) => (normCol.includes('macaya') && normalizeText(c.nombre).includes('macaya')) || (normCol.includes('portales') && normalizeText(c.nombre).includes('portales')));
  }

  const normProv = normalizeText(proveedorRaw);
  let matchedProveedor = null;
  if (normProv) {
    matchedProveedor =
      proveedores.find((p) => normalizeText(p.nombre) === normProv) ||
      proveedores.find((p) => normalizeText(p.nombre).includes(normProv) || normProv.includes(normalizeText(p.nombre)));
  }

  return {
    proveedorRaw,
    numeroFactura,
    colegioId: matchedColegio ? String(matchedColegio.id) : '',
    proveedorId: matchedProveedor ? String(matchedProveedor.id) : ''
  };
}

export async function renderCargaMasiva(container, { navigate }) {
  container.innerHTML = '<div class="loading-box">Cargando carga masiva...</div>';

  const [colegiosRes, provRes] = await Promise.all([
    apiRequest('/api/colegios'),
    apiRequest('/api/proveedores?activos=1')
  ]);

  const colegios = colegiosRes.data || [];
  const proveedores = provRes.data || [];
  let items = [];
  let activeJobId = null;

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3>Carga Masiva de Legajos Listos (Formato FACEL)</h3>
          <small style="color:var(--text-muted);">
            Formato esperado: <code>FACEL - PROVEEDOR - N° FACTURA - COLEGIO.pdf</code>
          </small>
        </div>
        <button type="button" id="cmBackBtn" class="btn btn-outline btn-sm">Volver a Legajos</button>
      </div>

      <div id="cmDropzone" class="dropzone">
        <strong>Arrastra varios PDFs de legajos listos aquí o haz clic para seleccionar</strong>
        <div style="font-size:0.85rem;color:var(--text-muted);margin-top:0.35rem;">
          Hasta 20 legajos PDF por carga (máx. 25 MB c/u). Cada archivo creará un legajo independiente optimizado.
        </div>
        <input id="cmFileInput" type="file" multiple accept=".pdf" class="hidden">
      </div>
    </div>

    <div id="cmPreviewCard" class="card hidden">
      <div class="card-header">
        <h3 id="cmPreviewTitle">Legajos detectados (0)</h3>
        <div class="actions-cell">
          <select id="cmBulkColegio" style="width:auto;">
            <option value="">Aplicar Colegio a todos...</option>
            ${colegios.map((c) => `<option value="${c.id}">${escapeHtml(c.nombre)}</option>`).join('')}
          </select>
          <select id="cmBulkEstado" style="width:auto;">
            <option value="">Aplicar Estado a todos...</option>
            <option value="pendiente">Pendiente</option>
            <option value="completo">Completo</option>
          </select>
          <button type="button" id="cmClearBtn" class="btn btn-outline btn-sm">Limpiar</button>
        </div>
      </div>

      <div id="cmCardsList" class="cm-cards-list"></div>

      <div class="actions-cell" style="margin-top:1.1rem;">
        <button type="button" id="cmSubmitBtn" class="btn btn-primary">Crear y Optimizar Legajos</button>
      </div>
    </div>

    <div id="cmResultCard" class="card hidden"></div>
  `;

  if (window.__cmJobListener) {
    window.removeEventListener('legajo-job-finished', window.__cmJobListener);
  }
  window.__cmJobListener = (e) => {
    const job = e.detail;
    if (job && activeJobId && job.id === activeJobId) {
      activeJobId = null;
      renderBatchResult(job);
    }
  };
  window.addEventListener('legajo-job-finished', window.__cmJobListener);

  function renderTable() {
    const previewCard = document.getElementById('cmPreviewCard');
    const listEl = document.getElementById('cmCardsList');
    const title = document.getElementById('cmPreviewTitle');

    if (items.length === 0) {
      previewCard.classList.add('hidden');
      listEl.innerHTML = '';
      return;
    }

    previewCard.classList.remove('hidden');
    title.textContent = `Legajos detectados (${items.length})`;

    listEl.innerHTML = items
      .map((item, idx) => {
        const missingProv = !item.proveedorId;
        return `
        <div class="cm-item-card">
          <div class="cm-item-header">
            <div>
              <strong>#${idx + 1} — ${escapeHtml(item.file.name)}</strong>
              <span class="badge badge-muted" style="margin-left:0.4rem;">${formatBytes(item.file.size)}</span>
            </div>
            <button type="button" class="btn btn-danger btn-sm cm-remove-btn" data-idx="${idx}">Quitar</button>
          </div>

          <div class="cm-item-grid">
            <div class="form-group">
              <label>Colegio *</label>
              <select class="cm-colegio" data-idx="${idx}">
                <option value="">Seleccione...</option>
                ${colegios
                  .map(
                    (c) =>
                      `<option value="${c.id}" ${String(item.colegioId) === String(c.id) ? 'selected' : ''}>${escapeHtml(c.nombre)}</option>`
                  )
                  .join('')}
              </select>
            </div>

            <div class="form-group" style="grid-column: span 2;">
              <label>Proveedor *</label>
              <select class="cm-proveedor" data-idx="${idx}">
                <option value="">Seleccione proveedor...</option>
                ${proveedores
                  .map(
                    (p) =>
                      `<option value="${p.id}" ${String(item.proveedorId) === String(p.id) ? 'selected' : ''}>${escapeHtml(p.nombre)}</option>`
                  )
                  .join('')}
              </select>
              ${
                missingProv
                  ? `<div style="margin-top:0.35rem;">
                      <button type="button" class="btn btn-outline btn-sm cm-create-prov-btn" data-idx="${idx}" style="color:var(--amber);border-color:var(--amber);">
                        Este proveedor no existe${item.proveedorRaw ? ` (${escapeHtml(item.proveedorRaw)})` : ''}, ¿lo creamos?
                      </button>
                    </div>`
                  : ''
              }
            </div>

            <div class="form-group">
              <label>N° Factura</label>
              <input type="text" class="cm-factura" data-idx="${idx}" value="${escapeHtml(item.numeroFactura)}" placeholder="SIN FACTURA">
            </div>

            <div class="form-group">
              <label>Fecha *</label>
              <input type="date" class="cm-fecha" data-idx="${idx}" value="${escapeHtml(item.fecha)}">
            </div>

            <div class="form-group">
              <label>Estado</label>
              <select class="cm-estado" data-idx="${idx}">
                <option value="pendiente" ${item.estado === 'pendiente' ? 'selected' : ''}>Pendiente</option>
                <option value="completo" ${item.estado === 'completo' ? 'selected' : ''}>Completo</option>
              </select>
            </div>
          </div>
        </div>`;
      })
      .join('');
  }

  function addFiles(fileList) {
    const today = todayIsoDate();
    for (const file of fileList) {
      if (items.length >= 20) {
        showToast('Máximo 20 legajos por carga masiva.', 'error');
        break;
      }
      if (!file.name.toLowerCase().endsWith('.pdf')) {
        showToast(`"${file.name}" omitido: solo se permiten PDFs en carga masiva.`, 'error');
        continue;
      }
      const parsed = parseFacelFilename(file.name, colegios, proveedores);
      items.push({
        file,
        colegioId: parsed.colegioId,
        proveedorId: parsed.proveedorId,
        proveedorRaw: parsed.proveedorRaw,
        numeroFactura: parsed.numeroFactura,
        fecha: today,
        estado: 'pendiente'
      });
    }
    renderTable();
  }

  async function openBatchMailModal(createdLegajos) {
    const destRes = await apiRequest('/api/destinatarios/activos');
    const destinatarios = destRes.data || [];
    const grupos = destRes.grupos || [];
    const toGroup = destinatarios.filter((d) => d.tipo === 'TO');
    const ccGroup = destinatarios.filter((d) => d.tipo === 'CC');

    const totalBytes = createdLegajos.reduce(
      (acc, l) => acc + Number(l.consolidado_peso_bytes || 0),
      0
    );
    const fechaHoy = formatDate(todayIsoDate());
    const defaultSubject = `FACEL - Envío de ${createdLegajos.length} Legajo(s) - ${createdLegajos[0]?.colegio_nombre || 'Colegios'}`;
    const defaultBody = [
      'Estimados,',
      '',
      `Se adjuntan ${createdLegajos.length} legajo(s) documental(es):`,
      ...createdLegajos.map(
        (l) =>
          `- Legajo #${l.id} | ${l.colegio_nombre} | ${l.proveedor_nombre} | Factura: ${l.numero_factura || 'SIN FACTURA'} (${l.archivo_consolidado_nombre})`
      ),
      '',
      'Saludos cordiales.'
    ].join('\n');

    const body = openModal(
      `Enviar ${createdLegajos.length} Legajo(s) Juntos por Correo`,
      `
      <form id="batchMailForm" class="form-stack">
        <div class="form-grid">
          <div class="form-group">
            <label>Fecha</label>
            <input type="text" value="${escapeHtml(fechaHoy)}" readonly style="background:var(--surface-alt);">
          </div>
          <div class="form-group">
            <label>Archivos adjuntos (${createdLegajos.length})</label>
            <input type="text" value="Peso total: ${formatBytes(totalBytes)} (máx. 18 MB)" readonly style="background:var(--surface-alt);">
          </div>
        </div>

        <div class="form-group">
          <label for="bmAsunto">Asunto del correo (editable)</label>
          <input id="bmAsunto" type="text" value="${escapeHtml(defaultSubject)}" required>
        </div>

        ${
          grupos.length > 0
            ? `
        <div class="form-group">
          <label for="bmGrupoSelect">Grupo de Correo</label>
          <select id="bmGrupoSelect">
            ${grupos
              .map(
                (g, idx) =>
                  `<option value="${g.id}" ${idx === 0 ? 'selected' : ''}>${escapeHtml(g.nombre)} (${g.destinatarios.length} integrantes)</option>`
              )
              .join('')}
            <option value="ALL">Todos los destinatarios activos</option>
            <option value="NONE">Ninguno (selección manual)</option>
          </select>
        </div>`
            : ''
        }

        <div class="form-group">
          <label>Destinatarios principales (Para)</label>
          ${
            toGroup.length === 0
              ? '<small style="color:var(--text-muted);">No hay destinatarios TO configurados. Ingresa correos abajo.</small>'
              : `<div style="display:flex;flex-wrap:wrap;gap:0.65rem;">
                  ${toGroup
                    .map(
                      (d) => `
                    <label style="display:inline-flex;align-items:center;gap:0.35rem;font-weight:400;width:auto;">
                      <input type="checkbox" class="bm-to-chk" data-grupo="${d.grupo_id || ''}" value="${escapeHtml(d.email)}" checked style="width:auto;">
                      ${escapeHtml(d.nombre)} (${escapeHtml(d.email)})
                    </label>`
                    )
                    .join('')}
                </div>`
          }
          <input id="bmExtraTo" type="text" placeholder="Correos adicionales Para (separados por coma)..." style="margin-top:0.4rem;">
        </div>

        <div class="form-group">
          <label>Copia (CC)</label>
          ${
            ccGroup.length > 0
              ? `<div style="display:flex;flex-wrap:wrap;gap:0.65rem;">
                  ${ccGroup
                    .map(
                      (d) => `
                    <label style="display:inline-flex;align-items:center;gap:0.35rem;font-weight:400;width:auto;">
                      <input type="checkbox" class="bm-cc-chk" data-grupo="${d.grupo_id || ''}" value="${escapeHtml(d.email)}" checked style="width:auto;">
                      ${escapeHtml(d.nombre)} (${escapeHtml(d.email)})
                    </label>`
                    )
                    .join('')}
                </div>`
              : ''
          }
          <input id="bmExtraCc" type="text" placeholder="Correos adicionales CC (separados por coma)..." style="margin-top:0.4rem;">
        </div>

        <div class="form-group">
          <label for="bmCuerpo">Cuerpo del correo (modificable)</label>
          <textarea id="bmCuerpo" rows="7" required>${escapeHtml(defaultBody)}</textarea>
        </div>

        <div class="form-group">
          <label>Marcar como Completo al finalizar (los desmarcados quedan Pendiente)</label>
          <div style="display:flex;flex-direction:column;gap:0.4rem;padding:0.65rem 0.75rem;background:var(--surface-alt);border:1px solid var(--border);border-radius:8px;">
            ${createdLegajos
              .map(
                (l) => `
              <label style="display:inline-flex;align-items:center;gap:0.45rem;font-weight:500;width:auto;">
                <input type="checkbox" class="bm-comp-chk" value="${l.id}" ${l.estado === 'completo' ? 'checked' : ''} style="width:auto;">
                <span>Legajo #${l.id} — ${escapeHtml(l.proveedor_nombre)} (${escapeHtml(l.numero_factura || 'SIN FACTURA')})</span>
              </label>`
              )
              .join('')}
          </div>
        </div>

        <div id="bmErrorBox" class="alert alert-error hidden"></div>

        <div class="actions-cell">
          <button type="submit" id="bmSubmitBtn" class="btn btn-primary">Enviar Todos por Correo</button>
        </div>
      </form>
    `
    );

    const grupoSelect = body.querySelector('#bmGrupoSelect');
    function applyGrupo() {
      if (!grupoSelect) return;
      const val = grupoSelect.value;
      body.querySelectorAll('.bm-to-chk, .bm-cc-chk').forEach((chk) => {
        if (val === 'ALL') chk.checked = true;
        else if (val === 'NONE') chk.checked = false;
        else chk.checked = chk.dataset.grupo === val;
      });
    }
    if (grupoSelect) {
      grupoSelect.addEventListener('change', applyGrupo);
      applyGrupo();
    }

    body.querySelector('#batchMailForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = body.querySelector('#bmErrorBox');
      const submitBtn = body.querySelector('#bmSubmitBtn');
      errBox.classList.add('hidden');

      const to = [
        ...Array.from(body.querySelectorAll('.bm-to-chk:checked')).map((el) => el.value),
        ...body
          .querySelector('#bmExtraTo')
          .value.split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      ];
      const cc = [
        ...Array.from(body.querySelectorAll('.bm-cc-chk:checked')).map((el) => el.value),
        ...body
          .querySelector('#bmExtraCc')
          .value.split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      ];

      if (to.length === 0) {
        errBox.textContent = 'Debe seleccionar o ingresar al menos un destinatario (Para).';
        errBox.classList.remove('hidden');
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Enviando...';

      try {
        const res = await apiRequest('/api/legajos/enviar-lote', {
          method: 'POST',
          body: {
            legajo_ids: createdLegajos.map((l) => l.id),
            asunto: body.querySelector('#bmAsunto').value.trim(),
            to,
            cc,
            cuerpo: body.querySelector('#bmCuerpo').value,
            completar_ids: Array.from(body.querySelectorAll('.bm-comp-chk:checked')).map((el) =>
              Number(el.value)
            )
          }
        });
        closeModal();
        showToast(res.message || 'Enviando lote de legajos en segundo plano...', 'info');
        if (window.trackBackgroundJob) window.trackBackgroundJob(res.job);
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Enviar Todos por Correo';
      }
    });
  }

  function renderBatchResult(job) {
    const resultCard = document.getElementById('cmResultCard');
    resultCard.classList.remove('hidden');

    if (job.status === 'error') {
      resultCard.innerHTML = `<div class="alert alert-error">${escapeHtml(job.message)}</div>`;
      return;
    }

    const created = (job.data && job.data.legajos) || [];
    resultCard.innerHTML = `
      <div class="card-header">
        <h3>Legajos Creados y Optimizados (${created.length})</h3>
        ${
          created.length > 0
            ? '<button type="button" id="cmSendAllBtn" class="btn btn-primary">Enviar todos por correo</button>'
            : ''
        }
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Colegio</th>
              <th>Proveedor</th>
              <th>N° Factura</th>
              <th>PDF Consolidado</th>
              <th>Peso</th>
              <th>Acción</th>
            </tr>
          </thead>
          <tbody>
            ${created
              .map(
                (l) => `
              <tr>
                <td>#${l.id}</td>
                <td>${escapeHtml(l.colegio_nombre)}</td>
                <td>${escapeHtml(l.proveedor_nombre)}</td>
                <td>${escapeHtml(l.numero_factura || 'SIN FACTURA')}</td>
                <td>${escapeHtml(l.archivo_consolidado_nombre)}</td>
                <td class="col-nowrap">${formatBytes(l.consolidado_peso_bytes)}</td>
                <td>
                  <button type="button" class="btn btn-outline btn-sm cm-open-legajo-btn" data-id="${l.id}">Ver Legajo</button>
                </td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    document.getElementById('cmSendAllBtn')?.addEventListener('click', () => {
      openBatchMailModal(created);
    });
    resultCard.querySelectorAll('.cm-open-legajo-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigate('legajo-detalle', { legajoId: Number(btn.dataset.id) });
      });
    });
  }

  const dropzone = document.getElementById('cmDropzone');
  const fileInput = document.getElementById('cmFileInput');

  dropzone.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    addFiles(fileInput.files);
    fileInput.value = '';
  });
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
  });

  document.getElementById('cmBackBtn').addEventListener('click', () => navigate('legajos'));

  document.getElementById('cmBulkColegio').addEventListener('change', (e) => {
    if (!e.target.value) return;
    items.forEach((it) => { it.colegioId = e.target.value; });
    renderTable();
  });

  document.getElementById('cmBulkEstado').addEventListener('change', (e) => {
    if (!e.target.value) return;
    items.forEach((it) => { it.estado = e.target.value; });
    renderTable();
  });

  document.getElementById('cmClearBtn').addEventListener('click', () => {
    items = [];
    renderTable();
  });

  const listContainer = document.getElementById('cmCardsList');
  listContainer.addEventListener('change', (e) => {
    const idx = Number(e.target.dataset.idx);
    if (Number.isNaN(idx) || !items[idx]) return;
    if (e.target.classList.contains('cm-colegio')) items[idx].colegioId = e.target.value;
    if (e.target.classList.contains('cm-proveedor')) {
      items[idx].proveedorId = e.target.value;
      renderTable();
    }
    if (e.target.classList.contains('cm-fecha')) items[idx].fecha = e.target.value;
    if (e.target.classList.contains('cm-estado')) items[idx].estado = e.target.value;
  });

  listContainer.addEventListener('input', (e) => {
    const idx = Number(e.target.dataset.idx);
    if (Number.isNaN(idx) || !items[idx]) return;
    if (e.target.classList.contains('cm-factura')) items[idx].numeroFactura = e.target.value;
  });

  listContainer.addEventListener('click', (e) => {
    const removeBtn = e.target.closest('.cm-remove-btn');
    if (removeBtn) {
      items.splice(Number(removeBtn.dataset.idx), 1);
      renderTable();
      return;
    }

    const createProvBtn = e.target.closest('.cm-create-prov-btn');
    if (createProvBtn) {
      const idx = Number(createProvBtn.dataset.idx);
      const item = items[idx];
      const modalBody = openModal(
        'Crear Proveedor',
        `
        <form id="cmQuickProvForm" class="form-stack">
          <div class="form-group">
            <label for="cmQpNombre">Nombre / Razón Social *</label>
            <input id="cmQpNombre" type="text" value="${escapeHtml(item.proveedorRaw || '')}" required>
          </div>
          <div class="form-group">
            <label for="cmQpRut">RUT (opcional)</label>
            <input id="cmQpRut" type="text" placeholder="76.123.456-7">
          </div>
          <button type="submit" class="btn btn-primary">Crear y Seleccionar</button>
        </form>
      `
      );
      modalBody.querySelector('#cmQuickProvForm').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
          const res = await apiRequest('/api/proveedores', {
            method: 'POST',
            body: {
              nombre: document.getElementById('cmQpNombre').value,
              rut: document.getElementById('cmQpRut').value
            }
          });
          const created = res.data;
          proveedores.unshift(created);
          const normCreated = normalizeText(created.nombre);
          items.forEach((it) => {
            if (!it.proveedorId && it.proveedorRaw && normalizeText(it.proveedorRaw) === normCreated) {
              it.proveedorId = String(created.id);
            }
          });
          items[idx].proveedorId = String(created.id);
          closeModal();
          showToast(`Proveedor "${created.nombre}" creado y seleccionado.`, 'success');
          renderTable();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  });

  document.getElementById('cmSubmitBtn').addEventListener('click', async () => {
    for (const it of items) {
      if (!it.colegioId || !it.proveedorId || !it.fecha) {
        showToast(`Completa Colegio, Proveedor y Fecha para "${it.file.name}".`, 'error');
        return;
      }
    }

    const btn = document.getElementById('cmSubmitBtn');
    btn.disabled = true;
    btn.textContent = 'Enviando...';

    try {
      const formData = new FormData();
      const metadata = items.map((it) => ({
        colegio_id: Number(it.colegioId),
        proveedor_id: Number(it.proveedorId),
        numero_factura: it.numeroFactura,
        fecha: it.fecha,
        estado: it.estado
      }));
      items.forEach((it) => formData.append('archivos', it.file));
      formData.append('metadata', JSON.stringify(metadata));

      const res = await apiRequest('/api/legajos/carga-masiva', {
        method: 'POST',
        body: formData
      });
      activeJobId = res.job.id;
      items = [];
      renderTable();
      const resultCard = document.getElementById('cmResultCard');
      resultCard.classList.remove('hidden');
      resultCard.innerHTML = '<div class="loading-box">Creando y optimizando legajos en segundo plano...</div>';
      showToast(res.message, 'info');
      if (window.trackBackgroundJob) window.trackBackgroundJob(res.job);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Crear y Optimizar Legajos';
    }
  });
}
