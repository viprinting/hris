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

function initAppTugas() {
    const selectEl = document.getElementById('employee-select');
    if (!selectEl || appState.eventsBound) return;

    selectEl.addEventListener('change', (e) => {
        appState.selectedEmployeeIdTugas = e.target.value;
        const fab = document.getElementById('btn-fab-add');
        const hasSelection = Boolean(appState.selectedEmployeeIdTugas);

        if (fab) {
            fab.disabled = !hasSelection;
            fab.classList.toggle('opacity-0', !hasSelection);
        }
        document.getElementById('select-helper')?.classList.toggle('hidden', hasSelection);

        if (hasSelection) loadTasks(appState.selectedEmployeeIdTugas);
    });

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

        if (reqId !== appState.taskRequestSeq) return;
        if (error) throw error;

        appState.currentTasks = data || [];
        document.getElementById('loading-tasks').classList.add('hidden');
        const totalTasks = appState.currentTasks.length;
        const activeTasks = appState.currentTasks.filter(t => t.is_active).length;
        document.getElementById('task-count').innerText = totalTasks === 0
            ? '0 TUGAS'
            : `${activeTasks} AKTIF \u2022 ${totalTasks} TOTAL`;

        if (appState.currentTasks.length === 0) {
            document.getElementById('empty-tasks').classList.remove('hidden');
        } else {
            renderTasksMobile(appState.currentTasks);
        }
    } catch (err) {
        if (reqId !== appState.taskRequestSeq) return;
        document.getElementById('loading-tasks').classList.add('hidden');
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
