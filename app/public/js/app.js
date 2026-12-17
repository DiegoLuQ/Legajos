import { apiRequest } from './api.js';
import { closeModal, escapeHtml, showToast } from './utils.js';
import { renderDashboard } from './views/dashboardView.js';
import { renderLegajos } from './views/legajosView.js';
import { renderNuevoLegajo } from './views/nuevoLegajoView.js';
import { renderCargaMasiva } from './views/cargaMasivaView.js';
import { renderLegajoDetalle } from './views/legajoDetalleView.js';
import {
  renderCategorias,
  renderDestinatarios,
  renderMiPerfil,
  renderProveedores,
  renderUsuarios
} from './views/adminViews.js';

let currentUser = null;
let currentViewName = 'dashboard';
const notifiedJobIds = new Set();
let jobPollTimer = null;

async function syncBackgroundJobs() {
  try {
    const res = await apiRequest('/api/jobs');
    const jobs = res.data || [];
    const processing = jobs.filter((j) => j.status === 'processing');

    const pill = document.getElementById('bgJobsPill');
    if (pill) {
      if (processing.length > 0) {
        pill.textContent = `Procesando ${processing.length} tarea(s)...`;
        pill.classList.remove('hidden');
      } else {
        pill.classList.add('hidden');
      }
    }

    for (const job of jobs) {
      if ((job.status === 'done' || job.status === 'error') && !notifiedJobIds.has(job.id)) {
        notifiedJobIds.add(job.id);
        showToast(job.message || 'Tarea finalizada.', job.status === 'done' ? 'success' : 'error');
        window.dispatchEvent(new CustomEvent('legajo-job-finished', { detail: job }));
      }
    }

    clearTimeout(jobPollTimer);
    if (processing.length > 0) {
      jobPollTimer = setTimeout(syncBackgroundJobs, 2000);
    }
  } catch {
    // ignore transient poll errors
  }
}

window.trackBackgroundJob = () => {
  clearTimeout(jobPollTimer);
  syncBackgroundJobs();
};

window.getCurrentViewName = () => currentViewName;

const PAGE_TITLES = {
  dashboard: 'Dashboard',
  legajos: 'Legajos',
  'nuevo-legajo': 'Nuevo Legajo',
  'carga-masiva': 'Carga Masiva de Legajos (FACEL)',
  'legajo-detalle': 'Detalle de Legajo',
  proveedores: 'Proveedores',
  categorias: 'Categorías de Documentos',
  destinatarios: 'Destinatarios de Correo',
  usuarios: 'Usuarios',
  'mi-perfil': 'Mi Perfil'
};

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.add('hidden');
}

async function navigate(view, params = {}) {
  closeSidebar();
  currentViewName = view;

  document.querySelectorAll('.nav-item').forEach((btn) => {
    const activeView = view === 'legajo-detalle' ? 'legajos' : view;
    btn.classList.toggle('active', btn.dataset.view === activeView);
  });

  document.getElementById('pageTitle').textContent = PAGE_TITLES[view] || 'Legajos Operaciones';
  const main = document.getElementById('mainContent');

  try {
    if (view === 'dashboard') {
      await renderDashboard(main, { navigate, user: currentUser });
    } else if (view === 'legajos') {
      await renderLegajos(main, { navigate, user: currentUser });
    } else if (view === 'nuevo-legajo') {
      await renderNuevoLegajo(main, { navigate, user: currentUser });
    } else if (view === 'carga-masiva') {
      await renderCargaMasiva(main, { navigate, user: currentUser });
    } else if (view === 'legajo-detalle') {
      await renderLegajoDetalle(main, { legajoId: params.legajoId, navigate, user: currentUser });
    } else if (view === 'proveedores') {
      await renderProveedores(main, { user: currentUser });
    } else if (view === 'categorias') {
      await renderCategorias(main);
    } else if (view === 'destinatarios') {
      await renderDestinatarios(main);
    } else if (view === 'usuarios') {
      await renderUsuarios(main);
    } else if (view === 'mi-perfil') {
      await renderMiPerfil(main, {
        user: currentUser,
        onUserUpdated: (updated) => {
          currentUser = updated;
          document.getElementById('userName').textContent = updated.nombre;
        }
      });
    }
  } catch (err) {
    showToast(err.message, 'error');
    main.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

async function bootstrap() {
  try {
    const me = await apiRequest('/api/auth/me');
    currentUser = me.user;
  } catch {
    return;
  }

  document.getElementById('userName').textContent = currentUser.nombre;
  const roleBadge = document.getElementById('userRoleBadge');
  roleBadge.textContent = currentUser.rol.toUpperCase();

  if (currentUser.rol === 'admin' || currentUser.rol === 'digitador') {
    document.querySelectorAll('.role-writer').forEach((el) => el.classList.remove('hidden'));
  }
  if (currentUser.rol === 'admin') {
    document.querySelectorAll('.role-admin').forEach((el) => el.classList.remove('hidden'));
  }

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.view));
  });

  const appShell = document.querySelector('.app-shell');
  if (localStorage.getItem('sidebarCollapsed') === '1' && window.innerWidth > 768) {
    appShell.classList.add('sidebar-collapsed');
  }

  function toggleMenu() {
    if (window.innerWidth <= 768) {
      const isOpen = document.getElementById('sidebar').classList.toggle('open');
      document.getElementById('sidebarOverlay').classList.toggle('hidden', !isOpen);
    } else {
      const collapsed = appShell.classList.toggle('sidebar-collapsed');
      localStorage.setItem('sidebarCollapsed', collapsed ? '1' : '0');
    }
  }

  document.getElementById('menuToggleBtn').addEventListener('click', toggleMenu);
  document.getElementById('sidebarCollapseBtn')?.addEventListener('click', toggleMenu);

  document.getElementById('sidebarOverlay').addEventListener('click', closeSidebar);
  document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
  document.getElementById('modalBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modalBackdrop') closeModal();
  });

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login.html';
  });

  await navigate('dashboard');
  syncBackgroundJobs();
}

bootstrap();
