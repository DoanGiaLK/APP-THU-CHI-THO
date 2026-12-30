/**
 * MODULE QUẢN LÝ THỎ NÁI (50 CHUỒNG QR + LỊCH TIÊM/SANH + GOOGLE CALENDAR BA)
 * Tách riêng để giữ app.js (Thu Chi) gọn gàng, dễ bảo trì.
 */
(function () {
  'use strict';

  const STORAGE_NAI_DEMO = 'trai_tho_nai_demo_v1';

  const BIRTH_TASK_DEFS = [
    { key: 'ecoli', name: 'Chích E.coli', offset: 3, warnBefore: 1 },
    { key: 'cautrung1', name: 'Chích Cầu trùng (Lần 1)', offset: 7, warnBefore: 1 },
    { key: 'uongnam', name: 'Uống thuốc nấm', offset: 12, warnBefore: 1 },
    { key: 'phoilai', name: 'Nhắc phối lại (sau sanh 15 ngày)', offset: 15, warnBefore: 2 },
    { key: 'cautrung2', name: 'Cầu trùng (Lần 2)', offset: 25, warnBefore: 1 },
    { key: 'tachme', name: 'Tách mẹ (Ghi số con sống)', offset: 30, warnBefore: 1 },
    { key: 'cautrung3', name: 'Cầu trùng (Lần 3)', offset: 40, warnBefore: 1 },
    { key: 'chichngua60', name: 'Chích ngừa (sau sanh 60 ngày)', offset: 60, warnBefore: 1 }
  ];

  const naiState = {
    activeTab: 'thuchi', // 'thuchi' | 'thonai'
    loaded: false,
    filter: 'all', // 'all' | 'due' | 'preg' | 'nurse' | 'wait'
    today: '',
    cages: [],
    activeLitters: [],
    tasks: [],
    recentHistory: [],
    calendarConnected: false,
    calendarName: '',
    openCageNum: null,
    // Camera QR
    qrStream: null,
    qrRafId: null,
    qrScanning: false
  };

  function B() {
    return window.TraiThoBridge;
  }
  function byId(id) {
    return document.getElementById(id);
  }

  document.addEventListener('DOMContentLoaded', initThoNai);

  function initThoNai() {
    if (!B()) return;
    naiState.today = B().getTodayStr();
    bindNaiEvents();

    // Tải ngầm dữ liệu Thỏ Nái ngay để hiển thị số đỏ trên Tab
    loadNaiData(true).then(() => {
      checkQrHashOrQuery();
    });

    window.addEventListener('hashchange', checkQrHashOrQuery);
  }

  // ==================== CHUYỂN TAB & NHẬN LINK QR THÔNG MINH ====================
  function switchMainTab(tab) {
    naiState.activeTab = tab;
    const isNai = tab === 'thonai';

    byId('tabMainThuChi').classList.toggle('active', !isNai);
    byId('tabMainThoNai').classList.toggle('active', isNai);

    byId('thuChiModeSwitch').style.display = isNai ? 'none' : 'grid';
    byId('thuChiDateNav').style.display = isNai ? 'none' : 'flex';
    byId('viewThuChi').style.display = isNai ? 'none' : 'flex';
    byId('bottomBarThuChi').style.display = isNai ? 'none' : 'block';

    byId('viewThoNai').style.display = isNai ? 'flex' : 'none';
    byId('bottomBarThoNai').style.display = isNai ? 'block' : 'none';

    if (isNai && !naiState.loaded) {
      loadNaiData(false);
    }
  }

  function parseCageNumberFromText(raw) {
    const s = String(raw || '').trim();
    if (!s) return 0;
    // Dạng URL #chuong=12 hoặc ?chuong=12 hoặc #nai=12
    const mUrl = s.match(/(?:chuong|nai)\s*=\s*c?0*(\d{1,3})/i);
    if (mUrl) return parseInt(mUrl[1], 10);
    // Dạng mã C01..C50 hoặc "Chuồng 12" hoặc số thuần "12"
    const mCode = s.match(/(?:^|[^0-9])(?:c|chu[oôồ]ng\s*)?0*(\d{1,2})(?:$|[^0-9])/i);
    if (mCode) return parseInt(mCode[1], 10);
    return 0;
  }

  function checkQrHashOrQuery() {
    const combined = (window.location.search || '') + ' ' + (window.location.hash || '');
    if (combined.indexOf('#setup=') !== -1) return;
    const num = parseCageNumberFromText(combined);
    if (num >= 1 && num <= 50) {
      switchMainTab('thonai');
      openCageModal(num);
      // Xóa hash chuong để lần F5 không tự bật lại nếu không muốn
      if (window.location.hash && /chuong=/i.test(window.location.hash)) {
        history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }
  }

  // ==================== GẮN SỰ KIỆN ====================
  function bindNaiEvents() {
    byId('tabMainThuChi').addEventListener('click', () => switchMainTab('thuchi'));
    byId('tabMainThoNai').addEventListener('click', () => switchMainTab('thonai'));

    byId('btnNaiQuickOpen').addEventListener('click', handleQuickJump);
    byId('naiQuickCageInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleQuickJump();
    });

    byId('btnNaiFocusInput').addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setTimeout(() => byId('naiQuickCageInput').focus(), 200);
    });

    byId('btnNaiReload').addEventListener('click', () => loadNaiData(false));
    byId('btnNaiScanQr').addEventListener('click', openQrScanner);
    byId('btnCloseQrScan').addEventListener('click', closeQrScanner);
    byId('btnQrManualGo').addEventListener('click', () => {
      const val = parseInt(byId('qrManualCageInput').value, 10);
      if (!val || val < 1 || val > 50) {
        return B().showToast('Nhập số chuồng từ 1 đến 50!', 'err');
      }
      closeQrScanner();
      openCageModal(val);
    });

    byId('naiFilterChips').addEventListener('click', (e) => {
      const chip = e.target.closest('.nai-chip');
      if (!chip) return;
      naiState.filter = chip.dataset.nfilter || 'all';
      document.querySelectorAll('#naiFilterChips .nai-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      renderNaiUI();
    });

    // Tải lại Thỏ Nái khi bấm nút Tải lại trên Topbar
    const btnRefresh = byId('btnRefresh');
    if (btnRefresh) {
      btnRefresh.addEventListener('click', () => {
        if (naiState.activeTab === 'thonai') loadNaiData(false);
      });
    }
  }

  function handleQuickJump() {
    const val = parseInt(byId('naiQuickCageInput').value, 10);
    if (!val || val < 1 || val > 50) {
      return B().showToast('Vui lòng nhập số chuồng từ 1 đến 50!', 'err');
    }
    byId('naiQuickCageInput').value = '';
    openCageModal(val);
  }

  // ==================== TẢI & ĐỒNG BỘ DỮ LIỆU ====================
  async function loadNaiData(silent) {
    const cfg = B().getConfig();
    if (!cfg || !cfg.apiUrl) {
      applyNaiPayload(loadDemoNaiState());
      naiState.loaded = true;
      renderNaiUI();
      return;
    }

    if (!silent) B().showLoading('Đang tải lịch thỏ nái...');
    try {
      const res = await B().callApi({ action: 'getNaiState' });
      applyNaiPayload(res);
      naiState.loaded = true;
      renderNaiUI();
    } catch (err) {
      if (!silent) B().showToast(err.message || 'Không tải được dữ liệu Thỏ Nái.', 'err');
      if (!naiState.loaded) {
        applyNaiPayload(loadDemoNaiState());
        renderNaiUI();
      }
    } finally {
      if (!silent) B().hideLoading();
    }
  }

  function applyNaiPayload(res) {
    naiState.today = res.today || B().getTodayStr();
    naiState.cages = Array.isArray(res.cages) ? res.cages : [];
    naiState.activeLitters = Array.isArray(res.activeLitters) ? res.activeLitters : [];
    naiState.tasks = Array.isArray(res.tasks) ? res.tasks : [];
    naiState.recentHistory = Array.isArray(res.recentHistory) ? res.recentHistory : [];
    naiState.calendarConnected = Boolean(res.calendarConnected);
    naiState.calendarName = res.calendarName || '';
  }

  // ==================== TIỆN ÍCH NGÀY THÁNG ====================
  function parseYmd(ymd) {
    const p = String(ymd || '').split('-');
    if (p.length !== 3) return new Date();
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 0, 0, 0);
  }

  function diffDaysYmd(targetYmd, baseYmd) {
    const t = parseYmd(targetYmd);
    const b = parseYmd(baseYmd || naiState.today || B().getTodayStr());
    return Math.round((t.getTime() - b.getTime()) / 86400000);
  }

  function addDaysYmd(ymd, days) {
    const d = parseYmd(ymd);
    d.setDate(d.getDate() + Number(days || 0));
    return B().toDateStr(d);
  }

  function getCageActiveLitters(cageNum) {
    return naiState.activeLitters.filter((l) => Number(l.cageNum) === Number(cageNum));
  }

  function getCagePendingTasks(cageNum) {
    return naiState.tasks.filter((t) => Number(t.cageNum) === Number(cageNum) && t.status === 'CHO');
  }

  function getLitterTasks(litterId) {
    return naiState.tasks.filter((t) => t.litterId === litterId);
  }

  // ==================== TỔNG HỢP LỊCH NHẮC ====================
  function buildDueReminders() {
    const today = naiState.today || B().getTodayStr();
    const list = [];

    naiState.tasks.forEach((t) => {
      if (t.status !== 'CHO' || !t.dueDate) return;
      const left = diffDaysYmd(t.dueDate, today);
      const warn = Number(t.warnBefore || 1);
      if (left > warn) return;

      const urgent = left <= 0;
      let badge = '';
      if (t.taskKey === 'du_sanh') {
        badge = left < 0 ? `TRỄ ${Math.abs(left)} NGÀY` : (left === 0 ? 'ĐẾN NGÀY SANH' : `CÒN ${left} NGÀY`);
      } else if (t.taskKey === 'test_dau_thai') {
        const dayNum = 15 - left;
        badge = left <= 0 ? 'TEST NGÀY 15' : `NGÀY ${dayNum}/15`;
      } else if (t.taskKey === 'phoilai') {
        const dayNum = 15 - left;
        badge = left <= 0 ? 'ĐỦ 15 NGÀY' : `NGÀY ${dayNum}/15`;
      } else {
        badge = left < 0 ? `TRỄ ${Math.abs(left)} NGÀY` : (left === 0 ? 'HÔM NAY' : 'NGÀY MAI');
      }

      list.push({
        task: t,
        left,
        urgent,
        badge
      });
    });

    list.sort((a, b) => a.left - b.left || a.task.cageNum - b.task.cageNum);
    return list;
  }

  // ==================== RENDER GIAO DIỆN ====================
  function renderNaiUI() {
    const reminders = buildDueReminders();

    // Cập nhật badge đỏ trên Tab
    const badge = byId('naiTopBadge');
    if (reminders.length > 0) {
      badge.textContent = String(reminders.length);
      badge.style.display = 'inline-flex';
    } else {
      badge.style.display = 'none';
    }

    byId('naiTotalCageTag').textContent = naiState.cages.length + ' chuồng';
    byId('naiTaskCountTag').textContent = reminders.length + ' việc';

    renderReminderList(reminders);
    renderCageGrid(reminders);
  }

  function renderReminderList(reminders) {
    const wrap = byId('naiTaskList');
    if (reminders.length === 0) {
      wrap.innerHTML = '<div class="empty-state" style="color:#15803d;font-weight:700;">✅ Hôm nay và sắp tới chưa có việc tồn đọng!</div>';
      return;
    }

    wrap.innerHTML = reminders.map((r) => {
      const t = r.task;
      const cls = r.urgent ? 'due' : 'soon';
      const icon = getTaskIcon(t.taskKey);

      let actionsHtml = '';
      if (t.taskKey === 'test_dau_thai') {
        actionsHtml = `
          <button type="button" class="btn-nai green sm" data-act="done-task" data-taskid="${B().escapeAttr(t.id)}">✅ Đậu thai</button>
          <button type="button" class="btn-nai purple sm" data-act="notpreg-remate" data-cage="${t.cageNum}" data-litter="${B().escapeAttr(t.litterId)}">🔁 Ko đậu — Thả hôm nay</button>
          <button type="button" class="btn-nai red sm" data-act="notpreg-only" data-cage="${t.cageNum}" data-litter="${B().escapeAttr(t.litterId)}">❌ Không đậu</button>
        `;
      } else if (t.taskKey === 'du_sanh') {
        actionsHtml = `
          <button type="button" class="btn-nai green sm" data-act="open-cage" data-cage="${t.cageNum}">🐰 Ghi đã đẻ</button>
          <button type="button" class="btn-nai outline sm" data-act="open-cage" data-cage="${t.cageNum}">Xem chuồng</button>
        `;
      } else if (t.taskKey === 'phoilai') {
        actionsHtml = `
          <button type="button" class="btn-nai purple sm" data-act="mate-today" data-cage="${t.cageNum}">❤️ Thả ngay hôm nay</button>
          <button type="button" class="btn-nai outline sm" data-act="open-cage" data-cage="${t.cageNum}">Xem chuồng</button>
        `;
      } else if (t.taskKey === 'tachme') {
        actionsHtml = `
          <button type="button" class="btn-nai blue sm" data-act="open-cage" data-cage="${t.cageNum}">📦 Tách mẹ &amp; Ghi con sống</button>
        `;
      } else {
        const btnLabel = t.taskKey === 'uongnam' ? '✅ Đã cho uống' : '✅ Đã tiêm xong';
        actionsHtml = `
          <button type="button" class="btn-nai green sm" data-act="done-task" data-taskid="${B().escapeAttr(t.id)}">${btnLabel}</button>
          <button type="button" class="btn-nai outline sm" data-act="open-cage" data-cage="${t.cageNum}">Xem chuồng</button>
        `;
      }

      return `
        <div class="nai-task-item ${cls}">
          <div class="nai-task-top">
            <div class="nai-task-cage">Chuồng ${t.cageNum} <span style="font-size:13px;font-weight:700;color:#4b5563;">(${B().escapeHtml(t.doeCode)})</span></div>
            <span class="nai-task-badge ${cls}">${r.badge}</span>
          </div>
          <div class="nai-task-desc">${icon} ${B().escapeHtml(t.taskName)}</div>
          <div class="nai-task-meta">Ngày hạn: <strong>${B().formatFullDate(t.dueDate)}</strong></div>
          <div class="nai-task-actions">${actionsHtml}</div>
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('button[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.act;
        if (act === 'open-cage') openCageModal(Number(btn.dataset.cage));
        else if (act === 'mate-today') doMate(Number(btn.dataset.cage), B().getTodayStr(), false);
        else if (act === 'done-task') doCompleteTask(btn.dataset.taskid, false);
        else if (act === 'notpreg-remate') {
          if (!confirm(`Chuồng ${btn.dataset.cage} KHÔNG ĐẬU THAI và THẢ GIỐNG LẠI NGAY HÔM NAY?`)) return;
          doNotPregnant(Number(btn.dataset.cage), btn.dataset.litter, B().getTodayStr(), true, false);
        } else if (act === 'notpreg-only') {
          if (!confirm(`Xác nhận Chuồng ${btn.dataset.cage} KHÔNG ĐẬU THAI (hủy lịch sanh, chưa thả lại)?`)) return;
          doNotPregnant(Number(btn.dataset.cage), btn.dataset.litter, B().getTodayStr(), false, false);
        }
      });
    });
  }

  function renderCageGrid(reminders) {
    const dueSet = new Set(reminders.filter((r) => r.urgent).map((r) => Number(r.task.cageNum)));
    const soonSet = new Set(reminders.filter((r) => !r.urgent).map((r) => Number(r.task.cageNum)));

    const grid = byId('naiCageGrid');
    const filtered = naiState.cages.filter((c) => {
      const litters = getCageActiveLitters(c.num);
      const hasPreg = litters.some((l) => l.status === 'MANG_THAI');
      const hasNurse = litters.some((l) => l.status === 'DANG_NUOI' || l.status === 'DA_TACH_ME');
      if (naiState.filter === 'due') return dueSet.has(c.num) || soonSet.has(c.num);
      if (naiState.filter === 'preg') return hasPreg;
      if (naiState.filter === 'nurse') return hasNurse;
      if (naiState.filter === 'wait') return !hasPreg && !hasNurse;
      return true;
    });

    if (filtered.length === 0) {
      grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">Không có chuồng nào ở mục lọc này.</div>';
      return;
    }

    grid.innerHTML = filtered.map((c) => {
      const litters = getCageActiveLitters(c.num);
      const preg = litters.find((l) => l.status === 'MANG_THAI');
      const nurse = litters.find((l) => l.status === 'DANG_NUOI' || l.status === 'DA_TACH_ME');
      const pending = getCagePendingTasks(c.num).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      const rebreedTask = pending.find((t) => t.taskKey === 'phoilai_khongdau');

      let cardCls = '';
      if (dueSet.has(c.num)) cardCls = 'has-due';
      else if (soonSet.has(c.num)) cardCls = 'has-soon';

      let pill = '<span class="nai-pill wait">⚪ Chờ phối</span>';
      if (preg && nurse) pill = '<span class="nai-pill both">🔥 Mang thai + Nuôi con</span>';
      else if (preg) pill = '<span class="nai-pill preg">🤰 Đang mang thai</span>';
      else if (nurse) {
        pill = nurse.status === 'DA_TACH_ME'
          ? '<span class="nai-pill nurse">📦 Đã tách mẹ (còn lịch tiêm)</span>'
          : `<span class="nai-pill nurse">🍼 Nuôi ${nurse.bornCount} con</span>`;
      } else if (rebreedTask) {
        pill = '<span class="nai-pill rest">⏳ Nghỉ chờ thả lại</span>';
      }

      let nextTxt = 'Chạm để thả giống / xem';
      if (pending.length > 0) {
        const first = pending[0];
        nextTxt = `${getTaskIcon(first.taskKey)} ${first.taskName.split('(')[0].trim()} (${B().formatShortDate(first.dueDate)})`;
      }

      return `
        <div class="nai-cage-card ${cardCls}" data-cage="${c.num}">
          <div class="nai-cage-head">
            <span class="nai-cage-num">Chuồng ${c.num}</span>
            <span class="nai-cage-doe">${B().escapeHtml(c.doeCode)}</span>
          </div>
          ${pill}
          <div class="nai-cage-next">${B().escapeHtml(nextTxt)}</div>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('.nai-cage-card').forEach((card) => {
      card.addEventListener('click', () => openCageModal(Number(card.dataset.cage)));
    });
  }

  // ==================== MODAL CHI TIẾT CHUỒNG ====================
  function openCageModal(cageNum) {
    const c = naiState.cages.find((x) => Number(x.num) === Number(cageNum));
    if (!c) {
      B().showToast('Không tìm thấy Chuồng ' + cageNum, 'err');
      return;
    }
    naiState.openCageNum = c.num;
    const today = naiState.today || B().getTodayStr();

    byId('naiModalTitle').textContent = `Chuồng ${c.num} (${c.code})`;
    byId('naiModalSub').textContent = `Mã nái: ${c.doeCode} • Đã đẻ: ${c.totalLitters} lứa • Tách đàn: ${c.totalWeaned} con`;

    const litters = getCageActiveLitters(c.num);
    const preg = litters.find((l) => l.status === 'MANG_THAI');
    const nurseList = litters.filter((l) => l.status === 'DANG_NUOI' || l.status === 'DA_TACH_ME');
    const pendingAll = getCagePendingTasks(c.num);
    const rebreedTask = pendingAll.find((t) => t.taskKey === 'phoilai_khongdau');

    let html = '';

    // KHỐI 1: MANG THAI HOẶC THẢ GIỐNG MỚI
    if (preg) {
      const left = diffDaysYmd(preg.dueDate, today);
      const daysSinceMate = Math.max(0, diffDaysYmd(today, preg.mateDate));
      const leftTxt = left < 0 ? `Trễ ${Math.abs(left)} ngày` : (left === 0 ? 'Hôm nay' : `Còn ${left} ngày`);
      const testTask = pendingAll.find((t) => t.litterId === preg.id && t.taskKey === 'test_dau_thai');

      const testBoxHtml = testTask
        ? `<div style="background:#fffbeb;border:1.5px solid #f59e0b;border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:8px;margin-top:4px;">
             <div style="font-size:14.5px;font-weight:800;color:#92400e;">🔍 Test đậu thai (Ngày ${daysSinceMate}/15 — Hạn: ${B().formatFullDate(testTask.dueDate)})</div>
             <div style="display:flex;flex-direction:column;gap:7px;">
               <button type="button" class="btn-nai green sm block" data-inline-done="${B().escapeAttr(testTask.id)}">✅ Đã test — ĐẬU THAI</button>
               <button type="button" class="btn-nai purple sm block" id="btnNaiNotPregRemate" data-litter="${B().escapeAttr(preg.id)}">🔁 Không đậu — Thả lại NGAY HÔM NAY (${B().formatFullDate(today)})</button>
               <button type="button" class="btn-nai red sm block" id="btnNaiNotPreg" data-litter="${B().escapeAttr(preg.id)}">❌ Không đậu (chưa thả lại)</button>
             </div>
           </div>`
        : `<div style="font-size:14px;color:#15803d;font-weight:800;">✅ Đã xác nhận ĐẬU THAI — Chờ ngày đẻ!</div>`;

      html += `
        <div class="nai-box" style="border-color:#c4b5fd;background:#faf5ff;">
          <h4><span>🤰 Đang mang thai</span><span>${leftTxt}</span></h4>
          <div style="font-size:14.5px;">Ngày thả giống: <strong>${B().formatFullDate(preg.mateDate)}</strong> (được ${daysSinceMate} ngày)</div>
          <div style="font-size:14.5px;">Dự kiến sanh: <strong>${B().formatFullDate(preg.dueDate)}</strong> (nhắc từ ${B().formatShortDate(addDaysYmd(preg.mateDate, 28))})</div>
          ${testBoxHtml}
          <div style="border-top:1px dashed #c4b5fd;padding-top:8px;margin-top:4px;">
            <label class="field-label" for="naiInputBornCount">Khi thỏ đẻ, nhập số thỏ con đẻ ra:</label>
            <input type="number" inputmode="numeric" id="naiInputBornCount" class="input-big" min="1" max="20" value="8" />
          </div>
          <div>
            <label class="field-label" for="naiInputBirthDate">Ngày đẻ (mặc định hôm nay):</label>
            <input type="date" id="naiInputBirthDate" class="input-big" value="${today}" />
          </div>
          <button type="button" class="btn-nai green block" id="btnNaiMarkBirth" data-litter="${B().escapeAttr(preg.id)}">🐰 Ghi Đã Đẻ</button>
          ${!testTask ? `<button type="button" class="btn-nai outline sm block" id="btnNaiNotPreg" data-litter="${B().escapeAttr(preg.id)}" style="color:#b91c1c;border-color:#fecaca;">❌ Hủy (Không đậu / Sảy thai)</button>` : ''}
        </div>
      `;
    } else {
      html += `
        <div class="nai-box">
          <h4><span>❤️ Thả giống lứa mới</span></h4>
          <div>
            <label class="field-label" for="naiInputMateDate">Ngày thả giống (mặc định hôm nay):</label>
            <input type="date" id="naiInputMateDate" class="input-big" value="${today}" />
          </div>
          <button type="button" class="btn-nai purple block" id="btnNaiMateSubmit">❤️ Thả Ngay Hôm Nay (${B().formatFullDate(today)})</button>
        </div>
      `;
    }

    // KHỐI 2: CÁC LỨA ĐANG NUÔI CON / ĐÃ TÁCH MẸ NHƯNG CÒN MŨI CẦU TRÙNG L3 NGÀY 40
    nurseList.forEach((nl) => {
      const daysOld = Math.max(0, diffDaysYmd(today, nl.birthDate));
      const lTasks = getLitterTasks(nl.id)
        .filter((t) => t.taskKey !== 'du_sanh')
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

      const taskLinesHtml = lTasks.map((t) => {
        const isDone = t.status === 'DA_XONG';
        let rightCtrl = '';
        if (isDone) {
          rightCtrl = '<span style="font-weight:800;color:#15803d;white-space:nowrap;">✅ Xong</span>';
        } else if (t.taskKey === 'tachme') {
          rightCtrl = '<span style="font-size:12.5px;color:#1d4ed8;font-weight:700;">Bấm bên dưới ↓</span>';
        } else if (t.taskKey === 'phoilai') {
          const daysToPhoi = diffDaysYmd(t.dueDate, today);
          rightCtrl = daysToPhoi <= 2 && !preg
            ? `<button type="button" class="btn-nai purple sm" data-inline-mate="${c.num}">Thả ngay</button>`
            : `<button type="button" class="btn-nai green sm" data-inline-done="${B().escapeAttr(t.id)}">Đã xong</button>`;
        } else {
          rightCtrl = `<button type="button" class="btn-nai green sm" data-inline-done="${B().escapeAttr(t.id)}">Đã xong</button>`;
        }

        return `
          <div class="nai-schedule-line ${isDone ? 'done' : ''}">
            <div>
              <strong>${getTaskIcon(t.taskKey)} ${B().escapeHtml(t.taskName)}</strong><br/>
              <span style="font-size:12.5px;color:#4b5563;">Hạn: ${B().formatFullDate(t.dueDate)}</span>
            </div>
            ${rightCtrl}
          </div>
        `;
      }).join('');

      const weanBlock = nl.status === 'DA_TACH_ME'
        ? `<div style="font-weight:800;color:#15803d;font-size:14.5px;padding-top:6px;border-top:1px dashed #93c5fd;">
             ✅ Đã tách mẹ ngày ${B().formatFullDate(nl.weanDate)} (${nl.weanedCount}/${nl.bornCount} con sống) — Tiếp tục theo dõi Cầu trùng L3 (S+40) &amp; Chích ngừa (S+60)
           </div>`
        : `<div style="border-top:1px dashed #93c5fd;padding-top:10px;margin-top:4px;">
             <label class="field-label" for="naiWeanCount_${B().escapeAttr(nl.id)}">📦 Tách mẹ (S+30) — Số con còn sống khi tách:</label>
             <input type="number" inputmode="numeric" id="naiWeanCount_${B().escapeAttr(nl.id)}" class="input-big" min="0" max="${nl.bornCount || 20}" value="${nl.bornCount || 0}" />
             <button type="button" class="btn-nai blue block" style="margin-top:8px;" data-wean-litter="${B().escapeAttr(nl.id)}">📦 Xác nhận Tách Mẹ</button>
           </div>`;

      html += `
        <div class="nai-box" style="border-color:#93c5fd;background:#eff6ff;">
          <h4><span>🍼 Lứa con (${nl.bornCount} con)</span><span>${daysOld} ngày tuổi</span></h4>
          <div style="font-size:14px;">Ngày đẻ: <strong>${B().formatFullDate(nl.birthDate)}</strong></div>
          ${taskLinesHtml}
          ${weanBlock}
        </div>
      `;
    });

    // KHỐI 3: THAY NÁI MỚI / ĐỔI CHUỒNG
    html += `
      <div class="nai-box">
        <h4><span>🔄 Thay nái mới / Đổi chuồng</span></h4>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button type="button" class="btn-nai outline sm" id="btnNaiReplaceDoe">🆕 Thay nái mới</button>
          <button type="button" class="btn-nai outline sm" id="btnNaiSwapCage">🔀 Đổi chuồng khác</button>
        </div>
      </div>
    `;

    // KHỐI 4: LỊCH SỬ CÁC LỨA GẦN ĐÂY CỦA CHUỒNG NÀY
    const hist = naiState.recentHistory.filter((h) => Number(h.cageNum) === c.num).slice(0, 5);
    if (hist.length > 0) {
      html += `
        <div class="nai-box">
          <h4><span>📜 Lịch sử lứa gần đây</span></h4>
          ${hist.map((h) => {
            const stTxt = h.status === 'KHONG_DAU'
              ? `❌ Không đậu (${B().formatShortDate(h.failDate || h.mateDate)})`
              : `🐰 Đẻ ${h.bornCount} con (${B().formatShortDate(h.birthDate)}) → Tách: ${h.weanedCount !== null ? h.weanedCount + ' con sống' : '—'}`;
            return `<div style="font-size:13.5px;color:#374151;padding:4px 0;border-bottom:1px solid #e5e7eb;">${stTxt}</div>`;
          }).join('')}
        </div>
      `;
    }

    const body = byId('naiModalBody');
    body.innerHTML = html;

    // Gắn sự kiện trong modal
    const btnMateToday = byId('btnNaiMateToday');
    if (btnMateToday) btnMateToday.addEventListener('click', () => doMate(c.num, today, true));

    const btnMateSubmit = byId('btnNaiMateSubmit');
    if (btnMateSubmit) {
      const inp = byId('naiInputMateDate');
      inp.addEventListener('change', () => {
        btnMateSubmit.textContent = `❤️ Lưu Thả Giống (${B().formatFullDate(inp.value || today)})`;
      });
      btnMateSubmit.addEventListener('click', () => doMate(c.num, inp.value || today, true));
    }

    const btnBirth = byId('btnNaiMarkBirth');
    if (btnBirth) {
      btnBirth.addEventListener('click', () => {
        const count = parseInt(byId('naiInputBornCount').value, 10);
        const bDate = byId('naiInputBirthDate').value || today;
        if (isNaN(count) || count < 0) return B().showToast('Vui lòng nhập số thỏ con đẻ ra!', 'err');
        doBirth(c.num, btnBirth.dataset.litter, bDate, count);
      });
    }

    const btnNotPregRemate = byId('btnNaiNotPregRemate');
    if (btnNotPregRemate) {
      btnNotPregRemate.addEventListener('click', () => {
        if (!confirm(`Xác nhận Chuồng ${c.num} KHÔNG ĐẬU THAI và tự lưu THẢ GIỐNG LẠI NGAY HÔM NAY (${B().formatFullDate(today)})?`)) return;
        doNotPregnant(c.num, btnNotPregRemate.dataset.litter, today, true, true);
      });
    }

    const btnNotPreg = byId('btnNaiNotPreg');
    if (btnNotPreg) {
      btnNotPreg.addEventListener('click', () => {
        if (!confirm(`Xác nhận Chuồng ${c.num} KHÔNG ĐẬU THAI?\nHệ thống sẽ hủy lịch dự sanh và đưa chuồng về chờ phối.`)) return;
        doNotPregnant(c.num, btnNotPreg.dataset.litter, today, false, true);
      });
    }

    body.querySelectorAll('button[data-inline-done]').forEach((b) => {
      b.addEventListener('click', () => doCompleteTask(b.dataset.inlineDone, true));
    });
    body.querySelectorAll('button[data-inline-mate]').forEach((b) => {
      b.addEventListener('click', () => doMate(Number(b.dataset.inlineMate), today, true));
    });
    body.querySelectorAll('button[data-wean-litter]').forEach((b) => {
      b.addEventListener('click', () => {
        const lid = b.dataset.weanLitter;
        const inp = byId('naiWeanCount_' + lid);
        const alive = parseInt(inp ? inp.value : '0', 10);
        if (isNaN(alive) || alive < 0) return B().showToast('Nhập số con còn sống hợp lệ!', 'err');
        doWean(c.num, lid, today, alive);
      });
    });

    byId('btnNaiReplaceDoe').addEventListener('click', () => {
      const suggest = 'N' + (50 + Math.floor(Math.random() * 49));
      const newCode = prompt(`Nhập mã nái mới cho Chuồng ${c.num} (VD: ${suggest}):`, suggest);
      if (!newCode || !newCode.trim()) return;
      doReplaceDoe(c.num, newCode.trim());
    });

    byId('btnNaiSwapCage').addEventListener('click', () => {
      const targetStr = prompt(`Chuyển nái ${c.doeCode} từ Chuồng ${c.num} sang chuồng số mấy (1 - 50)?`, '');
      const target = parseInt(targetStr, 10);
      if (!target || target < 1 || target > 50 || target === c.num) {
        if (targetStr !== null) B().showToast('Số chuồng đích không hợp lệ (1 - 50)!', 'err');
        return;
      }
      doSwapCage(c.num, target);
    });

    B().openModal('modalCageDetail');
  }

  // ==================== GỌI API THAO TÁC THỎ NÁI ====================
  async function runNaiAction(action, payload, loadingMsg, okMsg, reopenCageNum) {
    const cfg = B().getConfig();
    if (!cfg || !cfg.apiUrl) {
      // Chế độ xem thử localStorage
      runDemoNaiAction(action, payload);
      applyNaiPayload(loadDemoNaiState());
      renderNaiUI();
      if (reopenCageNum) openCageModal(reopenCageNum);
      B().showToast(okMsg + ' (Xem thử)', 'ok');
      return;
    }

    B().showLoading(loadingMsg);
    try {
      const res = await B().callApi(Object.assign({ action }, payload));
      if (res.state) applyNaiPayload(res.state);
      renderNaiUI();
      if (reopenCageNum) openCageModal(reopenCageNum);
      B().showToast(okMsg, 'ok');
    } catch (err) {
      B().showToast(err.message || 'Thao tác thất bại, vui lòng thử lại!', 'err');
    } finally {
      B().hideLoading();
    }
  }

  function doMate(cageNum, mateDate, reopen) {
    runNaiAction(
      'naiMate',
      { cageNum, mateDate },
      'Đang lưu thả giống & tạo lịch dự sanh...',
      `❤️ Chuồng ${cageNum}: Đã lưu thả giống (${B().formatFullDate(mateDate)}) & đặt nhắc dự sanh!`,
      reopen ? cageNum : null
    );
  }

  function doBirth(cageNum, litterId, birthDate, bornCount) {
    runNaiAction(
      'naiBirth',
      { cageNum, litterId, birthDate, bornCount },
      'Đang lưu ngày đẻ & tạo 8 lịch chích/tách mẹ...',
      `🐰 Chuồng ${cageNum}: Đã ghi đẻ ${bornCount} con & tạo đủ 8 lịch nhắc trên App!`,
      cageNum
    );
  }

  function doNotPregnant(cageNum, litterId, failDate, remateToday, reopen) {
    runNaiAction(
      'naiNotPregnant',
      { cageNum, litterId, failDate, remateToday: Boolean(remateToday) },
      remateToday ? 'Đang hủy lứa cũ & lưu thả giống mới hôm nay...' : 'Đang hủy lịch sanh của lứa không đậu...',
      remateToday
        ? `🔁 Chuồng ${cageNum}: Đã ghi không đậu & tự lưu THẢ GIỐNG LẠI HÔM NAY (${B().formatFullDate(failDate)})!`
        : `❌ Chuồng ${cageNum}: Đã hủy lịch sanh và đưa chuồng về chờ phối.`,
      reopen ? cageNum : null
    );
  }

  function doCompleteTask(taskId, reopen) {
    runNaiAction(
      'naiCompleteTask',
      { taskId, doneDate: B().getTodayStr() },
      'Đang cập nhật trạng thái hoàn thành...',
      '✅ Đã đánh dấu hoàn thành!',
      reopen ? naiState.openCageNum : null
    );
  }

  function doWean(cageNum, litterId, weanDate, weanedCount) {
    runNaiAction(
      'naiWean',
      { cageNum, litterId, weanDate, weanedCount },
      'Đang lưu tách mẹ & số con sống...',
      `📦 Chuồng ${cageNum}: Đã tách mẹ (${weanedCount} con sống)! Lịch Cầu trùng L3 (S+40) & Chích ngừa (S+60) vẫn tiếp tục nhắc.`,
      cageNum
    );
  }

  function doReplaceDoe(cageNum, newDoeCode) {
    runNaiAction(
      'naiReplaceDoe',
      { cageNum, newDoeCode },
      'Đang thay nái mới cho chuồng...',
      `🆕 Chuồng ${cageNum}: Đã thay sang nái mới ${newDoeCode}!`,
      cageNum
    );
  }

  function doSwapCage(fromCageNum, toCageNum) {
    runNaiAction(
      'naiSwapCage',
      { fromCageNum, toCageNum },
      'Đang đổi chuồng & cập nhật lịch...',
      `🔀 Đã đổi Chuồng ${fromCageNum} ↔ Chuồng ${toCageNum} và chuyển toàn bộ lịch sang chuồng mới!`,
      toCageNum
    );
  }

  // ==================== CAMERA QUÉT QR CODE ====================
  async function openQrScanner() {
    B().openModal('modalQrScan');
    byId('qrManualCageInput').value = '';
    const hint = byId('qrScanHint');
    hint.textContent = 'Đang mở camera sau...';

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      hint.textContent = 'Trình duyệt không hỗ trợ mở camera trực tiếp. Ba hãy nhập số chuồng ở ô dưới hoặc quét bằng Camera điện thoại!';
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      naiState.qrStream = stream;
      const video = byId('qrVideo');
      video.srcObject = stream;
      await video.play();
      hint.textContent = 'Đưa khung xanh hướng vào tem QR dán trước chuồng...';
      naiState.qrScanning = true;
      startQrDecodeLoop(video);
    } catch (err) {
      hint.textContent = 'Chưa cấp quyền camera (hoặc đang chạy HTTP). Ba hãy cấp quyền camera hoặc nhập nhanh số chuồng bên dưới!';
    }
  }

  function startQrDecodeLoop(video) {
    const hasNative = 'BarcodeDetector' in window;
    let detector = null;
    if (hasNative) {
      try {
        detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      } catch (e) {
        detector = null;
      }
    }

    const canvas = byId('qrCanvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    async function tick() {
      if (!naiState.qrScanning) return;
      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        let decodedText = '';
        if (detector) {
          try {
            const codes = await detector.detect(video);
            if (codes && codes.length > 0 && codes[0].rawValue) {
              decodedText = codes[0].rawValue;
            }
          } catch (e) {}
        } else if (typeof window.jsQR === 'function') {
          const w = Math.min(video.videoWidth || 480, 480);
          const h = Math.round(((video.videoHeight || 480) * w) / (video.videoWidth || 480));
          canvas.width = w;
          canvas.height = h;
          ctx.drawImage(video, 0, 0, w, h);
          const imgData = ctx.getImageData(0, 0, w, h);
          const code = window.jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' });
          if (code && code.data) decodedText = code.data;
        }

        if (decodedText) {
          const cageNum = parseCageNumberFromText(decodedText);
          if (cageNum >= 1 && cageNum <= 50) {
            closeQrScanner();
            B().showToast(`📷 Đã quét QR → Mở Chuồng ${cageNum}!`, 'ok');
            openCageModal(cageNum);
            return;
          }
        }
      }
      naiState.qrRafId = requestAnimationFrame(tick);
    }

    naiState.qrRafId = requestAnimationFrame(tick);
  }

  function closeQrScanner() {
    naiState.qrScanning = false;
    if (naiState.qrRafId) {
      cancelAnimationFrame(naiState.qrRafId);
      naiState.qrRafId = null;
    }
    if (naiState.qrStream) {
      naiState.qrStream.getTracks().forEach((tr) => tr.stop());
      naiState.qrStream = null;
    }
    const video = byId('qrVideo');
    if (video) video.srcObject = null;
    B().closeModal('modalQrScan');
  }

  function getTaskIcon(key) {
    if (key === 'du_sanh') return '🐰';
    if (key === 'test_dau_thai') return '🔍';
    if (key === 'phoilai' || key === 'phoilai_khongdau') return '❤️';
    if (key === 'tachme') return '📦';
    if (key === 'uongnam') return '💊';
    return '💉';
  }

  // ==================== CHẾ ĐỘ XEM THỬ (LOCALSTORAGE 50 CHUỒNG) ====================
  function loadDemoNaiState() {
    try {
      const raw = localStorage.getItem(STORAGE_NAI_DEMO);
      if (raw) return JSON.parse(raw);
    } catch (e) {}

    const today = B().getTodayStr();
    const cages = [];
    for (let i = 1; i <= 50; i++) {
      const pad = i < 10 ? '0' + i : String(i);
      cages.push({
        code: 'C' + pad,
        num: i,
        doeCode: 'N' + pad,
        joinedDate: today,
        totalLitters: i <= 6 ? 2 : 0,
        totalWeaned: i <= 6 ? 15 : 0,
        note: ''
      });
    }

    const demo = {
      today,
      cages,
      activeLitters: [
        { id: 'DL-1', cageCode: 'C01', cageNum: 1, doeCode: 'N01', mateDate: addDaysYmd(today, -28), dueDate: addDaysYmd(today, 2), status: 'MANG_THAI', failDate: '', birthDate: '', bornCount: 0, weanDate: '', weanedCount: null, note: '' },
        { id: 'DL-2', cageCode: 'C02', cageNum: 2, doeCode: 'N02', mateDate: addDaysYmd(today, -33), dueDate: addDaysYmd(today, -3), status: 'DANG_NUOI', failDate: '', birthDate: addDaysYmd(today, -3), bornCount: 8, weanDate: '', weanedCount: null, note: '' },
        { id: 'DL-3', cageCode: 'C06', cageNum: 6, doeCode: 'N06', mateDate: addDaysYmd(today, -15), dueDate: addDaysYmd(today, 15), status: 'MANG_THAI', failDate: '', birthDate: '', bornCount: 0, weanDate: '', weanedCount: null, note: '' }
      ],
      tasks: [
        { id: 'DT-1', litterId: 'DL-1', cageCode: 'C01', cageNum: 1, doeCode: 'N01', taskKey: 'du_sanh', taskName: 'Dự kiến sanh', dueDate: addDaysYmd(today, 2), warnBefore: 2, status: 'CHO', doneDate: '' },
        { id: 'DT-2', litterId: 'DL-2', cageCode: 'C02', cageNum: 2, doeCode: 'N02', taskKey: 'ecoli', taskName: 'Chích E.coli', dueDate: today, warnBefore: 1, status: 'CHO', doneDate: '' },
        { id: 'DT-3', litterId: 'DL-2', cageCode: 'C02', cageNum: 2, doeCode: 'N02', taskKey: 'cautrung1', taskName: 'Chích Cầu trùng (Lần 1)', dueDate: addDaysYmd(today, 4), warnBefore: 1, status: 'CHO', doneDate: '' },
        { id: 'DT-4', litterId: 'DL-3', cageCode: 'C06', cageNum: 6, doeCode: 'N06', taskKey: 'test_dau_thai', taskName: 'Test đậu thai (ngày 15)', dueDate: today, warnBefore: 2, status: 'CHO', doneDate: '' },
        { id: 'DT-5', litterId: 'DL-3', cageCode: 'C06', cageNum: 6, doeCode: 'N06', taskKey: 'du_sanh', taskName: 'Dự kiến sanh', dueDate: addDaysYmd(today, 15), warnBefore: 2, status: 'CHO', doneDate: '' }
      ],
      recentHistory: [],
      calendarConnected: false,
      calendarName: ''
    };
    saveDemoNaiState(demo);
    return demo;
  }

  function saveDemoNaiState(st) {
    localStorage.setItem(STORAGE_NAI_DEMO, JSON.stringify(st));
  }

  function runDemoNaiAction(action, p) {
    const st = loadDemoNaiState();
    const today = B().getTodayStr();
    st.today = today;
    const gid = (pre) => pre + '-' + Date.now() + '-' + Math.floor(Math.random() * 90 + 10);

    if (action === 'naiMate') {
      const c = st.cages.find((x) => x.num === Number(p.cageNum));
      if (!c) return;
      st.tasks.forEach((t) => {
        if (t.cageNum === c.num && t.status === 'CHO' && (t.taskKey === 'phoilai' || t.taskKey === 'phoilai_khongdau')) {
          t.status = 'DA_XONG';
          t.doneDate = p.mateDate;
        }
      });
      const lid = gid('DL');
      const dueDate = addDaysYmd(p.mateDate, 30);
      st.activeLitters.push({ id: lid, cageCode: c.code, cageNum: c.num, doeCode: c.doeCode, mateDate: p.mateDate, dueDate, status: 'MANG_THAI', failDate: '', birthDate: '', bornCount: 0, weanDate: '', weanedCount: null, note: '' });
      st.tasks.push({ id: gid('DT'), litterId: lid, cageCode: c.code, cageNum: c.num, doeCode: c.doeCode, taskKey: 'test_dau_thai', taskName: 'Test đậu thai (ngày 15)', dueDate: addDaysYmd(p.mateDate, 15), warnBefore: 2, status: 'CHO', doneDate: '' });
      st.tasks.push({ id: gid('DT'), litterId: lid, cageCode: c.code, cageNum: c.num, doeCode: c.doeCode, taskKey: 'du_sanh', taskName: 'Dự kiến sanh', dueDate, warnBefore: 2, status: 'CHO', doneDate: '' });
    } else if (action === 'naiBirth') {
      const c = st.cages.find((x) => x.num === Number(p.cageNum));
      const l = st.activeLitters.find((x) => x.id === p.litterId);
      if (!c || !l) return;
      l.status = 'DANG_NUOI';
      l.birthDate = p.birthDate;
      l.bornCount = Number(p.bornCount);
      c.totalLitters += 1;
      st.tasks.forEach((t) => {
        if (t.litterId === l.id && (t.taskKey === 'du_sanh' || t.taskKey === 'test_dau_thai')) { t.status = 'DA_XONG'; t.doneDate = p.birthDate; }
      });
      BIRTH_TASK_DEFS.forEach((d) => {
        st.tasks.push({ id: gid('DT'), litterId: l.id, cageCode: c.code, cageNum: c.num, doeCode: c.doeCode, taskKey: d.key, taskName: d.name, dueDate: addDaysYmd(p.birthDate, d.offset), warnBefore: d.warnBefore, status: 'CHO', doneDate: '' });
      });
    } else if (action === 'naiNotPregnant') {
      const c = st.cages.find((x) => x.num === Number(p.cageNum));
      const idx = st.activeLitters.findIndex((x) => x.id === p.litterId);
      if (idx !== -1) {
        const l = st.activeLitters.splice(idx, 1)[0];
        l.status = 'KHONG_DAU';
        l.failDate = p.failDate;
        st.recentHistory.unshift(l);
      }
      st.tasks.forEach((t) => {
        if ((t.litterId === p.litterId || (t.cageNum === c.num && (t.taskKey === 'du_sanh' || t.taskKey === 'test_dau_thai'))) && t.status === 'CHO') t.status = 'DA_HUY';
      });
      if (p.remateToday) {
        const lid = gid('DL');
        const dueDate = addDaysYmd(p.failDate, 30);
        st.activeLitters.push({ id: lid, cageCode: c.code, cageNum: c.num, doeCode: c.doeCode, mateDate: p.failDate, dueDate, status: 'MANG_THAI', failDate: '', birthDate: '', bornCount: 0, weanDate: '', weanedCount: null, note: '' });
        st.tasks.push({ id: gid('DT'), litterId: lid, cageCode: c.code, cageNum: c.num, doeCode: c.doeCode, taskKey: 'test_dau_thai', taskName: 'Test đậu thai (ngày 15)', dueDate: addDaysYmd(p.failDate, 15), warnBefore: 2, status: 'CHO', doneDate: '' });
        st.tasks.push({ id: gid('DT'), litterId: lid, cageCode: c.code, cageNum: c.num, doeCode: c.doeCode, taskKey: 'du_sanh', taskName: 'Dự kiến sanh', dueDate, warnBefore: 2, status: 'CHO', doneDate: '' });
      }
    } else if (action === 'naiCompleteTask') {
      const t = st.tasks.find((x) => x.id === p.taskId);
      if (t) {
        t.status = 'DA_XONG';
        t.doneDate = p.doneDate;
        const lIdx = st.activeLitters.findIndex((x) => x.id === t.litterId && x.status === 'DA_TACH_ME');
        if (lIdx !== -1 && !st.tasks.some((x) => x.litterId === t.litterId && x.status === 'CHO')) {
          const closed = st.activeLitters.splice(lIdx, 1)[0];
          closed.status = 'HOAN_THANH';
          st.recentHistory.unshift(closed);
        }
      }
    } else if (action === 'naiWean') {
      const c = st.cages.find((x) => x.num === Number(p.cageNum));
      const l = st.activeLitters.find((x) => x.id === p.litterId);
      if (!c || !l) return;
      l.status = 'DA_TACH_ME';
      l.weanDate = p.weanDate;
      l.weanedCount = Number(p.weanedCount);
      c.totalWeaned += Number(p.weanedCount);
      st.tasks.forEach((t) => {
        if (t.litterId === l.id && t.taskKey === 'tachme') { t.status = 'DA_XONG'; t.doneDate = p.weanDate; }
      });
      if (!st.tasks.some((x) => x.litterId === l.id && x.status === 'CHO')) {
        const idx = st.activeLitters.findIndex((x) => x.id === l.id);
        if (idx !== -1) {
          const closed = st.activeLitters.splice(idx, 1)[0];
          closed.status = 'HOAN_THANH';
          st.recentHistory.unshift(closed);
        }
      }
    } else if (action === 'naiReplaceDoe') {
      const c = st.cages.find((x) => x.num === Number(p.cageNum));
      if (!c) return;
      st.activeLitters = st.activeLitters.filter((l) => {
        if (l.cageNum === c.num) { l.status = 'HOAN_THANH'; st.recentHistory.unshift(l); return false; }
        return true;
      });
      st.tasks.forEach((t) => { if (t.cageNum === c.num && t.status === 'CHO') t.status = 'DA_HUY'; });
      c.doeCode = p.newDoeCode;
      c.joinedDate = today;
      c.totalLitters = 0;
      c.totalWeaned = 0;
    } else if (action === 'naiSwapCage') {
      const a = st.cages.find((x) => x.num === Number(p.fromCageNum));
      const b = st.cages.find((x) => x.num === Number(p.toCageNum));
      if (!a || !b) return;
      ['doeCode', 'joinedDate', 'totalLitters', 'totalWeaned', 'note'].forEach((k) => {
        const tmp = a[k]; a[k] = b[k]; b[k] = tmp;
      });
      st.activeLitters.forEach((l) => {
        if (l.cageNum === a.num) { l.cageNum = b.num; l.cageCode = b.code; }
        else if (l.cageNum === b.num) { l.cageNum = a.num; l.cageCode = a.code; }
      });
      st.tasks.forEach((t) => {
        if (t.status !== 'CHO') return;
        if (t.cageNum === a.num) { t.cageNum = b.num; t.cageCode = b.code; }
        else if (t.cageNum === b.num) { t.cageNum = a.num; t.cageCode = a.code; }
      });
    }
    saveDemoNaiState(st);
  }
})();
