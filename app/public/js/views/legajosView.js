import { apiRequest } from '../api.js';
import { escapeHtml, estadoBadgeHtml, formatDate, showToast } from '../utils.js';

export async function renderLegajos(container, { navigate, user }) {
  const canWrite = user.rol === 'admin' || user.rol === 'digitador';

  const state = {
    page: 1,
    limit: 20,
    search: '',
    colegio_id: '',
    estado: '',
    fecha_desde: '',
    fecha_hasta: ''
  };

  const colegiosRes = await apiRequest('/api/colegios');
  const colegios = colegiosRes.data || [];

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3>Listado de Legajos</h3>
        ${canWrite ? '<button type="button" id="newLegajoFromListBtn" class="btn btn-primary btn-sm">+ Nuevo Legajo</button>' : ''}
      </div>

      <form id="filterForm" class="filter-bar">
        <div class="form-group">
          <label for="fSearch">Buscar (ID, Factura, Proveedor, RUT)</label>
          <input id="fSearch" type="text" placeholder="Ej: 42, FAC123, Librería...">
        </div>
        <div class="form-group">
          <label for="fColegio">Colegio</label>
          <select id="fColegio">
            <option value="">Todos</option>
            ${colegios.map((c) => `<option value="${c.id}">${escapeHtml(c.nombre)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="fEstado">Estado</label>
          <select id="fEstado">
            <option value="">Todos</option>
            <option value="pendiente">Pendiente</option>
            <option value="completo">Completo</option>
          </select>
        </div>
        <div class="form-group">
          <label for="fDesde">Desde</label>
          <input id="fDesde" type="date">
        </div>
        <div class="form-group">
          <label for="fHasta">Hasta</label>
          <input id="fHasta" type="date">
        </div>
        <div class="actions-cell">
          <button type="submit" class="btn btn-primary">Filtrar</button>
          <button type="button" id="clearFiltersBtn" class="btn btn-outline">Limpiar</button>
        </div>
      </form>

      <div id="legajosTableWrap" class="table-wrap"></div>
      <div id="legajosPagination" class="pagination"></div>
    </div>
  `;

  async function loadTable() {
    const params = new URLSearchParams({
      page: String(state.page),
      limit: String(state.limit)
    });
    if (state.search) params.set('search', state.search);
    if (state.colegio_id) params.set('colegio_id', state.colegio_id);
    if (state.estado) params.set('estado', state.estado);
    if (state.fecha_desde) params.set('fecha_desde', state.fecha_desde);
    if (state.fecha_hasta) params.set('fecha_hasta', state.fecha_hasta);

    const wrap = document.getElementById('legajosTableWrap');
    wrap.innerHTML = '<div class="loading-box">Buscando legajos...</div>';

    const res = await apiRequest(`/api/legajos?${params.toString()}`);
    const rows = res.data || [];
    const pg = res.pagination;

    wrap.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>ID</th>
            <th>Fecha</th>
            <th>Colegio</th>
            <th>Proveedor</th>
            <th>N° Factura</th>
            <th>Estado</th>
            <th>Docs</th>
            <th>Envío</th>
            <th>Digitado por</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${
            rows.length === 0
              ? '<tr><td colspan="10" style="text-align:center;color:var(--text-muted);">No se encontraron legajos con esos filtros.</td></tr>'
              : rows
                  .map(
                    (l) => `
              <tr>
                <td>#${l.id}</td>
                <td>${formatDate(l.fecha)}</td>
                <td>${escapeHtml(l.colegio_nombre)}</td>
                <td>${escapeHtml(l.proveedor_nombre)}</td>
                <td>${escapeHtml(l.numero_factura || 'S/F')}</td>
                <td>
                  ${estadoBadgeHtml(l.estado)}
                  ${
                    l.consolidado_desactualizado
                      ? '<span class="badge badge-warning" title="Cambios pendientes de re-unir">Re-unir</span>'
                      : ''
                  }
                </td>
                <td>${l.total_docs}</td>
                <td class="col-nowrap">
                  ${
                    Number(l.total_docs) === 0
                      ? '<span class="badge badge-muted">Sin docs</span>'
                      : Number(l.docs_enviados) === 0
                        ? `<span class="badge badge-pendiente">0 / ${l.total_docs} Sin enviar</span>`
                        : Number(l.docs_enviados) < Number(l.total_docs)
                          ? `<span class="badge badge-info" title="Último envío: ${escapeHtml(l.ultimo_envio_at ? new Date(l.ultimo_envio_at).toLocaleString('es-CL') : '')}">${l.docs_enviados} / ${l.total_docs} enviados</span>`
                          : `<span class="badge badge-completo" title="Último envío: ${escapeHtml(l.ultimo_envio_at ? new Date(l.ultimo_envio_at).toLocaleString('es-CL') : '')}">${l.docs_enviados} / ${l.total_docs} enviados</span>`
                  }
                </td>
                <td>${escapeHtml(l.usuario_nombre)}</td>
                <td class="actions-cell">
                  ${
                    l.archivo_consolidado_nombre
                      ? `<a class="btn btn-success btn-sm" href="/api/legajos/${l.id}/consolidado?download=1">Descargar</a>`
                      : '<button type="button" class="btn btn-outline btn-sm" disabled title="Aún no consolidado">Sin PDF</button>'
                  }
                  <button type="button" class="btn btn-outline btn-sm leg-ver-btn" data-id="${l.id}">
                    ${canWrite ? 'Editar / Docs' : 'Ver Docs'}
                  </button>
                  ${
                    canWrite
                      ? `<button type="button" class="btn btn-danger btn-sm leg-del-btn" data-id="${l.id}">Eliminar</button>`
                      : ''
                  }
                </td>
              </tr>`
                  )
                  .join('')
          }
        </tbody>
      </table>
    `;

    const pgBox = document.getElementById('legajosPagination');
    pgBox.innerHTML = `
      <span style="font-size:0.88rem;color:var(--text-muted);">
        Mostrando página ${pg.page} de ${pg.totalPages} (${pg.total} legajos)
      </span>
      <div class="actions-cell">
        <button type="button" id="pgPrevBtn" class="btn btn-outline btn-sm" ${pg.page <= 1 ? 'disabled' : ''}>Anterior</button>
        <button type="button" id="pgNextBtn" class="btn btn-outline btn-sm" ${pg.page >= pg.totalPages ? 'disabled' : ''}>Siguiente</button>
      </div>
    `;

    document.getElementById('pgPrevBtn')?.addEventListener('click', () => {
      if (state.page > 1) {
        state.page -= 1;
        loadTable();
      }
    });
    document.getElementById('pgNextBtn')?.addEventListener('click', () => {
      if (state.page < pg.totalPages) {
        state.page += 1;
        loadTable();
      }
    });

    wrap.querySelectorAll('.leg-ver-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigate('legajo-detalle', { legajoId: Number(btn.dataset.id) });
      });
    });

    wrap.querySelectorAll('.leg-del-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.id);
        if (!window.confirm(`¿Eliminar el legajo #${id} y todos sus archivos físicos? Esta acción no se puede deshacer.`)) {
          return;
        }
        try {
          await apiRequest(`/api/legajos/${id}`, { method: 'DELETE' });
          showToast(`Legajo #${id} eliminado.`, 'success');
          loadTable();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  document.getElementById('newLegajoFromListBtn')?.addEventListener('click', () => navigate('nuevo-legajo'));

  document.getElementById('filterForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.page = 1;
    state.search = document.getElementById('fSearch').value.trim();
    state.colegio_id = document.getElementById('fColegio').value;
    state.estado = document.getElementById('fEstado').value;
    state.fecha_desde = document.getElementById('fDesde').value;
    state.fecha_hasta = document.getElementById('fHasta').value;
    loadTable();
  });

  document.getElementById('clearFiltersBtn').addEventListener('click', () => {
    document.getElementById('filterForm').reset();
    state.page = 1;
    state.search = '';
    state.colegio_id = '';
    state.estado = '';
    state.fecha_desde = '';
    state.fecha_hasta = '';
    loadTable();
  });

  await loadTable();
}
