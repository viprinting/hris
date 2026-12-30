// ==========================================
// MODUL: MANAJEMEN TUGAS (MASTER TUGAS)
// ==========================================
function renderDayCheckboxes() {
    const container = document.getElementById('day-checkboxes-grid');
    if (!container) return;

    container.innerHTML = HARI_OPTIONS.map(d => {
        const wrapCls = d.fullWidth ? 'relative w-full mt-1' : 'relative flex-1 min-w-[30%]';
        const labelCls = d.fullWidth
            ? 'w-full text-center py-2 border border-rose-200 rounded-lg text-xs font-bold text-rose-500 cursor-pointer transition-all block bg-rose-50'
            : 'w-full text-center py-2 border border-slate-200 rounded-lg text-xs font-bold text-slate-500 cursor-pointer transition-all block bg-white';
        return `
            <div class="${wrapCls}">
                <input type="checkbox" id="day-${d.val}" value="${d.val}" class="day-checkbox sr-only">
                <label for="day-${d.val}" class="${labelCls}">${escapeHtml(d.label)}</label>
            </div>
        `;
    }).join('');
}

const tugasUiState = {
    searchQuery: '',
    taskCounts: {},
    countsLoaded: false,
    countsLoading: false,
    countsReqSeq: 0,
    listScrollTop: 0
};

function getTugasInitials(name) {
    if (typeof getUserInitials === 'function') return getUserInitials(name);
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'KR';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getTugasEmployeeById(empId) {
    const list = Array.isArray(appState.allEmployees) ? appState.allEmployees : [];
    return list.find(e => String(e.id) === String(empId)) || null;
}

function getTugasTaskBadgeHtml(empId) {
    const info = tugasUiState.taskCounts[String(empId)];

    if (!info) {
        if (tugasUiState.countsLoading) {
            return '<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-400 whitespace-nowrap">Memuat...</span>';
        }
        return '<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-500 whitespace-nowrap">0 Tugas</span>';
    }

    if (info.total === 0) {
        return '<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-500 whitespace-nowrap">0 Tugas</span>';
    }

    if (info.active === 0) {
        return `<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">0 Aktif (${info.total})</span>`;
    }

    if (info.active === info.total) {
        return `<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">${info.active} Tugas</span>`;
    }

    return `<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">${info.active} Aktif / ${info.total}</span>`;
}

function updateTugasDetailHeader(emp) {
    if (!emp) return;
    const avatarEl = document.getElementById('tugas-selected-avatar');
    const nameEl = document.getElementById('tugas-selected-name');
    const metaEl = document.getElementById('tugas-selected-meta');
    if (avatarEl) avatarEl.textContent = getTugasInitials(emp.nama);
    if (nameEl) nameEl.textContent = emp.nama || '-';
    if (metaEl) {
        const parts = [`ID: ${emp.noid || '-'}`];
        if (emp.position) parts.push(emp.position);
        metaEl.textContent = parts.join(' \u2022 ');
    }
}

function setTugasFabVisible(isVisible) {
    const fab = document.getElementById('btn-fab-add');
    if (!fab) return;
    fab.disabled = !isVisible;
    fab.classList.toggle('opacity-0', !isVisible);
}

function renderTugasEmployeeList() {
    const listEl = document.getElementById('tugas-employee-list');
    const emptyEl = document.getElementById('tugas-employee-empty');
    const emptyTitleEl = document.getElementById('tugas-employee-empty-title');
    const emptyDescEl = document.getElementById('tugas-employee-empty-desc');
    const resetBtn = document.getElementById('tugas-employee-reset-search');
    const countBadge = document.getElementById('tugas-employee-count');
    const clearBtn = document.getElementById('tugas-search-clear');
    if (!listEl) return;

    const allEmps = Array.isArray(appState.allEmployees)
        ? [...appState.allEmployees].sort((a, b) => (a.nama || '').localeCompare(b.nama || '', 'id'))
        : [];
    const rawQuery = (tugasUiState.searchQuery || '').trim();
    const q = rawQuery.toLowerCase();

    if (clearBtn) {
        clearBtn.classList.toggle('hidden', rawQuery.length === 0);
    }

    const filtered = q
        ? allEmps.filter(e =>
            String(e.nama || '').toLowerCase().includes(q) ||
            String(e.noid || '').toLowerCase().includes(q) ||
            String(e.position || '').toLowerCase().includes(q)
        )
        : allEmps;

    if (countBadge) {
        countBadge.textContent = q
            ? `${filtered.length} / ${allEmps.length} KARYAWAN`
            : `${allEmps.length} KARYAWAN`;
    }

    if (filtered.length === 0) {
        listEl.innerHTML = '';
        listEl.classList.add('hidden');
        if (emptyEl) {
            emptyEl.classList.remove('hidden');
            if (allEmps.length === 0) {
                if (emptyTitleEl) emptyTitleEl.textContent = 'Belum Ada Karyawan Aktif';
                if (emptyDescEl) emptyDescEl.textContent = 'Tambahkan data karyawan di menu Pengelolaan \u2192 Karyawan terlebih dahulu.';
                resetBtn?.classList.add('hidden');
            } else {
                if (emptyTitleEl) emptyTitleEl.textContent = 'Karyawan Tidak Ditemukan';
                if (emptyDescEl) emptyDescEl.textContent = `Tidak ada karyawan yang cocok dengan kata kunci "${rawQuery}".`;
                resetBtn?.classList.remove('hidden');
            }
        }
        return;
    }

    listEl.classList.remove('hidden');
    emptyEl?.classList.add('hidden');

    listEl.innerHTML = filtered.map(emp => {
        const initials = escapeHtml(getTugasInitials(emp.nama));
        const safeName = escapeHtml(emp.nama || '-');
        const safeId = escapeAttr(emp.id);
        const safeCode = escapeHtml(emp.noid || '-');
        const safePos = emp.position ? ` \u2022 ${escapeHtml(emp.position)}` : '';
        const taskBadge = getTugasTaskBadgeHtml(emp.id);

        return `
            <button type="button" data-emp-id="${safeId}" class="tugas-emp-card group w-full text-left p-3.5 bg-white hover:bg-blue-50/40 active:bg-blue-50/70 rounded-2xl border border-slate-200 hover:border-blue-300 shadow-sm hover:shadow transition-all flex items-center gap-3 cursor-pointer">
                <div class="w-10 h-10 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-sm">${initials}</div>
                <div class="min-w-0 flex-1">
                    <div class="font-bold text-sm text-slate-800 group-hover:text-blue-700 leading-snug truncate">${safeName}</div>
                    <div class="text-[11px] font-medium text-slate-500 mt-0.5 truncate">ID: ${safeCode}${safePos}</div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                    ${taskBadge}
                    <i class="fa-solid fa-chevron-right text-xs text-slate-300 group-hover:text-blue-500 group-hover:translate-x-0.5 transition-all"></i>
                </div>
            </button>
        `;
    }).join('');
}

async function loadTaskCountsSummary() {
    if (!appState.currentUser) return;
    const reqId = ++tugasUiState.countsReqSeq;
    tugasUiState.countsLoading = true;
    if (!tugasUiState.countsLoaded && !appState.selectedEmployeeIdTugas) {
        renderTugasEmployeeList();
    }

    try {
        const { data, error } = await supabaseClient
            .from('employee_tasks')
            .select('pic_id, is_active');

        if (reqId !== tugasUiState.countsReqSeq) return;
        if (error) throw error;

        const map = {};
        (data || []).forEach(row => {
            const key = String(row.pic_id);
            if (!map[key]) map[key] = { active: 0, total: 0 };
            map[key].total += 1;
            if (row.is_active) map[key].active += 1;
        });

        tugasUiState.taskCounts = map;
        tugasUiState.countsLoaded = true;
    } catch (err) {
        if (reqId !== tugasUiState.countsReqSeq) return;
        console.warn('Gagal memuat ringkasan jumlah tugas:', err);
    } finally {
        if (reqId === tugasUiState.countsReqSeq) {
            tugasUiState.countsLoading = false;
            if (!appState.selectedEmployeeIdTugas) {
                renderTugasEmployeeList();
            }
        }
    }
}

function selectTugasEmployee(employeeId) {
    const emp = getTugasEmployeeById(employeeId);
    if (!emp) {
        showToast('Tidak Ditemukan', 'Data karyawan tidak tersedia atau sudah nonaktif.', 'error');
        return;
    }

    const scrollArea = document.getElementById('mainScrollArea');
    if (scrollArea) {
        tugasUiState.listScrollTop = scrollArea.scrollTop;
    }

    appState.selectedEmployeeIdTugas = String(emp.id);
    appState.currentTasks = [];
    updateTugasDetailHeader(emp);

    const taskCountEl = document.getElementById('task-count');
    if (taskCountEl) taskCountEl.innerText = 'MEMUAT...';

    document.getElementById('tugas-list-view')?.classList.add('hidden');
    document.getElementById('tugas-detail-view')?.classList.remove('hidden');
    setTugasFabVisible(true);

    if (scrollArea) scrollArea.scrollTop = 0;

    loadTasks(appState.selectedEmployeeIdTugas);
    refreshIcons();
}

function backToTugasEmployeeList(options = {}) {
    const { clearSearch = false, restoreScroll = true } = options;

    appState.taskRequestSeq++;
    appState.selectedEmployeeIdTugas = null;
    appState.currentTasks = [];

    closeTaskModal();
    setTugasFabVisible(false);

    document.getElementById('loading-tasks')?.classList.add('hidden');
    document.getElementById('empty-tasks')?.classList.add('hidden');
    const tasksContainer = document.getElementById('tasks-container');
    if (tasksContainer) tasksContainer.innerHTML = '';
    const taskCountEl = document.getElementById('task-count');
    if (taskCountEl) taskCountEl.innerText = '0 TUGAS';

    if (clearSearch) {
        tugasUiState.searchQuery = '';
        const searchInput = document.getElementById('tugas-employee-search');
        if (searchInput) searchInput.value = '';
    }

    document.getElementById('tugas-detail-view')?.classList.add('hidden');
    document.getElementById('tugas-list-view')?.classList.remove('hidden');

    renderTugasEmployeeList();

    if (restoreScroll) {
        const scrollArea = document.getElementById('mainScrollArea');
        if (scrollArea) scrollArea.scrollTop = tugasUiState.listScrollTop || 0;
    }

    refreshIcons();
}

function resetTugasSearch() {
    tugasUiState.searchQuery = '';
    const searchInput = document.getElementById('tugas-employee-search');
    if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
    }
    renderTugasEmployeeList();
}

function handleTugasTabActivated() {
    if (!appState.selectedEmployeeIdTugas) {
        document.getElementById('tugas-detail-view')?.classList.add('hidden');
        document.getElementById('tugas-list-view')?.classList.remove('hidden');
        setTugasFabVisible(false);
        renderTugasEmployeeList();
        loadTaskCountsSummary();
    } else {
        const emp = getTugasEmployeeById(appState.selectedEmployeeIdTugas);
        if (!emp) {
            backToTugasEmployeeList({ restoreScroll: false });
            loadTaskCountsSummary();
        } else {
            updateTugasDetailHeader(emp);
            setTugasFabVisible(true);
        }
    }
}

function syncTugasAfterEmployeesLoad() {
    if (appState.selectedEmployeeIdTugas) {
        const emp = getTugasEmployeeById(appState.selectedEmployeeIdTugas);
        if (emp) {
            updateTugasDetailHeader(emp);
        } else {
            backToTugasEmployeeList({ restoreScroll: false });
        }
    } else {
        setTugasFabVisible(false);
    }
    renderTugasEmployeeList();
}

function resetTugasViewAfterLogout() {
    tugasUiState.countsReqSeq++;
    tugasUiState.taskCounts = {};
    tugasUiState.countsLoaded = false;
    tugasUiState.countsLoading = false;
    tugasUiState.listScrollTop = 0;
    backToTugasEmployeeList({ clearSearch: true, restoreScroll: false });
}

function initAppTugas() {
    if (appState.eventsBound) return;

    const searchInput = document.getElementById('tugas-employee-search');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            tugasUiState.searchQuery = e.target.value;
            renderTugasEmployeeList();
        });
    }

    const clearBtn = document.getElementById('tugas-search-clear');
    if (clearBtn) {
        clearBtn.addEventListener('click', resetTugasSearch);
    }

    const resetBtn = document.getElementById('tugas-employee-reset-search');
    if (resetBtn) {
        resetBtn.addEventListener('click', resetTugasSearch);
    }

    const listEl = document.getElementById('tugas-employee-list');
    if (listEl) {
        listEl.addEventListener('click', (e) => {
            const card = e.target.closest('[data-emp-id]');
            if (!card) return;
            selectTugasEmployee(card.dataset.empId);
        });
    }

    const backBtn = document.getElementById('btn-tugas-back');
    if (backBtn) {
        backBtn.addEventListener('click', () => backToTugasEmployeeList());
    }

    setTugasFabVisible(Boolean(appState.selectedEmployeeIdTugas));
    renderTugasEmployeeList();
    appState.eventsBound = true;
}

async function loadTasks(employeeId) {
    const reqId = ++appState.taskRequestSeq;
    document.getElementById('loading-tasks').classList.remove('hidden');
    document.getElementById('empty-tasks').classList.add('hidden');
    document.getElementById('tasks-container').innerHTML = '';

    try {
        const { data, error } = await supabaseClient
            .from('employee_tasks')
            .select('*')
            .eq('pic_id', employeeId)
            .order('is_active', { ascending: false })
            .order('id', { ascending: false });

        if (reqId !== appState.taskRequestSeq || String(appState.selectedEmployeeIdTugas) !== String(employeeId)) return;
        if (error) throw error;

        appState.currentTasks = data || [];
        document.getElementById('loading-tasks').classList.add('hidden');
        const totalTasks = appState.currentTasks.length;
        const activeTasks = appState.currentTasks.filter(t => t.is_active).length;

        tugasUiState.taskCounts[String(employeeId)] = { active: activeTasks, total: totalTasks };

        document.getElementById('task-count').innerText = totalTasks === 0
            ? '0 TUGAS'
            : `${activeTasks} AKTIF \u2022 ${totalTasks} TOTAL`;

        if (appState.currentTasks.length === 0) {
            document.getElementById('empty-tasks').classList.remove('hidden');
        } else {
            renderTasksMobile(appState.currentTasks);
        }
    } catch (err) {
        if (reqId !== appState.taskRequestSeq || String(appState.selectedEmployeeIdTugas) !== String(employeeId)) return;
        document.getElementById('loading-tasks').classList.add('hidden');
        document.getElementById('task-count').innerText = 'GAGAL MEMUAT';
        showToast('Gagal memuat tugas', err.message || 'Terjadi kesalahan.', 'error');
    }
}
function renderTasksMobile(tasks) {
    const container = document.getElementById('tasks-container');

    container.innerHTML = tasks.map(task => {
        const isSekali = task.task_type === 'sekali';
        const typeBg = isSekali
            ? 'bg-amber-100 text-amber-700 border-amber-200'
            : 'bg-blue-100 text-blue-700 border-blue-200';
        const typeIcon = isSekali ? 'fa-bolt' : 'fa-rotate';
        const typeText = isSekali ? 'Sekali' : 'Rutin';

        let scheduleText = '';
        if (task.schedule_type === 'harian') {
            scheduleText = 'Tiap Hari';
        } else if (task.schedule_type === 'mingguan') {
            const days = parseScheduleDays(task.schedule_days);
            scheduleText = days.length > 0
                ? days.map(d => DAY_SHORT[d]).filter(Boolean).join(', ')
                : 'Mingguan';
        } else if (task.schedule_type === 'bulanan' || isSekali) {
            scheduleText = `Tgl ${task.schedule_date || '-'}`;
        }

        const cardClass = task.is_active
            ? 'bg-white shadow-sm border-slate-200'
            : 'bg-slate-50 border-slate-200 opacity-60';
        const titleClass = task.is_active ? 'text-slate-800' : 'text-slate-500 line-through';
        const statusBadge = !task.is_active
            ? '<div class="absolute top-0 right-0 bg-slate-200 text-slate-500 text-[9px] font-bold px-2 py-0.5 rounded-bl-lg">NONAKTIF</div>'
            : '';

        return `
            <div class="p-4 rounded-2xl border ${cardClass} relative overflow-hidden transition-all mb-3">
                ${statusBadge}
                <div class="pr-16 mb-3">
                    <h4 class="font-bold text-sm ${titleClass} leading-snug">${escapeHtml(task.task_name)}</h4>
                </div>
                <div class="flex flex-wrap gap-1.5 mb-3">
                    <span class="text-[10px] font-bold px-2 py-1 rounded-md border ${typeBg} flex items-center gap-1"><i class="fa-solid ${typeIcon}"></i> ${typeText}</span>
                    <span class="text-[10px] font-bold px-2 py-1 rounded-md border bg-slate-100 text-slate-600 border-slate-200 flex items-center gap-1"><i class="fa-solid fa-calendar-day"></i> ${escapeHtml(scheduleText)}</span>
                </div>
                <div class="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
                    <button type="button" onclick="editTask(${Number(task.id)})" class="py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5">
                        <i data-lucide="edit-2" class="w-3.5 h-3.5"></i> Edit
                    </button>
                    <button type="button" onclick="deleteTask(${Number(task.id)})" class="py-2 bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5">
                        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i> Hapus
                    </button>
                </div>
            </div>
        `;
    }).join('');

    refreshIcons();
}

function setTaskSheetVisible(isOpen) {
    const modal = document.getElementById('task-modal');
    const backdrop = document.getElementById('task-modal-backdrop');
    const content = document.getElementById('task-modal-content');
    if (!modal || !backdrop || !content) return;

    if (isOpen) {
        modal.classList.remove('hidden');
        void content.offsetWidth;
        backdrop.classList.remove('opacity-0');
        content.classList.remove('translate-y-full');
    } else {
        backdrop.classList.add('opacity-0');
        content.classList.add('translate-y-full');
        setTimeout(() => modal.classList.add('hidden'), 300);
    }
}

function clearDayCheckboxes() {
    document.querySelectorAll('.day-checkbox').forEach(cb => {
        cb.checked = false;
    });
}

function openTaskModal() {
    document.getElementById('task-form').reset();
    clearDayCheckboxes();
    document.getElementById('task-id').value = '';
    document.getElementById('modal-title').innerText = 'Tambah Tugas';
    document.getElementById('task-type').value = 'rutin';
    document.getElementById('schedule-type').value = 'harian';
    document.getElementById('is-active').checked = true;
    toggleScheduleOptions();
    setTaskSheetVisible(true);
}

function closeTaskModal() {
    setTaskSheetVisible(false);
}

function editTask(id) {
    const task = appState.currentTasks.find(t => Number(t.id) === Number(id));
    if (!task) return;

    // Bersihkan state lama agar tidak tersisa dari tugas sebelumnya
    clearDayCheckboxes();
    document.getElementById('schedule-date').value = '';

    document.getElementById('task-id').value = task.id;
    document.getElementById('task-name').value = task.task_name || '';
    document.getElementById('task-type').value = task.task_type || 'rutin';
    document.getElementById('schedule-type').value = (task.task_type !== 'sekali' && task.schedule_type)
        ? task.schedule_type
        : 'harian';
    document.getElementById('is-active').checked = Boolean(task.is_active);

    toggleScheduleOptions();

    if (task.task_type !== 'sekali' && task.schedule_type === 'mingguan') {
        const daysArray = parseScheduleDays(task.schedule_days);
        daysArray.forEach(d => {
            const cb = document.getElementById(`day-${d}`);
            if (cb) cb.checked = true;
        });
    } else if (task.task_type === 'sekali' || task.schedule_type === 'bulanan') {
        document.getElementById('schedule-date').value = task.schedule_date || '';
    }

    document.getElementById('modal-title').innerText = 'Edit Tugas';
    setTaskSheetVisible(true);
}

function toggleScheduleOptions() {
    const taskType = document.getElementById('task-type').value;
    const schedType = document.getElementById('schedule-type').value;

    document.getElementById('dynamic-schedule-fields').classList.add('hidden');
    document.getElementById('opt-mingguan').classList.add('hidden');
    document.getElementById('opt-tanggal').classList.add('hidden');

    if (taskType === 'sekali') {
        document.getElementById('schedule-type-container').classList.add('hidden');
        document.getElementById('dynamic-schedule-fields').classList.remove('hidden');
        document.getElementById('opt-tanggal').classList.remove('hidden');
        document.getElementById('hint-tanggal').innerText = 'Masukkan tanggal target (1-31) bulan ini.';
    } else {
        document.getElementById('schedule-type-container').classList.remove('hidden');
        if (schedType === 'mingguan') {
            document.getElementById('dynamic-schedule-fields').classList.remove('hidden');
            document.getElementById('opt-mingguan').classList.remove('hidden');
        } else if (schedType === 'bulanan') {
            document.getElementById('dynamic-schedule-fields').classList.remove('hidden');
            document.getElementById('opt-tanggal').classList.remove('hidden');
            document.getElementById('hint-tanggal').innerText = 'Tugas digenerate otomatis tiap tgl ini.';
        }
    }
}

async function deletePendingTaskLogs(taskId) {
    const { error } = await supabaseClient
        .from('daily_task_logs')
        .delete()
        .eq('task_id', taskId)
        .eq('is_completed', false);
    return error;
}

async function saveTask() {
    if (!appState.selectedEmployeeIdTugas) {
        return showToast('Gagal', 'Karyawan (PIC) belum dipilih.', 'error');
    }

    const taskId = document.getElementById('task-id').value;
    const taskName = document.getElementById('task-name').value.trim();
    const taskType = document.getElementById('task-type').value;
    const schedType = taskType === 'sekali' ? null : document.getElementById('schedule-type').value;
    const isActive = document.getElementById('is-active').checked;

    if (!taskName) return showToast('Peringatan', 'Nama tugas wajib diisi!', 'error');

    const payload = {
        pic_id: appState.selectedEmployeeIdTugas,
        task_name: taskName,
        task_type: taskType,
        schedule_type: schedType,
        is_active: isActive,
        schedule_days: null,
        schedule_date: null
    };

    if (taskType === 'rutin' && schedType === 'mingguan') {
        const days = Array.from(document.querySelectorAll('.day-checkbox:checked'))
            .map(cb => parseInt(cb.value, 10));
        if (days.length === 0) return showToast('Peringatan', 'Pilih minimal 1 hari!', 'error');
        payload.schedule_days = `{${days.join(',')}}`;
    } else if (taskType === 'sekali' || (taskType === 'rutin' && schedType === 'bulanan')) {
        const rawDate = document.getElementById('schedule-date').value.trim();
        const dateVal = /^\d+$/.test(rawDate) ? parseInt(rawDate, 10) : NaN;
        if (Number.isNaN(dateVal) || dateVal < 1 || dateVal > 31) {
            return showToast('Peringatan', 'Masukkan tanggal 1-31.', 'error');
        }
        payload.schedule_date = dateVal;
    }

    await withLoading('btn-save-task', 'Menyimpan...', async () => {
        // Update/Insert master tugas TERLEBIH DAHULU agar log lama tidak hilang jika gagal
        const response = taskId
            ? await supabaseClient.from('employee_tasks').update(payload).eq('id', taskId)
            : await supabaseClient.from('employee_tasks').insert([payload]);

        if (response.error) return showToast('Gagal', response.error.message, 'error');

        if (taskId) {
            const delLogErr = await deletePendingTaskLogs(taskId);
            if (delLogErr) {
                showToast('Peringatan', 'Tugas diperbarui, namun log pending lama gagal dibersihkan: ' + delLogErr.message, 'info');
            } else {
                showToast('Sukses', 'Tugas diperbarui!', 'success');
            }
        } else {
            showToast('Sukses', 'Tugas ditambahkan!', 'success');
        }

        closeTaskModal();
        loadTasks(appState.selectedEmployeeIdTugas);
    });
}

async function deleteTask(id) {
    if (!confirm('Hapus tugas ini secara permanen?')) return;

    try {
        const delLogErr = await deletePendingTaskLogs(id);
        if (delLogErr) return showToast('Gagal', delLogErr.message, 'error');

        const { error } = await supabaseClient.from('employee_tasks').delete().eq('id', id);
        if (error) return showToast('Gagal', error.message, 'error');

        showToast('Dihapus', 'Tugas berhasil dihapus.', 'success');
        loadTasks(appState.selectedEmployeeIdTugas);
    } catch (err) {
        showToast('Gagal', err.message || 'Terjadi kesalahan saat menghapus tugas.', 'error');
    }
}
