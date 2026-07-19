// Freylin admin dashboard — vanilla JS, no framework on purpose.
// All data protection lives in the API middleware; this page merely
// redirects to login.html for convenience when the session is missing.

const MASTER_LABEL = { antonina: 'Antonina', elena: 'Elena' };
const DAY_LABEL = ['', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];

const $ = id => document.getElementById(id);

/** fetch wrapper: relative 'api/...' resolves under /admin/, 401 → login. */
async function api(path, options = {}) {
  const res = await fetch(`api/${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (res.status === 401) {
    location.href = 'login.html';
    throw new Error('unauthorized');
  }
  return res;
}

function clearChildren(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

/** td/cell helper — always textContent, never innerHTML (DB values are user input). */
function td(text, className) {
  const cell = document.createElement('td');
  cell.textContent = text ?? '—';
  if (className) cell.className = className;
  return cell;
}

// ===================== tabs =====================

const tabs = document.querySelectorAll('nav.tabs button');
const loadedTabs = new Set();
const TAB_LOADERS = {
  services: loadServices,
  schedule: loadSchedule,
  portfolio: loadPortfolio,
  clients: () => loadClients(''),
  bookings: loadBookings,
};

tabs.forEach(btn => btn.addEventListener('click', () => openTab(btn.dataset.tab)));

function openTab(name) {
  tabs.forEach(btn => btn.classList.toggle('active', btn.dataset.tab === name));
  document.querySelectorAll('section.tab-panel').forEach(panel => {
    panel.classList.toggle('hidden', panel.id !== `tab-${name}`);
  });
  if (!loadedTabs.has(name)) {
    loadedTabs.add(name);
    TAB_LOADERS[name]();
  }
}

// ===================== services =====================

const serviceForm = $('service-form');
const serviceFormPanel = $('service-form-panel');
const serviceFormError = $('service-form-error');
let editingServiceId = null; // null = create mode

async function loadServices() {
  const res = await api('services');
  const { services } = await res.json();
  const body = $('services-body');
  clearChildren(body);
  for (const svc of services) {
    const row = document.createElement('tr');
    if (!svc.active) row.classList.add('inactive');
    row.append(
      td(svc.id),
      td(svc.name_ru, 'wrap'),
      td(svc.category_ru, 'wrap'),
      td(MASTER_LABEL[svc.master] ?? svc.master),
      td(svc.price_from == null ? '—' : svc.price_to == null ? `${svc.price_from} €` : `${svc.price_from}–${svc.price_to} €`),
      td(String(svc.duration_minutes)),
      td(String(svc.sort_order)),
      td(svc.active ? '✓' : '—'),
      td(svc.is_addon ? '✓' : '—'),
    );
    const actions = document.createElement('td');
    const editBtn = document.createElement('button');
    editBtn.textContent = 'Редактировать';
    editBtn.className = 'small';
    editBtn.addEventListener('click', () => openServiceForm(svc));
    const delBtn = document.createElement('button');
    delBtn.textContent = 'Удалить';
    delBtn.className = 'small danger';
    delBtn.addEventListener('click', () => deleteService(svc));
    actions.append(editBtn, ' ', delBtn);
    row.append(actions);
    body.append(row);
  }
}

function openServiceForm(svc = null) {
  editingServiceId = svc?.id ?? null;
  $('service-form-title').textContent = svc ? `Редактирование: ${svc.id}` : 'Новая услуга';
  serviceFormError.classList.add('hidden');
  serviceForm.reset(); // reset restores defaults: active checked, addon not
  if (svc) {
    for (const field of ['master', 'name_ru', 'name_de', 'name_ua',
      'category_ru', 'category_de', 'category_ua',
      'price_from', 'price_to', 'duration_minutes', 'sort_order']) {
      serviceForm.elements[field].value = svc[field] ?? '';
    }
    serviceForm.elements.active.checked = !!svc.active;
    serviceForm.elements.is_addon.checked = !!svc.is_addon;
  }
  serviceFormPanel.classList.remove('hidden');
  serviceForm.elements.name_ru.focus();
}

$('service-add').addEventListener('click', () => openServiceForm());
$('service-form-cancel').addEventListener('click', () => serviceFormPanel.classList.add('hidden'));

serviceForm.addEventListener('submit', async event => {
  event.preventDefault();
  serviceFormError.classList.add('hidden');
  const f = serviceForm.elements;
  const payload = {
    master: f.master.value,
    name_ru: f.name_ru.value,
    name_de: f.name_de.value,
    name_ua: f.name_ua.value,
    category_ru: f.category_ru.value,
    category_de: f.category_de.value,
    category_ua: f.category_ua.value,
    price_from: f.price_from.value === '' ? null : Number(f.price_from.value),
    price_to: f.price_to.value === '' ? null : Number(f.price_to.value),
    duration_minutes: Number(f.duration_minutes.value || 0),
    sort_order: Number(f.sort_order.value || 0),
    active: f.active.checked,
    is_addon: f.is_addon.checked,
  };
  const res = await api(editingServiceId ? `services/${encodeURIComponent(editingServiceId)}` : 'services', {
    method: editingServiceId ? 'PUT' : 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    serviceFormError.textContent = (data.messages ?? [data.message ?? 'Не удалось сохранить']).join('; ');
    serviceFormError.classList.remove('hidden');
    return;
  }
  serviceFormPanel.classList.add('hidden');
  await loadServices();
});

async function deleteService(svc) {
  if (!confirm(`Удалить услугу «${svc.name_ru}» (${svc.id})?`)) return;
  const res = await api(`services/${encodeURIComponent(svc.id)}`, { method: 'DELETE' });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    alert(data.error === 'service_in_use'
      ? 'У услуги есть брони — удалить нельзя. Снимите галочку «Активна», чтобы скрыть её с сайта.'
      : (data.message ?? 'Не удалось удалить'));
    return;
  }
  await loadServices();
}

// ===================== schedule =====================

async function loadSchedule() {
  const res = await api('schedule');
  const { schedule } = await res.json();
  const byKey = new Map(schedule.map(row => [`${row.master}:${row.day_of_week}`, row]));

  const body = $('schedule-body');
  clearChildren(body);
  for (let day = 1; day <= 7; day++) {
    const row = document.createElement('tr');
    row.append(td(DAY_LABEL[day]));
    for (const master of ['antonina', 'elena']) {
      const existing = byKey.get(`${master}:${day}`);
      const cell = document.createElement('td');
      const wrap = document.createElement('div');
      wrap.className = 'day-cell';

      const off = document.createElement('input');
      off.type = 'checkbox';
      off.id = `off-${master}-${day}`;
      const offLabel = document.createElement('label');
      offLabel.htmlFor = off.id;
      offLabel.textContent = 'Выходной';

      const start = document.createElement('input');
      start.type = 'time';
      const end = document.createElement('input');
      end.type = 'time';

      if (existing?.work_start && existing?.work_end) {
        start.value = existing.work_start;
        end.value = existing.work_end;
      } else {
        off.checked = true;
        start.disabled = end.disabled = true;
        start.value = '09:00';
        end.value = '19:00';
      }
      off.addEventListener('change', () => {
        start.disabled = end.disabled = off.checked;
      });

      wrap.append(off, offLabel, start, end);
      cell.append(wrap);
      cell.dataset.master = master;
      cell.dataset.day = String(day);
      row.append(cell);
    }
    body.append(row);
  }
}

$('schedule-save').addEventListener('click', async () => {
  const statusEl = $('schedule-status');
  statusEl.classList.add('hidden');
  const entries = [];
  for (const cell of document.querySelectorAll('#schedule-body td[data-master]')) {
    const [off, start, end] = cell.querySelectorAll('input');
    entries.push({
      master: cell.dataset.master,
      day_of_week: Number(cell.dataset.day),
      off: off.checked,
      work_start: start.value,
      work_end: end.value,
    });
  }
  const res = await api('schedule', { method: 'PUT', body: JSON.stringify({ schedule: entries }) });
  const data = await res.json().catch(() => ({}));
  statusEl.textContent = res.ok
    ? 'Расписание сохранено.'
    : (data.messages ?? ['Не удалось сохранить']).join('; ');
  statusEl.className = res.ok ? 'status-ok' : 'error';
});

// ===================== portfolio =====================

const portfolioForm = $('portfolio-form');
const portfolioStatus = $('portfolio-status');
const portfolioUploadBtn = $('portfolio-upload-btn');

async function loadPortfolio() {
  const res = await api('portfolio');
  const { portfolio } = await res.json();
  const body = $('portfolio-body');
  clearChildren(body);
  for (const item of portfolio) {
    const row = document.createElement('tr');
    if (!item.active) row.classList.add('inactive');

    const thumbCell = document.createElement('td');
    const link = document.createElement('a');
    link.href = `/uploads/portfolio/${item.image_filename}`;
    link.target = '_blank';
    const img = document.createElement('img');
    img.src = link.href;
    img.alt = item.caption || item.image_filename;
    img.className = 'portfolio-thumb';
    img.loading = 'lazy';
    link.append(img);
    thumbCell.append(link);
    row.append(thumbCell);

    row.append(
      td(MASTER_LABEL[item.master] ?? item.master),
      td(item.caption || '—', 'wrap'),
      td(String(item.sort_order)),
    );

    const activeCell = document.createElement('td');
    const activeBox = document.createElement('input');
    activeBox.type = 'checkbox';
    activeBox.checked = !!item.active;
    activeBox.title = 'Показывать на сайте';
    activeBox.addEventListener('change', async () => {
      activeBox.disabled = true;
      const put = await api(`portfolio/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ active: activeBox.checked }),
      });
      activeBox.disabled = false;
      if (!put.ok) {
        activeBox.checked = !activeBox.checked; // revert on failure
        return;
      }
      row.classList.toggle('inactive', !activeBox.checked);
    });
    activeCell.append(activeBox);
    row.append(activeCell);

    row.append(td((item.created_at ?? '').slice(0, 10)));

    const actions = document.createElement('td');
    const delBtn = document.createElement('button');
    delBtn.textContent = 'Удалить';
    delBtn.className = 'small danger';
    delBtn.addEventListener('click', async () => {
      if (!confirm('Удалить фото из портфолио? Файл будет удалён с сервера.')) return;
      const res = await api(`portfolio/${item.id}`, { method: 'DELETE' });
      if (res.ok) await loadPortfolio();
    });
    actions.append(delBtn);
    row.append(actions);
    body.append(row);
  }
}

function setPortfolioStatus(message, ok) {
  portfolioStatus.textContent = message;
  portfolioStatus.className = ok ? 'status-ok' : 'error';
}

portfolioForm.addEventListener('submit', async event => {
  event.preventDefault();
  const f = portfolioForm.elements;
  if (!f.image.files.length) return;

  const data = new FormData();
  data.append('image', f.image.files[0]);
  data.append('master', f.master.value);
  data.append('caption', f.caption.value);
  data.append('sort_order', f.sort_order.value || '0');

  // sharp takes a second or two on big photos — the button doubles as the
  // progress indicator so the form never looks dead mid-upload.
  portfolioUploadBtn.disabled = true;
  portfolioUploadBtn.textContent = 'Загрузка…';
  portfolioStatus.className = 'hidden';
  try {
    // No JSON Content-Type header here: the browser must set the
    // multipart boundary itself.
    const res = await fetch('api/portfolio', { method: 'POST', body: data });
    if (res.status === 401) { location.href = 'login.html'; return; }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setPortfolioStatus(err.message ?? (err.messages ?? ['Не удалось загрузить']).join('; '), false);
      return;
    }
    portfolioForm.reset();
    setPortfolioStatus('Фото загружено.', true);
    await loadPortfolio();
  } catch {
    setPortfolioStatus('Сервер недоступен, попробуйте ещё раз.', false);
  } finally {
    portfolioUploadBtn.disabled = false;
    portfolioUploadBtn.textContent = 'Загрузить';
  }
});

// ===================== clients (read-only) =====================

async function loadClients(search) {
  const query = search ? `?search=${encodeURIComponent(search)}` : '';
  const res = await api(`clients${query}`);
  const { clients } = await res.json();
  const body = $('clients-body');
  clearChildren(body);
  for (const client of clients) {
    const row = document.createElement('tr');
    row.append(
      td(client.phone),
      td(client.name, 'wrap'),
      td(client.master ? MASTER_LABEL[client.master] ?? client.master : '—'),
      td(String(client.visits_count)),
      td(client.last_visit_date),
      td(client.notes, 'wrap'),
    );
    body.append(row);
  }
}

let clientsSearchTimer;
$('clients-search').addEventListener('input', event => {
  clearTimeout(clientsSearchTimer);
  clientsSearchTimer = setTimeout(() => loadClients(event.target.value.trim()), 300);
});

// ===================== bookings (read-only) =====================

async function loadBookings() {
  const params = new URLSearchParams();
  const master = $('bookings-master').value;
  const date = $('bookings-date').value;
  if (master) params.set('master', master);
  if (date) params.set('date', date);
  const qs = params.toString();
  const res = await api(`bookings${qs ? `?${qs}` : ''}`);
  const { bookings } = await res.json();
  const body = $('bookings-body');
  clearChildren(body);
  for (const b of bookings) {
    const addons = b.addon_ids ? JSON.parse(b.addon_ids) : [];
    const row = document.createElement('tr');
    row.append(
      td(b.date),
      td(`${b.start_time}–${b.end_time}`),
      td(MASTER_LABEL[b.master] ?? b.master),
      td(b.client_name, 'wrap'),
      td(b.client_phone),
      td(addons.length ? `${b.service_id} + ${addons.join(', ')}` : b.service_id, 'wrap'),
      td(b.status),
    );
    body.append(row);
  }
}

$('bookings-master').addEventListener('change', loadBookings);
$('bookings-date').addEventListener('change', loadBookings);
$('bookings-reset').addEventListener('click', () => {
  $('bookings-master').value = '';
  $('bookings-date').value = '';
  loadBookings();
});

// ===================== boot =====================

$('logout').addEventListener('click', async () => {
  await fetch('logout', { method: 'POST' });
  location.href = 'login.html';
});

// Session probe: api() itself redirects to login.html on 401.
api('session').then(() => openTab('services')).catch(() => {});
