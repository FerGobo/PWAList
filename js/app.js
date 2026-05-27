
'use strict';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('./sw.js', {
        scope: './'
      });

      pwaLog('Service Worker registrado com sucesso', 'ok');

      if (registration.installing) {
        pwaLog('SW: estado → installing', 'warn');
        trackSWState(registration.installing);
      }

      registration.addEventListener('updatefound', () => {
        pwaLog('SW: nova versão encontrada', 'warn');
        const newWorker = registration.installing;
        if (newWorker) trackSWState(newWorker);
      });

      if (navigator.serviceWorker.controller) {
        pwaLog('SW: página controlada pelo SW ativo', 'ok');
      }

    } catch (err) {
      pwaLog(`Falha ao registrar SW: ${err.message}`, 'err');
    }
  });

  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'CACHE_UPDATED') {
      pwaLog(`Cache atualizado: ${event.data.url}`, 'ok');
    }
    if (event.data?.type === 'SW_VERSION') {
      pwaLog(`SW versão: ${event.data.version}`, 'ok');
    }
  });

} else {
  pwaLog('Service Worker não suportado neste navegador', 'err');
}
function trackSWState(worker) {
  worker.addEventListener('statechange', () => {
    pwaLog(`SW: estado → ${worker.state}`,
      worker.state === 'activated' ? 'ok' : 'warn');
  });
}

let deferredPrompt = null;
const btnInstall   = document.getElementById('btn-install');

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  btnInstall.hidden = false;
  pwaLog('App elegível para instalação (PWA criteria met)', 'ok');
});

btnInstall.addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  pwaLog(`Resultado da instalação: ${outcome}`, outcome === 'accepted' ? 'ok' : 'warn');
  deferredPrompt  = null;
  btnInstall.hidden = true;
});

window.addEventListener('appinstalled', () => {
  pwaLog('App instalado com sucesso!', 'ok');
  btnInstall.hidden = true;
  showToast('✓ App instalado!', 'online');
});

function updateOnlineStatus() {
  if (navigator.onLine) {
    showToast('● Online — dados sincronizados', 'online');
    pwaLog('Conexão: online', 'ok');
  } else {
    showToast('○ Offline — usando cache local', 'offline');
    pwaLog('Conexão: offline (cache ativo)', 'warn');
  }
}

window.addEventListener('online',  updateOnlineStatus);
window.addEventListener('offline', updateOnlineStatus);

pwaLog(`Conexão inicial: ${navigator.onLine ? 'online' : 'offline'}`,
       navigator.onLine ? 'ok' : 'warn');


const STORAGE_KEY = 'pwa_tasks_v1';

/** @type {Array<{id:string, text:string, done:boolean, priority:string, createdAt:string}>} */
let tasks  = loadTasks();
let filter = 'all'; 

const taskInput      = document.getElementById('task-input');
const prioritySelect = document.getElementById('priority-select');
const btnAdd         = document.getElementById('btn-add');
const taskList       = document.getElementById('task-list');
const emptyState     = document.getElementById('empty-state');
const btnClear       = document.getElementById('btn-clear');
const filterBtns     = document.querySelectorAll('.filter-btn');
const statTotal      = document.getElementById('stat-total');
const statDone       = document.getElementById('stat-done');
const statPending    = document.getElementById('stat-pending');


render();


btnAdd.addEventListener('click', addTask);
taskInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') addTask();
});

function addTask() {
  const text = taskInput.value.trim();
  if (!text) {
    taskInput.focus();
    taskInput.classList.add('shake');
    setTimeout(() => taskInput.classList.remove('shake'), 400);
    return;
  }

  const task = {
    id:        crypto.randomUUID(),
    text,
    done:      false,
    priority:  prioritySelect.value,
    createdAt: new Date().toISOString()
  };

  tasks.unshift(task);       // mais recente no topo
  saveTasks();
  render();

  taskInput.value = '';
  taskInput.focus();
}

function toggleTask(id) {
  const task = tasks.find(t => t.id === id);
  if (task) {
    task.done = !task.done;
    saveTasks();
    render();
  }
}

function deleteTask(id) {
  tasks = tasks.filter(t => t.id !== id);
  saveTasks();
  render();
}

function clearDone() {
  tasks = tasks.filter(t => !t.done);
  saveTasks();
  render();
}

btnClear.addEventListener('click', clearDone);

// Filtros
filterBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    filter = btn.dataset.filter;
    filterBtns.forEach(b => {
      b.classList.toggle('active', b === btn);
      b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
    });
    render();
  });
});

function render() {
  const filtered = tasks.filter(t => {
    if (filter === 'done')    return t.done;
    if (filter === 'pending') return !t.done;
    return true;
  });

  taskList.innerHTML = '';

  if (filtered.length === 0) {
    emptyState.hidden = false;
  } else {
    emptyState.hidden = true;
    filtered.forEach(task => {
      taskList.appendChild(buildTaskItem(task));
    });
  }

  const total   = tasks.length;
  const done    = tasks.filter(t => t.done).length;
  const pending = total - done;

  animateStat(statTotal,   total);
  animateStat(statDone,    done);
  animateStat(statPending, pending);

  btnClear.hidden = done === 0;
}

function buildTaskItem(task) {
  const li = document.createElement('li');
  li.className  = `task-item${task.done ? ' done' : ''}`;
  li.dataset.priority = task.priority;
  li.dataset.id = task.id;

  const date = new Date(task.createdAt);
  const dateStr = date.toLocaleDateString('pt-BR', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
  });

  const badgeLabels = { high: 'Alta', medium: 'Média', low: 'Baixa' };

  li.innerHTML = `
    <input
      type="checkbox"
      class="task-check"
      ${task.done ? 'checked' : ''}
      aria-label="Marcar como ${task.done ? 'pendente' : 'concluída'}"
    />
    <div class="task-body">
      <p class="task-text">${escapeHtml(task.text)}</p>
      <div class="task-meta">
        <span class="task-date">${dateStr}</span>
        <span class="task-badge badge-${task.priority}">${badgeLabels[task.priority]}</span>
      </div>
    </div>
    <button class="btn-delete" aria-label="Excluir tarefa">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="3 6 5 6 21 6"/>
        <path d="M19 6l-1 14H6L5 6"/>
        <path d="M10 11v6M14 11v6"/>
        <path d="M9 6V4h6v2"/>
      </svg>
    </button>
  `;

  li.querySelector('.task-check').addEventListener('change', () => toggleTask(task.id));
  li.querySelector('.btn-delete').addEventListener('click',  () => deleteTask(task.id));

  return li;
}

function animateStat(el, value) {
  if (el.textContent !== String(value)) {
    el.textContent = value;
    el.classList.add('bump');
    setTimeout(() => el.classList.remove('bump'), 250);
  }
}

function loadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    pwaLog(`${parsed.length} tarefa(s) carregada(s) do localStorage`, 'ok');
    return parsed;
  } catch {
    pwaLog('Erro ao ler localStorage; iniciando vazio', 'err');
    return [];
  }
}

function saveTasks() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  } catch (e) {
    pwaLog(`Erro ao salvar no localStorage: ${e.message}`, 'err');
  }
}

function showToast(msg, type = '') {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.className   = `toast${type ? ' ' + type : ''} show`;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => toast.classList.remove('show'), 3000);
}

function pwaLog(msg, level = '') {
  const ul = document.getElementById('pwa-log');
  const li = document.createElement('li');
  if (level) li.className = level;
  li.textContent = `[${new Date().toLocaleTimeString('pt-BR')}] ${msg}`;
  ul.prepend(li);      // mais recente no topo
  // limita a 12 entradas
  while (ul.children.length > 12) ul.lastChild.remove();
  console.log(`[PWA] ${msg}`);
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const shakeStyle = document.createElement('style');
shakeStyle.textContent = `
  @keyframes shake {
    0%,100%{ transform:translateX(0) }
    20%{ transform:translateX(-6px) }
    40%{ transform:translateX(6px) }
    60%{ transform:translateX(-4px) }
    80%{ transform:translateX(4px) }
  }
  .shake{ animation: shake .35s ease; border-color: var(--accent2) !important; }
`;
document.head.appendChild(shakeStyle);
