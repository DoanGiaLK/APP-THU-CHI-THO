/**
 * SỔ THU CHI TRẠI THỎ — APP ĐIỆN THOẠI (PWA)
 * Thiết kế chữ to, tối giản, dễ dùng cho người lớn tuổi.
 * Hỗ trợ: Chụp phiếu A5 (AI Gemini đọc tự động + Duyệt trước khi lưu) & Nhập tay có gợi ý.
 */

(function () {
  'use strict';

  // ==================== HẰNG SỐ & GỢI Ý ====================
  const STORAGE_CFG = 'trai_tho_config_v1';
  const STORAGE_DEMO = 'trai_tho_demo_data_v1';
  const STORAGE_PRICES = 'trai_tho_recent_prices_v1';

  const DANH_MUC_CHI = {
    '1': 'Thuốc',
    '2': 'Cám',
    '3': 'Cỏ/Rau',
    '4': 'Điện nước',
    '5': 'Chuồng/Dụng cụ',
    '6': 'Chi khác'
  };

  const GOI_Y_CHI = {
    '1': ['Thuốc cầu trùng', 'Thuốc ghẻ / nấm', 'Thuốc tiêu chảy', 'Vắc-xin', 'Vitamin / Men tiêu hóa'],
    '2': ['Cám thỏ thịt', 'Cám thỏ đẻ / thỏ con', 'Cám hỗn hợp', '3 bao cám', '5 bao cám'],
    '3': ['Mua cỏ / rau', 'Cỏ khô / rơm', 'Rau muống / lá cây'],
    '4': ['Tiền điện trại', 'Tiền nước', 'Bóng đèn sưởi'],
    '5': ['Lưới / sắt làm chuồng', 'Núm uống / máng ăn', 'Sửa chuồng', 'Dụng cụ vệ sinh'],
    '6': ['Tiền vận chuyển', 'Công phụ', 'Mua thỏ giống', 'Chi lặt vặt']
  };

  const DEFAULT_PRICES = {
    loai1Ban: 85000,
    loai2Ban: 120000,
    loai3Mua: 80000,
    loai3Ban: 85000
  };

  // ==================== TRẠNG THÁI ỨNG DỤNG ====================
  const state = {
    config: loadConfig(),
    mode: 'day', // 'day' | 'month'
    selectedDate: getTodayStr(),
    selectedMonth: getTodayStr().slice(0, 7),
    filter: 'all', // 'all' | 'ban' | 'chi'
    data: {
      stats: emptyStats(),
      banTho: [],
      chiPhi: [],
      sheetUrl: ''
    },
    recentPrices: loadRecentPrices(),
    // Form nhập tay
    banType: '1',
    chiCat: '1',
    // Phiếu đang duyệt sau khi chụp AI
    review: {
      date: getTodayStr(),
      imageDataUrl: '',
      imageBase64: '',
      banTho: [],
      chiPhi: []
    }
  };

  // ==================== KHỞI ĐỘNG ====================
  document.addEventListener('DOMContentLoaded', init);

  function init() {
    applyQuickSetupFromHash();
    registerServiceWorker();
    bindEvents();
    updateTopModeUI();
    updateDemoBanner();
    loadData();
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  /**
   * Hỗ trợ Link cài nhanh qua Zalo: #setup=<base64 JSON {apiUrl, pin}>
   * Ba chỉ cần bấm link con gửi qua Zalo -> App tự lưu cấu hình luôn!
   */
  function applyQuickSetupFromHash() {
    try {
      const hash = window.location.hash || '';
      if (!hash.startsWith('#setup=')) return;
      const encoded = decodeURIComponent(hash.slice(7));
      const jsonStr = decodeURIComponent(escape(atob(encoded)));
      const parsed = JSON.parse(jsonStr);
      if (parsed && parsed.apiUrl) {
        state.config = {
          apiUrl: String(parsed.apiUrl).trim(),
          pin: String(parsed.pin || '1234').trim()
        };
        localStorage.setItem(STORAGE_CFG, JSON.stringify(state.config));
        history.replaceState(null, '', window.location.pathname + window.location.search);
        showToast('Đã tự động kết nối Google Drive thành công!', 'ok');
      }
    } catch (err) {
      console.warn('Quick setup parse error:', err);
    }
  }

  // ==================== GẮN SỰ KIỆN ====================
  function bindEvents() {
    // Chế độ ngày / tháng
    byId('modeDayBtn').addEventListener('click', () => {
      state.mode = 'day';
      updateTopModeUI();
      loadData();
    });
    byId('modeMonthBtn').addEventListener('click', () => {
      state.mode = 'month';
      updateTopModeUI();
      loadData();
    });

    // Chuyển ngày / tháng
    byId('btnPrevDate').addEventListener('click', () => shiftPeriod(-1));
    byId('btnNextDate').addEventListener('click', () => shiftPeriod(1));
    byId('dateDisplayBtn').addEventListener('click', () => {
      const picker = state.mode === 'day' ? byId('hiddenDatePicker') : byId('hiddenMonthPicker');
      picker.value = state.mode === 'day' ? state.selectedDate : state.selectedMonth;
      if (picker.showPicker) {
        picker.showPicker();
      } else {
        picker.click();
      }
    });
    byId('hiddenDatePicker').addEventListener('change', (e) => {
      if (e.target.value) {
        state.selectedDate = e.target.value;
        state.selectedMonth = e.target.value.slice(0, 7);
        updateTopModeUI();
        loadData();
      }
    });
    byId('hiddenMonthPicker').addEventListener('change', (e) => {
      if (e.target.value) {
        state.selectedMonth = e.target.value;
        updateTopModeUI();
        loadData();
      }
    });

    // Tải lại & Cài đặt
    byId('btnRefresh').addEventListener('click', () => loadData(true));
    byId('btnSettings').addEventListener('click', openSettingsModal);
    byId('btnBannerSetup').addEventListener('click', openSettingsModal);

    // Lọc danh sách
    document.querySelectorAll('.filter-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.filter = btn.dataset.filter;
        renderTxList();
      });
    });

    // Thanh 3 nút dưới đáy
    byId('btnOpenBan').addEventListener('click', openBanManualModal);
    byId('btnOpenChi').addEventListener('click', openChiManualModal);
    byId('btnOpenScan').addEventListener('click', openScanChoiceModal);

    // Đóng modal
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });
    document.querySelectorAll('.modal').forEach((m) => {
      m.addEventListener('click', (e) => {
        if (e.target === m) closeModal(m.id);
      });
    });

    // Chụp / chọn ảnh
    byId('btnTriggerCamera').addEventListener('click', () => {
      closeModal('modalScanChoice');
      byId('inputCamera').value = '';
      byId('inputCamera').click();
    });
    byId('btnTriggerGallery').addEventListener('click', () => {
      closeModal('modalScanChoice');
      byId('inputGallery').value = '';
      byId('inputGallery').click();
    });
    byId('btnDemoScanSample').addEventListener('click', () => {
      closeModal('modalScanChoice');
      runDemoScanSimulation();
    });
    byId('inputCamera').addEventListener('change', handleImageSelected);
    byId('inputGallery').addEventListener('change', handleImageSelected);

    // Form bán thỏ thủ công
    byId('banTypeChoices').querySelectorAll('.choice-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.banType = btn.dataset.type;
        updateBanTypeUI();
      });
    });
    ['banSoCon', 'banSoKg', 'banGiaMua', 'banGiaBan'].forEach((id) => {
      byId(id).addEventListener('input', updateBanCalcPreview);
    });
    byId('suggestBanNote').querySelectorAll('.suggest-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        byId('banGhiChu').value = chip.dataset.note;
      });
    });
    byId('btnSaveBanManual').addEventListener('click', saveBanManual);

    // Form chi tiền thủ công
    byId('chiCatChoices').querySelectorAll('.cat-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.chiCat = btn.dataset.cat;
        updateChiCatUI();
      });
    });
    byId('chiSoTien').addEventListener('input', updateChiCalcPreview);
    byId('suggestChiMoney').querySelectorAll('.suggest-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const addK = Number(chip.dataset.add || 0);
        const cur = parseFloat(byId('chiSoTien').value) || 0;
        const curK = cur >= 5000 ? cur / 1000 : cur;
        byId('chiSoTien').value = Math.round((curK + addK) * 10) / 10;
        updateChiCalcPreview();
      });
    });
    byId('btnSaveChiManual').addEventListener('click', saveChiManual);

    // Form duyệt phiếu AI
    byId('reviewPhotoThumb').addEventListener('click', () => {
      if (state.review.imageDataUrl) openLightbox(state.review.imageDataUrl);
    });
    byId('btnCloseLightbox').addEventListener('click', () => {
      byId('lightbox').classList.remove('open');
    });
    byId('btnAddReviewBan').addEventListener('click', () => {
      state.review.banTho.push({
        maLoai: '1',
        soCon: 0,
        soKg: 0,
        giaMua: 0,
        giaBan: state.recentPrices.loai1Ban || 85000,
        ghiChu: '',
        canKiemTra: false,
        lyDo: ''
      });
      renderReviewLists();
    });
    byId('btnAddReviewChi').addEventListener('click', () => {
      state.review.chiPhi.push({
        maChi: '2',
        danhMuc: 'Cám',
        noiDung: '',
        soTien: 0,
        ghiChu: '',
        canKiemTra: false,
        lyDo: ''
      });
      renderReviewLists();
    });
    byId('btnApproveSave').addEventListener('click', saveApprovedReview);

    // Cài đặt
    byId('btnSaveConfig').addEventListener('click', saveSettings);
    byId('btnCopyShareLink').addEventListener('click', copyShareLink);
    byId('btnResetDemo').addEventListener('click', () => {
      if (!confirm('Chuyển sang chế độ xem thử (ngắt kết nối Google Drive hiện tại)?')) return;
      state.config = { apiUrl: '', pin: '1234' };
      localStorage.removeItem(STORAGE_CFG);
      closeModal('modalSettings');
      updateDemoBanner();
      loadData();
      showToast('Đã chuyển sang chế độ xem thử', 'ok');
    });
  }

  // ==================== TẢI & HIỂN THỊ DỮ LIỆU ====================
  function isDemoMode() {
    return !state.config.apiUrl;
  }

  function updateDemoBanner() {
    byId('demoBanner').style.display = isDemoMode() ? 'flex' : 'none';
  }

  function updateTopModeUI() {
    byId('modeDayBtn').classList.toggle('active', state.mode === 'day');
    byId('modeMonthBtn').classList.toggle('active', state.mode === 'month');

    if (state.mode === 'day') {
      const today = getTodayStr();
      const label = state.selectedDate === today
        ? 'Hôm nay (' + formatShortDate(state.selectedDate) + ')'
        : formatFullDate(state.selectedDate);
      byId('dateDisplayBtn').textContent = label;
      byId('periodTag').textContent = state.selectedDate === today ? 'Hôm nay' : formatShortDate(state.selectedDate);
    } else {
      const parts = state.selectedMonth.split('-');
      const label = 'Tháng ' + Number(parts[1]) + ' / ' + parts[0];
      byId('dateDisplayBtn').textContent = label;
      byId('periodTag').textContent = label;
    }
  }

  function shiftPeriod(delta) {
    if (state.mode === 'day') {
      const d = new Date(state.selectedDate + 'T12:00:00');
      d.setDate(d.getDate() + delta);
      state.selectedDate = toDateStr(d);
      state.selectedMonth = state.selectedDate.slice(0, 7);
    } else {
      const parts = state.selectedMonth.split('-');
      const d = new Date(Number(parts[0]), Number(parts[1]) - 1 + delta, 1);
      state.selectedMonth = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    }
    updateTopModeUI();
    loadData();
  }

  async function loadData(showFeedback) {
    if (isDemoMode()) {
      const demoRes = computeDemoSummary();
      applySummaryData(demoRes);
      if (showFeedback) showToast('Đã tải lại dữ liệu xem thử', 'ok');
      return;
    }

    showLoading('Đang tải sổ từ Google Drive...');
    try {
      const res = await callApi({
        action: 'getSummary',
        mode: state.mode,
        date: state.mode === 'day' ? state.selectedDate : state.selectedMonth
      });
      applySummaryData(res);
      if (showFeedback) showToast('Đã cập nhật mới nhất!', 'ok');
    } catch (err) {
      showToast(err.message || 'Không tải được dữ liệu', 'err');
    } finally {
      hideLoading();
    }
  }

  function applySummaryData(res) {
    state.data = {
      stats: res.stats || emptyStats(),
      banTho: res.banTho || [],
      chiPhi: res.chiPhi || [],
      sheetUrl: res.sheetUrl || ''
    };
    if (res.recentPrices) {
      const rp = state.recentPrices;
      if (res.recentPrices.loai1Ban > 0) rp.loai1Ban = res.recentPrices.loai1Ban;
      if (res.recentPrices.loai2Ban > 0) rp.loai2Ban = res.recentPrices.loai2Ban;
      if (res.recentPrices.loai3Mua > 0) rp.loai3Mua = res.recentPrices.loai3Mua;
      if (res.recentPrices.loai3Ban > 0) rp.loai3Ban = res.recentPrices.loai3Ban;
      saveRecentPrices();
    }
    renderDashboard();
    renderTxList();
  }

  function renderDashboard() {
    const s = state.data.stats;
    byId('statTotalCon').textContent = formatNum(s.totalCon) + ' con';
    byId('statTotalKg').textContent = formatKg(s.totalKg) + ' kg';
    byId('statTongThucThu').textContent = formatVnd(s.tongThucThu);

    // Thỏ của trại
    const farmMoney = (s.thoThit.tien || 0) + (s.thoCon.tien || 0);
    byId('statFarmTotalMoney').textContent = formatVnd(farmMoney);
    byId('statThoThitQty').textContent = formatNum(s.thoThit.con) + ' con • ' + formatKg(s.thoThit.kg) + ' kg';
    byId('statThoThitMoney').textContent = formatVnd(s.thoThit.tien);
    byId('statThoConQty').textContent = formatNum(s.thoCon.con) + ' con';
    byId('statThoConMoney').textContent = formatVnd(s.thoCon.tien);

    // Thỏ trại khác (chênh lệch)
    byId('statKhacQty').textContent = formatNum(s.thoTraiKhac.con) + ' con • ' + formatKg(s.thoTraiKhac.kg) + ' kg';
    byId('statKhacChenhLech').textContent = formatVnd(s.thoTraiKhac.chenhLech);
    byId('statKhacSubNote').textContent =
      'Thu khách: ' + formatVnd(s.thoTraiKhac.thuKhach) + '  |  Trả trại khác: ' + formatVnd(s.thoTraiKhac.traTraiKhac);

    // Thu - Chi - Còn lại
    byId('cfIn').textContent = formatVnd(s.tongThucThu);
    byId('cfOut').textContent = formatVnd(s.tongChi);
    const netEl = byId('cfNet');
    netEl.textContent = formatVnd(s.conLai);
    netEl.style.color = s.conLai < 0 ? '#b91c1c' : '#111827';

    // Chi theo danh mục
    const chipsBox = byId('chiCategoryChips');
    chipsBox.innerHTML = '';
    const cats = s.chiTheoDanhMuc || {};
    Object.keys(cats).forEach((name) => {
      if (cats[name] <= 0) return;
      const chip = document.createElement('span');
      chip.className = 'cat-chip';
      chip.textContent = name + ': ' + formatVnd(cats[name]);
      chipsBox.appendChild(chip);
    });
  }

  function renderTxList() {
    const listEl = byId('txList');
    const items = [];

    if (state.filter === 'all' || state.filter === 'ban') {
      state.data.banTho.forEach((b) => items.push({ kind: 'ban', sortKey: b.ngay + ' ' + b.gio, raw: b }));
    }
    if (state.filter === 'all' || state.filter === 'chi') {
      state.data.chiPhi.forEach((c) => items.push({ kind: 'chi', sortKey: c.ngay + ' ' + c.gio, raw: c }));
    }

    items.sort((a, b) => (b.sortKey > a.sortKey ? 1 : -1));
    byId('txCountBadge').textContent = items.length + ' mục';

    if (items.length === 0) {
      listEl.innerHTML = '<div class="empty-state">Chưa có ghi chép nào trong khoảng thời gian này.</div>';
      return;
    }

    listEl.innerHTML = '';
    items.forEach((entry) => {
      const card = document.createElement('div');
      if (entry.kind === 'ban') {
        const b = entry.raw;
        const isKhac = String(b.maLoai) === '3';
        card.className = 'tx-item ' + (isKhac ? 'ban-khac' : 'ban-trai');

        let title = '';
        let detail = '';
        if (String(b.maLoai) === '1') {
          title = '🐇 Thỏ thịt trại';
          detail = formatNum(b.soCon) + ' con • ' + formatKg(b.soKg) + ' kg × ' + formatVnd(b.giaBan) + '/kg';
        } else if (String(b.maLoai) === '2') {
          title = '🐰 Thỏ con trại';
          detail = formatNum(b.soCon) + ' con × ' + formatVnd(b.giaBan) + '/con';
        } else {
          title = '🤝 Thỏ trại khác (chênh lệch)';
          detail =
            formatNum(b.soCon) + ' con • ' + formatKg(b.soKg) + ' kg • Mua ' +
            formatVnd(b.giaMua) + ' → Bán ' + formatVnd(b.giaBan) +
            ' (Thu khách ' + formatVnd(b.tongThuKhach) + ' | Trả trại ' + formatVnd(b.traTraiKhac) + ')';
        }
        if (b.ghiChu) detail += ' • ' + b.ghiChu;

        card.innerHTML =
          '<div class="tx-top">' +
            '<div class="tx-title">' + escapeHtml(title) + '</div>' +
            '<div class="tx-amount">+' + formatVnd(b.tienThucThu) + '</div>' +
          '</div>' +
          '<div class="tx-detail">' + escapeHtml(detail) + '</div>' +
          '<div class="tx-actions">' +
            '<span>' + escapeHtml(formatShortDate(b.ngay) + (b.gio ? ' lúc ' + b.gio.slice(0, 5) : '')) + '</span>' +
            '<div class="tx-btns">' +
              (b.imageUrl ? '<a class="btn-mini" href="' + escapeAttr(b.imageUrl) + '" target="_blank">🖼️ Ảnh phiếu</a>' : '') +
              '<button class="btn-mini danger" data-del-type="banTho" data-del-id="' + escapeAttr(b.id) + '">🗑️ Xóa</button>' +
            '</div>' +
          '</div>';
      } else {
        const c = entry.raw;
        card.className = 'tx-item chi';
        const detail = c.noiDung + (c.ghiChu ? ' • ' + c.ghiChu : '');
        card.innerHTML =
          '<div class="tx-top">' +
            '<div class="tx-title">💸 ' + escapeHtml(c.maChi + '. ' + c.danhMuc) + '</div>' +
            '<div class="tx-amount">-' + formatVnd(c.soTien) + '</div>' +
          '</div>' +
          '<div class="tx-detail">' + escapeHtml(detail) + '</div>' +
          '<div class="tx-actions">' +
            '<span>' + escapeHtml(formatShortDate(c.ngay) + (c.gio ? ' lúc ' + c.gio.slice(0, 5) : '')) + '</span>' +
            '<div class="tx-btns">' +
              (c.imageUrl ? '<a class="btn-mini" href="' + escapeAttr(c.imageUrl) + '" target="_blank">🖼️ Ảnh phiếu</a>' : '') +
              '<button class="btn-mini danger" data-del-type="chiPhi" data-del-id="' + escapeAttr(c.id) + '">🗑️ Xóa</button>' +
            '</div>' +
          '</div>';
      }

      const delBtn = card.querySelector('[data-del-id]');
      if (delBtn) {
        delBtn.addEventListener('click', () => handleDelete(delBtn.dataset.delType, delBtn.dataset.delId));
      }
      listEl.appendChild(card);
    });
  }

  async function handleDelete(type, id) {
    if (!confirm('Chú có chắc chắn muốn XÓA dòng này khỏi sổ không?')) return;

    if (isDemoMode()) {
      const store = loadDemoStore();
      if (type === 'banTho') {
        store.banTho = store.banTho.filter((x) => x.id !== id);
      } else {
        store.chiPhi = store.chiPhi.filter((x) => x.id !== id);
      }
      saveDemoStore(store);
      loadData();
      showToast('Đã xóa dòng khỏi sổ', 'ok');
      return;
    }

    showLoading('Đang xóa dòng...');
    try {
      await callApi({ action: 'deleteItem', type: type, id: id });
      showToast('Đã xóa thành công!', 'ok');
      await loadData();
    } catch (err) {
      showToast(err.message || 'Xóa thất bại', 'err');
    } finally {
      hideLoading();
    }
  }

  // ==================== NHẬP TAY BÁN THỎ ====================
  function openBanManualModal() {
    byId('banDate').value = state.selectedDate || getTodayStr();
    byId('banSoCon').value = '';
    byId('banSoKg').value = '';
    byId('banGhiChu').value = '';
    state.banType = '1';
    updateBanTypeUI();
    openModal('modalBanTho');
  }

  function updateBanTypeUI() {
    byId('banTypeChoices').querySelectorAll('.choice-btn').forEach((btn) => {
      btn.classList.remove('active', 'active-blue');
      if (btn.dataset.type === state.banType) {
        btn.classList.add(state.banType === '3' ? 'active-blue' : 'active');
      }
    });

    const isThoCon = state.banType === '2';
    const isTraiKhac = state.banType === '3';

    byId('wrapBanSoKg').style.display = isThoCon ? 'none' : 'block';
    byId('wrapBanGiaMua').style.display = isTraiKhac ? 'block' : 'none';
    byId('lblBanGiaBan').textContent = isThoCon ? 'Giá bán (nghìn đồng/con)' : 'Giá bán ra (nghìn đồng/kg)';

    // Điền gợi ý đơn giá gần nhất
    const rp = state.recentPrices;
    if (state.banType === '1') {
      byId('banGiaBan').value = rp.loai1Ban ? rp.loai1Ban / 1000 : '';
      renderPriceChips('suggestGiaBan', [rp.loai1Ban / 1000, 75, 80, 85, 90, 95], 'banGiaBan');
    } else if (state.banType === '2') {
      byId('banGiaBan').value = rp.loai2Ban ? rp.loai2Ban / 1000 : '';
      renderPriceChips('suggestGiaBan', [rp.loai2Ban / 1000, 100, 110, 120, 130, 150], 'banGiaBan');
    } else {
      byId('banGiaMua').value = rp.loai3Mua ? rp.loai3Mua / 1000 : '';
      byId('banGiaBan').value = rp.loai3Ban ? rp.loai3Ban / 1000 : '';
      renderPriceChips('suggestGiaMua', [rp.loai3Mua / 1000, 75, 78, 80, 82, 85], 'banGiaMua');
      renderPriceChips('suggestGiaBan', [rp.loai3Ban / 1000, 80, 83, 85, 88, 90], 'banGiaBan');
    }

    updateBanCalcPreview();
  }

  function renderPriceChips(containerId, list, targetInputId) {
    const el = byId(containerId);
    el.innerHTML = '';
    const unique = [...new Set(list.filter((n) => n && n > 0))];
    unique.forEach((valK) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'suggest-chip';
      btn.textContent = valK + 'k';
      btn.addEventListener('click', () => {
        byId(targetInputId).value = valK;
        updateBanCalcPreview();
      });
      el.appendChild(btn);
    });
  }

  function updateBanCalcPreview() {
    const soCon = parseFloat(byId('banSoCon').value) || 0;
    const soKg = state.banType === '2' ? 0 : (parseFloat(byId('banSoKg').value) || 0);
    const giaMua = state.banType === '3' ? parseShorthandMoney(byId('banGiaMua').value) : 0;
    const giaBan = parseShorthandMoney(byId('banGiaBan').value);

    byId('hintBanGiaMua').textContent = giaMua > 0 ? '= ' + formatVnd(giaMua) + ' / kg' : 'Nhập 80 sẽ tự hiểu là 80.000 đ/kg';
    byId('hintBanGiaBan').textContent = giaBan > 0
      ? '= ' + formatVnd(giaBan) + (state.banType === '2' ? ' / con' : ' / kg')
      : 'Nhập 85 sẽ tự hiểu là 85.000 đ';

    const calc = computeBanItem({
      maLoai: state.banType,
      soCon,
      soKg,
      giaMua,
      giaBan
    });

    const box = byId('banCalcPreview');
    box.classList.toggle('blue', state.banType === '3');

    if (state.banType === '3') {
      byId('banCalcTitle').textContent = 'Tiền chênh lệch (lãi thực của mình):';
      byId('banCalcMoney').textContent = formatVnd(calc.tienThucThu);
      byId('banCalcSub').textContent =
        'Thu khách: ' + formatVnd(calc.tongThuKhach) + '  |  Trả trại khác: ' + formatVnd(calc.traTraiKhac);
    } else {
      byId('banCalcTitle').textContent = 'Thành tiền bán thỏ:';
      byId('banCalcMoney').textContent = formatVnd(calc.tienThucThu);
      byId('banCalcSub').textContent = state.banType === '2'
        ? formatNum(soCon) + ' con × ' + formatVnd(giaBan)
        : formatKg(soKg) + ' kg × ' + formatVnd(giaBan);
    }
  }

  async function saveBanManual() {
    const date = byId('banDate').value || getTodayStr();
    const soCon = Math.round(parseFloat(byId('banSoCon').value) || 0);
    const soKg = state.banType === '2' ? 0 : (parseFloat(byId('banSoKg').value) || 0);
    const giaMua = state.banType === '3' ? parseShorthandMoney(byId('banGiaMua').value) : 0;
    const giaBan = parseShorthandMoney(byId('banGiaBan').value);
    const ghiChu = byId('banGhiChu').value.trim();

    if (state.banType === '1' && (soKg <= 0 || giaBan <= 0)) {
      return showToast('Vui lòng nhập Số ký và Giá bán!', 'err');
    }
    if (state.banType === '2' && (soCon <= 0 || giaBan <= 0)) {
      return showToast('Vui lòng nhập Số con và Giá bán!', 'err');
    }
    if (state.banType === '3' && (soKg <= 0 || giaMua <= 0 || giaBan <= 0)) {
      return showToast('Vui lòng nhập đủ Số ký, Giá mua và Giá bán!', 'err');
    }

    // Lưu giá gần nhất cho lần sau
    if (state.banType === '1') state.recentPrices.loai1Ban = giaBan;
    if (state.banType === '2') state.recentPrices.loai2Ban = giaBan;
    if (state.banType === '3') {
      state.recentPrices.loai3Mua = giaMua;
      state.recentPrices.loai3Ban = giaBan;
    }
    saveRecentPrices();

    await saveBatchPayload({
      date: date,
      banTho: [{ maLoai: state.banType, soCon, soKg, giaMua, giaBan, ghiChu }],
      chiPhi: []
    }, 'modalBanTho');
  }

  // ==================== NHẬP TAY CHI TIỀN ====================
  function openChiManualModal() {
    byId('chiDate').value = state.selectedDate || getTodayStr();
    byId('chiNoiDung').value = '';
    byId('chiSoTien').value = '';
    state.chiCat = '1';
    updateChiCatUI();
    updateChiCalcPreview();
    openModal('modalChiPhi');
  }

  function updateChiCatUI() {
    byId('chiCatChoices').querySelectorAll('.cat-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.cat === state.chiCat);
    });
    const box = byId('suggestChiItems');
    box.innerHTML = '';
    (GOI_Y_CHI[state.chiCat] || []).forEach((text) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'suggest-chip';
      chip.textContent = text;
      chip.addEventListener('click', () => {
        byId('chiNoiDung').value = text;
      });
      box.appendChild(chip);
    });
  }

  function updateChiCalcPreview() {
    const tien = parseShorthandMoney(byId('chiSoTien').value);
    byId('hintChiSoTien').textContent = tien > 0
      ? '= ' + formatVnd(tien)
      : 'Gõ 450 sẽ tự hiểu là 450.000 đ (gõ 1200 = 1.200.000 đ)';
    byId('chiCalcMoney').textContent = formatVnd(tien);
  }

  async function saveChiManual() {
    const date = byId('chiDate').value || getTodayStr();
    const soTien = parseShorthandMoney(byId('chiSoTien').value);
    const noiDung = byId('chiNoiDung').value.trim() || DANH_MUC_CHI[state.chiCat];

    if (soTien <= 0) {
      return showToast('Vui lòng nhập Số tiền chi!', 'err');
    }

    await saveBatchPayload({
      date: date,
      banTho: [],
      chiPhi: [{
        maChi: state.chiCat,
        danhMuc: DANH_MUC_CHI[state.chiCat],
        noiDung: noiDung,
        soTien: soTien,
        ghiChu: ''
      }]
    }, 'modalChiPhi');
  }

  // ==================== CHỤP ẢNH PHIẾU & DUYỆT AI ====================
  function openScanChoiceModal() {
    byId('btnDemoScanSample').style.display = isDemoMode() ? 'block' : 'none';
    openModal('modalScanChoice');
  }

  async function handleImageSelected(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    if (isDemoMode()) {
      showToast('Hãy kết nối Google Drive trong ⚙️ Cài đặt để AI đọc ảnh thật (hoặc bấm Chạy thử mẫu).', 'err');
      return;
    }

    showLoading('Đang nén ảnh và nhờ AI đọc tờ phiếu...\n(Chờ 3 – 5 giây)');
    try {
      const compressed = await compressImage(file, 1450, 0.82);
      const res = await callApi({
        action: 'scanImage',
        imageBase64: compressed.base64,
        mimeType: 'image/jpeg',
        defaultDate: state.selectedDate || getTodayStr()
      });

      state.review = {
        date: res.date || state.selectedDate || getTodayStr(),
        imageDataUrl: compressed.dataUrl,
        imageBase64: compressed.base64,
        banTho: res.banTho || [],
        chiPhi: res.chiPhi || []
      };

      openReviewModal();
    } catch (err) {
      showToast(err.message || 'Không đọc được ảnh phiếu. Hãy chụp rõ hơn!', 'err');
    } finally {
      hideLoading();
    }
  }

  function runDemoScanSimulation() {
    state.review = {
      date: state.selectedDate || getTodayStr(),
      imageDataUrl: './icon.svg',
      imageBase64: '',
      banTho: [
        { maLoai: '1', soCon: 15, soKg: 38.5, giaMua: 0, giaBan: 85000, ghiChu: 'Lái A Tư', canKiemTra: false, lyDo: '' },
        { maLoai: '2', soCon: 10, soKg: 0, giaMua: 0, giaBan: 120000, ghiChu: 'Khách mua giống', canKiemTra: false, lyDo: '' },
        { maLoai: '3', soCon: 20, soKg: 50, giaMua: 80000, giaBan: 85000, ghiChu: 'Trại chú Bảy', canKiemTra: true, lyDo: 'Chữ số 50 hơi mờ — xem lại' }
      ],
      chiPhi: [
        { maChi: '2', danhMuc: 'Cám', noiDung: '3 bao cám thỏ thịt', soTien: 1200000, ghiChu: '', canKiemTra: false, lyDo: '' },
        { maChi: '1', danhMuc: 'Thuốc', noiDung: 'Thuốc cầu trùng', soTien: 150000, ghiChu: '', canKiemTra: false, lyDo: '' }
      ]
    };
    openReviewModal();
    showToast('Đây là kết quả đọc phiếu giả lập để anh thử giao diện duyệt!', 'ok');
  }

  function openReviewModal() {
    byId('reviewDate').value = state.review.date;
    byId('reviewPhotoThumb').src = state.review.imageDataUrl || './icon.svg';
    byId('reviewPhotoBox').style.display = state.review.imageDataUrl ? 'flex' : 'none';
    renderReviewLists();
    openModal('modalReview');
  }

  function renderReviewLists() {
    // 1. Danh sách Bán thỏ
    const banBox = byId('reviewBanList');
    banBox.innerHTML = '';
    if (state.review.banTho.length === 0) {
      banBox.innerHTML = '<div style="color:#6b7280;font-size:15px;padding:8px 0;">Không có dòng bán thỏ nào trên phiếu.</div>';
    }

    state.review.banTho.forEach((it, idx) => {
      const calc = computeBanItem(it);
      const isThoCon = String(it.maLoai) === '2';
      const isKhac = String(it.maLoai) === '3';

      const card = document.createElement('div');
      card.className = 'review-card' + (it.canKiemTra ? ' warn' : '');
      card.innerHTML =
        (it.canKiemTra ? '<div class="warn-tag">⚠️ Cần kiểm tra: ' + escapeHtml(it.lyDo || 'Chữ hơi mờ') + '</div>' : '') +
        '<div class="review-card-head">' +
          '<strong>Dòng bán #' + (idx + 1) + '</strong>' +
          '<button type="button" class="btn-mini danger" data-rm-ban="' + idx + '">Bỏ dòng</button>' +
        '</div>' +
        '<div>' +
          '<label class="review-lbl">Loại thỏ</label>' +
          '<select class="input-sm" data-f="maLoai">' +
            '<option value="1"' + (String(it.maLoai) === '1' ? ' selected' : '') + '>1. Thỏ thịt trại (theo kg)</option>' +
            '<option value="2"' + (String(it.maLoai) === '2' ? ' selected' : '') + '>2. Thỏ con trại (theo con)</option>' +
            '<option value="3"' + (String(it.maLoai) === '3' ? ' selected' : '') + '>3. Thỏ trại khác (ăn chênh lệch)</option>' +
          '</select>' +
        '</div>' +
        '<div class="review-grid-2">' +
          '<div>' +
            '<label class="review-lbl">Số con</label>' +
            '<input type="number" inputmode="numeric" class="input-sm" data-f="soCon" value="' + (it.soCon || '') + '" />' +
          '</div>' +
          (isThoCon ? '<div></div>' :
            '<div>' +
              '<label class="review-lbl">Số kg</label>' +
              '<input type="number" inputmode="decimal" step="0.1" class="input-sm" data-f="soKg" value="' + (it.soKg || '') + '" />' +
            '</div>') +
        '</div>' +
        '<div class="review-grid-2">' +
          (isKhac
            ? '<div><label class="review-lbl">Giá mua (đ/kg)</label><input type="number" inputmode="numeric" class="input-sm" data-f="giaMua" value="' + (it.giaMua || '') + '" /></div>'
            : '') +
          '<div' + (isKhac ? '' : ' style="grid-column:1 / -1;"') + '>' +
            '<label class="review-lbl">' + (isThoCon ? 'Giá bán (đ/con)' : 'Giá bán (đ/kg)') + '</label>' +
            '<input type="number" inputmode="numeric" class="input-sm" data-f="giaBan" value="' + (it.giaBan || '') + '" />' +
          '</div>' +
        '</div>' +
        '<div>' +
          '<label class="review-lbl">Ghi chú</label>' +
          '<input type="text" class="input-sm" data-f="ghiChu" value="' + escapeAttr(it.ghiChu || '') + '" placeholder="Tên khách / trại nguồn..." />' +
        '</div>' +
        '<div class="review-total-bar">' +
          '<span>' + (isKhac ? 'Lãi chênh lệch:' : 'Thành tiền:') + '</span>' +
          '<span>' + formatVnd(calc.tienThucThu) + '</span>' +
        '</div>';

      // Bắt sự kiện chỉnh sửa trực tiếp
      card.querySelector('[data-rm-ban]').addEventListener('click', () => {
        state.review.banTho.splice(idx, 1);
        renderReviewLists();
      });
      card.querySelectorAll('[data-f]').forEach((inp) => {
        const field = inp.dataset.f;
        const evt = field === 'maLoai' ? 'change' : 'input';
        inp.addEventListener(evt, () => {
          if (field === 'maLoai') {
            it.maLoai = inp.value;
            if (it.maLoai === '2') it.soKg = 0;
            if (it.maLoai !== '3') it.giaMua = 0;
            renderReviewLists();
            return;
          }
          if (field === 'ghiChu') {
            it.ghiChu = inp.value;
          } else {
            it[field] = parseFloat(inp.value) || 0;
          }
          it.canKiemTra = false;
          const newCalc = computeBanItem(it);
          const bar = card.querySelector('.review-total-bar span:last-child');
          if (bar) bar.textContent = formatVnd(newCalc.tienThucThu);
          updateReviewGrandSummary();
        });
      });

      banBox.appendChild(card);
    });

    // 2. Danh sách Chi phí
    const chiBox = byId('reviewChiList');
    chiBox.innerHTML = '';
    if (state.review.chiPhi.length === 0) {
      chiBox.innerHTML = '<div style="color:#6b7280;font-size:15px;padding:8px 0;">Không có dòng chi phí nào trên phiếu.</div>';
    }

    state.review.chiPhi.forEach((it, idx) => {
      const card = document.createElement('div');
      card.className = 'review-card' + (it.canKiemTra ? ' warn' : '');
      card.innerHTML =
        (it.canKiemTra ? '<div class="warn-tag">⚠️ Cần kiểm tra: ' + escapeHtml(it.lyDo || 'Xem lại số tiền') + '</div>' : '') +
        '<div class="review-card-head">' +
          '<strong>Khoản chi #' + (idx + 1) + '</strong>' +
          '<button type="button" class="btn-mini danger" data-rm-chi="' + idx + '">Bỏ dòng</button>' +
        '</div>' +
        '<div class="review-grid-2">' +
          '<div>' +
            '<label class="review-lbl">Danh mục</label>' +
            '<select class="input-sm" data-f="maChi">' +
              Object.keys(DANH_MUC_CHI).map((k) =>
                '<option value="' + k + '"' + (String(it.maChi) === k ? ' selected' : '') + '>' + k + '. ' + DANH_MUC_CHI[k] + '</option>'
              ).join('') +
            '</select>' +
          '</div>' +
          '<div>' +
            '<label class="review-lbl">Số tiền (đ)</label>' +
            '<input type="number" inputmode="numeric" class="input-sm" data-f="soTien" value="' + (it.soTien || '') + '" />' +
          '</div>' +
        '</div>' +
        '<div>' +
          '<label class="review-lbl">Nội dung chi</label>' +
          '<input type="text" class="input-sm" data-f="noiDung" value="' + escapeAttr(it.noiDung || '') + '" />' +
        '</div>';

      card.querySelector('[data-rm-chi]').addEventListener('click', () => {
        state.review.chiPhi.splice(idx, 1);
        renderReviewLists();
      });
      card.querySelectorAll('[data-f]').forEach((inp) => {
        const field = inp.dataset.f;
        const evt = field === 'maChi' ? 'change' : 'input';
        inp.addEventListener(evt, () => {
          if (field === 'maChi') {
            it.maChi = inp.value;
            it.danhMuc = DANH_MUC_CHI[inp.value];
          } else if (field === 'soTien') {
            it.soTien = parseFloat(inp.value) || 0;
          } else {
            it[field] = inp.value;
          }
          it.canKiemTra = false;
          updateReviewGrandSummary();
        });
      });

      chiBox.appendChild(card);
    });

    updateReviewGrandSummary();
  }

  function updateReviewGrandSummary() {
    let tongThu = 0;
    state.review.banTho.forEach((b) => {
      tongThu += computeBanItem(b).tienThucThu;
    });
    let tongChi = 0;
    state.review.chiPhi.forEach((c) => {
      tongChi += Math.round(Number(c.soTien) || 0);
    });
    const totalCount = state.review.banTho.length + state.review.chiPhi.length;
    byId('reviewGrandMoney').textContent = 'Thực thu bán thỏ: ' + formatVnd(tongThu);
    byId('reviewGrandSub').textContent = 'Tổng chi phí: ' + formatVnd(tongChi) + '  |  Còn lại: ' + formatVnd(tongThu - tongChi);
    byId('btnApproveSave').textContent = '✅ ĐÚNG RỒI — LƯU VÀO SỔ (' + totalCount + ' mục)';
  }

  async function saveApprovedReview() {
    const date = byId('reviewDate').value || getTodayStr();
    const banTho = state.review.banTho.filter((b) => {
      const calc = computeBanItem(b);
      return calc.soCon > 0 || calc.soKg > 0 || calc.tienThucThu > 0;
    });
    const chiPhi = state.review.chiPhi.filter((c) => (Number(c.soTien) || 0) > 0);

    if (banTho.length === 0 && chiPhi.length === 0) {
      return showToast('Phiếu chưa có dòng dữ liệu hợp lệ để lưu!', 'err');
    }

    await saveBatchPayload({
      date: date,
      banTho: banTho,
      chiPhi: chiPhi,
      imageBase64: state.review.imageBase64 || '',
      mimeType: 'image/jpeg'
    }, 'modalReview');
  }

  // ==================== GỬI LƯU DỮ LIỆU ====================
  async function saveBatchPayload(payload, modalIdToClose) {
    if (isDemoMode()) {
      const store = loadDemoStore();
      const nowTime = new Date().toTimeString().slice(0, 8);
      (payload.banTho || []).forEach((it, idx) => {
        const calc = computeBanItem(it);
        store.banTho.push(Object.assign({
          id: 'DEMO-BT-' + Date.now() + '-' + idx,
          ngay: payload.date,
          gio: nowTime,
          imageUrl: ''
        }, calc));
      });
      (payload.chiPhi || []).forEach((it, idx) => {
        store.chiPhi.push({
          id: 'DEMO-CP-' + Date.now() + '-' + idx,
          ngay: payload.date,
          gio: nowTime,
          maChi: String(it.maChi || '6'),
          danhMuc: it.danhMuc || DANH_MUC_CHI[it.maChi] || 'Chi khác',
          noiDung: it.noiDung || DANH_MUC_CHI[it.maChi] || 'Chi khác',
          soTien: Math.round(Number(it.soTien) || 0),
          ghiChu: it.ghiChu || '',
          imageUrl: ''
        });
      });
      saveDemoStore(store);
      closeModal(modalIdToClose);
      state.selectedDate = payload.date;
      state.selectedMonth = payload.date.slice(0, 7);
      updateTopModeUI();
      loadData();
      showToast('Đã lưu vào sổ (chế độ xem thử)!', 'ok');
      return;
    }

    showLoading('Đang lưu lên Google Drive...');
    try {
      await callApi(Object.assign({ action: 'saveBatch' }, payload));
      closeModal(modalIdToClose);
      state.selectedDate = payload.date;
      state.selectedMonth = payload.date.slice(0, 7);
      updateTopModeUI();
      showToast('Đã lưu lên Google Drive thành công!', 'ok');
      await loadData();
    } catch (err) {
      showToast(err.message || 'Lưu thất bại. Vui lòng thử lại!', 'err');
    } finally {
      hideLoading();
    }
  }

  // ==================== CÀI ĐẶT & LINK CHIA SẺ ZALO ====================
  function openSettingsModal() {
    byId('cfgApiUrl').value = state.config.apiUrl || '';
    byId('cfgPin').value = state.config.pin || '1234';
    const sheetBtn = byId('btnOpenSheet');
    if (state.data.sheetUrl) {
      sheetBtn.href = state.data.sheetUrl;
      sheetBtn.style.display = 'block';
    } else {
      sheetBtn.style.display = 'none';
    }
    openModal('modalSettings');
  }

  async function saveSettings() {
    const apiUrl = byId('cfgApiUrl').value.trim();
    const pin = byId('cfgPin').value.trim() || '1234';

    if (!apiUrl || !apiUrl.startsWith('https://script.google.com/')) {
      return showToast('Link phải bắt đầu bằng https://script.google.com/...', 'err');
    }

    const oldCfg = Object.assign({}, state.config);
    state.config = { apiUrl, pin };

    showLoading('Đang kiểm tra kết nối Google Drive...');
    try {
      const res = await callApi({ action: 'ping' });
      localStorage.setItem(STORAGE_CFG, JSON.stringify(state.config));
      closeModal('modalSettings');
      updateDemoBanner();
      const extra = res.hasGeminiKey ? '' : ' (Lưu ý: chưa điền API Key Gemini)';
      showToast('Kết nối thành công tới "' + (res.sheetName || 'Google Sheet') + '"!' + extra, 'ok');
      await loadData();
    } catch (err) {
      state.config = oldCfg;
      showToast(err.message || 'Không kết nối được. Kiểm tra lại Link và Mã PIN!', 'err');
    } finally {
      hideLoading();
    }
  }

  function copyShareLink() {
    const apiUrl = byId('cfgApiUrl').value.trim() || state.config.apiUrl;
    const pin = byId('cfgPin').value.trim() || state.config.pin;
    if (!apiUrl) {
      return showToast('Hãy nhập và lưu Link Google Apps Script trước!', 'err');
    }
    const base = window.location.origin + window.location.pathname;
    const json = JSON.stringify({ apiUrl, pin });
    const b64 = btoa(unescape(encodeURIComponent(json)));
    const fullLink = base + '#setup=' + encodeURIComponent(b64);

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(fullLink).then(() => {
        showToast('Đã copy link! Anh dán gửi qua Zalo cho ba bấm mở là tự cài luôn.', 'ok');
      }).catch(() => prompt('Copy link này gửi Zalo cho ba:', fullLink));
    } else {
      prompt('Copy link này gửi Zalo cho ba:', fullLink);
    }
  }

  // ==================== GỌI API GOOGLE APPS SCRIPT ====================
  async function callApi(payload) {
    const url = state.config.apiUrl;
    if (!url) throw new Error('Chưa cấu hình Link Google Apps Script.');

    const body = Object.assign({ pin: state.config.pin || '1234' }, payload);
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    });

    const text = await resp.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      throw new Error('Phản hồi không hợp lệ từ Google Apps Script. Hãy kiểm tra quyền triển khai "Bất kỳ ai (Anyone)".');
    }
    if (!json.ok) {
      throw new Error(json.error || 'Có lỗi xảy ra trên Google Sheet.');
    }
    return json;
  }

  // ==================== NÉN ẢNH TRÊN ĐIỆN THOẠI ====================
  function compressImage(file, maxWidth, quality) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Không đọc được file ảnh'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Ảnh không hợp lệ'));
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          if (w > maxWidth) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          const base64 = dataUrl.split(',')[1];
          resolve({ dataUrl, base64 });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ==================== TÍNH TOÁN & CHẾ ĐỘ XEM THỬ ====================
  function computeBanItem(it) {
    const maLoai = ['1', '2', '3'].includes(String(it.maLoai)) ? String(it.maLoai) : '1';
    const soCon = Math.round(Number(it.soCon) || 0);
    const soKg = maLoai === '2' ? 0 : Math.round((Number(it.soKg) || 0) * 100) / 100;
    const giaMua = maLoai === '3' ? Math.round(Number(it.giaMua) || 0) : 0;
    const giaBan = Math.round(Number(it.giaBan) || 0);

    let nguon = 'Thỏ trại';
    let loaiTho = 'Thỏ thịt';
    let donVi = 'kg';
    let tongThuKhach = 0;
    let traTraiKhac = 0;
    let tienThucThu = 0;

    if (maLoai === '1') {
      tongThuKhach = Math.round(soKg * giaBan);
      tienThucThu = tongThuKhach;
    } else if (maLoai === '2') {
      loaiTho = 'Thỏ con';
      donVi = 'con';
      tongThuKhach = Math.round(soCon * giaBan);
      tienThucThu = tongThuKhach;
    } else {
      nguon = 'Thỏ trại khác';
      tongThuKhach = Math.round(soKg * giaBan);
      traTraiKhac = Math.round(soKg * giaMua);
      tienThucThu = tongThuKhach - traTraiKhac;
    }

    return {
      maLoai, nguon, loaiTho, donVi, soCon, soKg, giaMua, giaBan,
      tongThuKhach, traTraiKhac, tienThucThu,
      ghiChu: String(it.ghiChu || '').trim()
    };
  }

  function loadDemoStore() {
    try {
      const raw = localStorage.getItem(STORAGE_DEMO);
      if (raw) return JSON.parse(raw);
    } catch (e) {}

    const today = getTodayStr();
    const seed = {
      banTho: [
        Object.assign({ id: 'DEMO-1', ngay: today, gio: '08:30:00', imageUrl: '' }, computeBanItem({
          maLoai: '1', soCon: 12, soKg: 31.5, giaMua: 0, giaBan: 85000, ghiChu: 'Lái thu mua'
        })),
        Object.assign({ id: 'DEMO-2', ngay: today, gio: '09:15:00', imageUrl: '' }, computeBanItem({
          maLoai: '2', soCon: 8, soKg: 0, giaMua: 0, giaBan: 120000, ghiChu: 'Khách mua giống'
        })),
        Object.assign({ id: 'DEMO-3', ngay: today, gio: '10:40:00', imageUrl: '' }, computeBanItem({
          maLoai: '3', soCon: 20, soKg: 50, giaMua: 80000, giaBan: 85000, ghiChu: 'Trại chú Tư'
        }))
      ],
      chiPhi: [
        { id: 'DEMO-C1', ngay: today, gio: '11:00:00', maChi: '2', danhMuc: 'Cám', noiDung: '3 bao cám thỏ thịt', soTien: 1200000, ghiChu: '', imageUrl: '' },
        { id: 'DEMO-C2', ngay: today, gio: '14:20:00', maChi: '1', danhMuc: 'Thuốc', noiDung: 'Thuốc cầu trùng', soTien: 150000, ghiChu: '', imageUrl: '' }
      ]
    };
    saveDemoStore(seed);
    return seed;
  }

  function saveDemoStore(store) {
    localStorage.setItem(STORAGE_DEMO, JSON.stringify(store));
  }

  function computeDemoSummary() {
    const store = loadDemoStore();
    const prefix = state.mode === 'month' ? state.selectedMonth : state.selectedDate;
    const stats = emptyStats();

    const banTho = store.banTho.filter((b) => (b.ngay || '').startsWith(prefix));
    const chiPhi = store.chiPhi.filter((c) => (c.ngay || '').startsWith(prefix));

    banTho.forEach((b) => {
      stats.totalCon += b.soCon;
      stats.totalKg += b.soKg;
      stats.tongThucThu += b.tienThucThu;
      if (String(b.maLoai) === '1') {
        stats.thoThit.con += b.soCon;
        stats.thoThit.kg += b.soKg;
        stats.thoThit.tien += b.tienThucThu;
      } else if (String(b.maLoai) === '2') {
        stats.thoCon.con += b.soCon;
        stats.thoCon.tien += b.tienThucThu;
      } else {
        stats.thoTraiKhac.con += b.soCon;
        stats.thoTraiKhac.kg += b.soKg;
        stats.thoTraiKhac.thuKhach += b.tongThuKhach;
        stats.thoTraiKhac.traTraiKhac += b.traTraiKhac;
        stats.thoTraiKhac.chenhLech += b.tienThucThu;
      }
    });

    chiPhi.forEach((c) => {
      stats.tongChi += c.soTien;
      stats.chiTheoDanhMuc[c.danhMuc] = (stats.chiTheoDanhMuc[c.danhMuc] || 0) + c.soTien;
    });

    stats.totalKg = Math.round(stats.totalKg * 100) / 100;
    stats.thoThit.kg = Math.round(stats.thoThit.kg * 100) / 100;
    stats.thoTraiKhac.kg = Math.round(stats.thoTraiKhac.kg * 100) / 100;
    stats.conLai = stats.tongThucThu - stats.tongChi;

    return { stats, banTho, chiPhi, sheetUrl: '' };
  }

  // ==================== TIỆN ÍCH CHUNG ====================
  function emptyStats() {
    return {
      totalCon: 0,
      totalKg: 0,
      thoThit: { con: 0, kg: 0, tien: 0 },
      thoCon: { con: 0, tien: 0 },
      thoTraiKhac: { con: 0, kg: 0, thuKhach: 0, traTraiKhac: 0, chenhLech: 0 },
      tongThucThu: 0,
      tongChi: 0,
      conLai: 0,
      chiTheoDanhMuc: {}
    };
  }

  function loadConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_CFG);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return { apiUrl: '', pin: '1234' };
  }

  function loadRecentPrices() {
    try {
      const raw = localStorage.getItem(STORAGE_PRICES);
      if (raw) return Object.assign({}, DEFAULT_PRICES, JSON.parse(raw));
    } catch (e) {}
    return Object.assign({}, DEFAULT_PRICES);
  }

  function saveRecentPrices() {
    localStorage.setItem(STORAGE_PRICES, JSON.stringify(state.recentPrices));
  }

  /** Chuyển số viết tắt theo nghìn đồng: 85 -> 85000; 85000 -> 85000 */
  function parseShorthandMoney(rawVal) {
    const n = parseFloat(String(rawVal || '').replace(/,/g, '.'));
    if (isNaN(n) || n <= 0) return 0;
    return n < 5000 ? Math.round(n * 1000) : Math.round(n);
  }

  function getTodayStr() {
    return toDateStr(new Date());
  }

  function toDateStr(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function formatShortDate(dateStr) {
    if (!dateStr) return '';
    const p = dateStr.split('-');
    return p.length === 3 ? p[2] + '/' + p[1] : dateStr;
  }

  function formatFullDate(dateStr) {
    if (!dateStr) return '';
    const p = dateStr.split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : dateStr;
  }

  function formatNum(n) {
    return Math.round(Number(n) || 0).toLocaleString('vi-VN');
  }

  function formatKg(n) {
    const num = Math.round((Number(n) || 0) * 100) / 100;
    return num.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
  }

  function formatVnd(n) {
    return Math.round(Number(n) || 0).toLocaleString('vi-VN') + ' đ';
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function openModal(id) {
    byId(id).classList.add('open');
  }

  function closeModal(id) {
    byId(id).classList.remove('open');
  }

  function openLightbox(src) {
    byId('lightboxImg').src = src;
    byId('lightbox').classList.add('open');
  }

  function showLoading(msg) {
    byId('loadingText').textContent = msg || 'Đang xử lý...';
    byId('loadingOverlay').classList.add('open');
  }

  function hideLoading() {
    byId('loadingOverlay').classList.remove('open');
  }

  let toastTimer = null;
  function showToast(msg, type) {
    const el = byId('toast');
    el.textContent = msg;
    el.className = 'toast show ' + (type || '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.className = 'toast';
    }, 3400);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/"/g, '&quot;');
  }

  // Cầu nối dùng chung cho module Quản lý Thỏ Nái (tho_nai.js)
  window.TraiThoBridge = {
    getConfig: () => state.config,
    callApi,
    showLoading,
    hideLoading,
    showToast,
    openModal,
    closeModal,
    getTodayStr,
    toDateStr,
    formatFullDate,
    formatShortDate,
    escapeHtml,
    escapeAttr
  };
})();
