// ==========================================
// MODUL: PENILAIAN KINERJA (DAILY TASK LOGS)
// ==========================================
function initAppPenilaian() {
    setEvalDatePreset('today', false);
    setupEvalRealtime();
}

function isHarianTaskLog(log) {
    const masterInfo = appState.evalTaskTypeMap[log.task_id];
    return !masterInfo || (masterInfo.task_type !== 'sekali' && masterInfo.schedule_type === 'harian');
}

function updateEvalDateDisplay() {
    const startVal = document.getElementById('eval-date-start')?.value || '';
    const endVal = document.getElementById('eval-date-end')?.value || '';

    const startDisplay = document.getElementById('eval-date-start-display');
    const endDisplay = document.getElementById('eval-date-end-display');

    if (startDisplay) startDisplay.textContent = startVal ? formatEvalDate(startVal) : 'Pilih tanggal';
    if (endDisplay) endDisplay.textContent = endVal ? formatEvalDate(endVal) : 'Pilih tanggal';
}

function syncActiveEvalPreset() {
    const startVal = document.getElementById('eval-date-start')?.value || '';
    const endVal = document.getElementById('eval-date-end')?.value || '';

    const today = new Date();
    const todayStr = formatYMD(today);
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - 6);
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);

    let activePreset = null;
    if (startVal === todayStr && endVal === todayStr) activePreset = 'today';
    else if (startVal === formatYMD(weekStart) && endVal === todayStr) activePreset = 'week';
    else if (startVal === formatYMD(monthStart) && endVal === todayStr) activePreset = 'month';

    const presetLabels = { today: 'Hari Ini', week: '7 Hari Terakhir', month: 'Bulan Ini' };
    const activeCls = 'eval-preset-btn px-2.5 py-1 bg-blue-600 text-white rounded-lg text-[11px] font-bold shadow-sm transition flex items-center gap-1 whitespace-nowrap';
    const inactiveCls = 'eval-preset-btn px-2.5 py-1 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-600 rounded-lg text-[11px] font-bold transition flex items-center gap-1 whitespace-nowrap';

    Object.entries(presetLabels).forEach(([key, label]) => {
        const btn = document.getElementById(`eval-preset-${key}`);
        if (!btn) return;
        btn.className = key === activePreset ? activeCls : inactiveCls;
        btn.innerHTML = key === activePreset
            ? `<i class="fa-solid fa-check text-[9px]"></i> ${label}`
            : label;
    });
}

function handleEvalDateChange() {
    const startInput = document.getElementById('eval-date-start');
    const endInput = document.getElementById('eval-date-end');

    if (startInput?.value && endInput?.value && startInput.value > endInput.value) {
        endInput.value = startInput.value;
        showToast('Info', 'Tanggal akhir disesuaikan agar tidak mendahului tanggal awal.', 'info');
    }

    updateEvalDateDisplay();
    syncActiveEvalPreset();
    loadEvaluationLogs();
}

function setEvalDatePreset(preset, shouldLoad = true) {
    const today = new Date();
    let startDate = new Date(today);

    if (preset === 'week') startDate.setDate(today.getDate() - 6);
    else if (preset === 'month') startDate = new Date(today.getFullYear(), today.getMonth(), 1);

    document.getElementById('eval-date-start').value = formatYMD(startDate);
    document.getElementById('eval-date-end').value = formatYMD(today);

    updateEvalDateDisplay();
    syncActiveEvalPreset();
    if (shouldLoad) loadEvaluationLogs();
}

function cleanupEvalRealtime() {
    if (appState.evalRealtimeTimer) {
        clearTimeout(appState.evalRealtimeTimer);
        appState.evalRealtimeTimer = null;
    }
    if (appState.evalRealtimeSubscription && supabaseClient) {
        supabaseClient.removeChannel(appState.evalRealtimeSubscription);
        appState.evalRealtimeSubscription = null;
    }
}

function setupEvalRealtime() {
    cleanupEvalRealtime();
    if (!supabaseClient) return;

    appState.evalRealtimeSubscription = supabaseClient
        .channel(`eval-logs-realtime-${ACTIVE_PROJECT.id}`)
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'daily_task_logs' },
            () => {
                const isPenilaianActive = !document.getElementById('penilaian-view').classList.contains('hidden');
                if (!isPenilaianActive || !appState.currentUser) return;

                // Debounce agar perubahan massal tidak memicu banyak request sekaligus
                clearTimeout(appState.evalRealtimeTimer);
                appState.evalRealtimeTimer = setTimeout(() => {
                    loadEvaluationLogs(true);
                }, 300);
            }
        )
        .subscribe();
}

async function loadEvaluationLogs(isSilentRefresh = false) {
    if (!appState.currentUser || !supabaseClient) return;

    const reqId = ++appState.evalRequestSeq;
    const empId = document.getElementById('eval-employee-select')?.value || 'all';
    const startDate = document.getElementById('eval-date-start')?.value;
    const endDate = document.getElementById('eval-date-end')?.value;

    if (!isSilentRefresh) {
        document.getElementById('loading-eval').classList.remove('hidden');
        document.getElementById('empty-eval').classList.add('hidden');
        document.getElementById('eval-logs-container').innerHTML = '';
    }

    try {
        let query = supabaseClient
            .from('daily_task_logs')
            .select('*')
            .order('task_date', { ascending: false })
            .order('is_completed', { ascending: false })
            .order('id', { ascending: false });

        if (empId !== 'all') query = query.eq('pic_id', empId);
        if (startDate) query = query.gte('task_date', startDate);
        if (endDate) query = query.lte('task_date', endDate);

        const [{ data, error }, { data: masterTasksData, error: masterErr }] = await Promise.all([
            query,
            supabaseClient.from('employee_tasks').select('id, schedule_type, task_type')
        ]);

        if (reqId !== appState.evalRequestSeq) return; // Abaikan hasil request lama
        if (error) throw error;
        if (masterErr) throw masterErr;

        appState.evalTaskTypeMap = {};
        (masterTasksData || []).forEach(m => {
            appState.evalTaskTypeMap[m.id] = m;
        });

        appState.currentEvalLogs = data || [];
        if (!isSilentRefresh) document.getElementById('loading-eval').classList.add('hidden');

        updateEvalSummary(appState.currentEvalLogs);
        renderEvaluationLogs();
    } catch (err) {
        if (reqId !== appState.evalRequestSeq) return;
        if (!isSilentRefresh) document.getElementById('loading-eval').classList.add('hidden');
        showToast('Gagal memuat log penilaian', err.message || 'Terjadi kesalahan.', 'error');
    }
}

function updateEvalSummary(logs) {
    const todayStr = getTodayLocalStr();
    const total = logs.length;
    const completedLogs = logs.filter(l => l.is_completed);
    const pendingLogs = logs.filter(l => !l.is_completed);

    const isHolidayLog = (l) => typeof isHolidayDate === 'function' && isHolidayDate(l.task_date);
    const missedDailyCount = pendingLogs.filter(l => isHarianTaskLog(l) && l.task_date && l.task_date < todayStr && !isHolidayLog(l)).length;
    const overdueCount = pendingLogs.filter(l => !isHarianTaskLog(l) && l.task_date && l.task_date < todayStr && !isHolidayLog(l)).length;
    const holidayPendingCount = pendingLogs.filter(isHolidayLog).length;

    const hasEval = (l) => l.evaluation && String(l.evaluation).trim() !== '';
    const unratedLogs = completedLogs.filter(l => !hasEval(l));
    const ratedLogs = completedLogs.filter(hasEval);

    const countByVal = (val) => ratedLogs.filter(l => String(l.evaluation).trim().toLowerCase() === val).length;
    const rate = total > 0 ? Math.round((completedLogs.length / total) * 100) : 0;

    document.getElementById('eval-stat-rate').innerText = `${rate}%`;
    document.getElementById('eval-stat-completed').innerText = `${completedLogs.length} / ${total}`;
    document.getElementById('eval-stat-bar').style.width = `${rate}%`;

    document.getElementById('eval-stat-pending').innerText = pendingLogs.length;
    let overdueText = '0 lewat jadwal';
    if (missedDailyCount > 0 && overdueCount > 0) {
        overdueText = `${missedDailyCount} terlewat \u2022 ${overdueCount} tunggakan`;
    } else if (missedDailyCount > 0) {
        overdueText = `${missedDailyCount} tidak dilaksanakan`;
    } else if (overdueCount > 0) {
        overdueText = `${overdueCount} tunggakan lewat tgl`;
    } else if (holidayPendingCount > 0) {
        overdueText = `${holidayPendingCount} di hari libur`;
    }
    document.getElementById('eval-stat-overdue').innerText = overdueText;

    document.getElementById('eval-stat-unrated').innerText = unratedLogs.length;
    document.getElementById('eval-count-sb').innerText = countByVal('sangat baik');
    document.getElementById('eval-count-b').innerText = countByVal('baik');
    document.getElementById('eval-count-pd').innerText = countByVal('perlu diperbaiki');

    document.getElementById('badge-eval-all').innerText = total;
    document.getElementById('badge-eval-unrated').innerText = unratedLogs.length;
    document.getElementById('badge-eval-pending').innerText = pendingLogs.length;
    document.getElementById('badge-eval-rated').innerText = ratedLogs.length;
}

function setEvalStatusFilter(status, shouldRender = true) {
    appState.currentEvalStatusFilter = status;
    const activeCls = 'eval-filter-btn px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white shadow-sm whitespace-nowrap transition';
    const inactiveCls = 'eval-filter-btn px-3.5 py-2 rounded-xl text-xs font-bold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 whitespace-nowrap transition';

    document.querySelectorAll('.eval-filter-btn').forEach(btn => {
        btn.className = btn.id === `eval-filter-${status}` ? activeCls : inactiveCls;
    });

    if (shouldRender) renderEvaluationLogs();
}

function renderEvaluationLogs() {
    const container = document.getElementById('eval-logs-container');
    const emptyEl = document.getElementById('empty-eval');
    const todayStr = getTodayLocalStr();

    const filteredLogs = appState.currentEvalLogs.filter(log => {
        const hasEval = log.evaluation && String(log.evaluation).trim() !== '';
        if (appState.currentEvalStatusFilter === 'unrated') return log.is_completed && !hasEval;
        if (appState.currentEvalStatusFilter === 'pending') return !log.is_completed;
        if (appState.currentEvalStatusFilter === 'rated') return log.is_completed && hasEval;
        return true;
    });

    if (filteredLogs.length === 0) {
        container.innerHTML = '';
        emptyEl.classList.remove('hidden');
        return;
    }

    emptyEl.classList.add('hidden');
    const btnOptions = [
        {
            val: 'sangat baik', label: 'Sangat Baik', icon: 'fa-solid fa-award',
            activeCls: 'bg-emerald-600 text-white border-emerald-600 shadow-sm',
            idleCls: 'bg-white text-slate-600 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200'
        },
        {
            val: 'baik', label: 'Baik', icon: 'fa-solid fa-thumbs-up',
            activeCls: 'bg-blue-600 text-white border-blue-600 shadow-sm',
            idleCls: 'bg-white text-slate-600 border-slate-200 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200'
        },
        {
            val: 'perlu diperbaiki', label: 'Perlu Diperbaiki', icon: 'fa-solid fa-triangle-exclamation',
            activeCls: 'bg-amber-500 text-white border-amber-500 shadow-sm',
            idleCls: 'bg-white text-slate-600 border-slate-200 hover:bg-amber-50 hover:text-amber-800 hover:border-amber-200'
        }
    ];

    container.innerHTML = filteredLogs.map(log => {
        const emp = appState.evalEmployeeMap[log.pic_id];
        const empName = emp ? emp.nama : `Karyawan #${log.pic_id}`;
        const isCompleted = Boolean(log.is_completed);
        const isHarian = isHarianTaskLog(log);
        const isHoliday = typeof isHolidayDate === 'function' && isHolidayDate(log.task_date);
        const holidayDesc = isHoliday && typeof getHolidayDescription === 'function' ? getHolidayDescription(log.task_date) : '';
        const holidayTag = isHoliday
            ? ` <span class="ml-1 inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-sky-100 text-sky-700 border border-sky-200" title="${escapeAttr(holidayDesc)}">Libur</span>`
            : '';
        const isExpiredHarian = !isCompleted && isHarian && !isHoliday && log.task_date && log.task_date < todayStr;
        const isOverdue = !isCompleted && !isHarian && !isHoliday && log.task_date && log.task_date < todayStr;
        const currentEval = String(log.evaluation || '').trim().toLowerCase();

        let cardBorder = 'bg-white border-slate-200';
        let statusRibbon = '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200"><i class="fa-regular fa-clock"></i> Belum Selesai</span>';

        if (isCompleted) {
            cardBorder = currentEval
                ? 'bg-white border-emerald-200 border-l-4 border-l-emerald-500'
                : 'bg-amber-50/30 border-amber-200 border-l-4 border-l-amber-400';
            const timePart = log.completed_at ? ` • ${escapeHtml(formatEvalTimestamp(log.completed_at))}` : '';
            statusRibbon = `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200"><i class="fa-solid fa-check-double"></i> Selesai${timePart}</span>`;
        } else if (!isCompleted && isHoliday) {
            cardBorder = 'bg-sky-50/40 border-sky-200 border-l-4 border-l-sky-400';
            statusRibbon = '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-100 text-sky-700 border border-sky-200"><i class="fa-solid fa-calendar-day"></i> Hari Libur</span>';
        } else if (isExpiredHarian) {
            cardBorder = 'bg-rose-50/40 border-rose-200 border-l-4 border-l-rose-600';
            statusRibbon = '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200"><i class="fa-solid fa-circle-xmark"></i> Tidak Dilaksanakan</span>';
        } else if (isOverdue) {
            cardBorder = 'bg-rose-50/30 border-rose-200 border-l-4 border-l-rose-500';
            statusRibbon = '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200"><i class="fa-solid fa-circle-exclamation"></i> Tunggakan</span>';
        }

        let evaluationControl = `
            <div class="mt-2.5 pt-2 border-t border-slate-100/80 text-[11px] text-slate-400 italic flex items-center gap-1.5">
                <i class="fa-solid fa-lock text-[10px]"></i> Penilaian tersedia setelah tugas diselesaikan karyawan.
            </div>
        `;

        if (isCompleted) {
            const buttonsHTML = btnOptions.map(opt => {
                const isSelected = currentEval === opt.val;
                return `
                    <button type="button" onclick="submitTaskEvaluation(${Number(log.id)}, '${opt.val}')" class="flex-1 py-2 px-2 rounded-xl border text-[11px] font-bold transition-all flex items-center justify-center gap-1.5 ${isSelected ? opt.activeCls : opt.idleCls}">
                        <i class="${opt.icon}"></i>
                        <span>${opt.label}</span>
                    </button>
                `;
            }).join('');

            const resetBtn = currentEval
                ? `<button type="button" onclick="submitTaskEvaluation(${Number(log.id)}, '')" class="px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-slate-400 text-[11px] font-bold transition" title="Hapus Penilaian" aria-label="Hapus penilaian"><i class="fa-solid fa-xmark"></i></button>`
                : '';

            evaluationControl = `
                <div class="mt-3 pt-3 border-t border-slate-100">
                    <div class="flex items-center justify-between mb-1.5">
                        <span class="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Penilaian Kinerja:</span>
                        ${!currentEval ? '<span class="text-[10px] font-bold text-amber-600">Menunggu nilai</span>' : ''}
                    </div>
                    <div class="flex items-center gap-1.5">
                        ${buttonsHTML}
                        ${resetBtn}
                    </div>
                </div>
            `;
        }

        return `
            <div class="p-4 rounded-2xl border ${cardBorder} shadow-sm transition-all">
                <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div class="flex items-center gap-2">
                        <span class="inline-flex items-center gap-1 text-xs font-extrabold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-lg border border-blue-100">
                            <i class="fa-solid fa-user text-[10px]"></i> ${escapeHtml(empName)}
                        </span>
                        <span class="text-[11px] font-semibold text-slate-500">
                            <i class="fa-regular fa-calendar mr-1"></i>${escapeHtml(formatEvalDate(log.task_date))}${holidayTag}
                        </span>
                    </div>
                    ${statusRibbon}
                </div>
                <h4 class="font-bold text-sm text-slate-800 leading-snug">${escapeHtml(log.task_name)}</h4>
                ${evaluationControl}
            </div>
        `;
    }).join('');
}

async function submitTaskEvaluation(logId, evaluationValue) {
    try {
        const cleaned = String(evaluationValue || '').trim().toLowerCase();
        const newValue = cleaned || null;

        const { error } = await supabaseClient
            .from('daily_task_logs')
            .update({ evaluation: newValue })
            .eq('id', logId);

        if (error) throw error;

        const target = appState.currentEvalLogs.find(l => Number(l.id) === Number(logId));
        if (target) target.evaluation = newValue;

        updateEvalSummary(appState.currentEvalLogs);
        renderEvaluationLogs();

        showToast(
            'Penilaian Disimpan',
            newValue ? `Nilai diubah menjadi "${newValue.toUpperCase()}".` : 'Penilaian dikosongkan.',
            'success'
        );
    } catch (err) {
        showToast('Gagal Menyimpan', err.message || 'Terjadi kesalahan.', 'error');
    }
}
