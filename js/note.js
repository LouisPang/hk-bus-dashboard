const DEFAULT_NOTES_API_URL =
  'https://tight-meadow-e6e3.pangshuntak12493.workers.dev/notes';

const LS_KEYS = {
  author: 'hk-bus-dashboard.note-author',
  pin: 'hk-bus-dashboard.note-pin',
  apiUrl: 'hk-bus-dashboard.note-api-url'
};

const authorInput = document.getElementById('note-author');
const pinInput = document.getElementById('note-pin');
const textInput = document.getElementById('note-text');
const ttlSelect = document.getElementById('note-ttl');
const sendBtn = document.getElementById('send-note-btn');
const sendStatus = document.getElementById('send-status');
const activeNotesEl = document.getElementById('active-notes-list');
const reloadNotesBtn = document.getElementById('reload-notes-btn');
const workerUrlInput = document.getElementById('worker-url');

const lookupProvider = document.getElementById('lookup-provider');
const lookupRoute = document.getElementById('lookup-route');
const lookupBtn = document.getElementById('lookup-btn');
const lookupResults = document.getElementById('lookup-results');
const copiedSnippet = document.getElementById('copied-snippet');
const pinnedRouteBox = document.getElementById('pinned-route-box');
const pinnedStatusEl = document.getElementById('pinned-status');
const reloadPinnedBtn = document.getElementById('reload-pinned-btn');

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function getApiUrl() {
  const val = (workerUrlInput?.value || '').trim();
  return val || DEFAULT_NOTES_API_URL;
}

function getPinnedRouteUrl() {
  return getApiUrl().replace(/\/notes\/?(\?.*)?$/, '/pinned-route$1');
}

function setPinnedStatus(msg, isError = false) {
  if (!pinnedStatusEl) return;
  pinnedStatusEl.textContent = msg;
  pinnedStatusEl.className = `status-banner ${isError ? 'err' : 'ok'}`;
  pinnedStatusEl.style.marginTop = '0';
  pinnedStatusEl.style.marginBottom = '10px';
}

function setStatus(msg, isError = false) {
  sendStatus.textContent = msg;
  sendStatus.className = `status-banner ${isError ? 'err' : 'ok'}`;
}

function formatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('zh-HK', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

function restoreSettings() {
  try {
    authorInput.value = localStorage.getItem(LS_KEYS.author) || '';
    pinInput.value = localStorage.getItem(LS_KEYS.pin) || '';
    workerUrlInput.value =
      localStorage.getItem(LS_KEYS.apiUrl) || DEFAULT_NOTES_API_URL;
  } catch (e) {
    workerUrlInput.value = DEFAULT_NOTES_API_URL;
  }
}

function persistSettings() {
  try {
    localStorage.setItem(LS_KEYS.author, authorInput.value.trim());
    localStorage.setItem(LS_KEYS.pin, pinInput.value);
    localStorage.setItem(LS_KEYS.apiUrl, getApiUrl());
  } catch (e) {}
}

function renderActiveNotes(notes) {
  if (!Array.isArray(notes) || notes.length === 0) {
    activeNotesEl.innerHTML =
      '<div style="color:var(--sub);font-size:0.9rem;">目前沒有留言。</div>';
    return;
  }

  activeNotesEl.innerHTML = notes
    .map((n) => {
      const expText = n.expiresAt ? ` · 到期 ${formatTime(n.expiresAt)}` : ' · 長期置頂';
      return `
        <div class="note-row">
          <div>
            <div class="note-meta">${escapeHtml(n.author || '家人')} · ${escapeHtml(formatTime(n.createdAt))}${escapeHtml(expText)}</div>
            <div class="note-body">${escapeHtml(n.text)}</div>
          </div>
          <button type="button" class="btn btn-danger btn-small" data-delete-id="${escapeHtml(n.id)}">刪除</button>
        </div>
      `;
    })
    .join('');
}

async function loadNotes() {
  activeNotesEl.innerHTML =
    '<div style="color:var(--sub);font-size:0.9rem;">讀取中...</div>';
  try {
    const res = await fetch(getApiUrl(), { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    renderActiveNotes(json.notes || []);
  } catch (err) {
    activeNotesEl.innerHTML = `<div style="color:var(--danger);font-size:0.9rem;">未能讀取留言 (${escapeHtml(err.message)})。請確認 Cloudflare Worker 已部署 /notes 路由。</div>`;
  }
}

async function sendNote() {
  const author = authorInput.value.trim() || '家人';
  const pin = pinInput.value.trim();
  const text = textInput.value.trim();
  const ttlHours = Number(ttlSelect.value) || 0;

  if (!pin) {
    setStatus('請先輸入家庭密碼 (PIN)。', true);
    return;
  }
  if (!text) {
    setStatus('請輸入留言內容。', true);
    return;
  }

  persistSettings();
  sendBtn.disabled = true;
  setStatus('發送中...');

  try {
    const res = await fetch(getApiUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Family-Pin': pin
      },
      body: JSON.stringify({ author, text, ttlHours })
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error || `HTTP ${res.status}`);
    }
    textInput.value = '';
    setStatus('已發送！婆婆畫面將會自動顯示。');
    renderActiveNotes(json.notes || []);
  } catch (err) {
    setStatus(`發送失敗：${err.message}`, true);
  } finally {
    sendBtn.disabled = false;
  }
}

async function deleteNote(id) {
  const pin = pinInput.value.trim();
  if (!pin) {
    setStatus('刪除留言前請先輸入家庭密碼 (PIN)。', true);
    return;
  }
  persistSettings();
  try {
    const res = await fetch(`${getApiUrl()}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { 'X-Family-Pin': pin }
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
    setStatus('已刪除留言。');
    renderActiveNotes(json.notes || []);
  } catch (err) {
    setStatus(`刪除失敗：${err.message}`, true);
  }
}

function renderPinnedRoute(route) {
  if (!pinnedRouteBox) return;
  if (!route || !route.route || !route.stopId) {
    pinnedRouteBox.innerHTML =
      '<div style="color:var(--sub);font-size:0.9rem;">目前沒有遙距置頂路線。</div>';
    return;
  }
  const providerLabel =
    route.provider === 'ctb'
      ? '城巴'
      : route.provider === 'lwb'
        ? '龍運'
        : '九巴';
  pinnedRouteBox.innerHTML = `
    <div class="note-row">
      <div>
        <div class="note-meta">${escapeHtml(providerLabel)} · 更新於 ${escapeHtml(formatTime(route.updatedAt))}</div>
        <div class="note-body">${escapeHtml(route.route)} 往 ${escapeHtml(route.dest || '---')}</div>
        <div class="stop-result-sub">車站：${escapeHtml(route.stopName || route.stopId)} (${escapeHtml(route.stopId)})</div>
      </div>
      <button type="button" id="unpin-route-btn" class="btn btn-danger btn-small">取消置頂</button>
    </div>
  `;
  const unpinBtn = document.getElementById('unpin-route-btn');
  if (unpinBtn) unpinBtn.addEventListener('click', unpinRoute);
}

async function loadPinnedRoute() {
  if (!pinnedRouteBox) return;
  pinnedRouteBox.innerHTML =
    '<div style="color:var(--sub);font-size:0.9rem;">讀取中...</div>';
  try {
    const res = await fetch(getPinnedRouteUrl(), { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    renderPinnedRoute(json.route || null);
  } catch (err) {
    pinnedRouteBox.innerHTML = `<div style="color:var(--danger);font-size:0.9rem;">未能讀取置頂路線 (${escapeHtml(err.message)})。請確認 Worker 已更新 /pinned-route 路由。</div>`;
  }
}

async function pinRouteToGrandma(item) {
  const pin = pinInput.value.trim();
  if (!pin) {
    setPinnedStatus('置頂路線前請先輸入上方的家庭密碼 (PIN)。', true);
    return;
  }
  persistSettings();
  setPinnedStatus('正在置頂路線...');

  try {
    const res = await fetch(getPinnedRouteUrl(), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Family-Pin': pin
      },
      body: JSON.stringify({
        provider: item.provider,
        route: item.route,
        stopId: item.stopId,
        stopName: item.stopName,
        dest: item.dest,
        serviceType: item.serviceType || 1,
        dir: item.dir || ''
      })
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
    setPinnedStatus(`已將 ${item.route} (${item.stopName}) 置頂到婆婆畫面！`);
    renderPinnedRoute(json.route || null);
  } catch (err) {
    setPinnedStatus(`置頂失敗：${err.message}`, true);
  }
}

async function unpinRoute() {
  const pin = pinInput.value.trim();
  if (!pin) {
    setPinnedStatus('取消置頂前請先輸入上方的家庭密碼 (PIN)。', true);
    return;
  }
  persistSettings();
  setPinnedStatus('正在取消置頂...');

  try {
    const res = await fetch(getPinnedRouteUrl(), {
      method: 'DELETE',
      headers: { 'X-Family-Pin': pin }
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
    setPinnedStatus('已取消置頂路線。');
    renderPinnedRoute(null);
  } catch (err) {
    setPinnedStatus(`取消失敗：${err.message}`, true);
  }
}

async function lookupRouteStops() {
  const provider = lookupProvider.value;
  const route = lookupRoute.value.trim().toUpperCase();
  if (!route) return;

  lookupResults.innerHTML =
    '<div style="color:var(--sub);margin-top:8px;">查詢車站資料中...</div>';
  copiedSnippet.style.display = 'none';

  try {
    const entries = [];
    if (provider === 'ctb') {
      const routeMetaRes = await fetch(
        `https://rt.data.gov.hk/v2/transport/citybus/route/CTB/${encodeURIComponent(route)}`
      );
      const routeMeta = routeMetaRes.ok ? await routeMetaRes.json() : {};
      const destO = routeMeta?.data?.dest_tc || '';
      const destI = routeMeta?.data?.orig_tc || '';

      for (const dir of ['outbound', 'inbound']) {
        const rsRes = await fetch(
          `https://rt.data.gov.hk/v2/transport/citybus/route-stop/CTB/${encodeURIComponent(route)}/${dir}`
        );
        if (!rsRes.ok) continue;
        const rsJson = await rsRes.json();
        const rows = rsJson.data || [];
        const stops = new Array(rows.length);
        let cursor = 0;
        const worker = async () => {
          while (true) {
            const idx = cursor++;
            if (idx >= rows.length) return;
            const r = rows[idx];
            const stopId = String(r.stop).padStart(6, '0');
            try {
              const sRes = await fetch(
                `https://rt.data.gov.hk/v2/transport/citybus/stop/${encodeURIComponent(stopId)}`
              );
              const sJson = sRes.ok ? await sRes.json() : {};
              stops[idx] = {
                provider: 'ctb',
                route,
                stopId,
                stopName: sJson?.data?.name_tc || stopId,
                dest: dir === 'outbound' ? destO : destI,
                dir: dir === 'outbound' ? 'O' : 'I',
                seq: r.seq
              };
            } catch {
              stops[idx] = null;
            }
          }
        };
        await Promise.all(
          Array.from({ length: Math.min(8, rows.length) }, worker)
        );
        entries.push(...stops.filter(Boolean));
      }
    } else {
      for (const dir of ['outbound', 'inbound']) {
        const [metaRes, rsRes] = await Promise.all([
          fetch(
            `https://data.etabus.gov.hk/v1/transport/kmb/route/${encodeURIComponent(route)}/${dir}/1`
          ),
          fetch(
            `https://data.etabus.gov.hk/v1/transport/kmb/route-stop/${encodeURIComponent(route)}/${dir}/1`
          )
        ]);
        if (!rsRes.ok) continue;
        const metaJson = metaRes.ok ? await metaRes.json() : {};
        const rsJson = await rsRes.json();
        const dest = metaJson?.data?.dest_tc || '';
        const rows = rsJson.data || [];

        const stops = await Promise.all(
          rows.map(async (r) => {
            try {
              const sRes = await fetch(
                `https://data.etabus.gov.hk/v1/transport/kmb/stop/${encodeURIComponent(r.stop)}`
              );
              const sJson = sRes.ok ? await sRes.json() : {};
              return {
                provider: 'kmb',
                route,
                stopId: r.stop,
                stopName: sJson?.data?.name_tc || r.stop,
                dest,
                serviceType: 1,
                dir: dir === 'outbound' ? 'O' : 'I',
                seq: r.seq
              };
            } catch {
              return null;
            }
          })
        );
        entries.push(...stops.filter(Boolean));
      }
    }

    if (!entries.length) {
      lookupResults.innerHTML =
        '<div style="color:var(--sub);margin-top:8px;">找不到此路線車站資料。</div>';
      return;
    }

    lookupResults.innerHTML = entries
      .map(
        (e, idx) => `
        <div class="stop-result">
          <div class="stop-result-info">
            <div><b>${escapeHtml(e.stopName)}</b> (第 ${escapeHtml(e.seq)} 站)</div>
            <div class="stop-result-sub">往 ${escapeHtml(e.dest || '---')} · stopId: ${escapeHtml(e.stopId)}</div>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0;">
            <button type="button" class="btn btn-small" style="margin-top:0;" data-pin-idx="${idx}">置頂給婆婆</button>
            <button type="button" class="btn btn-secondary btn-small" data-pick-idx="${idx}">複製</button>
          </div>
        </div>
      `
      )
      .join('');

    lookupResults.querySelectorAll('[data-pin-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = entries[Number(btn.dataset.pinIdx)];
        pinRouteToGrandma(item);
      });
    });

    lookupResults.querySelectorAll('[data-pick-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = entries[Number(btn.dataset.pickIdx)];
        const snippetObj = {
          provider: item.provider,
          route: item.route,
          stopId: item.stopId,
          stopName: item.stopName,
          dest: item.dest,
          serviceType: item.serviceType || 1,
          dir: item.dir
        };
        const formatted = JSON.stringify(snippetObj, null, 2);
        copiedSnippet.textContent = formatted;
        copiedSnippet.style.display = 'block';
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(formatted).catch(() => {});
        }
      });
    });
  } catch (err) {
    lookupResults.innerHTML = `<div style="color:var(--danger);margin-top:8px;">查詢失敗：${escapeHtml(err.message)}</div>`;
  }
}

document.getElementById('preset-chips').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-msg]');
  if (btn) textInput.value = btn.dataset.msg;
});

activeNotesEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-delete-id]');
  if (btn) deleteNote(btn.dataset.deleteId);
});

sendBtn.addEventListener('click', sendNote);
reloadNotesBtn.addEventListener('click', loadNotes);
if (reloadPinnedBtn) reloadPinnedBtn.addEventListener('click', loadPinnedRoute);
workerUrlInput.addEventListener('change', () => {
  persistSettings();
  loadNotes();
  loadPinnedRoute();
});
lookupBtn.addEventListener('click', lookupRouteStops);

restoreSettings();
loadNotes();
loadPinnedRoute();
