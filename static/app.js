var API = "/api";

function fetchJSON(url, options) {
  return fetch(url, options)
    .then(function (res) { return res.json(); })
    .catch(function (err) { return { error: err.message }; });
}

function apiGet(path) {
  return fetchJSON(API + path);
}

function apiPost(path, data) {
  return fetchJSON(API + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

function apiPut(path, data) {
  return fetchJSON(API + path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

function apiDelete(path) {
  return fetchJSON(API + path, { method: "DELETE" });
}

var TYPE_MAP = {
  "情感": "emotion",
  "悬疑": "mystery",
  "欢乐": "joy",
  "恐怖": "horror",
  "历史": "history",
};

function typeBadge(type) {
  return '<span class="type-badge type-' + type + '">' + type + "</span>";
}

function difficultyStars(d) {
  var n = d === "困难" ? 3 : d === "普通" ? 2 : 1;
  var s = "";
  for (var i = 0; i < n; i++) s += "★";
  for (var i = n; i < 3; i++) s += "☆";
  return '<span class="difficulty-stars">' + s + "</span>";
}

function statusText(s) {
  var m = { ongoing: "进行中", soon: "即将开始", upcoming: "待开始", ended: "已结束" };
  return m[s] || s;
}

function formatDate(dt) {
  if (!dt) return "";
  var parts = dt.split("T");
  return parts[0] + " " + (parts[1] || "").slice(0, 5);
}

function formatTime(dt) {
  if (!dt) return "";
  var parts = dt.split("T");
  return (parts[1] || "").slice(0, 5);
}

function showToast(msg, type) {
  var container = document.getElementById("toast-container");
  var toast = document.createElement("div");
  toast.className = "toast toast-" + (type || "success");
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(function () {
    toast.style.opacity = "0";
    toast.style.transition = "opacity 0.3s";
    setTimeout(function () { toast.remove(); }, 300);
  }, 2500);
}

function openModal(title, bodyHTML) {
  document.getElementById("modal-title").textContent = title;
  document.getElementById("modal-body").innerHTML = bodyHTML;
  document.getElementById("modal-overlay").classList.remove("hidden");
}

function closeModal() {
  document.getElementById("modal-overlay").classList.add("hidden");
}

document.getElementById("modal-overlay").addEventListener("click", function (e) {
  if (e.target === this) closeModal();
});

var navItems = document.querySelectorAll(".nav-item");
navItems.forEach(function (item) {
  item.addEventListener("click", function () {
    navItems.forEach(function (n) { n.classList.remove("active"); });
    item.classList.add("active");
    var page = item.getAttribute("data-page");
    document.querySelectorAll(".page").forEach(function (p) { p.classList.remove("active"); });
    document.getElementById("page-" + page).classList.add("active");
    loadPage(page);
  });
});

function loadPage(page) {
  var loaders = {
    scripts: loadScripts,
    reservations: loadReservations,
    schedules: loadSchedules,
    today: loadToday,
    stats: loadStats,
  };
  if (loaders[page]) loaders[page]();
}

var scriptsCache = [];
var scriptsFilters = { type: "", difficulty: "", keyword: "" };

function loadScripts() {
  var params = [];
  if (scriptsFilters.type) params.push("type=" + encodeURIComponent(scriptsFilters.type));
  if (scriptsFilters.difficulty) params.push("difficulty=" + encodeURIComponent(scriptsFilters.difficulty));
  if (scriptsFilters.keyword) params.push("keyword=" + encodeURIComponent(scriptsFilters.keyword));
  var qs = params.length ? "?" + params.join("&") : "";

  apiGet("/scripts" + qs).then(function (data) {
    if (data.error) return showToast(data.error, "error");
    scriptsCache = data;
    renderScripts(data);
  });
}

function renderScripts(data) {
  var el = document.getElementById("page-scripts");
  var html = '<div class="page-header">';
  html += '<h1 class="page-title">剧本库</h1>';
  html += '<button class="btn btn-primary" onclick="openScriptForm()">+ 新增剧本</button>';
  html += "</div>";

  html += '<div class="filters">';
  html += '<input class="filter-input" placeholder="搜索剧本名..." value="' + (scriptsFilters.keyword || "") + '" oninput="scriptsFilters.keyword=this.value;loadScripts()" />';
  html += '<select class="filter-select" onchange="scriptsFilters.type=this.value;loadScripts()">';
  html += '<option value="">全部类型</option>';
  ["情感", "悬疑", "欢乐", "恐怖", "历史"].forEach(function (t) {
    html += '<option value="' + t + '"' + (scriptsFilters.type === t ? " selected" : "") + ">" + t + "</option>";
  });
  html += "</select>";
  html += '<select class="filter-select" onchange="scriptsFilters.difficulty=this.value;loadScripts()">';
  html += '<option value="">全部难度</option>';
  ["简单", "普通", "困难"].forEach(function (d) {
    html += '<option value="' + d + '"' + (scriptsFilters.difficulty === d ? " selected" : "") + ">" + d + "</option>";
  });
  html += "</select>";
  html += "</div>";

  if (data.length === 0) {
    html += '<div class="empty-state"><div class="empty-icon">&#128214;</div><p>暂无剧本，点击新增添加</p></div>';
  } else {
    html += '<div class="scripts-grid">';
    data.forEach(function (s) {
      html += '<div class="script-card">';
      html += '<div class="script-card-header">';
      html += '<div class="script-name">' + esc(s.name) + "</div>";
      html += typeBadge(s.type);
      html += "</div>";
      html += '<div class="script-meta">';
      html += '<div class="script-meta-item"><span class="label">人数</span><span>' + s.min_players + "-" + s.max_players + "人</span></div>";
      html += '<div class="script-meta-item"><span class="label">时长</span><span>' + s.duration_hours + "小时</span></div>";
      html += '<div class="script-meta-item"><span class="label">难度</span>' + difficultyStars(s.difficulty) + "</div>";
      html += "</div>";
      html += '<div class="script-card-actions">';
      html += '<button class="btn btn-ghost btn-sm" onclick="openScriptForm(' + s.id + ')">编辑</button>';
      html += '<button class="btn btn-danger btn-sm" onclick="deleteScript(' + s.id + ')">删除</button>';
      html += "</div>";
      html += "</div>";
    });
    html += "</div>";
  }

  el.innerHTML = html;
}

function openScriptForm(id) {
  var script = id ? scriptsCache.find(function (s) { return s.id === id; }) : null;
  var title = script ? "编辑剧本" : "新增剧本";

  var html = '<div class="form-group"><label>剧本名称</label>';
  html += '<input id="f-name" value="' + (script ? esc(script.name) : "") + '" /></div>';

  html += '<div class="form-row"><div class="form-group"><label>类型</label>';
  html += '<select id="f-type">';
  ["情感", "悬疑", "欢乐", "恐怖", "历史"].forEach(function (t) {
    html += '<option value="' + t + '"' + (script && script.type === t ? " selected" : "") + ">" + t + "</option>";
  });
  html += "</select></div>";

  html += '<div class="form-group"><label>难度</label>';
  html += '<select id="f-difficulty">';
  ["简单", "普通", "困难"].forEach(function (d) {
    html += '<option value="' + d + '"' + (script && script.difficulty === d ? " selected" : "") + ">" + d + "</option>";
  });
  html += "</select></div></div>";

  html += '<div class="form-row"><div class="form-group"><label>最少人数</label>';
  html += '<input id="f-min" type="number" min="2" max="20" value="' + (script ? script.min_players : 4) + '" /></div>';
  html += '<div class="form-group"><label>最多人数</label>';
  html += '<input id="f-max" type="number" min="2" max="20" value="' + (script ? script.max_players : 6) + '" /></div></div>';

  html += '<div class="form-group"><label>时长（小时）</label>';
  html += '<input id="f-duration" type="number" step="0.5" min="0.5" max="12" value="' + (script ? script.duration_hours : 3.5) + '" /></div>';

  html += '<div class="form-actions">';
  html += '<button class="btn btn-ghost" onclick="closeModal()">取消</button>';
  html += '<button class="btn btn-primary" onclick="saveScript(' + (id || "null") + ')">保存</button>';
  html += "</div>";

  openModal(title, html);
}

function saveScript(id) {
  var data = {
    name: document.getElementById("f-name").value.trim(),
    type: document.getElementById("f-type").value,
    min_players: parseInt(document.getElementById("f-min").value),
    max_players: parseInt(document.getElementById("f-max").value),
    duration_hours: parseFloat(document.getElementById("f-duration").value),
    difficulty: document.getElementById("f-difficulty").value,
  };
  if (!data.name) return showToast("请填写剧本名称", "error");
  if (data.min_players > data.max_players) return showToast("最少人数不能大于最多人数", "error");

  var p;
  if (id) {
    p = apiPut("/scripts/" + id, data);
  } else {
    p = apiPost("/scripts", data);
  }
  p.then(function (res) {
    if (res.error) return showToast(res.error, "error");
    closeModal();
    showToast(id ? "剧本已更新" : "剧本已添加");
    loadScripts();
  });
}

function deleteScript(id) {
  if (!confirm("确定要删除这个剧本吗？相关预约不会被删除。")) return;
  apiDelete("/scripts/" + id).then(function (res) {
    if (res.error) return showToast(res.error, "error");
    showToast("剧本已删除");
    loadScripts();
  });
}

var reservationsCache = [];
var reservationsFilters = { date: "", script_id: "" };

function loadReservations() {
  var params = [];
  if (reservationsFilters.date) params.push("date=" + encodeURIComponent(reservationsFilters.date));
  if (reservationsFilters.script_id) params.push("script_id=" + encodeURIComponent(reservationsFilters.script_id));
  var qs = params.length ? "?" + params.join("&") : "";

  Promise.all([
    apiGet("/reservations" + qs),
    apiGet("/scripts"),
  ]).then(function (results) {
    if (results[0].error) return showToast(results[0].error, "error");
    reservationsCache = results[0];
    renderReservations(results[0], results[1]);
  });
}

function renderReservations(data, scripts) {
  var el = document.getElementById("page-reservations");
  var html = '<div class="page-header">';
  html += '<h1 class="page-title">预约管理</h1>';
  html += '<button class="btn btn-primary" onclick="openReservationForm()">+ 新增预约</button>';
  html += "</div>";

  html += '<div class="filters">';
  html += '<input class="filter-input" type="date" value="' + (reservationsFilters.date || "") + '" onchange="reservationsFilters.date=this.value;loadReservations()" />';
  html += '<select class="filter-select" onchange="reservationsFilters.script_id=this.value;loadReservations()">';
  html += '<option value="">全部剧本</option>';
  if (scripts) {
    scripts.forEach(function (s) {
      html += '<option value="' + s.id + '"' + (reservationsFilters.script_id == s.id ? " selected" : "") + ">" + esc(s.name) + "</option>";
    });
  }
  html += "</select>";
  html += "</div>";

  if (data.length === 0) {
    html += '<div class="empty-state"><div class="empty-icon">&#128197;</div><p>暂无预约记录</p></div>';
  } else {
    html += '<table class="data-table"><thead><tr>';
    html += "<th>客户姓名</th><th>手机号</th><th>剧本</th><th>日期时间</th><th>人数</th><th>包场</th><th>操作</th>";
    html += "</tr></thead><tbody>";
    data.forEach(function (r) {
      html += "<tr>";
      html += "<td>" + esc(r.customer_name) + "</td>";
      html += "<td>" + esc(r.phone) + "</td>";
      html += "<td>" + esc(r.script_name) + "</td>";
      html += "<td>" + formatDate(r.datetime) + "</td>";
      html += "<td>" + r.player_count + "人</td>";
      html += "<td>" + (r.is_private ? '<span class="private-badge">包场</span>' : "-") + "</td>";
      html += '<td><button class="btn btn-ghost btn-sm" onclick="openReservationForm(' + r.id + ')">编辑</button> ';
      html += '<button class="btn btn-danger btn-sm" onclick="deleteReservation(' + r.id + ')">取消</button></td>';
      html += "</tr>";
    });
    html += "</tbody></table>";
  }

  el.innerHTML = html;
}

function openReservationForm(id) {
  var res = id ? reservationsCache.find(function (r) { return r.id === id; }) : null;
  var title = res ? "编辑预约" : "新增预约";

  apiGet("/scripts").then(function (scripts) {
    var html = '<div class="form-group"><label>客户姓名</label>';
    html += '<input id="f-customer" value="' + (res ? esc(res.customer_name) : "") + '" /></div>';

    html += '<div class="form-group"><label>手机号</label>';
    html += '<input id="f-phone" value="' + (res ? esc(res.phone) : "") + '" /></div>';

    html += '<div class="form-group"><label>选择剧本</label>';
    html += '<select id="f-script">';
    scripts.forEach(function (s) {
      html += '<option value="' + s.id + '"' + (res && res.script_id === s.id ? " selected" : "") + ">" + esc(s.name) + " (" + s.min_players + "-" + s.max_players + "人)</option>";
    });
    html += "</select></div>";

    html += '<div class="form-row"><div class="form-group"><label>日期时间</label>';
    var dtVal = res ? res.datetime : "";
    html += '<input id="f-datetime" type="datetime-local" value="' + dtVal + '" /></div>';
    html += '<div class="form-group"><label>人数</label>';
    html += '<input id="f-count" type="number" min="1" max="20" value="' + (res ? res.player_count : 4) + '" /></div></div>';

    html += '<div class="form-group"><label class="form-checkbox"><input id="f-private" type="checkbox"' + (res && res.is_private ? " checked" : "") + " /> 包场</label></div>";

    html += '<div class="form-actions">';
    html += '<button class="btn btn-ghost" onclick="closeModal()">取消</button>';
    html += '<button class="btn btn-primary" onclick="saveReservation(' + (id || "null") + ')">保存</button>';
    html += "</div>";

    openModal(title, html);
  });
}

function saveReservation(id) {
  var data = {
    customer_name: document.getElementById("f-customer").value.trim(),
    phone: document.getElementById("f-phone").value.trim(),
    script_id: parseInt(document.getElementById("f-script").value),
    datetime: document.getElementById("f-datetime").value,
    player_count: parseInt(document.getElementById("f-count").value),
    is_private: document.getElementById("f-private").checked ? 1 : 0,
  };
  if (!data.customer_name) return showToast("请填写客户姓名", "error");
  if (!data.phone) return showToast("请填写手机号", "error");
  if (!data.datetime) return showToast("请选择日期时间", "error");

  var p;
  if (id) {
    p = apiPut("/reservations/" + id, data);
  } else {
    p = apiPost("/reservations", data);
  }
  p.then(function (res) {
    if (res.error) return showToast(res.error, "error");
    closeModal();
    showToast(id ? "预约已更新" : "预约已创建");
    loadReservations();
  });
}

function deleteReservation(id) {
  if (!confirm("确定要取消这个预约吗？相关排班也会被删除。")) return;
  apiDelete("/reservations/" + id).then(function (res) {
    if (res.error) return showToast(res.error, "error");
    showToast("预约已取消");
    loadReservations();
  });
}

var schedulesCache = [];
var schedulesFilters = { date: "" };

function loadSchedules() {
  var params = [];
  if (schedulesFilters.date) params.push("date=" + encodeURIComponent(schedulesFilters.date));
  var qs = params.length ? "?" + params.join("&") : "";

  apiGet("/schedules" + qs).then(function (data) {
    if (data.error) return showToast(data.error, "error");
    schedulesCache = data;
    renderSchedules(data);
  });
}

function renderSchedules(data) {
  var el = document.getElementById("page-schedules");
  var html = '<div class="page-header">';
  html += '<h1 class="page-title">主持人排班</h1>';
  html += '<button class="btn btn-primary" onclick="openScheduleForm()">+ 新增排班</button>';
  html += "</div>";

  html += '<div class="filters">';
  html += '<input class="filter-input" type="date" value="' + (schedulesFilters.date || "") + '" onchange="schedulesFilters.date=this.value;loadSchedules()" />';
  html += "</div>";

  if (data.length === 0) {
    html += '<div class="empty-state"><div class="empty-icon">&#127908;</div><p>暂无排班记录</p></div>';
  } else {
    html += '<div class="schedule-timeline">';
    data.forEach(function (s) {
      html += '<div class="schedule-item">';
      html += '<div class="schedule-header">';
      html += '<span class="schedule-time">' + formatDate(s.datetime) + "</span>";
      html += '<span class="schedule-host">&#127908; ' + esc(s.host_name) + "</span>";
      html += "</div>";
      html += '<div class="schedule-script" style="font-size:16px;font-weight:600;margin-bottom:6px">' + esc(s.script_name) + "</div>";
      html += '<div class="schedule-details">';
      html += "<span>客户: " + esc(s.customer_name) + "</span>";
      html += "<span>人数: " + s.player_count + "</span>";
      if (s.is_private) html += '<span class="private-badge">包场</span>';
      html += "</div>";
      html += '<div class="schedule-actions">';
      html += '<button class="btn btn-ghost btn-sm" onclick="openScheduleForm(' + s.id + ')">编辑</button>';
      html += '<button class="btn btn-danger btn-sm" onclick="deleteSchedule(' + s.id + ')">删除</button>';
      html += "</div>";
      html += "</div>";
    });
    html += "</div>";
  }

  el.innerHTML = html;
}

function openScheduleForm(id) {
  var sch = id ? schedulesCache.find(function (s) { return s.id === id; }) : null;
  var title = sch ? "编辑排班" : "新增排班";

  apiGet("/reservations").then(function (reservations) {
    var html = '<div class="form-group"><label>选择预约场次</label>';
    html += '<select id="f-reservation">';
    reservations.forEach(function (r) {
      var label = formatDate(r.datetime) + " - " + r.script_name + " (" + r.customer_name + ")";
      html += '<option value="' + r.id + '"' + (sch && sch.reservation_id === r.id ? " selected" : "") + ">" + esc(label) + "</option>";
    });
    html += "</select></div>";

    html += '<div class="form-group"><label>主持人姓名</label>';
    html += '<input id="f-host" value="' + (sch ? esc(sch.host_name) : "") + '" /></div>';

    html += '<div class="form-actions">';
    html += '<button class="btn btn-ghost" onclick="closeModal()">取消</button>';
    html += '<button class="btn btn-primary" onclick="saveSchedule(' + (id || "null") + ')">保存</button>';
    html += "</div>";

    openModal(title, html);
  });
}

function saveSchedule(id) {
  var data = {
    reservation_id: parseInt(document.getElementById("f-reservation").value),
    host_name: document.getElementById("f-host").value.trim(),
  };
  if (!data.host_name) return showToast("请填写主持人姓名", "error");

  var p;
  if (id) {
    p = apiPut("/schedules/" + id, data);
  } else {
    p = apiPost("/schedules", data);
  }
  p.then(function (res) {
    if (res.error) return showToast(res.error, "error");
    closeModal();
    showToast(id ? "排班已更新" : "排班已创建");
    loadSchedules();
  });
}

function deleteSchedule(id) {
  if (!confirm("确定要删除这个排班吗？")) return;
  apiDelete("/schedules/" + id).then(function (res) {
    if (res.error) return showToast(res.error, "error");
    showToast("排班已删除");
    loadSchedules();
  });
}

function loadToday() {
  apiGet("/today").then(function (data) {
    if (data.error) return showToast(data.error, "error");
    renderToday(data);
  });
}

function renderToday(data) {
  var el = document.getElementById("page-today");
  var now = new Date();
  var dateStr = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());

  var ongoing = data.filter(function (d) { return d.status === "ongoing"; }).length;
  var soon = data.filter(function (d) { return d.status === "soon"; }).length;
  var upcoming = data.filter(function (d) { return d.status === "upcoming"; }).length;
  var ended = data.filter(function (d) { return d.status === "ended"; }).length;

  var html = '<div class="page-header">';
  html += '<div><h1 class="page-title">今日看板</h1>';
  html += '<div class="today-date">' + dateStr + "</div></div>";
  html += "</div>";

  html += '<div class="summary-cards">';
  html += '<div class="summary-card"><div class="summary-value" style="color:var(--status-ongoing)">' + ongoing + '</div><div class="summary-label">进行中</div></div>';
  html += '<div class="summary-card"><div class="summary-value" style="color:var(--status-soon)">' + soon + '</div><div class="summary-label">即将开始</div></div>';
  html += '<div class="summary-card"><div class="summary-value" style="color:var(--status-upcoming)">' + upcoming + '</div><div class="summary-label">待开始</div></div>';
  html += '<div class="summary-card"><div class="summary-value" style="color:var(--status-ended)">' + ended + '</div><div class="summary-label">已结束</div></div>';
  html += "</div>";

  if (data.length === 0) {
    html += '<div class="empty-state"><div class="empty-icon">&#128065;</div><p>今日暂无预约</p></div>';
  } else {
    html += '<div class="today-cards">';
    data.forEach(function (d) {
      html += '<div class="today-card status-' + d.status + '">';
      html += '<div class="today-card-header">';
      html += '<span class="status-tag">' + statusText(d.status) + "</span>";
      html += '<span class="today-time">' + formatTime(d.datetime) + "</span>";
      html += "</div>";
      html += '<div class="today-script-name" style="margin-bottom:12px">' + esc(d.script_name) + "</div>";
      html += '<div class="today-card-info">';
      html += '<div class="today-info-row"><span class="info-label">客户</span><span>' + esc(d.customer_name) + "</span></div>";
      html += '<div class="today-info-row"><span class="info-label">人数</span><span>' + d.player_count + "人</span></div>";
      html += '<div class="today-info-row"><span class="info-label">主持人</span><span>' + (d.host_name ? esc(d.host_name) : '<span style="color:var(--text-muted)">未分配</span>') + "</span></div>";
      if (d.is_private) html += '<div class="today-info-row"><span class="private-badge">包场</span></div>';
      html += "</div>";
      html += "</div>";
    });
    html += "</div>";
  }

  el.innerHTML = html;
}

function loadStats() {
  Promise.all([
    apiGet("/stats/script-ranking"),
    apiGet("/stats/type-distribution"),
    apiGet("/stats/private-rate"),
  ]).then(function (results) {
    if (results[0].error) return showToast(results[0].error, "error");
    renderStats(results[0], results[1], results[2]);
  });
}

function renderStats(ranking, distribution, privateRate) {
  var el = document.getElementById("page-stats");

  var html = '<div class="page-header">';
  html += '<h1 class="page-title">统计分析</h1>';
  html += "</div>";

  html += '<div class="stats-grid">';

  html += '<div class="stats-card">';
  html += '<div class="stats-card-title">&#127942; 剧本热度排行</div>';
  var maxCount = 1;
  ranking.forEach(function (r) { if (r.reservation_count > maxCount) maxCount = r.reservation_count; });
  ranking.forEach(function (r, i) {
    var pct = maxCount > 0 ? (r.reservation_count / maxCount * 100) : 0;
    var topClass = i < 3 ? " top-" + (i + 1) : "";
    html += '<div class="rank-item">';
    html += '<div class="rank-number' + topClass + '">' + (i + 1) + "</div>";
    html += '<div class="rank-name">' + esc(r.script_name) + "</div>";
    html += '<div class="rank-bar-wrapper"><div class="rank-bar" style="width:' + pct + '%"></div></div>';
    html += '<div class="rank-count">' + r.reservation_count + "</div>";
    html += "</div>";
  });
  html += "</div>";

  html += '<div class="stats-card">';
  html += '<div class="stats-card-title">&#127912; 类型分布</div>';
  var maxTypeCount = 1;
  distribution.forEach(function (d) { if (d.count > maxTypeCount) maxTypeCount = d.count; });
  html += '<div class="distribution-list">';
  distribution.forEach(function (d) {
    var pct = maxTypeCount > 0 ? (d.count / maxTypeCount * 100) : 0;
    html += '<div class="dist-item">';
    html += '<div class="dist-type">' + typeBadge(d.type) + "</div>";
    html += '<div class="dist-bar-wrapper"><div class="dist-bar type-' + d.type + '" style="width:' + Math.max(pct, 8) + '%">' + d.count + "</div></div>";
    html += "</div>";
  });
  html += "</div>";
  html += "</div>";

  html += "</div>";

  html += '<div class="stats-card">';
  html += '<div class="stats-card-title">&#128176; 包场率统计</div>';
  privateRate.forEach(function (pr) {
    html += '<div class="private-rate-item">';
    html += '<div class="pr-name">' + esc(pr.script_name) + "</div>";
    html += '<div class="pr-bar-wrapper"><div class="pr-bar" style="width:' + pr.private_rate + '%"></div></div>';
    html += '<div class="pr-value">' + pr.private_rate + "%</div>";
    html += "</div>";
  });
  html += "</div>";

  el.innerHTML = html;
}

function esc(str) {
  if (str == null) return "";
  var div = document.createElement("div");
  div.appendChild(document.createTextNode(String(str)));
  return div.innerHTML;
}

function pad(n) {
  return n < 10 ? "0" + n : "" + n;
}

loadScripts();
