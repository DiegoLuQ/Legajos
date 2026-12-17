import { apiRequest } from '../api.js';
import {
  closeModal,
  escapeHtml,
  formatBytes,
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

function detectCategoryId(filename, categorias) {
  const norm = normalizeText(filename);
  const rules = [
    { keys: ['factura', 'fac_', 'fac-', 'fac '], pref: 'factura' },
    { keys: ['orden de compra', 'orden_de_compra', 'orden ', 'oc_', 'oc-'], pref: 'orden_de_compra' },
    { keys: ['acta', 'entrega'], pref: 'acta_entrega' },
    { keys: ['cotizacion', 'cotiz'], pref: 'cotizacion' },
    { keys: ['requerimiento', 'req_', 'req-'], pref: 'requerimiento' },
    { keys: ['evidencia', 'foto', 'imagen'], pref: 'evidencia_fotografica' },
    { keys: ['planificacion', 'planif'], pref: 'planificacion' }
  ];

  for (const rule of rules) {
    if (rule.keys.some((k) => norm.includes(k))) {
      const found = categorias.find((c) => normalizeText(c.prefijo) === rule.pref);
      if (found) return found.id;
    }
  }
  return categorias[0] ? categorias[0].id : null;
}

function analyzeLooseFiles(files, colegios, proveedores) {
  let detectedColegioId = '';
  let detectedFactura = '';
  let detectedProveedor = null;
  let suggestedProveedorName = '';

  const allNames = files.map((f) => normalizeText(f.name.replace(/\.[^.]+$/, '')));

  for (const name of allNames) {
    if (!detectedColegioId) {
      if (name.includes('macaya')) {
        const col = colegios.find((c) => normalizeText(c.nombre).includes('macaya'));
        if (col) detectedColegioId = String(col.id);
      } else if (name.includes('portales')) {
        const col = colegios.find((c) => normalizeText(c.nombre).includes('portales'));
        if (col) detectedColegioId = String(col.id);
      }
    }

    if (!detectedFactura) {
      const facMatch = name.match(/(?:factura|fac)[\s_-]*(?:n[°ºo]?[\s_-]*)?(\d{2,12})/i);
      if (facMatch) {
        detectedFactura = facMatch[1];
      }
    }

    if (!detectedProveedor) {
      detectedProveedor = proveedores.find((p) => {
        const pNorm = normalizeText(p.nombre);
        return pNorm.length >= 3 && name.includes(pNorm);
      });
    }

    if (!suggestedProveedorName) {
      const provMatch = name.match(/proveedor[\s_-]+([a-z0-9 ]{3,45}?)(?:\s+-|$)/i);
      if (provMatch) {
        suggestedProveedorName = provMatch[1].trim();
      }
    }
  }

  return {
    detectedColegioId,
    detectedFactura,
    detectedProveedor,
    suggestedProveedorName
  };
}

export async function renderNuevoLegajo(container, { navigate }) {
  container.innerHTML = '<div class="loading-box">Cargando formulario...</div>';

  const [colegiosRes, provRes, catRes] = await Promise.all([
    apiRequest('/api/colegios'),
    apiRequest('/api/proveedores?activos=1'),
    apiRequest('/api/categorias?activas=1')
  ]);

  const colegios = colegiosRes.data || [];
  let proveedores = provRes.data || [];
  const categorias = catRes.data || [];
  let selectedProveedorId = '';
  let looseQueue = [];

  container.innerHTML = `
    <div class="card" style="max-width: 860px;">
      <div class="card-header">
        <div>
          <h3>Autollenado Rápido desde Archivos Sueltos (Opcional)</h3>
          <small style="color:var(--text-muted);">
            Arrastra los archivos del legajo (ej. <code>Factura 2555 - proveedor libreria nene.pdf</code>) para detectar categoría, colegio, factura y proveedor.
          </small>
        </div>
      </div>

      <div id="nlDropzone" class="dropzone" style="padding:1.25rem 1rem;">
        <strong>Arrastra archivos sueltos aquí o haz clic para autollenar</strong>
        <div style="font-size:0.82rem;color:var(--text-muted);margin-top:0.25rem;">
          PDF, JPG, JPEG o PNG (máx. 25 MB c/u, hasta 20 archivos)
        </div>
        <input id="nlFileInput" type="file" multiple accept=".pdf,.jpg,.jpeg,.png" class="hidden">
      </div>

      <div id="nlQueueWrap" class="hidden" style="margin-top:0.85rem;">
        <div id="nlQueueList" class="queue-list"></div>
        <div style="margin-top:0.65rem;">
          <button type="button" id="nlClearQueueBtn" class="btn btn-outline btn-sm">Quitar archivos</button>
        </div>
      </div>
    </div>

    <div class="card" style="max-width: 860px;">
      <div class="card-header">
        <h3>Datos del Nuevo Legajo</h3>
        <button type="button" id="cancelNewLegajoBtn" class="btn btn-outline btn-sm">Volver</button>
      </div>

      <form id="nuevoLegajoForm" class="form-stack">
        <div class="form-grid">
          <div class="form-group">
            <label for="nlColegio">Colegio *</label>
            <select id="nlColegio" required>
              <option value="">Seleccione colegio...</option>
              ${colegios.map((c) => `<option value="${c.id}">${escapeHtml(c.nombre)}</option>`).join('')}
            </select>
          </div>

          <div class="form-group">
            <label for="nlFecha">Fecha *</label>
            <input id="nlFecha" type="date" value="${todayIsoDate()}" required>
          </div>
        </div>

        <div class="form-group">
          <label for="nlProveedorInput">Proveedor *</label>
          <div class="input-with-action">
            <div class="autocomplete-wrap">
              <input id="nlProveedorInput" type="text" placeholder="Buscar proveedor por nombre o RUT..." autocomplete="off" required>
              <div id="nlProveedorList" class="autocomplete-list hidden"></div>
            </div>
            <button type="button" id="quickNewProvBtn" class="btn btn-outline">+ Nuevo Proveedor</button>
          </div>
          <small id="nlProveedorSelectedHint" style="color: var(--text-muted);"></small>
          <div id="nlMissingProvWrap" class="hidden" style="margin-top:0.35rem;">
            <button type="button" id="nlCreateSuggestedProvBtn" class="btn btn-outline btn-sm" style="color:var(--amber);border-color:var(--amber);"></button>
          </div>
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label for="nlFactura">N° de Factura (opcional)</label>
            <input id="nlFactura" type="text" placeholder="Ej: 12345">
          </div>

          <div class="form-group">
            <label for="nlEstado">Estado inicial</label>
            <select id="nlEstado">
              <option value="pendiente" selected>Pendiente</option>
              <option value="completo">Completo</option>
            </select>
          </div>
        </div>

        <div class="form-group">
          <label for="nlObs">Observaciones (opcional)</label>
          <textarea id="nlObs" rows="2" placeholder="Notas o detalles adicionales..."></textarea>
        </div>

        <div class="actions-cell">
          <button type="submit" id="saveLegajoBtn" class="btn btn-primary">Guardar y Subir Documentos</button>
        </div>
      </form>
    </div>
  `;

  const provInput = document.getElementById('nlProveedorInput');
  const provList = document.getElementById('nlProveedorList');
  const provHint = document.getElementById('nlProveedorSelectedHint');
  const missingProvWrap = document.getElementById('nlMissingProvWrap');
  const createSuggestedBtn = document.getElementById('nlCreateSuggestedProvBtn');
  let suggestedProvName = '';

  function openQuickProvModal(prefillName = '') {
    const modalBody = openModal(
      'Nuevo Proveedor Rápido',
      `
      <form id="quickProvForm" class="form-stack">
        <div class="form-group">
          <label for="qpNombre">Nombre / Razón Social *</label>
          <input id="qpNombre" type="text" value="${escapeHtml(prefillName)}" required>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label for="qpRut">RUT (opcional)</label>
            <input id="qpRut" type="text" placeholder="76.123.456-7">
          </div>
          <div class="form-group">
            <label for="qpTel">Teléfono (opcional)</label>
            <input id="qpTel" type="text">
          </div>
        </div>
        <div class="form-group">
          <label for="qpEmail">Email (opcional)</label>
          <input id="qpEmail" type="email">
        </div>
        <button type="submit" class="btn btn-primary">Guardar Proveedor</button>
      </form>
    `
    );

    modalBody.querySelector('#quickProvForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await apiRequest('/api/proveedores', {
          method: 'POST',
          body: {
            nombre: document.getElementById('qpNombre').value,
            rut: document.getElementById('qpRut').value,
            telefono: document.getElementById('qpTel').value,
            email: document.getElementById('qpEmail').value
          }
        });
        const created = res.data;
        proveedores.unshift(created);
        selectedProveedorId = String(created.id);
        provInput.value = created.nombre;
        provHint.textContent = created.rut ? `RUT: ${created.rut}` : 'Proveedor seleccionado';
        missingProvWrap.classList.add('hidden');
        closeModal();
        showToast('Proveedor creado y seleccionado.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  function renderLooseQueue() {
    const wrap = document.getElementById('nlQueueWrap');
    const list = document.getElementById('nlQueueList');
    if (looseQueue.length === 0) {
      wrap.classList.add('hidden');
      list.innerHTML = '';
      return;
    }
    wrap.classList.remove('hidden');
    list.innerHTML = looseQueue
      .map(
        (item, idx) => `
      <div class="queue-item">
        <div>
          <strong>${escapeHtml(item.file.name)}</strong>
          <div style="font-size:0.78rem;color:var(--text-muted);">${formatBytes(item.file.size)}</div>
        </div>
        <select class="nl-cat-select" data-idx="${idx}">
          ${categorias
            .map(
              (c) =>
                `<option value="${c.id}" ${Number(item.categoriaId) === c.id ? 'selected' : ''}>${escapeHtml(c.nombre)}</option>`
            )
            .join('')}
        </select>
        <button type="button" class="btn btn-outline btn-sm nl-rem-btn" data-idx="${idx}">Quitar</button>
      </div>`
      )
      .join('');

    list.querySelectorAll('.nl-cat-select').forEach((sel) => {
      sel.addEventListener('change', () => {
        looseQueue[Number(sel.dataset.idx)].categoriaId = Number(sel.value);
      });
    });
    list.querySelectorAll('.nl-rem-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        looseQueue.splice(Number(btn.dataset.idx), 1);
        renderLooseQueue();
      });
    });
  }

  function addLooseFiles(fileList) {
    for (const file of fileList) {
      if (looseQueue.length >= 20) {
        showToast('Máximo 20 archivos por carga.', 'error');
        break;
      }
      looseQueue.push({
        file,
        categoriaId: detectCategoryId(file.name, categorias)
      });
    }
    renderLooseQueue();

    const analysis = analyzeLooseFiles(
      looseQueue.map((q) => q.file),
      colegios,
      proveedores
    );

    if (analysis.detectedColegioId && !document.getElementById('nlColegio').value) {
      document.getElementById('nlColegio').value = analysis.detectedColegioId;
    }
    if (analysis.detectedFactura && !document.getElementById('nlFactura').value) {
      document.getElementById('nlFactura').value = analysis.detectedFactura;
    }
    if (analysis.detectedProveedor && !selectedProveedorId) {
      selectedProveedorId = String(analysis.detectedProveedor.id);
      provInput.value = analysis.detectedProveedor.nombre;
      provHint.textContent = analysis.detectedProveedor.rut
        ? `RUT: ${analysis.detectedProveedor.rut}`
        : 'Proveedor detectado automáticamente';
      missingProvWrap.classList.add('hidden');
    } else if (!selectedProveedorId && analysis.suggestedProveedorName) {
      suggestedProvName = analysis.suggestedProveedorName;
      provInput.value = suggestedProvName;
      createSuggestedBtn.textContent = `Este proveedor no existe (${suggestedProvName}), ¿lo creamos?`;
      missingProvWrap.classList.remove('hidden');
    }
  }

  const nlDropzone = document.getElementById('nlDropzone');
  const nlFileInput = document.getElementById('nlFileInput');
  nlDropzone.addEventListener('click', () => nlFileInput.click());
  nlFileInput.addEventListener('change', () => {
    addLooseFiles(nlFileInput.files);
    nlFileInput.value = '';
  });
  nlDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    nlDropzone.classList.add('dragover');
  });
  nlDropzone.addEventListener('dragleave', () => nlDropzone.classList.remove('dragover'));
  nlDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    nlDropzone.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) addLooseFiles(e.dataTransfer.files);
  });
  document.getElementById('nlClearQueueBtn').addEventListener('click', () => {
    looseQueue = [];
    renderLooseQueue();
  });

  function renderProveedorOptions(filterText) {
    const q = filterText.trim().toLowerCase();
    const matches = proveedores
      .filter(
        (p) =>
          p.nombre.toLowerCase().includes(q) ||
          (p.rut && p.rut.toLowerCase().includes(q))
      )
      .slice(0, 15);

    if (matches.length === 0) {
      provList.innerHTML =
        '<div class="autocomplete-option" style="color:var(--text-muted);cursor:default;">Sin coincidencias. Usa "+ Nuevo Proveedor".</div>';
    } else {
      provList.innerHTML = matches
        .map(
          (p) => `
          <div class="autocomplete-option" data-id="${p.id}">
            <strong>${escapeHtml(p.nombre)}</strong>
            ${p.rut ? `<span style="color:var(--text-muted);"> (${escapeHtml(p.rut)})</span>` : ''}
          </div>`
        )
        .join('');

      provList.querySelectorAll('.autocomplete-option[data-id]').forEach((opt) => {
        opt.addEventListener('click', () => {
          const found = proveedores.find((p) => p.id === Number(opt.dataset.id));
          if (found) {
            selectedProveedorId = String(found.id);
            provInput.value = found.nombre;
            provHint.textContent = found.rut ? `RUT: ${found.rut}` : 'Proveedor seleccionado';
            missingProvWrap.classList.add('hidden');
            provList.classList.add('hidden');
          }
        });
      });
    }
    provList.classList.remove('hidden');
  }

  provInput.addEventListener('focus', () => renderProveedorOptions(provInput.value));
  provInput.addEventListener('input', () => {
    selectedProveedorId = '';
    provHint.textContent = '';
    renderProveedorOptions(provInput.value);
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.autocomplete-wrap')) {
      provList.classList.add('hidden');
    }
  });

  document.getElementById('quickNewProvBtn').addEventListener('click', () => openQuickProvModal(provInput.value.trim()));
  createSuggestedBtn.addEventListener('click', () => openQuickProvModal(suggestedProvName || provInput.value.trim()));
  document.getElementById('cancelNewLegajoBtn').addEventListener('click', () => navigate('legajos'));

  document.getElementById('nuevoLegajoForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!selectedProveedorId) {
      showToast('Debe seleccionar un proveedor de la lista o crear uno nuevo.', 'error');
      provInput.focus();
      return;
    }

    const btn = document.getElementById('saveLegajoBtn');
    btn.disabled = true;
    btn.textContent = 'Guardando...';

    try {
      const res = await apiRequest('/api/legajos', {
        method: 'POST',
        body: {
          colegio_id: document.getElementById('nlColegio').value,
          proveedor_id: selectedProveedorId,
          numero_factura: document.getElementById('nlFactura').value,
          fecha: document.getElementById('nlFecha').value,
          estado: document.getElementById('nlEstado').value,
          observaciones: document.getElementById('nlObs').value
        }
      });

      const createdId = res.data.id;

      if (looseQueue.length > 0) {
        const formData = new FormData();
        const cats = [];
        for (const item of looseQueue) {
          formData.append('archivos', item.file);
          cats.push(item.categoriaId);
        }
        formData.append('categorias', JSON.stringify(cats));

        const upRes = await apiRequest(`/api/legajos/${createdId}/documentos`, {
          method: 'POST',
          body: formData
        });
        showToast(`Legajo #${createdId} creado. Optimizando ${looseQueue.length} archivo(s) en segundo plano...`, 'info');
        if (window.trackBackgroundJob) window.trackBackgroundJob(upRes.job);
      } else {
        showToast(`Legajo #${createdId} creado.`, 'success');
      }

      navigate('legajo-detalle', { legajoId: createdId });
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Guardar y Subir Documentos';
    }
  });
}
