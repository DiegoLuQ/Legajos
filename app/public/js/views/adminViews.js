import { apiRequest } from '../api.js';
import { closeModal, escapeHtml, openModal, showToast } from '../utils.js';

export async function renderProveedores(container, { user }) {
  const canWrite = user.rol === 'admin' || user.rol === 'digitador';

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3>Proveedores</h3>
        ${canWrite ? '<button type="button" id="newProvBtn" class="btn btn-primary btn-sm">+ Nuevo Proveedor</button>' : ''}
      </div>
      <div class="filter-bar">
        <div class="form-group">
          <label for="provSearch">Buscar por nombre o RUT</label>
          <input id="provSearch" type="text" placeholder="Buscar...">
        </div>
        <div class="actions-cell">
          <button type="button" id="provSearchBtn" class="btn btn-outline">Buscar</button>
        </div>
      </div>
      <div id="provTableWrap" class="table-wrap"></div>
    </div>
  `;

  async function load(search = '') {
    const q = search ? `?search=${encodeURIComponent(search)}` : '';
    const res = await apiRequest(`/api/proveedores${q}`);
    const rows = res.data || [];

    const wrap = document.getElementById('provTableWrap');
    wrap.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Nombre</th>
            <th>RUT</th>
            <th>Teléfono</th>
            <th>Email</th>
            <th>Estado</th>
            ${canWrite ? '<th>Acciones</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${
            rows.length === 0
              ? `<tr><td colspan="${canWrite ? 6 : 5}" style="text-align:center;color:var(--text-muted);">No hay proveedores registrados.</td></tr>`
              : rows
                  .map(
                    (p) => `
              <tr>
                <td><strong>${escapeHtml(p.nombre)}</strong></td>
                <td>${escapeHtml(p.rut || '—')}</td>
                <td>${escapeHtml(p.telefono || '—')}</td>
                <td>${escapeHtml(p.email || '—')}</td>
                <td>${p.activo ? '<span class="badge badge-completo">Activo</span>' : '<span class="badge badge-muted">Inactivo</span>'}</td>
                ${
                  canWrite
                    ? `<td class="actions-cell">
                        <button type="button" class="btn btn-outline btn-sm prov-edit-btn" data-id="${p.id}">Editar</button>
                        <button type="button" class="btn btn-outline btn-sm prov-toggle-btn" data-id="${p.id}" data-activo="${p.activo ? '1' : '0'}">
                          ${p.activo ? 'Desactivar' : 'Activar'}
                        </button>
                      </td>`
                    : ''
                }
              </tr>`
                  )
                  .join('')
          }
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('.prov-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prov = rows.find((r) => r.id === Number(btn.dataset.id));
        if (prov) openProvModal(prov);
      });
    });

    wrap.querySelectorAll('.prov-toggle-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.id);
        const activo = btn.dataset.activo !== '1';
        try {
          await apiRequest(`/api/proveedores/${id}/estado`, {
            method: 'PATCH',
            body: { activo }
          });
          showToast('Estado actualizado.', 'success');
          load(document.getElementById('provSearch').value.trim());
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  function openProvModal(prov = null) {
    const body = openModal(
      prov ? 'Editar Proveedor' : 'Nuevo Proveedor',
      `
      <form id="provForm" class="form-stack">
        <div class="form-group">
          <label for="pfNombre">Nombre *</label>
          <input id="pfNombre" type="text" value="${escapeHtml(prov?.nombre || '')}" required>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label for="pfRut">RUT</label>
            <input id="pfRut" type="text" value="${escapeHtml(prov?.rut || '')}">
          </div>
          <div class="form-group">
            <label for="pfTel">Teléfono</label>
            <input id="pfTel" type="text" value="${escapeHtml(prov?.telefono || '')}">
          </div>
        </div>
        <div class="form-group">
          <label for="pfEmail">Email</label>
          <input id="pfEmail" type="email" value="${escapeHtml(prov?.email || '')}">
        </div>
        <button type="submit" class="btn btn-primary">Guardar</button>
      </form>
    `
    );

    body.querySelector('#provForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiRequest(prov ? `/api/proveedores/${prov.id}` : '/api/proveedores', {
          method: prov ? 'PUT' : 'POST',
          body: {
            nombre: document.getElementById('pfNombre').value,
            rut: document.getElementById('pfRut').value,
            telefono: document.getElementById('pfTel').value,
            email: document.getElementById('pfEmail').value
          }
        });
        closeModal();
        showToast('Proveedor guardado.', 'success');
        load(document.getElementById('provSearch').value.trim());
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  document.getElementById('newProvBtn')?.addEventListener('click', () => openProvModal(null));
  document.getElementById('provSearchBtn').addEventListener('click', () => {
    load(document.getElementById('provSearch').value.trim());
  });
  await load();
}

export async function renderCategorias(container) {
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3>Categorías de Documentos</h3>
        <button type="button" id="newCatBtn" class="btn btn-primary btn-sm">+ Nueva Categoría</button>
      </div>
      <div id="catTableWrap" class="table-wrap"></div>
    </div>
  `;

  async function load() {
    const res = await apiRequest('/api/categorias');
    const rows = res.data || [];

    const wrap = document.getElementById('catTableWrap');
    wrap.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Prefijo de archivo</th>
            <th>Documentos</th>
            <th>Estado</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (c) => `
            <tr>
              <td><strong>${escapeHtml(c.nombre)}</strong></td>
              <td><code>${escapeHtml(c.prefijo)}</code></td>
              <td>${c.total_documentos}</td>
              <td>${c.activo ? '<span class="badge badge-completo">Activa</span>' : '<span class="badge badge-muted">Inactiva</span>'}</td>
              <td class="actions-cell">
                <button type="button" class="btn btn-outline btn-sm cat-edit-btn" data-id="${c.id}">Editar</button>
                <button type="button" class="btn btn-outline btn-sm cat-toggle-btn" data-id="${c.id}" data-activo="${c.activo ? '1' : '0'}">
                  ${c.activo ? 'Desactivar' : 'Activar'}
                </button>
                ${
                  Number(c.total_documentos) === 0
                    ? `<button type="button" class="btn btn-danger btn-sm cat-del-btn" data-id="${c.id}">Eliminar</button>`
                    : ''
                }
              </td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('.cat-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = rows.find((r) => r.id === Number(btn.dataset.id));
        if (cat) openCatModal(cat);
      });
    });

    wrap.querySelectorAll('.cat-toggle-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.id);
        const activo = btn.dataset.activo !== '1';
        try {
          await apiRequest(`/api/categorias/${id}/estado`, {
            method: 'PATCH',
            body: { activo }
          });
          showToast('Estado actualizado.', 'success');
          load();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    wrap.querySelectorAll('.cat-del-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm('¿Eliminar esta categoría?')) return;
        try {
          await apiRequest(`/api/categorias/${btn.dataset.id}`, { method: 'DELETE' });
          showToast('Categoría eliminada.', 'success');
          load();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  function openCatModal(cat = null) {
    const body = openModal(
      cat ? 'Editar Categoría' : 'Nueva Categoría',
      `
      <form id="catForm" class="form-stack">
        <div class="form-group">
          <label for="cfNombre">Nombre *</label>
          <input id="cfNombre" type="text" value="${escapeHtml(cat?.nombre || '')}" required>
        </div>
        <div class="form-group">
          <label for="cfPrefijo">Prefijo (snake_case sin tildes)</label>
          <input id="cfPrefijo" type="text" value="${escapeHtml(cat?.prefijo || '')}" placeholder="ej: guia_despacho">
        </div>
        <button type="submit" class="btn btn-primary">Guardar</button>
      </form>
    `
    );

    body.querySelector('#catForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiRequest(cat ? `/api/categorias/${cat.id}` : '/api/categorias', {
          method: cat ? 'PUT' : 'POST',
          body: {
            nombre: document.getElementById('cfNombre').value,
            prefijo: document.getElementById('cfPrefijo').value
          }
        });
        closeModal();
        showToast('Categoría guardada.', 'success');
        load();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  document.getElementById('newCatBtn').addEventListener('click', () => openCatModal(null));
  await load();
}

export async function renderUsuarios(container) {
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3>Gestión de Usuarios</h3>
        <button type="button" id="newUserBtn" class="btn btn-primary btn-sm">+ Nuevo Usuario</button>
      </div>
      <div id="userTableWrap" class="table-wrap"></div>
    </div>
  `;

  async function load() {
    const res = await apiRequest('/api/usuarios');
    const rows = res.data || [];

    const wrap = document.getElementById('userTableWrap');
    wrap.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Email</th>
            <th>Rol</th>
            <th>Estado</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (u) => `
            <tr>
              <td><strong>${escapeHtml(u.nombre)}</strong></td>
              <td>${escapeHtml(u.email)}</td>
              <td><span class="badge badge-info">${escapeHtml(u.rol)}</span></td>
              <td>${u.activo ? '<span class="badge badge-completo">Activo</span>' : '<span class="badge badge-muted">Inactivo</span>'}</td>
              <td class="actions-cell">
                <button type="button" class="btn btn-outline btn-sm usr-edit-btn" data-id="${u.id}">Editar</button>
                <button type="button" class="btn btn-outline btn-sm usr-pass-btn" data-id="${u.id}">Clave</button>
                <button type="button" class="btn btn-outline btn-sm usr-toggle-btn" data-id="${u.id}" data-activo="${u.activo ? '1' : '0'}">
                  ${u.activo ? 'Desactivar' : 'Activar'}
                </button>
              </td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('.usr-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const usr = rows.find((r) => r.id === Number(btn.dataset.id));
        if (usr) openUserModal(usr);
      });
    });

    wrap.querySelectorAll('.usr-pass-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.id);
        const body = openModal(
          'Restablecer Contraseña',
          `
          <form id="passForm" class="form-stack">
            <div class="form-group">
              <label for="newPassInput">Nueva contraseña (mín. 6 caracteres)</label>
              <input id="newPassInput" type="password" minlength="6" required>
            </div>
            <button type="submit" class="btn btn-primary">Actualizar Contraseña</button>
          </form>
        `
        );
        body.querySelector('#passForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await apiRequest(`/api/usuarios/${id}/password`, {
              method: 'PATCH',
              body: { password: document.getElementById('newPassInput').value }
            });
            closeModal();
            showToast('Contraseña actualizada.', 'success');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    });

    wrap.querySelectorAll('.usr-toggle-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.id);
        const activo = btn.dataset.activo !== '1';
        try {
          await apiRequest(`/api/usuarios/${id}/estado`, {
            method: 'PATCH',
            body: { activo }
          });
          showToast('Estado actualizado.', 'success');
          load();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  function openUserModal(usr = null) {
    const body = openModal(
      usr ? 'Editar Usuario' : 'Nuevo Usuario',
      `
      <form id="usrForm" class="form-stack">
        <div class="form-group">
          <label for="ufNombre">Nombre *</label>
          <input id="ufNombre" type="text" value="${escapeHtml(usr?.nombre || '')}" required>
        </div>
        <div class="form-group">
          <label for="ufEmail">Email *</label>
          <input id="ufEmail" type="email" value="${escapeHtml(usr?.email || '')}" required>
        </div>
        <div class="form-group">
          <label for="ufRol">Rol *</label>
          <select id="ufRol" required>
            <option value="digitador" ${usr?.rol === 'digitador' ? 'selected' : ''}>Digitador</option>
            <option value="lectura" ${usr?.rol === 'lectura' ? 'selected' : ''}>Solo Lectura</option>
            <option value="admin" ${usr?.rol === 'admin' ? 'selected' : ''}>Administrador</option>
          </select>
        </div>
        ${
          usr
            ? ''
            : `<div class="form-group">
                <label for="ufPass">Contraseña inicial (mín. 6 caracteres) *</label>
                <input id="ufPass" type="password" minlength="6" required>
              </div>`
        }
        <button type="submit" class="btn btn-primary">Guardar</button>
      </form>
    `
    );

    body.querySelector('#usrForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const payload = {
          nombre: document.getElementById('ufNombre').value,
          email: document.getElementById('ufEmail').value,
          rol: document.getElementById('ufRol').value
        };
        if (!usr) {
          payload.password = document.getElementById('ufPass').value;
        }
        await apiRequest(usr ? `/api/usuarios/${usr.id}` : '/api/usuarios', {
          method: usr ? 'PUT' : 'POST',
          body: payload
        });
        closeModal();
        showToast('Usuario guardado.', 'success');
        load();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  document.getElementById('newUserBtn').addEventListener('click', () => openUserModal(null));
  await load();
}

export async function renderDestinatarios(container) {
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3>Grupos de Correo</h3>
        <button type="button" id="newGrupoBtn" class="btn btn-primary btn-sm">+ Nuevo Grupo</button>
      </div>
      <div id="gruposTableWrap" class="table-wrap"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3>Destinatarios de Correo</h3>
        <div class="actions-cell">
          <select id="destGrupoFilter" style="width:auto;">
            <option value="">Todos los grupos</option>
          </select>
          <button type="button" id="newDestBtn" class="btn btn-primary btn-sm">+ Nuevo Destinatario</button>
        </div>
      </div>
      <div id="destTableWrap" class="table-wrap"></div>
    </div>
  `;

  let gruposCache = [];

  async function loadGrupos() {
    const res = await apiRequest('/api/admin/grupos-correo');
    gruposCache = res.data || [];

    const filterSel = document.getElementById('destGrupoFilter');
    const prevVal = filterSel.value;
    filterSel.innerHTML = `
      <option value="">Todos los grupos</option>
      ${gruposCache.map((g) => `<option value="${g.id}">${escapeHtml(g.nombre)}</option>`).join('')}
    `;
    filterSel.value = prevVal;

    const wrap = document.getElementById('gruposTableWrap');
    wrap.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Nombre del Grupo</th>
            <th>Descripción</th>
            <th>Integrantes Activos</th>
            <th>Estado</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${
            gruposCache.length === 0
              ? '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);">No hay grupos creados. Crea uno para agrupar destinatarios.</td></tr>'
              : gruposCache
                  .map(
                    (g) => `
              <tr>
                <td><strong>${escapeHtml(g.nombre)}</strong></td>
                <td>${escapeHtml(g.descripcion || '—')}</td>
                <td>${g.total_destinatarios}</td>
                <td>${g.activo ? '<span class="badge badge-completo">Activo</span>' : '<span class="badge badge-muted">Inactivo</span>'}</td>
                <td class="actions-cell">
                  <button type="button" class="btn btn-outline btn-sm grp-edit-btn" data-id="${g.id}">Editar</button>
                  <button type="button" class="btn btn-outline btn-sm grp-toggle-btn" data-id="${g.id}" data-activo="${g.activo ? '1' : '0'}">
                    ${g.activo ? 'Desactivar' : 'Activar'}
                  </button>
                </td>
              </tr>`
                  )
                  .join('')
          }
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('.grp-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const grp = gruposCache.find((r) => r.id === Number(btn.dataset.id));
        if (grp) openGrupoModal(grp);
      });
    });

    wrap.querySelectorAll('.grp-toggle-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.id);
        const activo = btn.dataset.activo !== '1';
        try {
          await apiRequest(`/api/admin/grupos-correo/${id}/estado`, {
            method: 'PATCH',
            body: { activo }
          });
          showToast('Estado del grupo actualizado.', 'success');
          await loadAll();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  async function loadDestinatarios() {
    const grupoId = document.getElementById('destGrupoFilter').value;
    const q = grupoId ? `?grupo_id=${encodeURIComponent(grupoId)}` : '';
    const res = await apiRequest(`/api/admin/destinatarios${q}`);
    const rows = res.data || [];

    const wrap = document.getElementById('destTableWrap');
    wrap.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Grupo</th>
            <th>Nombre</th>
            <th>Email</th>
            <th>Tipo</th>
            <th>Estado</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${
            rows.length === 0
              ? '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);">No hay destinatarios configurados.</td></tr>'
              : rows
                  .map(
                    (d) => `
              <tr>
                <td>${d.grupo_nombre ? `<span class="badge badge-info">${escapeHtml(d.grupo_nombre)}</span>` : '<span class="badge badge-muted">Sin grupo</span>'}</td>
                <td><strong>${escapeHtml(d.nombre)}</strong></td>
                <td>${escapeHtml(d.email)}</td>
                <td><span class="badge badge-info">${escapeHtml(d.tipo)}</span></td>
                <td>${d.activo ? '<span class="badge badge-completo">Activo</span>' : '<span class="badge badge-muted">Inactivo</span>'}</td>
                <td class="actions-cell">
                  <button type="button" class="btn btn-outline btn-sm dest-edit-btn" data-id="${d.id}">Editar</button>
                  <button type="button" class="btn btn-outline btn-sm dest-toggle-btn" data-id="${d.id}" data-activo="${d.activo ? '1' : '0'}">
                    ${d.activo ? 'Desactivar' : 'Activar'}
                  </button>
                </td>
              </tr>`
                  )
                  .join('')
          }
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('.dest-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dest = rows.find((r) => r.id === Number(btn.dataset.id));
        if (dest) openDestModal(dest);
      });
    });

    wrap.querySelectorAll('.dest-toggle-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.id);
        const activo = btn.dataset.activo !== '1';
        try {
          await apiRequest(`/api/admin/destinatarios/${id}/estado`, {
            method: 'PATCH',
            body: { activo }
          });
          showToast('Estado actualizado.', 'success');
          await loadAll();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  function openGrupoModal(grp = null) {
    const body = openModal(
      grp ? 'Editar Grupo de Correo' : 'Nuevo Grupo de Correo',
      `
      <form id="grupoForm" class="form-stack">
        <div class="form-group">
          <label for="gfNombre">Nombre del grupo *</label>
          <input id="gfNombre" type="text" value="${escapeHtml(grp?.nombre || '')}" placeholder="Ej: Contabilidad Macaya" required>
        </div>
        <div class="form-group">
          <label for="gfDesc">Descripción (opcional)</label>
          <input id="gfDesc" type="text" value="${escapeHtml(grp?.descripcion || '')}" placeholder="Ej: Grupo de envío de legajos a Finanzas">
        </div>
        <button type="submit" class="btn btn-primary">Guardar Grupo</button>
      </form>
    `
    );

    body.querySelector('#grupoForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiRequest(grp ? `/api/admin/grupos-correo/${grp.id}` : '/api/admin/grupos-correo', {
          method: grp ? 'PUT' : 'POST',
          body: {
            nombre: document.getElementById('gfNombre').value,
            descripcion: document.getElementById('gfDesc').value
          }
        });
        closeModal();
        showToast('Grupo guardado.', 'success');
        await loadAll();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  function openDestModal(dest = null) {
    const body = openModal(
      dest ? 'Editar Destinatario' : 'Nuevo Destinatario',
      `
      <form id="destForm" class="form-stack">
        <div class="form-group">
          <label for="dfGrupo">Grupo de Correo</label>
          <select id="dfGrupo">
            <option value="">Sin grupo</option>
            ${gruposCache
              .map(
                (g) =>
                  `<option value="${g.id}" ${Number(dest?.grupo_id) === g.id ? 'selected' : ''}>${escapeHtml(g.nombre)}${g.activo ? '' : ' (Inactivo)'}</option>`
              )
              .join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="dfNombre">Nombre *</label>
          <input id="dfNombre" type="text" value="${escapeHtml(dest?.nombre || '')}" placeholder="Ej: Maura / Contabilidad" required>
        </div>
        <div class="form-group">
          <label for="dfEmail">Correo electrónico *</label>
          <input id="dfEmail" type="email" value="${escapeHtml(dest?.email || '')}" placeholder="nombre@colegio.cl" required>
        </div>
        <div class="form-group">
          <label for="dfTipo">Tipo</label>
          <select id="dfTipo">
            <option value="TO" ${dest?.tipo === 'TO' || !dest ? 'selected' : ''}>TO (Principal)</option>
            <option value="CC" ${dest?.tipo === 'CC' ? 'selected' : ''}>CC (Copia)</option>
          </select>
        </div>
        <button type="submit" class="btn btn-primary">Guardar</button>
      </form>
    `
    );

    body.querySelector('#destForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiRequest(dest ? `/api/admin/destinatarios/${dest.id}` : '/api/admin/destinatarios', {
          method: dest ? 'PUT' : 'POST',
          body: {
            grupo_id: document.getElementById('dfGrupo').value || null,
            nombre: document.getElementById('dfNombre').value,
            email: document.getElementById('dfEmail').value,
            tipo: document.getElementById('dfTipo').value
          }
        });
        closeModal();
        showToast('Destinatario guardado.', 'success');
        await loadAll();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  async function loadAll() {
    await loadGrupos();
    await loadDestinatarios();
  }

  document.getElementById('newGrupoBtn').addEventListener('click', () => openGrupoModal(null));
  document.getElementById('newDestBtn').addEventListener('click', () => openDestModal(null));
  document.getElementById('destGrupoFilter').addEventListener('change', loadDestinatarios);
  await loadAll();
}

export async function renderMiPerfil(container, { user, onUserUpdated }) {
  container.innerHTML = `
    <div class="card" style="max-width: 600px;">
      <div class="card-header">
        <h3>Mi Perfil — Editar Mis Datos</h3>
        <span class="badge badge-info">${escapeHtml(user.rol.toUpperCase())}</span>
      </div>
      <form id="miPerfilForm" class="form-stack">
        <div class="form-group">
          <label for="mpNombre">Nombre *</label>
          <input id="mpNombre" type="text" value="${escapeHtml(user.nombre)}" required>
        </div>
        <div class="form-group">
          <label for="mpEmail">Correo electrónico *</label>
          <input id="mpEmail" type="email" value="${escapeHtml(user.email)}" required>
        </div>
        <hr style="border:0;border-top:1px solid var(--border);margin:0.5rem 0;">
        <div style="font-size:0.88rem;color:var(--text-muted);">
          Deja los siguientes campos vacíos si no deseas cambiar tu contraseña.
        </div>
        <div class="form-group">
          <label for="mpCurrentPass">Contraseña actual</label>
          <input id="mpCurrentPass" type="password" autocomplete="current-password">
        </div>
        <div class="form-group">
          <label for="mpNewPass">Nueva contraseña (mín. 6 caracteres)</label>
          <input id="mpNewPass" type="password" minlength="6" autocomplete="new-password">
        </div>
        <div id="mpErrorBox" class="alert alert-error hidden"></div>
        <button type="submit" id="mpSaveBtn" class="btn btn-primary">Guardar Cambios</button>
      </form>
    </div>
  `;

  document.getElementById('miPerfilForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('mpErrorBox');
    const btn = document.getElementById('mpSaveBtn');
    errBox.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = 'Guardando...';

    try {
      const res = await apiRequest('/api/auth/me', {
        method: 'PUT',
        body: {
          nombre: document.getElementById('mpNombre').value,
          email: document.getElementById('mpEmail').value,
          current_password: document.getElementById('mpCurrentPass').value,
          new_password: document.getElementById('mpNewPass').value
        }
      });
      if (onUserUpdated) onUserUpdated(res.user);
      document.getElementById('mpCurrentPass').value = '';
      document.getElementById('mpNewPass').value = '';
      showToast('Datos actualizados correctamente.', 'success');
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Guardar Cambios';
    }
  });
}
