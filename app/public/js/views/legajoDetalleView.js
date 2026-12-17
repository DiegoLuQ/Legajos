import { apiRequest } from '../api.js';
import {
  closeModal,
  escapeHtml,
  estadoBadgeHtml,
  formatBytes,
  formatDate,
  openModal,
  showToast
} from '../utils.js';

function formatDateTime(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('es-CL');
}

function parseJsonList(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [String(raw)];
  } catch {
    return [String(raw)];
  }
}

export async function renderLegajoDetalle(container, { legajoId, navigate, user }) {
  const canWrite = user.rol === 'admin' || user.rol === 'digitador';
  container.innerHTML = '<div class="loading-box">Cargando legajo...</div>';

  if (window.__legajoJobListener) {
    window.removeEventListener('legajo-job-finished', window.__legajoJobListener);
  }
  window.__legajoJobListener = (e) => {
    const job = e.detail;
    if (
      job &&
      Number(job.legajoId) === Number(legajoId) &&
      window.getCurrentViewName &&
      window.getCurrentViewName() === 'legajo-detalle'
    ) {
      renderLegajoDetalle(container, { legajoId, navigate, user });
    }
  };
  window.addEventListener('legajo-job-finished', window.__legajoJobListener);

  const [legajoRes, catRes, colegiosRes, provRes, enviosRes] = await Promise.all([
    apiRequest(`/api/legajos/${legajoId}`),
    apiRequest('/api/categorias?activas=1'),
    apiRequest('/api/colegios'),
    apiRequest('/api/proveedores'),
    apiRequest(`/api/legajos/${legajoId}/envios`)
  ]);

  let legajo = legajoRes.data;
  let docs = legajo.documentos || [];
  let enviosResumen = legajo.envios_resumen || {
    total_docs: docs.length,
    enviados_count: 0,
    pendientes_envio_count: docs.length,
    tiene_envios_previos: false
  };
  let envios = enviosRes.data || [];
  const categorias = catRes.data || [];
  const colegios = colegiosRes.data || [];
  const proveedores = provRes.data || [];

  let uploadQueue = [];

  function renderDocsRowsHtml() {
    if (docs.length === 0) {
      return `<tr><td colspan="${canWrite ? 8 : 7}" style="text-align:center;color:var(--text-muted);">Aún no hay documentos en este legajo.</td></tr>`;
    }
    return docs
      .map(
        (d, index) => `
      <tr>
        ${
          canWrite
            ? `<td class="col-nowrap" style="text-align:center;">
                ${
                  !d.enviado
                    ? `<input type="checkbox" class="doc-select-chk" data-id="${d.id}" style="width:auto;" title="Seleccionar para enviar">`
                    : `<input type="checkbox" disabled style="width:auto;opacity:0.4;" title="Documento ya enviado">`
                }
              </td>`
            : ''
        }
        <td class="col-nowrap">#${index + 1}</td>
        <td class="col-nowrap"><span class="badge badge-info">${escapeHtml(d.categoria_nombre)}</span></td>
        <td style="min-width:200px;max-width:340px;overflow-wrap:anywhere;">
          <div style="font-weight:600;">${escapeHtml(d.nombre_archivo_prefijado)}</div>
          <small style="color:var(--text-muted);">Original: ${escapeHtml(d.nombre_original)}</small>
        </td>
        <td class="col-nowrap">${d.tipo_original === 'pdf' ? 'PDF' : 'Imagen (WebP)'}</td>
        <td class="col-nowrap">${formatBytes(d.peso_original_bytes)} → <strong>${formatBytes(d.peso_optimizado_bytes)}</strong></td>
        <td class="col-nowrap">
          ${
            d.enviado
              ? `<span class="badge badge-completo" title="Enviado el ${escapeHtml(formatDateTime(d.ultimo_envio_at))}">Enviado</span>`
              : '<span class="badge badge-pendiente">Sin enviar</span>'
          }
        </td>
        <td class="actions-cell">
          <button type="button" class="btn btn-outline btn-sm doc-preview-btn"
            data-id="${d.id}"
            data-type="${escapeHtml(d.tipo_original)}"
            data-name="${escapeHtml(d.nombre_archivo_prefijado)}">Ver</button>
          <a class="btn btn-outline btn-sm" href="/api/documentos/${d.id}/archivo?download=1">Descargar</a>
          ${
            canWrite
              ? `<button type="button" class="btn btn-primary btn-sm doc-send-btn" data-id="${d.id}">Enviar</button>
                 <button type="button" class="btn btn-danger btn-sm doc-del-btn" data-id="${d.id}" data-enviado="${d.enviado ? '1' : '0'}">Eliminar</button>`
              : ''
          }
        </td>
      </tr>`
      )
      .join('');
  }

  function renderEnviosRowsHtml() {
    if (envios.length === 0) {
      return '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);">Aún no se han realizado envíos por correo para este legajo.</td></tr>';
    }
    return envios
      .map((ev) => {
        const toArr = parseJsonList(ev.destinatarios_to);
        const ccArr = parseJsonList(ev.destinatarios_cc);
        const docNames = (ev.documentos || []).map((d) => d.nombre_documento).join(', ');
        return `
      <tr>
        <td class="col-nowrap">${escapeHtml(formatDateTime(ev.created_at))}</td>
        <td class="col-nowrap">${escapeHtml(ev.usuario_nombre)}</td>
        <td class="col-nowrap">
          <span class="badge ${ev.tipo_envio === 'completo' ? 'badge-info' : 'badge-warning'}">
            ${ev.tipo_envio === 'parcial' ? 'Parcial' : ev.tipo_envio === 'individual' ? 'Individual' : 'Completo'}
          </span>
        </td>
        <td style="min-width:220px;max-width:340px;overflow-wrap:anywhere;">
          <div style="font-weight:600;">${escapeHtml(ev.asunto)}</div>
          <small style="color:var(--text-muted);">${escapeHtml(ev.nombre_archivo_enviado)}</small>
        </td>
        <td style="min-width:180px;overflow-wrap:anywhere;">
          <div><strong>Para:</strong> ${escapeHtml(toArr.join(', '))}</div>
          ${ccArr.length > 0 ? `<small style="color:var(--text-muted);"><strong>CC:</strong> ${escapeHtml(ccArr.join(', '))}</small>` : ''}
        </td>
        <td class="col-nowrap" title="${escapeHtml(docNames)}">${(ev.documentos || []).length} doc(s)</td>
        <td class="col-nowrap">${formatBytes(ev.peso_bytes)}</td>
        <td class="col-nowrap">
          ${
            ev.estado === 'enviado'
              ? '<span class="badge badge-completo">Enviado</span>'
              : `<span class="badge badge-danger" style="background:var(--danger-soft);color:var(--danger);" title="${escapeHtml(ev.error_detalle || '')}">Error</span>`
          }
        </td>
      </tr>`;
      })
      .join('');
  }

  async function refreshDynamicSections() {
    try {
      const [newLegRes, newEnvRes] = await Promise.all([
        apiRequest(`/api/legajos/${legajoId}`),
        apiRequest(`/api/legajos/${legajoId}/envios`)
      ]);
      legajo = newLegRes.data;
      docs = legajo.documentos || [];
      enviosResumen = legajo.envios_resumen || {
        total_docs: docs.length,
        enviados_count: 0,
        pendientes_envio_count: docs.length,
        tiene_envios_previos: false
      };
      envios = newEnvRes.data || [];

      const estadoSel = document.getElementById('quickEstadoSelect');
      if (estadoSel) estadoSel.value = legajo.estado;

      const badgeEl = document.getElementById('enviosResumenBadge');
      if (badgeEl) {
        badgeEl.textContent = `Envíos: ${enviosResumen.enviados_count} enviados / ${enviosResumen.pendientes_envio_count} pendientes de envío`;
      }

      const reunirEl = document.getElementById('reunirAlert');
      if (reunirEl) {
        reunirEl.classList.toggle('hidden', !legajo.consolidado_desactualizado);
      }

      const docsTitle = document.getElementById('docsCountTitle');
      if (docsTitle) docsTitle.textContent = `Documentos del Legajo (${docs.length})`;

      const docsBtns = document.getElementById('docsActionButtons');
      if (docsBtns && canWrite) {
        docsBtns.classList.toggle('hidden', docs.length === 0);
      }

      const docsBody = document.getElementById('docsTableBody');
      if (docsBody) docsBody.innerHTML = renderDocsRowsHtml();
      updateSelectedDocsUI();

      const envTitle = document.getElementById('enviosCountTitle');
      if (envTitle) envTitle.textContent = `Historial de Envíos (${envios.length})`;

      const envBody = document.getElementById('enviosTableBody');
      if (envBody) envBody.innerHTML = renderEnviosRowsHtml();
    } catch {
      // ignore transient refresh error
    }
  }

  if (window.__legajoJobListener) {
    window.removeEventListener('legajo-job-finished', window.__legajoJobListener);
  }
  window.__legajoJobListener = (e) => {
    const job = e.detail;
    if (
      job &&
      Number(job.legajoId) === Number(legajoId) &&
      window.getCurrentViewName &&
      window.getCurrentViewName() === 'legajo-detalle'
    ) {
      refreshDynamicSections();
    }
  };
  window.addEventListener('legajo-job-finished', window.__legajoJobListener);

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 style="margin-bottom:0.25rem;">
            Legajo #${legajo.id} — ${escapeHtml(legajo.colegio_nombre)}
          </h3>
          <div style="font-size:0.9rem;color:var(--text-muted);">
            Proveedor: <strong>${escapeHtml(legajo.proveedor_nombre)}</strong>
            ${legajo.proveedor_rut ? `(${escapeHtml(legajo.proveedor_rut)})` : ''} |
            Factura: <strong>${escapeHtml(legajo.numero_factura || 'SIN FACTURA')}</strong> |
            Fecha: <strong>${formatDate(legajo.fecha)}</strong>
          </div>
          <div style="margin-top:0.35rem;font-size:0.86rem;">
            <span id="enviosResumenBadge" class="badge badge-info">
              Envíos: ${enviosResumen.enviados_count} enviados / ${enviosResumen.pendientes_envio_count} pendientes de envío
            </span>
          </div>
          ${
            legajo.observaciones
              ? `<div style="margin-top:0.35rem;font-size:0.86rem;color:var(--text-muted);">Obs: ${escapeHtml(legajo.observaciones)}</div>`
              : ''
          }
        </div>
        <div class="actions-cell">
          ${
            canWrite
              ? `
            <select id="quickEstadoSelect" style="width:auto;">
              <option value="pendiente" ${legajo.estado === 'pendiente' ? 'selected' : ''}>Pendiente</option>
              <option value="completo" ${legajo.estado === 'completo' ? 'selected' : ''}>Completo</option>
            </select>
            <button type="button" id="editMetaBtn" class="btn btn-outline btn-sm">Editar Datos</button>
          `
              : estadoBadgeHtml(legajo.estado)
          }
          <button type="button" id="backToListBtn" class="btn btn-outline btn-sm">Volver al listado</button>
        </div>
      </div>

      <div id="reunirAlert" class="alert alert-warning ${legajo.consolidado_desactualizado ? '' : 'hidden'}">
        Se agregaron o eliminaron documentos desde la última consolidación. Presiona <strong>"Unir todo en Legajo PDF"</strong> para actualizar el archivo consolidado.
      </div>
    </div>

    ${
      canWrite
        ? `
    <div class="card">
      <div class="card-header">
        <h3>Subir Documentos y Evidencias</h3>
        <span style="font-size:0.82rem;color:var(--text-muted);">PDF, JPG, JPEG o PNG (máx. 25 MB c/u, hasta 20 archivos)</span>
      </div>
      <div id="dropzone" class="dropzone">
        <strong>Arrastra archivos aquí o haz clic para seleccionar</strong>
        <div style="font-size:0.85rem;color:var(--text-muted);margin-top:0.35rem;">
          Los archivos se optimizarán automáticamente antes de guardarse.
        </div>
        <input id="fileInput" type="file" multiple accept=".pdf,.jpg,.jpeg,.png" class="hidden">
      </div>
      <div id="queueContainer" class="hidden">
        <div id="queueList" class="queue-list"></div>
        <div class="actions-cell" style="margin-top:1rem;">
          <button type="button" id="uploadQueueBtn" class="btn btn-primary">Subir y Optimizar Archivos</button>
          <button type="button" id="clearQueueBtn" class="btn btn-outline">Limpiar cola</button>
        </div>
      </div>
    </div>`
        : ''
    }

    <div class="card">
      <div class="card-header">
        <h3 id="docsCountTitle">Documentos del Legajo (${docs.length})</h3>
        <div id="docsActionButtons" class="actions-cell ${canWrite && docs.length > 0 ? '' : 'hidden'}">
          ${
            canWrite
              ? `
              <button type="button" id="sendSelectedDocsBtn" class="btn btn-primary hidden">Enviar seleccionados (0)</button>
              <button type="button" id="openSendMailBtn" class="btn btn-primary">Enviar por correo</button>
              <button type="button" id="openConsolidateBtn" class="btn btn-success">Unir todo en Legajo PDF</button>
            `
              : ''
          }
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              ${canWrite ? '<th style="width:36px;text-align:center;"><input type="checkbox" id="selectAllPendingDocsChk" style="width:auto;" title="Seleccionar todos los Sin enviar"></th>' : ''}
              <th>Orden</th>
              <th>Categoría</th>
              <th>Archivo</th>
              <th>Tipo</th>
              <th>Optimización</th>
              <th>Envío</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody id="docsTableBody">
            ${renderDocsRowsHtml()}
          </tbody>
        </table>
      </div>
    </div>

    ${
      legajo.archivo_consolidado_nombre
        ? `
    <div class="card">
      <div class="card-header">
        <div>
          <h3>Legajo Consolidado</h3>
          <small style="color:var(--text-muted);">
            ${escapeHtml(legajo.archivo_consolidado_nombre)} (${formatBytes(legajo.consolidado_peso_bytes)})
          </small>
        </div>
        <a class="btn btn-success" href="/api/legajos/${legajo.id}/consolidado?download=1">Descargar Legajo Completo</a>
      </div>
      <iframe class="pdf-iframe" src="/api/legajos/${legajo.id}/consolidado?t=${Date.now()}" title="Vista previa legajo consolidado"></iframe>
    </div>`
        : ''
    }

    <div class="card">
      <div class="card-header">
        <h3 id="enviosCountTitle">Historial de Envíos (${envios.length})</h3>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Usuario</th>
              <th>Tipo</th>
              <th>Asunto / Archivo</th>
              <th>Destinatarios</th>
              <th>Docs</th>
              <th>Peso</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody id="enviosTableBody">
            ${renderEnviosRowsHtml()}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('backToListBtn').addEventListener('click', () => navigate('legajos'));

  document.getElementById('quickEstadoSelect')?.addEventListener('change', async (e) => {
    try {
      await apiRequest(`/api/legajos/${legajo.id}/estado`, {
        method: 'PATCH',
        body: { estado: e.target.value }
      });
      showToast('Estado actualizado.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('editMetaBtn')?.addEventListener('click', () => {
    const fechaVal = String(legajo.fecha || '').slice(0, 10);
    const body = openModal(
      `Editar Datos Legajo #${legajo.id}`,
      `
      <form id="editMetaForm" class="form-stack">
        <div class="form-grid">
          <div class="form-group">
            <label for="emColegio">Colegio</label>
            <select id="emColegio" required>
              ${colegios
                .map(
                  (c) =>
                    `<option value="${c.id}" ${c.id === legajo.colegio_id ? 'selected' : ''}>${escapeHtml(c.nombre)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="emFecha">Fecha</label>
            <input id="emFecha" type="date" value="${escapeHtml(fechaVal)}" required>
          </div>
        </div>
        <div class="form-group">
          <label for="emProveedor">Proveedor</label>
          <select id="emProveedor" required>
            ${proveedores
              .filter((p) => p.activo || p.id === legajo.proveedor_id)
              .map(
                (p) =>
                  `<option value="${p.id}" ${p.id === legajo.proveedor_id ? 'selected' : ''}>${escapeHtml(p.nombre)}${p.activo ? '' : ' (Inactivo)'}</option>`
              )
              .join('')}
          </select>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label for="emFactura">N° de Factura</label>
            <input id="emFactura" type="text" value="${escapeHtml(legajo.numero_factura || '')}">
          </div>
          <div class="form-group">
            <label for="emEstado">Estado</label>
            <select id="emEstado">
              <option value="pendiente" ${legajo.estado === 'pendiente' ? 'selected' : ''}>Pendiente</option>
              <option value="completo" ${legajo.estado === 'completo' ? 'selected' : ''}>Completo</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label for="emObs">Observaciones</label>
          <textarea id="emObs" rows="2">${escapeHtml(legajo.observaciones || '')}</textarea>
        </div>
        <button type="submit" class="btn btn-primary">Guardar Cambios</button>
      </form>
    `
    );

    body.querySelector('#editMetaForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiRequest(`/api/legajos/${legajo.id}`, {
          method: 'PUT',
          body: {
            colegio_id: document.getElementById('emColegio').value,
            proveedor_id: document.getElementById('emProveedor').value,
            numero_factura: document.getElementById('emFactura').value,
            fecha: document.getElementById('emFecha').value,
            estado: document.getElementById('emEstado').value,
            observaciones: document.getElementById('emObs').value
          }
        });
        closeModal();
        showToast('Datos actualizados.', 'success');
        renderLegajoDetalle(container, { legajoId, navigate, user });
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  // Upload queue logic
  if (canWrite) {
    const dropzone = document.getElementById('dropzone');
    const fileInput = document.getElementById('fileInput');
    const queueContainer = document.getElementById('queueContainer');
    const queueList = document.getElementById('queueList');

    function renderQueue() {
      if (uploadQueue.length === 0) {
        queueContainer.classList.add('hidden');
        queueList.innerHTML = '';
        return;
      }
      queueContainer.classList.remove('hidden');
      const defaultCatId = categorias[0] ? categorias[0].id : '';
      queueList.innerHTML = uploadQueue
        .map(
          (item, idx) => `
          <div class="queue-item">
            <div>
              <strong>${escapeHtml(item.file.name)}</strong>
              <div style="font-size:0.8rem;color:var(--text-muted);">${formatBytes(item.file.size)}</div>
            </div>
            <select class="queue-cat-select" data-idx="${idx}">
              ${categorias
                .map(
                  (c) =>
                    `<option value="${c.id}" ${Number(item.categoriaId || defaultCatId) === c.id ? 'selected' : ''}>${escapeHtml(c.nombre)}</option>`
                )
                .join('')}
            </select>
            <button type="button" class="btn btn-outline btn-sm queue-remove-btn" data-idx="${idx}">Quitar</button>
          </div>`
        )
        .join('');

      queueList.querySelectorAll('.queue-cat-select').forEach((sel) => {
        sel.addEventListener('change', () => {
          uploadQueue[Number(sel.dataset.idx)].categoriaId = Number(sel.value);
        });
      });

      queueList.querySelectorAll('.queue-remove-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          uploadQueue.splice(Number(btn.dataset.idx), 1);
          renderQueue();
        });
      });
    }

    function addFilesToQueue(fileList) {
      const defaultCatId = categorias[0] ? categorias[0].id : null;
      for (const file of fileList) {
        if (uploadQueue.length >= 20) {
          showToast('Máximo 20 archivos por carga.', 'error');
          break;
        }
        uploadQueue.push({ file, categoriaId: defaultCatId });
      }
      renderQueue();
    }

    dropzone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      addFilesToQueue(fileInput.files);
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
      if (e.dataTransfer.files.length > 0) {
        addFilesToQueue(e.dataTransfer.files);
      }
    });

    document.getElementById('clearQueueBtn').addEventListener('click', () => {
      uploadQueue = [];
      renderQueue();
    });

    document.getElementById('uploadQueueBtn').addEventListener('click', async () => {
      if (uploadQueue.length === 0) return;
      const btn = document.getElementById('uploadQueueBtn');
      btn.disabled = true;
      btn.textContent = 'Optimizando y subiendo...';

      try {
        const formData = new FormData();
        const cats = [];
        for (const item of uploadQueue) {
          formData.append('archivos', item.file);
          cats.push(item.categoriaId);
        }
        formData.append('categorias', JSON.stringify(cats));

        const res = await apiRequest(`/api/legajos/${legajo.id}/documentos`, {
          method: 'POST',
          body: formData
        });
        uploadQueue = [];
        renderQueue();
        btn.disabled = false;
        btn.textContent = 'Subir y Optimizar Archivos';
        showToast(res.message || 'Optimizando archivos en segundo plano...', 'info');
        if (window.trackBackgroundJob) window.trackBackgroundJob(res.job);
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Subir y Optimizar Archivos';
      }
    });
  }

  function getSelectedPendingIds() {
    return Array.from(document.querySelectorAll('.doc-select-chk:checked')).map((el) =>
      Number(el.dataset.id)
    );
  }

  function updateSelectedDocsUI() {
    const selectedIds = getSelectedPendingIds();
    const sendSelBtn = document.getElementById('sendSelectedDocsBtn');
    if (sendSelBtn) {
      if (selectedIds.length > 0) {
        sendSelBtn.textContent = `Enviar seleccionados (${selectedIds.length})`;
        sendSelBtn.classList.remove('hidden');
      } else {
        sendSelBtn.classList.add('hidden');
      }
    }
    const allPendingChks = document.querySelectorAll('.doc-select-chk');
    const selectAllChk = document.getElementById('selectAllPendingDocsChk');
    if (selectAllChk) {
      selectAllChk.disabled = allPendingChks.length === 0;
      selectAllChk.checked =
        allPendingChks.length > 0 && selectedIds.length === allPendingChks.length;
    }
  }

  document.getElementById('selectAllPendingDocsChk')?.addEventListener('change', (e) => {
    const checked = e.target.checked;
    document.querySelectorAll('.doc-select-chk').forEach((chk) => {
      chk.checked = checked;
    });
    updateSelectedDocsUI();
  });

  // Preview, Send & Delete individual docs (event delegation for seamless in-place refresh)
  const docsTableBodyEl = document.getElementById('docsTableBody');
  docsTableBodyEl?.addEventListener('change', (e) => {
    if (e.target.classList.contains('doc-select-chk')) {
      updateSelectedDocsUI();
    }
  });
  updateSelectedDocsUI();

  docsTableBodyEl?.addEventListener('click', async (e) => {
    const previewBtn = e.target.closest('.doc-preview-btn');
    if (previewBtn) {
      const id = previewBtn.dataset.id;
      const type = previewBtn.dataset.type;
      const name = previewBtn.dataset.name;
      const url = `/api/documentos/${id}/archivo?t=${Date.now()}`;

      if (type === 'pdf') {
        openModal(
          `Vista Previa: ${name}`,
          `<iframe class="pdf-iframe" src="${url}" title="Vista previa documento"></iframe>`,
          { large: true }
        );
      } else {
        openModal(
          `Vista Previa: ${name}`,
          `<img class="img-preview" src="${url}" alt="${escapeHtml(name)}">`,
          { large: true }
        );
      }
      return;
    }

    const sendBtn = e.target.closest('.doc-send-btn');
    if (sendBtn) {
      const docId = Number(sendBtn.dataset.id);
      const doc = docs.find((d) => d.id === docId);
      if (doc) openSendMailModal({ docIndividual: doc });
      return;
    }

    const delBtn = e.target.closest('.doc-del-btn');
    if (delBtn) {
      const docId = Number(delBtn.dataset.id);
      const wasSent = delBtn.dataset.enviado === '1';
      const msg = wasSent
        ? 'ATENCIÓN: Este documento ya fue enviado en un correo histórico. Si lo eliminas, el historial conservará su nombre pero el legajo volverá a Pendiente. ¿Continuar?'
        : '¿Eliminar este documento del legajo?';
      if (!window.confirm(msg)) return;
      try {
        await apiRequest(`/api/documentos/${docId}`, { method: 'DELETE' });
        showToast('Documento eliminado.', 'success');
        await refreshDynamicSections();
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });

  // Unified Send Email Modal (legajo completo/parcial, seleccionados o documento individual)
  async function openSendMailModal({ docIndividual = null, selectedDocIds = null } = {}) {
    const isCustomSelection = Array.isArray(selectedDocIds) && selectedDocIds.length > 0;
    const selectedDocsList = isCustomSelection
      ? docs.filter((d) => selectedDocIds.includes(d.id))
      : [];

    const destRes = await apiRequest('/api/destinatarios/activos');
    const destinatarios = destRes.data || [];
    const grupos = destRes.grupos || [];
    const toGroup = destinatarios.filter((d) => d.tipo === 'TO');
    const ccGroup = destinatarios.filter((d) => d.tipo === 'CC');

    const hasPending = enviosResumen.pendientes_envio_count > 0;
    const hasSent = enviosResumen.enviados_count > 0;
    const defaultTipo = docIndividual
      ? 'individual'
      : isCustomSelection
        ? 'parcial'
        : hasPending && hasSent
          ? 'parcial'
          : legajo.archivo_consolidado_ruta
            ? 'completo'
            : 'parcial';

    const baseSubject = legajo.nomenclatura_preview?.subject || `FACEL - ${legajo.proveedor_nombre}`;
    const fullSubject = baseSubject.replace(/ - COMPLEMENTO$/, '');
    const partialSubject = hasSent ? `${fullSubject} - COMPLEMENTO` : fullSubject;
    const individualSubject = docIndividual
      ? `FACEL - ${String(legajo.proveedor_nombre || '').toUpperCase()} - ${legajo.numero_factura || 'SIN FACTURA'} - ${legajo.colegio_nombre} - ${docIndividual.categoria_nombre}`
      : '';

    const fechaLegajoStr = formatDate(legajo.fecha);
    const fechaHoyStr = formatDate(new Date().toISOString().slice(0, 10));

    function buildDefaultBody(subjectStr, filenameStr) {
      const selectedSummary = isCustomSelection
        ? `- Documentos incluidos (${selectedDocsList.length}): ${selectedDocsList.map((d) => d.categoria_nombre).join(', ')}`
        : null;

      return [
        'Estimados,',
        '',
        `Se adjunta documentación correspondiente al Legajo #${legajo.id}:`,
        `- Colegio: ${legajo.colegio_nombre}`,
        `- Proveedor: ${legajo.proveedor_nombre}`,
        `- N° Factura: ${legajo.numero_factura || 'SIN FACTURA'}`,
        `- Fecha Legajo: ${fechaLegajoStr}`,
        docIndividual ? `- Documento: ${docIndividual.categoria_nombre} (${docIndividual.nombre_archivo_prefijado})` : null,
        selectedSummary,
        `- Archivo adjunto: ${filenameStr}`,
        '',
        'Saludos cordiales.'
      ]
        .filter((line) => line !== null)
        .join('\n');
    }

    const initialSubject =
      defaultTipo === 'individual'
        ? individualSubject
        : defaultTipo === 'parcial'
          ? partialSubject
          : fullSubject;
    const initialFilename = `${initialSubject}.pdf`;

    const modalTitle = docIndividual
      ? `Enviar Documento Individual (${docIndividual.categoria_nombre})`
      : isCustomSelection
        ? `Enviar ${selectedDocsList.length} Documento(s) Seleccionado(s)`
        : `Enviar Legajo #${legajo.id} por Correo`;

    const body = openModal(
      modalTitle,
      `
      <form id="sendMailForm" class="form-stack">
        ${
          !docIndividual && !isCustomSelection && !hasPending
            ? '<div class="alert alert-warning">Todos los documentos ya fueron enviados anteriormente. Este envío reenviará el legajo consolidado completo.</div>'
            : ''
        }

        ${
          docIndividual || isCustomSelection
            ? `<input type="hidden" id="smTipo" value="${docIndividual ? 'individual' : 'parcial'}">`
            : `
        <div class="form-group">
          <label for="smTipo">Modo de envío</label>
          <select id="smTipo">
            ${
              hasPending
                ? `<option value="parcial" ${defaultTipo === 'parcial' ? 'selected' : ''}>
                    Enviar solo documentos pendientes (${enviosResumen.pendientes_envio_count})
                  </option>`
                : ''
            }
            <option value="completo" ${defaultTipo === 'completo' ? 'selected' : ''}>
              Enviar legajo consolidado completo (${docs.length} docs)
            </option>
          </select>
          <small id="smConsolidadoWarn" class="hidden" style="color:var(--danger);font-weight:600;"></small>
        </div>`
        }

        <div class="form-grid">
          <div class="form-group">
            <label>Fecha</label>
            <input type="text" value="${escapeHtml(fechaHoyStr)} (Legajo: ${escapeHtml(fechaLegajoStr)})" readonly style="background:var(--surface-alt);">
          </div>
          <div class="form-group">
            <label>Archivo PDF adjunto</label>
            <input id="smFilePreview" type="text" value="${escapeHtml(initialFilename)}" readonly style="background:var(--surface-alt);">
          </div>
        </div>

        <div class="form-group">
          <label for="smAsuntoInput">Asunto del correo (editable)</label>
          <input id="smAsuntoInput" type="text" value="${escapeHtml(initialSubject)}" required>
        </div>

        ${
          grupos.length > 0
            ? `
        <div class="form-group">
          <label for="smGrupoSelect">Grupo de Correo</label>
          <select id="smGrupoSelect">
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
              ? '<small style="color:var(--text-muted);">No hay destinatarios TO configurados en Admin. Ingresa correos abajo.</small>'
              : `<div style="display:flex;flex-wrap:wrap;gap:0.65rem;">
                  ${toGroup
                    .map(
                      (d) => `
                    <label style="display:inline-flex;align-items:center;gap:0.35rem;font-weight:400;width:auto;">
                      <input type="checkbox" class="sm-to-chk" data-grupo="${d.grupo_id || ''}" value="${escapeHtml(d.email)}" checked style="width:auto;">
                      ${escapeHtml(d.nombre)} (${escapeHtml(d.email)})${d.grupo_nombre ? ` <small style="color:var(--text-muted);">[${escapeHtml(d.grupo_nombre)}]</small>` : ''}
                    </label>`
                    )
                    .join('')}
                </div>`
          }
          <input id="smExtraTo" type="text" placeholder="Correos adicionales Para (separados por coma)..." style="margin-top:0.4rem;">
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
                      <input type="checkbox" class="sm-cc-chk" data-grupo="${d.grupo_id || ''}" value="${escapeHtml(d.email)}" checked style="width:auto;">
                      ${escapeHtml(d.nombre)} (${escapeHtml(d.email)})${d.grupo_nombre ? ` <small style="color:var(--text-muted);">[${escapeHtml(d.grupo_nombre)}]</small>` : ''}
                    </label>`
                    )
                    .join('')}
                </div>`
              : ''
          }
          <input id="smExtraCc" type="text" placeholder="Correos adicionales CC (separados por coma)..." style="margin-top:0.4rem;">
        </div>

        <div class="form-group">
          <label for="smCuerpo">Cuerpo del correo (modificable)</label>
          <textarea id="smCuerpo" rows="7" required>${escapeHtml(buildDefaultBody(initialSubject, initialFilename))}</textarea>
        </div>

        <label style="display:inline-flex;align-items:center;gap:0.45rem;font-weight:600;width:auto;">
          <input id="smMarcarCompleto" type="checkbox" style="width:auto;">
          Marcar legajo como Completo al finalizar el envío
        </label>

        <div id="smErrorBox" class="alert alert-error hidden"></div>

        <div class="actions-cell">
          <button type="submit" id="smSubmitBtn" class="btn btn-primary">Enviar Correo Ahora</button>
        </div>
      </form>
    `
    );

    const grupoSelect = body.querySelector('#smGrupoSelect');
    function applyGrupoSelection() {
      if (!grupoSelect) return;
      const val = grupoSelect.value;
      body.querySelectorAll('.sm-to-chk, .sm-cc-chk').forEach((chk) => {
        if (val === 'ALL') {
          chk.checked = true;
        } else if (val === 'NONE') {
          chk.checked = false;
        } else {
          chk.checked = chk.dataset.grupo === val;
        }
      });
    }
    if (grupoSelect) {
      grupoSelect.addEventListener('change', applyGrupoSelection);
      applyGrupoSelection();
    }

    const tipoSelect = body.querySelector('#smTipo');
    const warnEl = body.querySelector('#smConsolidadoWarn');
    const submitBtn = body.querySelector('#smSubmitBtn');
    const errBox = body.querySelector('#smErrorBox');
    const asuntoInput = body.querySelector('#smAsuntoInput');
    const cuerpoInput = body.querySelector('#smCuerpo');
    const filePreview = body.querySelector('#smFilePreview');

    let userEditedAsunto = false;
    let userEditedCuerpo = false;
    asuntoInput.addEventListener('input', () => { userEditedAsunto = true; });
    cuerpoInput.addEventListener('input', () => { userEditedCuerpo = true; });

    function updateSendPreview() {
      if (docIndividual || isCustomSelection) return;
      const mode = tipoSelect.value;
      const subj = mode === 'parcial' ? partialSubject : fullSubject;
      const fname = `${subj}.pdf`;
      filePreview.value = fname;
      if (!userEditedAsunto) asuntoInput.value = subj;
      if (!userEditedCuerpo) cuerpoInput.value = buildDefaultBody(subj, fname);

      if (mode === 'completo' && !legajo.archivo_consolidado_ruta) {
        warnEl.textContent = 'Debes presionar "Unir todo en Legajo PDF" antes de enviar el legajo completo.';
        warnEl.classList.remove('hidden');
        submitBtn.disabled = true;
      } else if (mode === 'completo' && legajo.consolidado_desactualizado) {
        warnEl.textContent = 'El PDF consolidado está desactualizado (Re-unir pendiente). Re-úne los documentos antes de enviarlo completo.';
        warnEl.classList.remove('hidden');
        submitBtn.disabled = true;
      } else {
        warnEl.classList.add('hidden');
        submitBtn.disabled = false;
      }
    }

    if (!docIndividual && !isCustomSelection && tipoSelect) {
      tipoSelect.addEventListener('change', updateSendPreview);
      updateSendPreview();
    }

    body.querySelector('#sendMailForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      errBox.classList.add('hidden');

      const toChecked = Array.from(body.querySelectorAll('.sm-to-chk:checked')).map((el) => el.value);
      const toExtra = body
        .querySelector('#smExtraTo')
        .value.split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const to = [...toChecked, ...toExtra];

      const ccChecked = Array.from(body.querySelectorAll('.sm-cc-chk:checked')).map((el) => el.value);
      const ccExtra = body
        .querySelector('#smExtraCc')
        .value.split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const cc = [...ccChecked, ...ccExtra];

      if (to.length === 0) {
        errBox.textContent = 'Debe seleccionar o ingresar al menos un destinatario (Para).';
        errBox.classList.remove('hidden');
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Enviando correo...';

      try {
        const res = await apiRequest(`/api/legajos/${legajo.id}/enviar-correo`, {
          method: 'POST',
          body: {
            tipo_envio: tipoSelect.value,
            documento_id: docIndividual ? docIndividual.id : null,
            documento_ids: isCustomSelection ? selectedDocIds : undefined,
            asunto: asuntoInput.value.trim(),
            to,
            cc,
            cuerpo: cuerpoInput.value,
            marcar_completo: body.querySelector('#smMarcarCompleto').checked
          }
        });
        closeModal();
        showToast(res.message || 'Enviando correo en segundo plano...', 'info');
        if (window.trackBackgroundJob) window.trackBackgroundJob(res.job);
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Enviar Correo Ahora';
      }
    });
  }

  document.getElementById('sendSelectedDocsBtn')?.addEventListener('click', () => {
    const ids = getSelectedPendingIds();
    if (ids.length === 0) return;
    openSendMailModal({ selectedDocIds: ids });
  });

  document.getElementById('openSendMailBtn')?.addEventListener('click', () => {
    openSendMailModal({ docIndividual: null });
  });

  // Consolidate modal with Drag & Drop + Up/Down buttons
  document.getElementById('openConsolidateBtn')?.addEventListener('click', () => {
    let ordered = [...docs];

    const body = openModal(
      'Ordenar y Generar Legajo Consolidado',
      `
      <p style="margin-top:0;color:var(--text-muted);font-size:0.9rem;">
        Arrastra los documentos o usa las flechas para definir el orden exacto en el PDF final.
      </p>
      <div id="reorderList" class="reorder-list"></div>
      <div class="actions-cell">
        <button type="button" id="confirmConsolidateBtn" class="btn btn-success">Generar Legajo Consolidado</button>
      </div>
    `
    );

    const listEl = body.querySelector('#reorderList');
    let dragSrcIndex = null;

    function renderReorderList() {
      listEl.innerHTML = ordered
        .map(
          (d, idx) => `
          <div class="reorder-item" draggable="true" data-idx="${idx}">
            <div>
              <strong>${idx + 1}.</strong>
              <span class="badge badge-info">${escapeHtml(d.categoria_nombre)}</span>
              <span>${escapeHtml(d.nombre_archivo_prefijado)}</span>
            </div>
            <div class="actions-cell">
              <button type="button" class="btn btn-outline btn-sm move-up-btn" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
              <button type="button" class="btn btn-outline btn-sm move-down-btn" data-idx="${idx}" ${idx === ordered.length - 1 ? 'disabled' : ''}>↓</button>
            </div>
          </div>`
        )
        .join('');

      listEl.querySelectorAll('.move-up-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.dataset.idx);
          if (i > 0) {
            [ordered[i - 1], ordered[i]] = [ordered[i], ordered[i - 1]];
            renderReorderList();
          }
        });
      });

      listEl.querySelectorAll('.move-down-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.dataset.idx);
          if (i < ordered.length - 1) {
            [ordered[i + 1], ordered[i]] = [ordered[i], ordered[i + 1]];
            renderReorderList();
          }
        });
      });

      listEl.querySelectorAll('.reorder-item').forEach((row) => {
        row.addEventListener('dragstart', () => {
          dragSrcIndex = Number(row.dataset.idx);
          row.classList.add('dragging');
        });
        row.addEventListener('dragend', () => {
          row.classList.remove('dragging');
        });
        row.addEventListener('dragover', (e) => e.preventDefault());
        row.addEventListener('drop', (e) => {
          e.preventDefault();
          const targetIdx = Number(row.dataset.idx);
          if (dragSrcIndex !== null && dragSrcIndex !== targetIdx) {
            const [moved] = ordered.splice(dragSrcIndex, 1);
            ordered.splice(targetIdx, 0, moved);
            renderReorderList();
          }
        });
      });
    }

    renderReorderList();

    body.querySelector('#confirmConsolidateBtn').addEventListener('click', async () => {
      const btn = body.querySelector('#confirmConsolidateBtn');
      btn.disabled = true;
      btn.textContent = 'Generando PDF...';
      try {
        await apiRequest(`/api/legajos/${legajo.id}/consolidar`, {
          method: 'POST',
          body: { ordenIds: ordered.map((d) => d.id) }
        });
        closeModal();
        showToast('Legajo PDF consolidado correctamente.', 'success');
        renderLegajoDetalle(container, { legajoId, navigate, user });
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Generar Legajo Consolidado';
      }
    });
  });
}
