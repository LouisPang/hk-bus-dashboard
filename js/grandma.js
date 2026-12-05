/* ES5-only script for maximum compatibility with old tablets and e-ink browsers. */
(function () {
  'use strict';

  /**
   * ── Grandma Fixed Configuration ──
   * Update `placeLabel`, `lat`/`lng`, `notesApiUrl`, and `routes` for Grandma.
   * Tip: Use note.html ("路線站點編號查詢工具") to find exact stopId values.
   */
  var GRANDMA_CONFIG = {
    placeLabel: '屋企附近',
    lat: 22.3775,
    lng: 114.1362,
    refreshIntervalMs: 45000,
    notesRefreshIntervalMs: 60000,
    notesApiUrl: 'https://tight-meadow-e6e3.pangshuntak12493.workers.dev/notes',
    routes: [
      /* Example entry format:
      {
        provider: 'kmb',        // 'kmb', 'lwb', or 'ctb'
        route: '1A',
        stopId: 'YOUR_STOP_ID',
        stopName: '旺角奶路臣街',
        dest: '尖沙咀碼頭',
        serviceType: 1,         // KMB/LWB only (usually 1)
        dir: ''                 // Optional: 'I' or 'O'
      }
      */
    ]
  };

  var HKO_STATIONS = [
    { name: '京士柏', lat: 22.3119, lng: 114.1728 },
    { name: '香港天文台', lat: 22.3019, lng: 114.1742 },
    { name: '黃竹坑', lat: 22.2478, lng: 114.1736 },
    { name: '打鼓嶺', lat: 22.5286, lng: 114.1567 },
    { name: '流浮山', lat: 22.4689, lng: 113.9836 },
    { name: '大埔', lat: 22.4461, lng: 114.1789 },
    { name: '沙田', lat: 22.4025, lng: 114.2097 },
    { name: '屯門', lat: 22.3906, lng: 113.9769 },
    { name: '將軍澳', lat: 22.3158, lng: 114.2558 },
    { name: '西貢', lat: 22.3756, lng: 114.2742 },
    { name: '長洲', lat: 22.2011, lng: 114.0267 },
    { name: '赤鱲角', lat: 22.3094, lng: 113.9219 },
    { name: '青衣', lat: 22.3478, lng: 114.1092 },
    { name: '石崗', lat: 22.4361, lng: 114.0847 },
    { name: '荃灣可觀', lat: 22.3839, lng: 114.1078 },
    { name: '香港公園', lat: 22.2778, lng: 114.1619 },
    { name: '筲箕灣', lat: 22.2817, lng: 114.2361 },
    { name: '九龍城', lat: 22.335, lng: 114.185 },
    { name: '跑馬地', lat: 22.2708, lng: 114.1836 },
    { name: '黃大仙', lat: 22.3422, lng: 114.195 },
    { name: '赤柱', lat: 22.2139, lng: 114.2186 },
    { name: '觀塘', lat: 22.3186, lng: 114.225 },
    { name: '深水埗', lat: 22.3358, lng: 114.1369 },
    { name: '元朗公園', lat: 22.4417, lng: 114.0222 }
  ];

  var WEEKDAYS_TC = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function trimStr(str) {
    return String(str == null ? '' : str).replace(/^\s+|\s+$/g, '');
  }

  function getQueryParam(name) {
    var search = window.location && window.location.search ? window.location.search : '';
    if (!search || search.length < 2) return '';
    var parts = search.slice(1).split('&');
    var i;
    for (i = 0; i < parts.length; i++) {
      var kv = parts[i].split('=');
      if (decodeURIComponent(kv[0]) === name) {
        return decodeURIComponent(kv[1] || '');
      }
    }
    return '';
  }

  function getNotesApiUrl() {
    var override = getQueryParam('notes');
    return override ? override : GRANDMA_CONFIG.notesApiUrl;
  }

  function getPinnedRouteApiUrl() {
    var notesUrl = getNotesApiUrl();
    if (!notesUrl) return '';
    var qIdx = notesUrl.indexOf('?');
    var base = qIdx === -1 ? notesUrl : notesUrl.slice(0, qIdx);
    var query = qIdx === -1 ? '' : notesUrl.slice(qIdx);
    if (base.slice(-1) === '/') base = base.slice(0, -1);
    if (base.slice(-6) === '/notes') {
      return base.slice(0, -6) + '/pinned-route' + query;
    }
    return base + '/pinned-route' + query;
  }

  var remotePinnedRoute = null;

  function makeRouteKey(cfg) {
    return [
      String(cfg.provider || 'kmb').toLowerCase(),
      String(cfg.route || '').toUpperCase(),
      String(cfg.stopId || ''),
      String(cfg.dir || '').toUpperCase()
    ].join('|');
  }

  function getMergedRoutes() {
    var localRoutes = getActiveRoutes();
    var merged = [];
    var seen = {};
    var i;

    if (remotePinnedRoute && remotePinnedRoute.route && remotePinnedRoute.stopId) {
      var pinnedCopy = {
        provider: remotePinnedRoute.provider || 'kmb',
        route: remotePinnedRoute.route,
        stopId: remotePinnedRoute.stopId,
        stopName: remotePinnedRoute.stopName || remotePinnedRoute.stopId,
        dest: remotePinnedRoute.dest || '',
        serviceType: remotePinnedRoute.serviceType || 1,
        dir: remotePinnedRoute.dir || '',
        isPinned: true
      };
      seen[makeRouteKey(pinnedCopy)] = true;
      merged.push(pinnedCopy);
    }

    for (i = 0; i < localRoutes.length; i++) {
      var r = localRoutes[i];
      if (!r || !r.route || !r.stopId) continue;
      var k = makeRouteKey(r);
      if (seen[k]) continue;
      seen[k] = true;
      merged.push(r);
    }

    return merged;
  }

  function getActiveRoutes() {
    if (GRANDMA_CONFIG.routes && GRANDMA_CONFIG.routes.length > 0) {
      return GRANDMA_CONFIG.routes;
    }
    try {
      var raw = window.localStorage && window.localStorage.getItem('hk-bus-dashboard.grandma-routes');
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.length > 0) return parsed;
      }
    } catch (e) { }
    return [];
  }

  function httpGetJson(url, timeoutMs, callback) {
    var xhr = new XMLHttpRequest();
    var done = false;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      try {
        xhr.abort();
      } catch (e) { }
      callback(new Error('timeout'), null);
    }, timeoutMs || 9000);

    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4 || done) return;
      done = true;
      clearTimeout(timer);
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          callback(null, JSON.parse(xhr.responseText));
        } catch (err) {
          callback(err, null);
        }
      } else {
        callback(new Error('HTTP ' + xhr.status), null);
      }
    };

    try {
      var sep = url.indexOf('?') === -1 ? '?' : '&';
      xhr.open('GET', url + sep + '_t=' + new Date().getTime(), true);
      xhr.send(null);
    } catch (err) {
      if (!done) {
        done = true;
        clearTimeout(timer);
        callback(err, null);
      }
    }
  }

  function updateClockAndDate() {
    var now = new Date();
    var clockEl = document.getElementById('grandma-clock');
    var dateEl = document.getElementById('grandma-date');
    if (clockEl) {
      clockEl.textContent = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    }
    if (dateEl) {
      dateEl.textContent =
        (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + WEEKDAYS_TC[now.getDay()];
    }
  }

  function setLastRefreshTime() {
    var now = new Date();
    var el = document.getElementById('last-refresh-text');
    if (el) {
      el.textContent = '最後更新：' + pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    }
  }

  function getDistanceSq(lat1, lng1, lat2, lng2) {
    var dLat = lat2 - lat1;
    var dLng = lng2 - lng1;
    return dLat * dLat + dLng * dLng;
  }

  function pickNearestTemp(tempList) {
    if (!tempList || !tempList.length) return null;
    var byName = {};
    var i;
    for (i = 0; i < tempList.length; i++) {
      byName[tempList[i].place] = tempList[i];
    }
    var best = null;
    var bestDist = Infinity;
    for (i = 0; i < HKO_STATIONS.length; i++) {
      var stn = HKO_STATIONS[i];
      if (!byName[stn.name]) continue;
      var d = getDistanceSq(GRANDMA_CONFIG.lat, GRANDMA_CONFIG.lng, stn.lat, stn.lng);
      if (d < bestDist) {
        bestDist = d;
        best = byName[stn.name];
      }
    }
    return best || tempList[0];
  }

  function refreshWeather() {
    var base = 'https://data.weather.gov.hk/weatherAPI/opendata/weather.php';
    var state = { rhr: null, flw: null, warnsum: null, fnd: null, pending: 4 };

    function renderIfReady() {
      state.pending--;
      if (state.pending > 0) return;

      var mainEl = document.getElementById('weather-main');
      var warnEl = document.getElementById('weather-warning');
      var advEl = document.getElementById('weather-advice');

      var parts = [];
      if (state.rhr && state.rhr.temperature && state.rhr.temperature.data) {
        var t = pickNearestTemp(state.rhr.temperature.data);
        if (t) parts.push(t.place + ' ' + t.value + '°C');
      }
      if (state.rhr && state.rhr.humidity && state.rhr.humidity.data && state.rhr.humidity.data[0]) {
        parts.push('濕度 ' + state.rhr.humidity.data[0].value + '%');
      }
      if (state.fnd && state.fnd.weatherForecast && state.fnd.weatherForecast[0]) {
        var psr = state.fnd.weatherForecast[0].PSR;
        if (psr) parts.push('降雨概率：' + psr);
      }

      if (mainEl) {
        mainEl.textContent = parts.length ? parts.join('　|　') : '天氣資料暫時未能取得';
      }

      var warnings = [];
      if (state.warnsum && typeof state.warnsum === 'object') {
        var k;
        for (k in state.warnsum) {
          if (Object.prototype.hasOwnProperty.call(state.warnsum, k)) {
            var w = state.warnsum[k];
            if (w && (w.name || w.code)) warnings.push(w.name || w.code);
          }
        }
      }

      if (warnEl) {
        if (warnings.length > 0) {
          warnEl.textContent = '⚠️ 天氣警告生效：' + warnings.join('、');
          warnEl.className = 'weather-warning';
        } else {
          warnEl.textContent = '';
          warnEl.className = 'weather-warning hidden';
        }
      }

      if (advEl) {
        var advice = '';
        if (state.flw && state.flw.forecastDesc) {
          advice = state.flw.forecastDesc;
        }
        if (state.flw && state.flw.outlook) {
          advice = advice ? advice + ' ' + state.flw.outlook : state.flw.outlook;
        }
        advEl.textContent = advice || '';
      }
    }

    httpGetJson(base + '?dataType=rhrread&lang=tc', 8000, function (err, data) {
      if (!err) state.rhr = data;
      renderIfReady();
    });
    httpGetJson(base + '?dataType=flw&lang=tc', 8000, function (err, data) {
      if (!err) state.flw = data;
      renderIfReady();
    });
    httpGetJson(base + '?dataType=warnsum&lang=tc', 8000, function (err, data) {
      if (!err) state.warnsum = data;
      renderIfReady();
    });
    httpGetJson(base + '?dataType=fnd&lang=tc', 8000, function (err, data) {
      if (!err) state.fnd = data;
      renderIfReady();
    });
  }

  function formatNoteTime(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    var now = new Date();
    var isToday =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    var hm = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    return isToday ? '今日 ' + hm : (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hm;
  }

  function refreshNotes() {
    var apiUrl = getNotesApiUrl();
    var listEl = document.getElementById('notes-list');
    var statusEl = document.getElementById('notes-status');

    if (!apiUrl) {
      if (statusEl) statusEl.textContent = '未設定';
      if (listEl) listEl.innerHTML = '<div class="empty-msg">尚未設定留言系統網址。</div>';
      return;
    }

    httpGetJson(apiUrl, 8000, function (err, json) {
      if (err || !json) {
        if (statusEl) statusEl.textContent = '未能連線';
        if (listEl && listEl.innerHTML.indexOf('note-item') === -1) {
          listEl.innerHTML = '<div class="empty-msg">暫時未能讀取家人留言（如剛部署，請確認 Cloudflare Worker 的 /notes 路由）。</div>';
        }
        return;
      }

      var notes = json.notes || [];
      if (statusEl) {
        statusEl.textContent = notes.length > 0 ? notes.length + ' 則留言' : '暫無留言';
      }

      if (!notes.length) {
        if (listEl) listEl.innerHTML = '<div class="empty-msg">暫無新留言。</div>';
        return;
      }

      var html = '';
      var i;
      for (i = 0; i < notes.length; i++) {
        var n = notes[i];
        html +=
          '<div class="note-item">' +
          '<div class="note-meta">' +
          '<span class="note-author">' + escapeHtml(n.author || '家人') + '</span>' +
          '<span>' + escapeHtml(formatNoteTime(n.createdAt)) + '</span>' +
          '</div>' +
          '<div class="note-text">' + escapeHtml(n.text || '') + '</div>' +
          '</div>';
      }
      if (listEl) listEl.innerHTML = html;
    });
  }

  function buildEtaUrl(cfg) {
    var provider = String(cfg.provider || 'kmb').toLowerCase();
    var route = encodeURIComponent(String(cfg.route || '').toUpperCase());
    if (provider === 'ctb') {
      var ctbStop = String(cfg.stopId || '');
      while (ctbStop.length < 6) ctbStop = '0' + ctbStop;
      return 'https://rt.data.gov.hk/v2/transport/citybus/eta/CTB/' + encodeURIComponent(ctbStop) + '/' + route;
    }
    var st = cfg.serviceType || 1;
    return 'https://data.etabus.gov.hk/v1/transport/kmb/eta/' + encodeURIComponent(cfg.stopId) + '/' + route + '/' + encodeURIComponent(st);
  }

  function getProviderLabel(provider) {
    var p = String(provider || 'kmb').toLowerCase();
    if (p === 'ctb') return '城巴';
    if (p === 'lwb') return '龍運';
    return '九巴';
  }

  function parseEtaList(cfg, json) {
    var rows = json && json.data ? json.data : [];
    var nowMs = new Date().getTime();
    var targetDir = cfg.dir ? String(cfg.dir).toUpperCase() : '';
    var targetRoute = String(cfg.route || '').toUpperCase();
    var list = [];
    var i;

    for (i = 0; i < rows.length; i++) {
      var item = rows[i];
      if (!item || !item.eta) continue;
      if (item.route && String(item.route).toUpperCase() !== targetRoute) continue;
      if (targetDir && item.dir && String(item.dir).toUpperCase() !== targetDir) continue;

      var t = new Date(item.eta).getTime();
      if (isNaN(t)) continue;
      var mins = Math.round((t - nowMs) / 60000);
      if (mins < 0 || mins > 180) continue;

      var remark = trimStr(item.rmk_tc || item.rmk || '');
      list.push({
        minutes: mins,
        dest: item.dest_tc || item.dest_en || cfg.dest || '',
        remark: remark.indexOf('慢') !== -1 ? remark : ''
      });
    }

    list.sort(function (a, b) {
      return a.minutes - b.minutes;
    });
    return list;
  }

  function renderBusCards(entries) {
    var busListEl = document.getElementById('bus-list');
    var busStatusEl = document.getElementById('bus-status');
    if (!busListEl) return;

    if (!entries.length) {
      if (busStatusEl) busStatusEl.textContent = '未設定路線';
      busListEl.innerHTML =
        '<div class="empty-msg">' +
        '尚未設定婆婆常搭巴士路線。<br>' +
        '請先開啟「<a href="note.html" class="footer-link">家人留言管理 / 設定路線</a>」查詢站點編號，再填入 js/grandma.js。' +
        '</div>';
      return;
    }

    var html = '';
    var i;
    for (i = 0; i < entries.length; i++) {
      var entry = entries[i];
      var cfg = entry.cfg;
      var etas = entry.etas || [];
      var first = etas.length > 0 ? etas[0] : null;
      var dest = (first && first.dest) ? first.dest : (cfg.dest || '方向未設定');

      var primaryText = '暫無班次';
      var soonTag = '';
      if (entry.error) {
        primaryText = '資料暫時未能取得';
      } else if (first) {
        if (first.minutes === 0) {
          primaryText = '即將到站';
          soonTag = '<div class="eta-soon-tag">【快將到站】</div>';
        } else {
          primaryText = first.minutes + ' 分鐘';
          if (first.minutes <= 5) {
            soonTag = '<div class="eta-soon-tag">【即將到達】</div>';
          }
        }
      }

      var nextParts = [];
      if (etas.length > 1) nextParts.push(etas[1].minutes + ' 分鐘');
      if (etas.length > 2) nextParts.push(etas[2].minutes + ' 分鐘');
      var nextHtml = nextParts.length
        ? '<div class="eta-next">下班：' + escapeHtml(nextParts.join('、')) + '</div>'
        : '';

      var remarkHtml = (first && first.remark)
        ? '<div class="eta-remark">' + escapeHtml(first.remark) + '</div>'
        : '';

      html +=
        '<div class="bus-card">' +
        '<div class="bus-left">' +
        '<div class="bus-route-row">' +
        '<span class="route-pill">' + escapeHtml(String(cfg.route || '').toUpperCase()) + '</span>' +
        '<span class="provider-tag">' + escapeHtml(getProviderLabel(cfg.provider)) + '</span>' +
        (cfg.isPinned ? ' <span class="provider-tag">遙距置頂</span>' : '') +
        '</div>' +
        '<div class="bus-dest">往 ' + escapeHtml(dest) + '</div>' +
        '<div class="bus-stop">車站：' + escapeHtml(cfg.stopName || cfg.stopId) + '</div>' +
        '</div>' +
        '<div class="bus-right">' +
        '<div class="eta-primary">' + escapeHtml(primaryText) + '</div>' +
        soonTag +
        nextHtml +
        remarkHtml +
        '</div>' +
        '</div>';
    }

    busListEl.innerHTML = html;
    if (busStatusEl) busStatusEl.textContent = '每 45 秒自動更新';
  }

  function fetchPinnedAndRefreshBuses() {
    var pinnedUrl = getPinnedRouteApiUrl();
    if (!pinnedUrl) {
      refreshBusesFromList(getMergedRoutes());
      return;
    }
    httpGetJson(pinnedUrl, 6000, function (err, json) {
      if (!err && json) {
        remotePinnedRoute = (json.route && json.route.route && json.route.stopId) ? json.route : null;
      }
      refreshBusesFromList(getMergedRoutes());
    });
  }

  function refreshBuses() {
    fetchPinnedAndRefreshBuses();
  }

  function refreshBusesFromList(routes) {
    if (!routes.length) {
      renderBusCards([]);
      setLastRefreshTime();
      return;
    }

    var results = new Array(routes.length);
    var remaining = routes.length;

    function onOneDone() {
      remaining--;
      if (remaining > 0) return;
      renderBusCards(results);
      setLastRefreshTime();
    }

    var i;
    for (i = 0; i < routes.length; i++) {
      (function (idx) {
        var cfg = routes[idx];
        var url = buildEtaUrl(cfg);
        httpGetJson(url, 8000, function (err, json) {
          if (err || !json) {
            results[idx] = { cfg: cfg, etas: [], error: true };
          } else {
            results[idx] = { cfg: cfg, etas: parseEtaList(cfg, json), error: false };
          }
          onOneDone();
        });
      })(i);
    }
  }

  function refreshAll() {
    updateClockAndDate();
    refreshBuses();
    refreshWeather();
    refreshNotes();
  }

  function init() {
    var placeEl = document.getElementById('grandma-place');
    if (placeEl) placeEl.textContent = GRANDMA_CONFIG.placeLabel;

    var refreshBtn = document.getElementById('refresh-btn');
    if (refreshBtn) {
      refreshBtn.onclick = function () {
        refreshAll();
      };
    }

    refreshAll();

    setInterval(updateClockAndDate, 15000);
    setInterval(refreshBuses, GRANDMA_CONFIG.refreshIntervalMs);
    setInterval(refreshNotes, GRANDMA_CONFIG.notesRefreshIntervalMs);
    setInterval(refreshWeather, 600000);
  }

  init();
})();
