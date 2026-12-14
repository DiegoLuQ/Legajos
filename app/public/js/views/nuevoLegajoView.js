import { apiRequest } from '../api.js';
import { closeModal, escapeHtml, openModal, showToast, todayIsoDate } from '../utils.js';

export async function renderNuevoLegajo(container, { navigate }) {
  container.innerHTML = '<div class="loading-box">Cargando formulario...</div>';

  const [colegiosRes, provRes] = await Promise.all([
    apiRequest('/api/colegios'),
    apiRequest('/api/proveedores?activos=1')
  ]);

  const colegios = colegiosRes.data || [];
  let proveedores = provRes.data || [];
  let selectedProveedorId = '';

  container.innerHTML = `
    <div class="card" style="max-width: 780px;">
      <div class="card-header">
        <h3>Crear Nuevo Legajo</h3>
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

  document.getElementById('quickNewProvBtn').addEventListener('click', () => {
    const modalBody = openModal(
      'Nuevo Proveedor Rápido',
      `
      <form id="quickProvForm" class="form-stack">
        <div class="form-group">
          <label for="qpNombre">Nombre / Razón Social *</label>
          <input id="qpNombre" type="text" required>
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
        closeModal();
        showToast('Proveedor creado y seleccionado.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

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
      showToast(`Legajo #${res.data.id} creado.`, 'success');
      navigate('legajo-detalle', { legajoId: res.data.id });
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Guardar y Subir Documentos';
    }
  });
}
