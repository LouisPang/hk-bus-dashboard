/* ES5-only script for maximum compatibility with old tablets and e-ink browsers. */
(function () {
  'use strict';

  /**
   * ── Grandma Fixed Configuration ──
   * Update `placeLabel`, `lat`/`lng`, `notesApiUrl`, and optional `routes` for Grandma.
   */
  var GRANDMA_CONFIG = {
    placeLabel: '屋企附近',
    lat: 22.3775,
    lng: 114.1362,
    nearbyRadiusKm: 0.3,
    maxNearbyStops: 16,
    refreshIntervalMs: 45000,
    notesRefreshIntervalMs: 60000,
    stopCacheTtlMs: 24 * 60 * 60 * 1000,
    notesApiUrl: 'https://tight-meadow-e6e3.pangshuntak12493.workers.dev/notes',
    routes: [
      /* Optional fixed routes (shown in addition to 300m nearby & remote pinned route) */
    ]
  };

  var NEARBY_CACHE_KEY = 'hk-bus-dashboard.grandma-nearby-stops-v1';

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
    { name: '荃灣城門谷', lat: 22.3758, lng: 114.1242 },
    { name: '香港公園', lat: 22.2778, lng: 114.1619 },
    { name: '筲箕灣', lat: 22.2817, lng: 114.2361 },
    { name: '九龍城', lat: 22.335, lng: 114.185 },
    { name: '跑馬地', lat: 22.2708, lng: 114.1836 },
    { name: '黃大仙', lat: 22.3422, lng: 114.195 },
    { name: '赤柱', lat: 22.2139, lng: 114.2186 },
    { name: '觀塘', lat: 22.3186, lng: 114.225 },
    { name: '深水埗', lat: 22.3358, lng: 114.1369 },
    { name: '啟德跑道公園', lat: 22.3097, lng: 114.2131 },
    { name: '元朗公園', lat: 22.4417, lng: 114.0222 },
    { name: '大美督', lat: 22.475, lng: 114.2378 }
  ];

  var WEEKDAYS_TC = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

  var remotePinnedRoute = null;
  var cachedNearbyStops = null;
  var latestPinnedEntries = [];
  var latestNearbyGroups = [];
  var isNearbyLoading = false;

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

    function getDistanceKm(lat1, lon1, lat2, lon2) {
      var R = 6371;
      var dLat = ((lat2 - lat1) * Math.PI) / 180;
      var dLon = ((lon2 - lon1) * Math.PI) / 180;
      var a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

      function estimateWalkMins(distKm) {
        if (typeof distKm !== 'number' || !isFinite(distKm) || distKm < 0) return null;
        var mins = Math.ceil((distKm * 1000) / 55) + 2;
        return mins < 1 ? 1 : mins;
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

    /* ── Weather (Senior-friendly summary) ── */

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
        var d = getDistanceKm(GRANDMA_CONFIG.lat, GRANDMA_CONFIG.lng, stn.lat, stn.lng);
        if (d < bestDist) {
          bestDist = d;
          best = byName[stn.name];
        }
      }
      return best || tempList[0];
    }

    function buildSeniorWeatherTip(tempVal, psrText, descText) {
      var tips = [];
      var desc = String(descText || '');
      var psr = String(psrText || '');
      if (psr === '高' || psr === '中高' || desc.indexOf('雨') !== -1) {
        tips.push('今日可能落雨，出門記得帶遮');
      }
      if (typeof tempVal === 'number' && !isNaN(tempVal)) {
        if (tempVal <= 17) {
          tips.push('天氣較涼，記得著多件衫');
        } else if (tempVal >= 29) {
          tips.push('天氣較熱，出門記得帶水');
        }
      }
      if (!tips.length) {
        return '今日天氣平穩，適合出門';
      }
      return tips.join('；');
    }

    function refreshWeather() {
      var base = 'https://data.weather.gov.hk/weatherAPI/opendata/weather.php';
      var state = { rhr: null, flw: null, warnsum: null, fnd: null, pending: 4 };

      function renderIfReady() {
        state.pending--;
        if (state.pending > 0) return;

        var stationEl = document.getElementById('weather-station');
        var mainEl = document.getElementById('weather-main');
        var warnEl = document.getElementById('weather-warning');
        var tipEl = document.getElementById('weather-tip');
        var advEl = document.getElementById('weather-advice');

        var tempObj = null;
        var tempVal = NaN;
        if (state.rhr && state.rhr.temperature && state.rhr.temperature.data) {
          tempObj = pickNearestTemp(state.rhr.temperature.data);
          if (tempObj) tempVal = Number(tempObj.value);
        }

        if (stationEl && tempObj && tempObj.place) {
          stationEl.textContent = tempObj.place + '氣溫站';
        }

        var metrics = [];
        if (state.rhr && state.rhr.humidity && state.rhr.humidity.data && state.rhr.humidity.data[0]) {
          metrics.push('濕度 ' + state.rhr.humidity.data[0].value + '%');
        }
        var psr = '';
        if (state.fnd && state.fnd.weatherForecast && state.fnd.weatherForecast[0]) {
          psr = state.fnd.weatherForecast[0].PSR || '';
          if (psr) metrics.push('降雨概率：' + psr);
        }

        if (mainEl) {
          if (tempObj) {
            mainEl.innerHTML =
              '<span class="weather-temp-big">' + escapeHtml(tempObj.value) + '°C</span>' +
              '<span class="weather-metrics">' + escapeHtml(metrics.join('　|　')) + '</span>';
          } else {
            mainEl.textContent = metrics.length ? metrics.join('　|　') : '天氣資料暫時未能取得';
          }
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
            warnEl.textContent = '⚠️ 天氣警告：' + warnings.join('、');
            warnEl.className = 'weather-warning';
          } else {
            warnEl.textContent = '';
            warnEl.className = 'weather-warning hidden';
          }
        }

        var forecastDesc = state.flw && state.flw.forecastDesc ? trimStr(state.flw.forecastDesc) : '';
        if (tipEl) {
          tipEl.textContent = '出門提示：' + buildSeniorWeatherTip(tempVal, psr, forecastDesc);
        }
        if (advEl) {
          advEl.textContent = forecastDesc;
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

    /* ── Family Notes ── */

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
            listEl.innerHTML = '<div class="empty-msg">暫時未能讀取家人留言。</div>';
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

      /* ── Bus ETAs (Pinned + 300m Nearby Stops) ── */

      function getProviderLabel(provider) {
        var p = String(provider || 'kmb').toLowerCase();
        if (p === 'ctb') return '城巴';
        if (p === 'lwb') return '龍運';
        return '九巴';
      }

      function buildRouteEtaUrl(cfg) {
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

        function parseRouteEtaList(cfg, json) {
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

          function parseStopEtaGroups(stop, json) {
            var rows = json && json.data ? json.data : [];
            var nowMs = new Date().getTime();
            var byKey = {};
            var order = [];
            var i;

            for (i = 0; i < rows.length; i++) {
              var item = rows[i];
              if (!item || !item.route || !item.eta) continue;

              var t = new Date(item.eta).getTime();
              if (isNaN(t)) continue;
              var mins = Math.round((t - nowMs) / 60000);
              if (mins < 0 || mins > 120) continue;

              var routeCode = String(item.route).toUpperCase();
              var dest = item.dest_tc || item.dest_en || '方向未提供';
              var dir = item.dir ? String(item.dir).toUpperCase() : '';
              var provider = item.co ? String(item.co).toLowerCase() : (stop.provider || 'kmb');
              var key = provider + '|' + routeCode + '|' + dir + '|' + dest;

              if (!byKey[key]) {
                byKey[key] = {
                  cfg: {
                    provider: provider,
                    route: routeCode,
                    stopId: stop.stop,
                    stopName: stop.name,
                    dest: dest,
                    dir: dir
                  },
                  etas: [],
                  error: false
                };
                order.push(byKey[key]);
              }

              var remark = trimStr(item.rmk_tc || item.rmk || '');
              byKey[key].etas.push({
                minutes: mins,
                dest: dest,
                remark: remark.indexOf('慢') !== -1 ? remark : ''
              });
            }

            for (i = 0; i < order.length; i++) {
              order[i].etas.sort(function (a, b) {
                return a.minutes - b.minutes;
              });
            }

            order.sort(function (a, b) {
              var ma = a.etas.length ? a.etas[0].minutes : 9999;
              var mb = b.etas.length ? b.etas[0].minutes : 9999;
              if (ma !== mb) return ma - mb;
              return a.cfg.route < b.cfg.route ? -1 : (a.cfg.route > b.cfg.route ? 1 : 0);
            });

            return order;
          }

          function renderBusRowMarkup(entry, showStopName) {
            var cfg = entry.cfg;
            var etas = entry.etas || [];
            var first = etas.length > 0 ? etas[0] : null;
            var dest = (first && first.dest) ? first.dest : (cfg.dest || '方向未設定');

            var primaryText = '暫無班次';
            var soonTag = '';
            if (entry.error) {
              primaryText = '暫未能取得';
            } else if (first) {
              if (first.minutes === 0) {
                primaryText = '即將到站';
                soonTag = '<div class="eta-soon-tag">【快將開出】</div>';
              } else {
                primaryText = first.minutes + ' 分鐘';
                if (first.minutes <= 5) {
                  soonTag = '<div class="eta-soon-tag">【快將到達】</div>';
                }
              }
            }

            var nextParts = [];
            if (etas.length > 1) nextParts.push(etas[1].minutes + ' 分');
            if (etas.length > 2) nextParts.push(etas[2].minutes + ' 分');
            var nextHtml = nextParts.length
              ? '<div class="eta-next">下班：' + escapeHtml(nextParts.join(' · ')) + '</div>'
              : '';

            var remarkHtml = (first && first.remark)
              ? '<div class="eta-remark">' + escapeHtml(first.remark) + '</div>'
              : '';

            var stopLine = showStopName
              ? '<div class="bus-stop-sub">車站：' + escapeHtml(cfg.stopName || cfg.stopId) + '</div>'
              : '';

            return (
              '<div class="bus-row">' +
              '<div class="bus-left">' +
              '<div class="bus-route-row">' +
              '<span class="route-pill">' + escapeHtml(String(cfg.route || '').toUpperCase()) + '</span>' +
              '<span class="provider-tag">' + escapeHtml(getProviderLabel(cfg.provider)) + '</span>' +
              '</div>' +
              '<div class="bus-dest">往 ' + escapeHtml(dest) + '</div>' +
              stopLine +
              '</div>' +
              '<div class="bus-right">' +
              '<div class="eta-primary">' + escapeHtml(primaryText) + '</div>' +
              soonTag +
              nextHtml +
              remarkHtml +
              '</div>' +
              '</div>'
            );
          }

          function renderAllBusSections() {
            var busListEl = document.getElementById('bus-list');
            var busStatusEl = document.getElementById('bus-status');
            if (!busListEl) return;

            var html = '';
            var i;

                if (latestPinnedEntries.length > 0) {
                  html += '<div class="pinned-section">';
                  html += '<div class="pinned-section-title">★ 家人幫你置頂路線</div>';
                  for (i = 0; i < latestPinnedEntries.length; i++) {
                    html += renderBusRowMarkup(latestPinnedEntries[i], true);
                  }
                  html += '</div>';
                }

                var groupsWithBuses = [];
                for (i = 0; i < latestNearbyGroups.length; i++) {
                  if (latestNearbyGroups[i].routes && latestNearbyGroups[i].routes.length > 0) {
                    groupsWithBuses.push(latestNearbyGroups[i]);
                  }
                }

                if (groupsWithBuses.length > 0) {
                  for (i = 0; i < groupsWithBuses.length; i++) {
                    var grp = groupsWithBuses[i];
                    var stop = grp.stop;
                    var walkMins = estimateWalkMins(stop.distKm);
                    var distLabel = walkMins != null
                      ? '行約 ' + walkMins + ' 分鐘 (' + Math.round(stop.distKm * 1000) + '米)'
                      : Math.round(stop.distKm * 1000) + '米';

                    html += '<div class="stop-group">';
                    html += '<div class="stop-group-header">';
                    html += '<div class="stop-group-name">' + escapeHtml(stop.name) + '</div>';
                    html += '<div class="stop-group-dist">' + escapeHtml(distLabel) + '</div>';
                    html += '</div>';

                    var j;
                    for (j = 0; j < grp.routes.length; j++) {
                      html += renderBusRowMarkup(grp.routes[j], false);
                    }
                    html += '</div>';
                  }
                } else if (isNearbyLoading) {
                  html += '<div class="empty-msg">正在搜尋屋企 300 米內巴士站及班次...</div>';
                } else if (!latestPinnedEntries.length) {
                  html += '<div class="empty-msg">屋企 300 米範圍內暫時沒有即將開出的巴士班次。</div>';
                }

                busListEl.innerHTML = html;
                if (busStatusEl) {
                  if (isNearbyLoading) {
                    busStatusEl.textContent = '搜尋附近站點中...';
                  } else {
                    busStatusEl.textContent = '已顯示 ' + groupsWithBuses.length + ' 個附近車站 · 每 45 秒更新';
                  }
                }
              }

                  function getCuratedRoutes() {
                    var list = [];
                    var seen = {};
                    var i;

                    function addRoute(r, isPinned) {
                      if (!r || !r.route || !r.stopId) return;
                      var k = [
                        String(r.provider || 'kmb').toLowerCase(),
                        String(r.route).toUpperCase(),
                        String(r.stopId),
                        String(r.dir || '').toUpperCase()
                      ].join('|');
                      if (seen[k]) return;
                      seen[k] = true;
                      list.push({
                        provider: r.provider || 'kmb',
                        route: String(r.route).toUpperCase(),
                        stopId: r.stopId,
                        stopName: r.stopName || r.stopId,
                        dest: r.dest || '',
                        serviceType: r.serviceType || 1,
                        dir: r.dir || '',
                        isPinned: !!isPinned
                      });
                    }

                        if (remotePinnedRoute) addRoute(remotePinnedRoute, true);
                        if (GRANDMA_CONFIG.routes && GRANDMA_CONFIG.routes.length) {
                          for (i = 0; i < GRANDMA_CONFIG.routes.length; i++) {
                            addRoute(GRANDMA_CONFIG.routes[i], false);
                          }
                  }
                  return list;
                }

                  function refreshCuratedEtas() {
                    var routes = getCuratedRoutes();
                    if (!routes.length) {
                      latestPinnedEntries = [];
                      renderAllBusSections();
                      return;
                    }

                    var results = new Array(routes.length);
                    var remaining = routes.length;
                    var i;

                    for (i = 0; i < routes.length; i++) {
                      (function (idx) {
                        var cfg = routes[idx];
                          httpGetJson(buildRouteEtaUrl(cfg), 8000, function (err, json) {
                            if (err || !json) {
                              results[idx] = { cfg: cfg, etas: [], error: true };
                            } else {
                              results[idx] = { cfg: cfg, etas: parseRouteEtaList(cfg, json), error: false };
                            }
                            remaining--;
                            if (remaining === 0) {
                              latestPinnedEntries = results;
                              renderAllBusSections();
                              setLastRefreshTime();
                            }
                          });
                        })(i);
                      }
  }

                    function readCachedNearbyStops() {
                      if (cachedNearbyStops) return cachedNearbyStops;
                      try {
                        var raw = window.localStorage && window.localStorage.getItem(NEARBY_CACHE_KEY);
                        if (!raw) return null;
                        var parsed = JSON.parse(raw);
                        if (!parsed || !parsed.stops || !parsed.stops.length) return null;
                        var sameSpot =
                          Math.abs(parsed.lat - GRANDMA_CONFIG.lat) < 0.0005 &&
                          Math.abs(parsed.lng - GRANDMA_CONFIG.lng) < 0.0005 &&
                          parsed.radiusKm === GRANDMA_CONFIG.nearbyRadiusKm;
                        var fresh = parsed.fetchedAt && (new Date().getTime() - parsed.fetchedAt < GRANDMA_CONFIG.stopCacheTtlMs);
                        if (sameSpot && fresh) {
                          cachedNearbyStops = parsed.stops;
                          return cachedNearbyStops;
                        }
                      } catch (e) { }
                      return null;
                    }

                    function saveCachedNearbyStops(stops) {
                      cachedNearbyStops = stops;
                      try {
                        if (window.localStorage) {
                          window.localStorage.setItem(
                            NEARBY_CACHE_KEY,
                            JSON.stringify({
                              lat: GRANDMA_CONFIG.lat,
                              lng: GRANDMA_CONFIG.lng,
                              radiusKm: GRANDMA_CONFIG.nearbyRadiusKm,
                              fetchedAt: new Date().getTime(),
                              stops: stops
                            })
                          );
                        }
                      } catch (e) { }
                    }

                    function ensureNearbyStops(callback) {
                      var cached = readCachedNearbyStops();
                      if (cached) {
                        callback(null, cached);
                        return;
                      }

                      httpGetJson('https://data.etabus.gov.hk/v1/transport/kmb/stop', 15000, function (err, json) {
                        if (err || !json || !json.data) {
                          callback(err || new Error('Failed to load stops'), []);
                          return;
                        }

                        var rows = json.data;
                        var matches = [];
                        var i;
                        for (i = 0; i < rows.length; i++) {
                          var s = rows[i];
                          var lat = parseFloat(s.lat);
                          var lng = parseFloat(s['long']);
                          if (isNaN(lat) || isNaN(lng)) continue;
                          var distKm = getDistanceKm(GRANDMA_CONFIG.lat, GRANDMA_CONFIG.lng, lat, lng);
                          if (distKm <= GRANDMA_CONFIG.nearbyRadiusKm) {
                            matches.push({
                              stop: String(s.stop),
                              name: s.name_tc || s.name_en || ('站點 ' + s.stop),
                              provider: s.co ? String(s.co).toLowerCase() : 'kmb',
                              distKm: distKm
                            });
                          }
                        }

                        matches.sort(function (a, b) {
                          return a.distKm - b.distKm;
                        });

                        if (matches.length > GRANDMA_CONFIG.maxNearbyStops) {
                          matches = matches.slice(0, GRANDMA_CONFIG.maxNearbyStops);
                        }

                        saveCachedNearbyStops(matches);
                        callback(null, matches);
                      });
                    }

                    function refreshNearbyEtas() {
                      isNearbyLoading = true;
                      renderAllBusSections();

                      ensureNearbyStops(function (err, stops) {
                        if (err || !stops || !stops.length) {
                          isNearbyLoading = false;
                          latestNearbyGroups = [];
                          renderAllBusSections();
                          setLastRefreshTime();
                          return;
                        }

                        var groups = new Array(stops.length);
                        var nextIdx = 0;
                        var finished = 0;
                        var concurrency = 4;

                        function runWorker() {
                          if (nextIdx >= stops.length) return;
                          var idx = nextIdx++;
                          var stop = stops[idx];
                          var url = 'https://data.etabus.gov.hk/v1/transport/kmb/stop-eta/' + encodeURIComponent(stop.stop);

                          httpGetJson(url, 8000, function (etaErr, etaJson) {
                            if (etaErr || !etaJson) {
                              groups[idx] = { stop: stop, routes: [] };
                            } else {
                              groups[idx] = { stop: stop, routes: parseStopEtaGroups(stop, etaJson) };
                            }
                            finished++;
                            if (finished === stops.length) {
                              isNearbyLoading = false;
                              latestNearbyGroups = groups;
                              renderAllBusSections();
                              setLastRefreshTime();
                            } else {
                              runWorker();
                            }
                          });
                        }

                        var w;
                        var count = stops.length < concurrency ? stops.length : concurrency;
                        for (w = 0; w < count; w++) {
                          runWorker();
                        }
                      });
                    }

                    function refreshBuses() {
                      var pinnedUrl = getPinnedRouteApiUrl();
                      if (pinnedUrl) {
                        httpGetJson(pinnedUrl, 6000, function (err, json) {
                          if (!err && json) {
                            remotePinnedRoute = (json.route && json.route.route && json.route.stopId) ? json.route : null;
                          }
                          refreshCuratedEtas();
                        });
                      } else {
                        refreshCuratedEtas();
                      }

                      refreshNearbyEtas();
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
                  }) ();
