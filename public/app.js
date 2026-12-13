const $ = (sel) => document.querySelector(sel);
const REFRESH_MS = 60_000;

const state = {
  coords: null,      // { lat, lon, label }
  data: null,        // last /api/departures response
  view: 'destinations',
  mode: 'all',
  filter: '',
  demo: new URLSearchParams(location.search).has('demo'),
  timer: null,
};

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
const fmtClock = (iso) => (iso ? clock.format(new Date(iso)) : '');
const minsUntil = (iso) => Math.round((Date.parse(iso) - Date.now()) / 60000);
const dueLabel = (iso) => {
  const m = minsUntil(iso);
  if (m <= 0) return 'Due';
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}`;
};
const icon = (mode) => (mode === 'rail' ? '🚆' : '🚌');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- API ----------

const NO_SERVER =
  'The app’s server isn’t answering. Start it with “npm start” and open the address it prints (e.g. http://localhost:3000). ' +
  'Opening public/index.html directly, or hosting the public folder on its own (Live Server, GitHub Pages, Netlify), won’t work.';

/** GET a JSON API route, turning HTML error pages and network failures into readable errors. */
// Resolve API routes next to app.js, so the app works under a sub-path
// such as https://example.com/travel/ as well as at the site root.
const API_BASE = new URL('./', import.meta.url);

async function api(path) {
  let res;
  try {
    res = await fetch(new URL(path.replace(/^\//, ''), API_BASE), { headers: { accept: 'application/json' } });
  } catch {
    throw new Error(location.protocol === 'file:' ? NO_SERVER : 'Network error. Check your connection and try again.');
  }
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('json')) {
    if (res.status === 404 || res.ok) throw new Error(NO_SERVER);
    throw new Error(`The server or a proxy in front of it returned an HTTP ${res.status} page instead of data. Try again in a moment.`);
  }
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return body;
}

// ---------- location ----------

function locate() {
  if (!('geolocation' in navigator)) {
    setWhere('Location isn’t available in this browser. Enter a postcode instead.');
    return;
  }
  const btn = $('#locate');
  btn.disabled = true;
  setWhere('Finding you…');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      btn.disabled = false;
      const { latitude: lat, longitude: lon, accuracy } = pos.coords;
      state.coords = { lat, lon, label: `your location (±${Math.round(accuracy)} m)` };
      load();
    },
    (err) => {
      btn.disabled = false;
      const msg = err.code === err.PERMISSION_DENIED
        ? 'Location permission was refused. Enter a postcode or town instead.'
        : 'Couldn’t get your location. Enter a postcode or town instead.';
      setWhere(msg);
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
  );
}

async function searchPlace(q) {
  setWhere(`Looking up “${q}”…`);
  try {
    const body = await api(`/api/geocode?q=${encodeURIComponent(q)}`);
    state.coords = { lat: body.lat, lon: body.lon, label: body.label };
    load();
  } catch (err) {
    setWhere(`Couldn’t find “${q}”. ${err.message}`);
  }
}

function setWhere(text) { $('#where').textContent = text; }

// ---------- data ----------

async function load() {
  if (!state.coords) return;
  clearTimeout(state.timer);
  const { lat, lon, label } = state.coords;
  setWhere(`Checking departures near ${label}…`);
  try {
    const q = new URLSearchParams({ lat: lat.toFixed(5), lon: lon.toFixed(5) });
    if (state.demo) q.set('demo', '1');
    const body = await api(`/api/departures?${q}`);
    state.data = body;
    setWhere(`Near ${label} · updated ${fmtClock(body.generatedAt)}${body.demo ? ' · demo data' : ''}`);
  } catch (err) {
    setWhere(`Couldn’t load departures: ${err.message}`);
  }
  render();
  state.timer = setTimeout(load, REFRESH_MS);
}

// ---------- rendering ----------

function render() {
  const data = state.data;
  const warnings = $('#warnings');
  warnings.hidden = !data?.warnings?.length;
  warnings.innerHTML = (data?.warnings ?? []).map((w) => `<p>${esc(w)}</p>`).join('');

  $('#destinations').hidden = state.view !== 'destinations';
  $('#boards').hidden = state.view !== 'boards';
  const empty = $('#empty');

  if (!data) {
    $('#destinations').replaceChildren();
    $('#boards').replaceChildren();
    empty.hidden = false;
    empty.textContent = 'Tap “Use my location” to see where you can go next.';
    return;
  }
  const shown = state.view === 'destinations' ? renderDestinations(data) : renderBoards(data);
  empty.hidden = shown > 0;
  empty.textContent = data.stops.length
    ? 'No departures match. Try another filter.'
    : 'No stations or bus stops found within walking distance.';
}

function modeMatch(mode) { return state.mode === 'all' || state.mode === mode; }

function renderDestinations(data) {
  const f = state.filter.toLowerCase();
  const tpl = $('#dest-tpl');
  const frag = document.createDocumentFragment();
  let count = 0;
  for (const d of data.destinations) {
    const opts = d.options.filter((o) => modeMatch(o.mode));
    if (!opts.length || (f && !d.name.toLowerCase().includes(f))) continue;
    const next = opts[0];
    const node = tpl.content.cloneNode(true);
    node.querySelector('.mode-icon').textContent = icon(next.mode);
    node.querySelector('.dest-name').textContent = d.name;
    node.querySelector('.dest-meta').textContent = describe(next);
    node.querySelector('.due-mins').textContent = dueLabel(next.departs);
    node.querySelector('.due-clock').textContent = fmtClock(next.departs);
    node.querySelector('.dest-flags').innerHTML = flags(next);
    node.querySelector('.options').innerHTML = opts.slice(1).map((o) =>
      `<li>Later: ${icon(o.mode)} ${fmtClock(o.departs)} (${esc(dueLabel(o.departs))}) · ${esc(describe(o))}</li>`,
    ).join('') || '<li>No later options in the next couple of hours.</li>';
    frag.append(node);
    count++;
  }
  $('#destinations').replaceChildren(frag);
  return count;
}

function describe(o) {
  const parts = [];
  if (o.line) parts.push(`${o.mode === 'bus' ? 'Bus ' : ''}${o.line}`);
  if (!o.isFinalStop && o.finalDestination) parts.push(`to ${o.finalDestination}`);
  const stop = o.from.indicator ? `${o.from.name} (${o.from.indicator})` : o.from.name;
  parts.push(`from ${stop}${o.platform ? `, plat ${o.platform}` : ''}`);
  if (o.arrives) parts.push(`arr ${fmtClock(o.arrives)}`);
  return parts.join(' · ');
}

function flags(o) {
  const out = [`<span class="flag">${o.from.walkMinutes} min walk</span>`];
  if (!o.canMakeIt) out.push('<span class="flag hurry">You may not make this one</span>');
  if (o.status === 'late' || o.status === 'delayed') out.push(`<span class="flag late">${esc(o.statusText)}</span>`);
  if (o.status === 'scheduled') out.push('<span class="flag">Timetabled</span>');
  return out.join('');
}

function renderBoards(data) {
  const stops = data.stops.filter((s) => modeMatch(s.type));
  const html = stops.map((s) => {
    const title = `${icon(s.type)} ${esc(s.name)}${s.indicator ? ` (${esc(s.indicator)})` : ''}`;
    const sub = `${s.distance} m · ${s.walkMinutes} min walk`;
    let body;
    if (s.error) body = `<p class="note">Live times unavailable: ${esc(s.error)}</p>`;
    else if (s.unsupported) body = '<p class="note">No API key configured for this stop.</p>';
    else if (!s.departures.length) body = '<p class="note">No departures in the next couple of hours.</p>';
    else {
      body = `<table><tbody>${s.departures.slice(0, 10).map((d) => {
        const cancelled = d.status === 'cancelled';
        return `<tr><td class="t">${fmtClock(d.scheduled)}</td>
          <td class="${cancelled ? 'cancelled' : ''}">${d.line ? `<b>${esc(d.line)}</b> ` : ''}${esc(d.destination)}${d.platform ? ` <small style="white-space:nowrap">· plat ${esc(d.platform)}</small>` : ''}</td>
          <td class="s">${esc(d.statusText)}</td></tr>`;
      }).join('')}</tbody></table>`;
    }
    return `<div class="board"><h2><span class="${s.type}">${title}</span><small>${sub}</small></h2>${body}</div>`;
  }).join('');
  $('#boards').innerHTML = html;
  return stops.length;
}

// ---------- wiring ----------

$('#locate').addEventListener('click', locate);
$('#search').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('#q').value.trim();
  if (q) searchPlace(q);
});
document.querySelectorAll('[role=tab]').forEach((b) => b.addEventListener('click', () => {
  state.view = b.dataset.view;
  document.querySelectorAll('[role=tab]').forEach((t) => t.setAttribute('aria-selected', String(t === b)));
  render();
}));
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
  state.mode = b.dataset.mode;
  document.querySelectorAll('[data-mode]').forEach((t) => t.setAttribute('aria-pressed', String(t === b)));
  render();
}));
$('#filter').addEventListener('input', (e) => { state.filter = e.target.value; render(); });
$('#demo').checked = state.demo;
$('#demo').addEventListener('change', (e) => {
  state.demo = e.target.checked;
  if (state.demo && !state.coords) state.coords = { lat: 51.5308, lon: -0.1238, label: 'a demo location' };
  load();
});
// Keep the "in N min" labels fresh between refreshes.
setInterval(() => state.data && render(), 20_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.coords) load(); });

api('/api/config').then((c) => {
  if (c.demo) { state.demo = true; $('#demo').checked = true; }
  $('#status').textContent = c.demo
    ? 'Running in demo mode with sample data.'
    : `Live trains: ${c.trains ?? 'not configured'} · Live buses: ${c.buses}`;
}).catch((err) => {
  // Say so up front rather than after the user taps "Use my location".
  const w = $('#warnings');
  w.hidden = false;
  w.textContent = err.message;
});

render();
if (state.demo) { state.coords = { lat: 51.5308, lon: -0.1238, label: 'a demo location' }; load(); }
else if (navigator.permissions?.query) {
  // If location was already allowed, skip the button tap.
  navigator.permissions.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted') locate(); }).catch(() => {});
}
