import { apiRequest } from '../api.js';
import { escapeHtml, estadoBadgeHtml, formatDate } from '../utils.js';

export async function renderDashboard(container, { navigate, user }) {
  container.innerHTML = '<div class="loading-box">Cargando dashboard...</div>';
  const data = await apiRequest('/api/dashboard');
  const { kpis, porColegio, recientes } = data;
  const canWrite = user.rol === 'admin' || user.rol === 'digitador';

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Total Legajos</div>
        <div class="kpi-value">${kpis.total}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Pendientes</div>
        <div class="kpi-value" style="color: var(--amber);">${kpis.pendientes}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Completos</div>
        <div class="kpi-value" style="color: var(--green);">${kpis.completos}</div>
      </div>
      ${porColegio
        .map(
          (c) => `
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(c.nombre)}</div>
          <div class="kpi-value">${c.total_legajos}</div>
        </div>`
        )
        .join('')}
    </div>

    <div class="card">
      <div class="card-header">
        <h3>Últimos 10 Legajos</h3>
        <div class="actions-cell">
          <button type="button" id="dashVerTodosBtn" class="btn btn-outline btn-sm">Ver todos</button>
          ${canWrite ? '<button type="button" id="dashNuevoBtn" class="btn btn-primary btn-sm">+ Nuevo Legajo</button>' : ''}
        </div>
      </div>
      <div class="table-wrap">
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
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${
              recientes.length === 0
                ? '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);">No hay legajos registrados aún.</td></tr>'
                : recientes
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
                        ? '<span class="badge badge-warning" title="Hay documentos nuevos o eliminados sin re-unir">Re-unir</span>'
                        : ''
                    }
                  </td>
                  <td>${l.total_docs}</td>
                  <td class="actions-cell">
                    <button type="button" class="btn btn-outline btn-sm dash-open-btn" data-id="${l.id}">Ver / Docs</button>
                    ${
                      l.archivo_consolidado_nombre
                        ? `<a class="btn btn-success btn-sm" href="/api/legajos/${l.id}/consolidado?download=1">Descargar PDF</a>`
                        : '<button type="button" class="btn btn-outline btn-sm" disabled title="Aún no consolidado">Sin PDF</button>'
                    }
                  </td>
                </tr>`
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('dashVerTodosBtn')?.addEventListener('click', () => navigate('legajos'));
  document.getElementById('dashNuevoBtn')?.addEventListener('click', () => navigate('nuevo-legajo'));

  container.querySelectorAll('.dash-open-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigate('legajo-detalle', { legajoId: Number(btn.dataset.id) });
    });
  });
}
