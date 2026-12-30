// ==========================================
// MODUL: HARI LIBUR (public.holidays)
// ==========================================
const HOLIDAY_TABLE = 'holidays';
const HOLIDAY_DEFAULT_DESC = 'Libur / Cuti Bersama';
const HOLIDAY_MAX_RANGE_DAYS = 366;
const HOLIDAY_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const HOLIDAY_DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

let holidayLoadPromise = null;
let holidayEscapeBound = false;

function isHolidayTableMissingError(err) {
    const code = String(err?.code || '');
    const msg = String(err?.message || '');
    return code === '42P01' || code === 'PGRST205' || /could not find the table|does not exist/i.test(msg);
}

// Parse YYYY-MM-DD sebagai tanggal lokal (menghindari selisih UTC vs WITA)
function parseHolidayLocalDate(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return null;
    const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    return dt;
}

function formatHolidayDateShort(dateStr) {
    const dt = parseHolidayLocalDate(dateStr);
    if (!dt) return dateStr || '-';
    return `${dt.getDate()} ${HOLIDAY_MONTH_NAMES[dt.getMonth()]} ${dt.getFullYear()}`;
}

function formatHolidayRangeText(startStr, endStr) {
    if (!startStr) return '-';
    if (!endStr || startStr === endStr) {
        const dt = parseHolidayLocalDate(startStr);
        const dayPrefix = dt ? `${HOLIDAY_DAY_NAMES[dt.getDay()]}, ` : '';
        return `${dayPrefix}${formatHolidayDateShort(startStr)}`;
    }
    return `${formatHolidayDateShort(startStr)} \u2013 ${formatHolidayDateShort(endStr)}`;
}

function analyzeHolidayRange(startStr, endStr) {
    const startDt = parseHolidayLocalDate(startStr);
    const endDt = parseHolidayLocalDate(endStr);
    if (!startDt || !endDt) {
        return { valid: false, error: 'Format tanggal tidak valid.' };
    }
    if (endDt < startDt) {
        return { valid: false, error: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.' };
    }

    const utcStart = Date.UTC(startDt.getFullYear(), startDt.getMonth(), startDt.getDate());
    const utcEnd = Date.UTC(endDt.getFullYear(), endDt.getMonth(), endDt.getDate());
    const totalDays = Math.round((utcEnd - utcStart) / 86400000) + 1;
    if (totalDays > HOLIDAY_MAX_RANGE_DAYS) {
        return { valid: false, error: `Rentang terlalu panjang (maksimal ${HOLIDAY_MAX_RANGE_DAYS} hari sekaligus).` };
    }

    const sundays = [];
    const effectiveDates = [];
    const cursor = new Date(startDt.getTime());

    while (cursor <= endDt) {
        const iso = formatYMD(cursor);
        if (cursor.getDay() === 0) {
            sundays.push(iso);
        } else {
            effectiveDates.push(iso);
        }
        cursor.setDate(cursor.getDate() + 1);
    }

    return {
        valid: true,
        totalDays,
        sundays,
        effectiveDates,
        effectiveCount: effectiveDates.length
    };
}

function findOverlappingHolidays(startStr, endStr, excludeId = null) {
    const rows = Array.isArray(appState.holidays) ? appState.holidays : [];
    return rows.filter(row => {
        if (excludeId !== null && String(row.id) === String(excludeId)) return false;
        return startStr <= row.end_date && endStr >= row.start_date;
    });
}

async function initAppHolidays() {
    bindHolidayEscapeKey();
    await loadHolidays(true, true);
    setupHolidayRealtime();
}

function bindHolidayEscapeKey() {
    if (holidayEscapeBound) return;
    holidayEscapeBound = true;
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const delModal = document.getElementById('modalHapusHoliday');
        if (delModal && !delModal.classList.contains('hidden')) {
            closeDeleteHolidayModal();
        }
    });
}

function cleanupHolidayRealtime() {
    if (appState.holidayRealtimeTimer) {
        clearTimeout(appState.holidayRealtimeTimer);
        appState.holidayRealtimeTimer = null;
    }
    if (appState.holidayRealtimeSubscription && supabaseClient) {
        supabaseClient.removeChannel(appState.holidayRealtimeSubscription);
        appState.holidayRealtimeSubscription = null;
    }
}

function setupHolidayRealtime() {
    cleanupHolidayRealtime();
    if (!supabaseClient || !appState.currentUser) return;

    appState.holidayRealtimeSubscription = supabaseClient
        .channel(`holidays-realtime-${ACTIVE_PROJECT.id}`)
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: HOLIDAY_TABLE },
            () => {
                if (!appState.currentUser) return;
                clearTimeout(appState.holidayRealtimeTimer);
                appState.holidayRealtimeTimer = setTimeout(async () => {
                    if (!appState.currentUser) return;
                    await loadHolidays(true, true);
                    notifyHolidaysUpdated();
                }, 350);
            }
        )
        .subscribe();
}

async function loadHolidays(force = false, silent = false) {
    if (!supabaseClient) return [];

    if (holidayLoadPromise) {
        const result = await holidayLoadPromise;
        if (!force) {
            if (!silent) {
                populateHolidayYearFilter();
                renderHolidayList();
            }
            return result;
        }
    }

    if (appState.holidaysLoaded && !force) {
        if (!silent) {
            populateHolidayYearFilter();
            renderHolidayList();
        }
        return appState.holidays;
    }

    const loadingEl = document.getElementById('holidayLoading');
    const emptyEl = document.getElementById('holidayEmpty');
    const listEl = document.getElementById('holidayListContainer');

    appState.holidaysLoading = true;
    if (!silent) {
        if (loadingEl) loadingEl.classList.remove('hidden');
        if (emptyEl) emptyEl.classList.add('hidden');
        if (listEl) listEl.innerHTML = '';
    }

    holidayLoadPromise = (async () => {
        try {
            const { data, error } = await supabaseClient
                .from(HOLIDAY_TABLE)
                .select('id, start_date, end_date, description, created_at')
                .order('start_date', { ascending: true })
                .order('end_date', { ascending: true });

            if (error) throw error;

            appState.holidays = Array.isArray(data) ? data : [];
            appState.holidaysLoaded = true;
            populateHolidayYearFilter();
            renderHolidayList();
            renderPayrollHolidayInfo();
            return appState.holidays;
        } catch (err) {
            console.warn('Gagal memuat tabel holidays:', err);
            if (!silent) {
                const msg = isHolidayTableMissingError(err)
                    ? `Tabel public.holidays belum tersedia pada proyek ${ACTIVE_PROJECT.brandName}.`
                    : (err.message || 'Gagal memuat daftar hari libur.');
                showToast('Hari Libur', msg, 'error');
                if (emptyEl) emptyEl.classList.remove('hidden');
            }
            return appState.holidays || [];
        } finally {
            appState.holidaysLoading = false;
            holidayLoadPromise = null;
            if (!silent && loadingEl) loadingEl.classList.add('hidden');
        }
    })();

    return await holidayLoadPromise;
}

async function handleHolidaysTabActivated() {
    bindHolidayEscapeKey();
    await loadHolidays(!appState.holidaysLoaded, false);
    refreshIcons();
}

function resetHolidaysViewAfterLogout() {
    resetHolidayForm();
    const listEl = document.getElementById('holidayListContainer');
    if (listEl) listEl.innerHTML = '';
    const emptyEl = document.getElementById('holidayEmpty');
    if (emptyEl) emptyEl.classList.add('hidden');
    const loadingEl = document.getElementById('holidayLoading');
    if (loadingEl) loadingEl.classList.add('hidden');
    const badgeEl = document.getElementById('holidaySummaryBadge');
    if (badgeEl) badgeEl.textContent = '0 hari efektif';
}

// Alias kompatibilitas untuk pemanggil lama
function openHolidaysModal() {
    switchTab('libur');
}

function closeHolidaysModal() {
    resetHolidayForm();
}

function handleHolidayStartDateChange() {
    const startInput = document.getElementById('holidayStartDate');
    const endInput = document.getElementById('holidayEndDate');
    if (!startInput || !endInput) return;

    const startVal = startInput.value;
    if (startVal) {
        endInput.min = startVal;
        if (!endInput.value || endInput.value < startVal) {
            endInput.value = startVal;
        }
    } else {
        endInput.removeAttribute('min');
    }
    updateHolidayPreview();
}

function updateHolidayPreview() {
    const previewEl = document.getElementById('holidayRangePreview');
    const startStr = document.getElementById('holidayStartDate')?.value || '';
    const endStr = document.getElementById('holidayEndDate')?.value || '';
    const editingId = document.getElementById('holidayId')?.value || null;

    if (!previewEl) return;
    if (!startStr || !endStr) {
        previewEl.classList.add('hidden');
        previewEl.textContent = '';
        return;
    }

    const analysis = analyzeHolidayRange(startStr, endStr);
    if (!analysis.valid) {
        previewEl.className = 'text-xs rounded-lg px-3 py-2 border bg-rose-50 border-rose-200 text-rose-700 font-medium';
        previewEl.textContent = analysis.error;
        return;
    }

    if (analysis.effectiveCount === 0) {
        previewEl.className = 'text-xs rounded-lg px-3 py-2 border bg-amber-50 border-amber-200 text-amber-800 font-medium';
        previewEl.textContent = 'Tanggal yang dipilih hanya hari Minggu. Hari Minggu sudah otomatis libur.';
        return;
    }

    const overlaps = findOverlappingHolidays(startStr, endStr, editingId || null);
    if (overlaps.length > 0) {
        const desc = overlaps.map(o => formatHolidayRangeText(o.start_date, o.end_date)).join(', ');
        previewEl.className = 'text-xs rounded-lg px-3 py-2 border bg-amber-50 border-amber-200 text-amber-800 font-medium';
        previewEl.textContent = `Perhatian: Bertabrakan dengan data libur yang sudah ada (${desc}).`;
        return;
    }

    previewEl.className = 'text-xs rounded-lg px-3 py-2 border bg-blue-50 border-blue-200 text-blue-800 font-medium';
    if (analysis.sundays.length > 0) {
        const sunList = analysis.sundays.map(formatHolidayDateShort).join(', ');
        previewEl.textContent = `${analysis.totalDays} hari kalender dipilih (${analysis.effectiveCount} hari libur efektif; Minggu dilewati: ${sunList}).`;
    } else {
        previewEl.textContent = `${analysis.effectiveCount} hari libur efektif di luar hari Minggu.`;
    }
}

function resetHolidayForm() {
    const form = document.getElementById('formHoliday');
    if (form) form.reset();

    const idEl = document.getElementById('holidayId');
    if (idEl) idEl.value = '';

    const endInput = document.getElementById('holidayEndDate');
    if (endInput) endInput.removeAttribute('min');

    const titleEl = document.getElementById('holidayFormTitle');
    if (titleEl) titleEl.textContent = 'Tambah Hari Libur Baru';

    const cancelBtn = document.getElementById('btnCancelEditHoliday');
    if (cancelBtn) cancelBtn.classList.add('hidden');

    const submitBtn = document.getElementById('btnSubmitHoliday');
    if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fa-solid fa-plus"></i> Simpan Hari Libur';
    }

    const previewEl = document.getElementById('holidayRangePreview');
    if (previewEl) {
        previewEl.classList.add('hidden');
        previewEl.textContent = '';
    }
}

function populateHolidayYearFilter() {
    const select = document.getElementById('holidayYearFilter');
    if (!select) return;

    const currentVal = select.value || 'all';
    const years = new Set([String(new Date().getFullYear())]);
    const rows = Array.isArray(appState.holidays) ? appState.holidays : [];

    for (const row of rows) {
        if (row.start_date) years.add(row.start_date.slice(0, 4));
        if (row.end_date) years.add(row.end_date.slice(0, 4));
    }

    const sortedYears = Array.from(years).sort((a, b) => Number(b) - Number(a));
    select.innerHTML = '<option value="all">Semua Tahun</option>' +
        sortedYears.map(y => `<option value="${escapeAttr(y)}">${escapeHtml(y)}</option>`).join('');

    select.value = (currentVal === 'all' || sortedYears.includes(currentVal)) ? currentVal : 'all';
}

function renderHolidayList() {
    const listEl = document.getElementById('holidayListContainer');
    const emptyEl = document.getElementById('holidayEmpty');
    const summaryBadge = document.getElementById('holidaySummaryBadge');
    const yearFilter = document.getElementById('holidayYearFilter')?.value || 'all';

    if (!listEl || !emptyEl) return;

    const rows = Array.isArray(appState.holidays) ? appState.holidays : [];
    const filtered = rows.filter(row => {
        if (yearFilter === 'all') return true;
        return row.start_date.startsWith(yearFilter) || row.end_date.startsWith(yearFilter);
    });

    const uniqueEffective = new Set();
    for (const row of filtered) {
        const analysis = analyzeHolidayRange(row.start_date, row.end_date);
        if (analysis.valid) {
            for (const iso of analysis.effectiveDates) {
                if (yearFilter === 'all' || iso.startsWith(yearFilter)) {
                    uniqueEffective.add(iso);
                }
            }
        }
    }

    if (summaryBadge) {
        summaryBadge.textContent = `${uniqueEffective.size} hari efektif`;
    }

    if (filtered.length === 0) {
        listEl.innerHTML = '';
        emptyEl.classList.remove('hidden');
        return;
    }

    emptyEl.classList.add('hidden');
    listEl.innerHTML = filtered.map(row => {
        const analysis = analyzeHolidayRange(row.start_date, row.end_date);
        const rangeText = formatHolidayRangeText(row.start_date, row.end_date);
        const descText = (row.description && row.description.trim()) ? row.description.trim() : HOLIDAY_DEFAULT_DESC;
        const safeId = escapeAttr(row.id);

        let badgeHtml = '';
        if (analysis.valid) {
            badgeHtml = `<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">${analysis.effectiveCount} hari efektif</span>`;
            if (analysis.sundays.length > 0) {
                badgeHtml += ` <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600" title="Hari Minggu dilewati">${analysis.totalDays} hari (${analysis.sundays.length} Minggu)</span>`;
            }
        }

        return `
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-white border border-slate-200 rounded-xl hover:border-blue-200 transition">
                <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2 mb-1">
                        <span class="text-sm font-bold text-slate-800">${escapeHtml(rangeText)}</span>
                        ${badgeHtml}
                    </div>
                    <p class="text-xs text-slate-500 break-words">${escapeHtml(descText)}</p>
                </div>
                <div class="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    <button type="button" onclick="editHoliday('${safeId}')" class="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-lg transition flex items-center gap-1" title="Edit">
                        <i class="fa-solid fa-pen text-[11px]"></i> Edit
                    </button>
                    <button type="button" onclick="openDeleteHolidayModal('${safeId}')" class="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold rounded-lg transition flex items-center gap-1" title="Hapus">
                        <i class="fa-solid fa-trash text-[11px]"></i> Hapus
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

async function submitHolidayForm(event) {
    event.preventDefault();
    if (!supabaseClient) {
        return showToast('Error', 'Koneksi Supabase belum tersedia.', 'error');
    }

    const editingId = document.getElementById('holidayId')?.value || '';
    const startStr = document.getElementById('holidayStartDate')?.value || '';
    const endStr = document.getElementById('holidayEndDate')?.value || '';
    const descRaw = document.getElementById('holidayDescription')?.value?.trim() || '';

    const analysis = analyzeHolidayRange(startStr, endStr);
    if (!analysis.valid) {
        return showToast('Peringatan', analysis.error, 'error');
    }

    if (analysis.effectiveCount === 0) {
        return showToast('Info', 'Hari Minggu sudah otomatis libur, tidak perlu ditambahkan.', 'info');
    }

    const overlaps = findOverlappingHolidays(startStr, endStr, editingId || null);
    if (overlaps.length > 0) {
        const desc = overlaps.map(o => formatHolidayRangeText(o.start_date, o.end_date)).join(', ');
        return showToast('Peringatan', `Rentang tanggal bertabrakan dengan libur yang ada (${desc}).`, 'error');
    }

    const payload = {
        start_date: startStr,
        end_date: endStr,
        description: descRaw || null
    };

    let savedOk = false;
    await withLoading('btnSubmitHoliday', 'Menyimpan...', async () => {
        let error;
        if (editingId) {
            ({ error } = await supabaseClient
                .from(HOLIDAY_TABLE)
                .update(payload)
                .eq('id', editingId));
        } else {
            ({ error } = await supabaseClient
                .from(HOLIDAY_TABLE)
                .insert([payload]));
        }

        if (error) {
            if (isHolidayTableMissingError(error)) {
                throw new Error(`Tabel public.holidays belum tersedia pada proyek ${ACTIVE_PROJECT.brandName}.`);
            }
            throw error;
        }

        savedOk = true;
    });

    if (savedOk) {
        showToast('Sukses', editingId ? 'Hari libur berhasil diperbarui.' : 'Hari libur berhasil ditambahkan.', 'success');
        resetHolidayForm();
        await loadHolidays(true, false);
        notifyHolidaysUpdated();
    }
}

function editHoliday(id) {
    const row = (appState.holidays || []).find(r => String(r.id) === String(id));
    if (!row) return;

    document.getElementById('holidayId').value = row.id;
    document.getElementById('holidayStartDate').value = row.start_date;
    document.getElementById('holidayEndDate').min = row.start_date;
    document.getElementById('holidayEndDate').value = row.end_date;
    document.getElementById('holidayDescription').value = row.description || '';

    document.getElementById('holidayFormTitle').textContent = 'Edit Hari Libur';
    document.getElementById('btnCancelEditHoliday').classList.remove('hidden');
    document.getElementById('btnSubmitHoliday').innerHTML = '<i class="fa-solid fa-save"></i> Simpan Perubahan';

    updateHolidayPreview();
    document.getElementById('formHoliday')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function openDeleteHolidayModal(id) {
    const row = (appState.holidays || []).find(r => String(r.id) === String(id));
    if (!row) return;

    appState.pendingDeleteHolidayId = row.id;
    const desc = (row.description && row.description.trim()) ? row.description.trim() : HOLIDAY_DEFAULT_DESC;
    const infoEl = document.getElementById('deleteHolidayInfo');
    if (infoEl) {
        infoEl.textContent = `${formatHolidayRangeText(row.start_date, row.end_date)} \u2014 ${desc}`;
    }

    toggleModal('modalHapusHoliday', true);
}

function closeDeleteHolidayModal() {
    appState.pendingDeleteHolidayId = null;
    toggleModal('modalHapusHoliday', false);
}

async function confirmDeleteHoliday() {
    if (appState.pendingDeleteHolidayId === null || appState.pendingDeleteHolidayId === undefined) return;
    if (!supabaseClient) {
        return showToast('Error', 'Koneksi Supabase belum tersedia.', 'error');
    }

    const idToDelete = appState.pendingDeleteHolidayId;
    let deletedOk = false;

    await withLoading('btnConfirmDeleteHoliday', 'Menghapus...', async () => {
        const { error } = await supabaseClient
            .from(HOLIDAY_TABLE)
            .delete()
            .eq('id', idToDelete);

        if (error) throw error;
        deletedOk = true;
    });

    if (deletedOk) {
        if (String(document.getElementById('holidayId')?.value || '') === String(idToDelete)) {
            resetHolidayForm();
        }
        closeDeleteHolidayModal();
        showToast('Dihapus', 'Hari libur berhasil dihapus.', 'success');
        await loadHolidays(true, false);
        notifyHolidaysUpdated();
    }
}

function notifyHolidaysUpdated() {
    renderPayrollHolidayInfo();
    if (Array.isArray(appState.currentEvalLogs) && appState.currentEvalLogs.length > 0) {
        if (typeof updateEvalSummary === 'function') updateEvalSummary(appState.currentEvalLogs);
        if (typeof renderEvaluationLogs === 'function') renderEvaluationLogs();
    }
    window.dispatchEvent(new CustomEvent('holidays:updated', {
        detail: { rows: [...(appState.holidays || [])] }
    }));
}

// ========================
// HELPER KALENDER LIBUR
// ========================

function getHolidayDateSet(rangeStart = null, rangeEnd = null) {
    const result = new Set();
    const rows = Array.isArray(appState.holidays) ? appState.holidays : [];
    for (const row of rows) {
        const analysis = analyzeHolidayRange(row.start_date, row.end_date);
        if (!analysis.valid) continue;
        for (const iso of analysis.effectiveDates) {
            if (rangeStart && iso < rangeStart) continue;
            if (rangeEnd && iso > rangeEnd) continue;
            result.add(iso);
        }
    }
    return result;
}

function isHolidayDate(dateStr) {
    if (!dateStr) return false;
    return getHolidayDateSet(dateStr, dateStr).has(dateStr);
}

function getHolidayDescription(dateStr) {
    if (!dateStr) return '';
    const row = (appState.holidays || []).find(r => r.start_date <= dateStr && dateStr <= r.end_date);
    if (!row) return HOLIDAY_DEFAULT_DESC;
    return (row.description && row.description.trim()) ? row.description.trim() : HOLIDAY_DEFAULT_DESC;
}

function isOffDay(dateStr) {
    const dt = parseHolidayLocalDate(dateStr);
    if (!dt) return false;
    return dt.getDay() === 0 || isHolidayDate(dateStr);
}

function countWorkingDays(startStr, endStr) {
    const startDt = parseHolidayLocalDate(startStr);
    const endDt = parseHolidayLocalDate(endStr);
    if (!startDt || !endDt || endDt < startDt) return 0;

    const holidaySet = getHolidayDateSet(startStr, endStr);
    let workingDays = 0;
    const cursor = new Date(startDt.getTime());

    while (cursor <= endDt) {
        const iso = formatYMD(cursor);
        if (cursor.getDay() !== 0 && !holidaySet.has(iso)) {
            workingDays++;
        }
        cursor.setDate(cursor.getDate() + 1);
    }
    return workingDays;
}

function getPeriodCalendarStats(periodeStr) {
    if (!periodeStr || !/^\d{4}-\d{2}$/.test(periodeStr)) return null;
    const [year, month] = periodeStr.split('-').map(Number);
    const lastDay = new Date(year, month, 0).getDate();
    const startStr = `${periodeStr}-01`;
    const endStr = `${periodeStr}-${String(lastDay).padStart(2, '0')}`;
    const holidaySet = getHolidayDateSet(startStr, endStr);

    let sundays = 0;
    const holidayDates = [];
    for (let day = 1; day <= lastDay; day++) {
        const dt = new Date(year, month - 1, day);
        const iso = formatYMD(dt);
        if (dt.getDay() === 0) {
            sundays++;
        } else if (holidaySet.has(iso)) {
            holidayDates.push(iso);
        }
    }

    return {
        periode: periodeStr,
        totalDays: lastDay,
        sundays,
        holidays: holidayDates.length,
        holidayDates,
        workingDays: lastDay - sundays - holidayDates.length
    };
}

function renderPayrollHolidayInfo() {
    const box = document.getElementById('payrollHolidayInfo');
    if (!box) return;

    const periode = appState.currentPeriode || document.getElementById('periodeInput')?.value || '';
    const stats = getPeriodCalendarStats(periode);
    if (!stats) {
        box.classList.add('hidden');
        box.innerHTML = '';
        return;
    }

    const tooltip = stats.holidayDates.length > 0
        ? stats.holidayDates.map(d => `${formatHolidayDateShort(d)} (${getHolidayDescription(d)})`).join(' | ')
        : 'Tidak ada hari libur tambahan pada periode ini.';

    const extraBadge = stats.holidays > 0
        ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200" title="${escapeAttr(tooltip)}"><i class="fa-solid fa-calendar-day text-[10px]"></i> ${stats.holidays} libur tambahan</span>`
        : `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-500">0 libur tambahan</span>`;

    box.className = 'mt-3 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2';
    box.innerHTML = `
        <div class="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
            <span class="font-bold text-slate-700">${escapeHtml(formatPeriodeLabel(stats.periode))}:</span>
            <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">${stats.workingDays} hari kerja efektif</span>
            <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600">${stats.sundays} Minggu</span>
            ${extraBadge}
        </div>
        <button type="button" onclick="switchTab('libur')" class="self-start sm:self-auto text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline flex items-center gap-1 whitespace-nowrap">
            <i class="fa-solid fa-pen-to-square text-[11px]"></i> Kelola Libur
        </button>
    `;
}