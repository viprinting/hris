// ==========================================
// MODUL: PENILAIAN KINERJA (DAILY TASK LOGS)
// ==========================================
function initAppPenilaian() {
    setEvalSubTab(appState.currentEvalSubTab || 'scheduled', false);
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
    refreshAllEvaluationData();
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
    if (shouldLoad) refreshAllEvaluationData();
}

function cleanupEvalRealtime() {
    if (appState.evalRealtimeTimer) {
        clearTimeout(appState.evalRealtimeTimer);
        appState.evalRealtimeTimer = null;
    }
    if (appState.unlistedTaskRealtimeTimer) {
        clearTimeout(appState.unlistedTaskRealtimeTimer);
        appState.unlistedTaskRealtimeTimer = null;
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
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'unlisted_task_logs' },
            () => {
                const isPenilaianActive = !document.getElementById('penilaian-view').classList.contains('hidden');
                if (!isPenilaianActive || !appState.currentUser) return;

                clearTimeout(appState.unlistedTaskRealtimeTimer);
                appState.unlistedTaskRealtimeTimer = setTimeout(() => {
                    loadUnlistedTaskLogs(true);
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
    const subBadge = document.getElementById('badge-eval-subtab-scheduled');
    if (subBadge) subBadge.innerText = total;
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

// ==========================================
// LAPORAN PEKERJAAN BELUM TERDAFTAR (READ-ONLY)
// Tabel Supabase: public.unlisted_task_logs
// ==========================================
function refreshAllEvaluationData(isSilentRefresh = false) {
    loadEvaluationLogs(isSilentRefresh);
    loadUnlistedTaskLogs(isSilentRefresh);
}

function setEvalSubTab(subTab, shouldRefresh = false) {
    const target = subTab === 'unlisted' ? 'unlisted' : 'scheduled';
    appState.currentEvalSubTab = target;

    const scheduledBtn = document.getElementById('eval-subtab-scheduled');
    const unlistedBtn = document.getElementById('eval-subtab-unlisted');
    const scheduledSec = document.getElementById('eval-scheduled-section');
    const unlistedSec = document.getElementById('eval-unlisted-section');
    const scheduledBadge = document.getElementById('badge-eval-subtab-scheduled');

    const baseBtnCls = 'flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold transition-all';
    const inactiveBtnCls = `${baseBtnCls} text-slate-600 hover:text-slate-800 hover:bg-slate-200/50`;

    if (scheduledSec) scheduledSec.classList.toggle('hidden', target !== 'scheduled');
    if (unlistedSec) unlistedSec.classList.toggle('hidden', target !== 'unlisted');

    if (scheduledBtn) {
        scheduledBtn.className = target === 'scheduled'
            ? `${baseBtnCls} bg-white text-blue-700 shadow-sm ring-1 ring-slate-200`
            : inactiveBtnCls;
    }
    if (unlistedBtn) {
        unlistedBtn.className = target === 'unlisted'
            ? `${baseBtnCls} bg-white text-indigo-700 shadow-sm ring-1 ring-indigo-200`
            : inactiveBtnCls;
    }
    if (scheduledBadge) {
        scheduledBadge.className = target === 'scheduled'
            ? 'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-blue-100 text-blue-700'
            : 'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-slate-300/70 text-slate-700';
    }

    updateUnlistedTaskBadges();

    if (shouldRefresh && appState.currentUser) {
        if (target === 'unlisted') loadUnlistedTaskLogs(true);
        else loadEvaluationLogs(true);
    }
}

function formatUnlistedTaskTimeWita(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    try {
        const fmt = new Intl.DateTimeFormat('id-ID', {
            timeZone: 'Asia/Makassar',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        });
        return `${fmt.format(d).replace(/\./g, ':')} WITA`;
    } catch (e) {
        return typeof formatEvalTimestamp === 'function' ? formatEvalTimestamp(ts) : '';
    }
}

function updateUnlistedTaskBadges() {
    const badgeEl = document.getElementById('badge-eval-subtab-unlisted');
    const countLabelEl = document.getElementById('unlisted-task-count-label');
    const total = Array.isArray(appState.currentUnlistedTaskLogs) ? appState.currentUnlistedTaskLogs.length : 0;

    if (appState.unlistedTaskError) {
        if (badgeEl) {
            badgeEl.innerText = '!';
            badgeEl.className = 'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-800';
        }
        if (countLabelEl) countLabelEl.innerText = 'BELUM TERSEDIA';
        return;
    }

    if (badgeEl) {
        badgeEl.innerText = total;
        badgeEl.className = appState.currentEvalSubTab === 'unlisted'
            ? 'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-indigo-100 text-indigo-700'
            : 'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-slate-300/70 text-slate-700';
    }
    if (countLabelEl) countLabelEl.innerText = `${total} LAPORAN`;
}

async function loadUnlistedTaskLogs(isSilentRefresh = false) {
    if (!appState.currentUser || !supabaseClient) return;

    const reqId = ++appState.unlistedTaskRequestSeq;
    const empId = document.getElementById('eval-employee-select')?.value || 'all';
    const startDate = document.getElementById('eval-date-start')?.value;
    const endDate = document.getElementById('eval-date-end')?.value;

    const loadingEl = document.getElementById('loading-eval-unlisted');
    const emptyEl = document.getElementById('empty-eval-unlisted');
    const container = document.getElementById('eval-unlisted-container');

    if (!isSilentRefresh) {
        loadingEl?.classList.remove('hidden');
        emptyEl?.classList.add('hidden');
        if (container) container.innerHTML = '';
    }

    try {
        let query = supabaseClient
            .from('unlisted_task_logs')
            .select('*')
            .order('work_date', { ascending: false })
            .order('completed_at', { ascending: false })
            .order('id', { ascending: false });

        if (empId !== 'all') query = query.eq('pic_id', empId);
        if (startDate) query = query.gte('work_date', startDate);
        if (endDate) query = query.lte('work_date', endDate);

        const { data, error } = await query;
        if (reqId !== appState.unlistedTaskRequestSeq) return;
        if (error) throw error;

        appState.unlistedTaskError = null;
        appState.currentUnlistedTaskLogs = data || [];
        loadingEl?.classList.add('hidden');
        updateUnlistedTaskBadges();
        renderUnlistedTaskLogs();
    } catch (err) {
        if (reqId !== appState.unlistedTaskRequestSeq) return;
        loadingEl?.classList.add('hidden');
        const msg = String(err?.message || 'Terjadi kesalahan.');
        const isMissingTable = err?.code === '42P01' || err?.code === 'PGRST205' ||
            (/unlisted_task_logs/i.test(msg) && /does not exist|schema cache|not found|could not find/i.test(msg));
        appState.currentUnlistedTaskLogs = [];
        appState.unlistedTaskError = { isMissingTable, message: msg };
        updateUnlistedTaskBadges();
        renderUnlistedTaskLogs();
    }
}

let currentUnlistedModeFilter = 'all';

function setUnlistedModeFilter(mode, shouldRender = true) {
    currentUnlistedModeFilter = (mode === 'individu' || mode === 'bersama') ? mode : 'all';
    if (shouldRender) renderUnlistedTaskLogs();
}

function renderUnlistedTaskLogs() {
    const container = document.getElementById('eval-unlisted-container');
    const emptyEl = document.getElementById('empty-eval-unlisted');
    const summaryEl = document.getElementById('eval-unlisted-summary');
    if (!container || !emptyEl) return;

    if (appState.unlistedTaskError) {
        emptyEl.classList.add('hidden');
        if (summaryEl) {
            summaryEl.classList.add('hidden');
            summaryEl.innerHTML = '';
        }
        const title = appState.unlistedTaskError.isMissingTable
            ? 'Tabel Laporan Belum Terdaftar Belum Dibuat'
            : 'Gagal Memuat Laporan Belum Terdaftar';
        const desc = appState.unlistedTaskError.isMissingTable
            ? `Jalankan skrip migrasi SQL public.unlisted_task_logs di Supabase ${escapeHtml(ACTIVE_PROJECT.brandName)}, lalu klik tombol refresh.`
            : escapeHtml(appState.unlistedTaskError.message);
        container.innerHTML = `
            <div class="p-4 rounded-2xl border border-amber-200 bg-amber-50/70 text-amber-900 flex items-start gap-3">
                <i class="fa-solid fa-triangle-exclamation text-amber-500 mt-0.5 shrink-0"></i>
                <div class="text-xs leading-relaxed">
                    <h4 class="font-bold mb-0.5">${title}</h4>
                    <p class="text-[11px] text-amber-800">${desc}</p>
                </div>
            </div>
        `;
        return;
    }

    const logs = Array.isArray(appState.currentUnlistedTaskLogs) ? appState.currentUnlistedTaskLogs : [];
    if (logs.length === 0) {
        container.innerHTML = '';
        if (summaryEl) {
            summaryEl.classList.add('hidden');
            summaryEl.innerHTML = '';
        }
        emptyEl.classList.remove('hidden');
        return;
    }

    const getLogMode = (log) => {
        const raw = log && log.work_mode !== undefined && log.work_mode !== null
            ? String(log.work_mode).trim().toLowerCase()
            : '';
        if (raw === 'bersama') return 'bersama';
        if (raw === 'individu') return 'individu';
        return '';
    };

    const individuCount = logs.filter(l => getLogMode(l) === 'individu').length;
    const bersamaCount = logs.filter(l => getLogMode(l) === 'bersama').length;
    const hasAnyMode = (individuCount + bersamaCount) > 0;

    if (summaryEl) {
        if (hasAnyMode) {
            const mkCls = (key) => {
                const isAct = currentUnlistedModeFilter === key;
                if (!isAct) return 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all bg-white text-slate-600 border-slate-200 hover:bg-slate-50';
                if (key === 'individu') return 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all bg-sky-600 text-white border-sky-600 shadow-sm';
                if (key === 'bersama') return 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all bg-amber-500 text-white border-amber-500 shadow-sm';
                return 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all bg-indigo-600 text-white border-indigo-600 shadow-sm';
            };
            summaryEl.innerHTML = `
                <button type="button" onclick="setUnlistedModeFilter('all')" class="${mkCls('all')}">
                    Semua <span class="px-1.5 py-0.5 leading-none rounded-full text-[10px] ${currentUnlistedModeFilter === 'all' ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-700'}">${logs.length}</span>
                </button>
                <button type="button" onclick="setUnlistedModeFilter('individu')" class="${mkCls('individu')}">
                    <i class="fa-solid fa-user text-[9px]"></i> Individu <span class="px-1.5 py-0.5 leading-none rounded-full text-[10px] ${currentUnlistedModeFilter === 'individu' ? 'bg-white/25 text-white' : 'bg-sky-50 text-sky-700'}">${individuCount}</span>
                </button>
                <button type="button" onclick="setUnlistedModeFilter('bersama')" class="${mkCls('bersama')}">
                    <i class="fa-solid fa-users text-[9px]"></i> Bersama <span class="px-1.5 py-0.5 leading-none rounded-full text-[10px] ${currentUnlistedModeFilter === 'bersama' ? 'bg-white/25 text-white' : 'bg-amber-50 text-amber-800'}">${bersamaCount}</span>
                </button>
            `;
            summaryEl.classList.remove('hidden');
        } else {
            summaryEl.classList.add('hidden');
            summaryEl.innerHTML = '';
        }
    }

    const filteredLogs = (currentUnlistedModeFilter === 'all' || !hasAnyMode)
        ? logs
        : logs.filter(l => getLogMode(l) === currentUnlistedModeFilter);

    emptyEl.classList.add('hidden');
    if (filteredLogs.length === 0) {
        const modeText = currentUnlistedModeFilter === 'bersama' ? 'Bersama' : 'Individu';
        container.innerHTML = `
            <div class="p-6 rounded-2xl border border-slate-200 border-dashed bg-white text-center">
                <p class="text-xs font-bold text-slate-600">Tidak ada laporan mode ${modeText}</p>
                <p class="text-[11px] text-slate-400 mt-0.5">Ubah filter di atas ke <b>Semua</b> untuk melihat seluruh laporan pada filter ini.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = filteredLogs.map(log => {
        const emp = appState.evalEmployeeMap[log.pic_id];
        const empName = emp ? emp.nama : `Karyawan #${log.pic_id}`;
        const empCode = emp?.noid ? ` (${escapeHtml(emp.noid)})` : '';
        const isHoliday = typeof isHolidayDate === 'function' && isHolidayDate(log.work_date);
        const holidayDesc = isHoliday && typeof getHolidayDescription === 'function' ? getHolidayDescription(log.work_date) : '';
        const holidayTag = isHoliday
            ? ` <span class="ml-1 inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-sky-100 text-sky-700 border border-sky-200" title="${escapeAttr(holidayDesc)}">Libur</span>`
            : '';
        const timeText = log.completed_at ? formatUnlistedTaskTimeWita(log.completed_at) : '';
        const timePart = timeText ? ` &bull; ${escapeHtml(timeText)}` : '';
        const sourceRaw = String(log.source || 'absensi').trim();
        const sourceLabel = sourceRaw.toLowerCase() === 'absensi'
            ? 'Via Aplikasi Absensi'
            : `Sumber: ${sourceRaw}`;

        const qtyText = log.quantity !== undefined && log.quantity !== null && String(log.quantity).trim() !== ''
            ? String(log.quantity).trim()
            : '';
        const qtyBadge = qtyText
            ? `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200"><i class="fa-solid fa-layer-group text-[10px]"></i> ${escapeHtml(qtyText)}</span>`
            : '';

        const mode = getLogMode(log);
        const modeBadge = mode === 'bersama'
            ? `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200"><i class="fa-solid fa-users text-[10px]"></i> Bersama</span>`
            : mode === 'individu'
                ? `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200"><i class="fa-solid fa-user text-[10px]"></i> Individu</span>`
                : '';

        const metaRowHtml = (qtyBadge || modeBadge)
            ? `<div class="mt-2 flex flex-wrap items-center gap-1.5">${qtyBadge}${modeBadge}</div>`
            : '';

        const notesHtml = log.notes && String(log.notes).trim() !== ''
            ? `<div class="mt-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-600 leading-relaxed whitespace-pre-line">${escapeHtml(String(log.notes).trim())}</div>`
            : '';

        return `
            <div class="p-4 rounded-2xl border bg-white border-indigo-200/80 border-l-4 border-l-indigo-500 shadow-sm transition-all">
                <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="inline-flex items-center gap-1 text-xs font-extrabold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-lg border border-blue-100">
                            <i class="fa-solid fa-user text-[10px]"></i> ${escapeHtml(empName)}${empCode}
                        </span>
                        <span class="text-[11px] font-semibold text-slate-500">
                            <i class="fa-regular fa-calendar mr-1"></i>${escapeHtml(formatEvalDate(log.work_date))}${holidayTag}
                        </span>
                    </div>
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
                        <i class="fa-solid fa-check-double"></i> Selesai${timePart}
                    </span>
                </div>
                <h4 class="font-bold text-sm text-slate-800 leading-snug break-words">${escapeHtml(log.title)}</h4>
                ${metaRowHtml}
                ${notesHtml}
                <div class="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-1.5">
                        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/80">
                            <i class="fa-solid fa-clock-rotate-left text-[9px]"></i> Belum masuk daftar tugas
                        </span>
                        <span class="text-[10px] font-medium text-slate-400">${escapeHtml(sourceLabel)}</span>
                    </div>
                    <span class="text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                        <i class="fa-solid fa-eye text-[9px]"></i> Read-only
                    </span>
                </div>
            </div>
        `;
    }).join('');
}
