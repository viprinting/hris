// ==========================================
// DATA KARYAWAN TERPUSAT & HALAMAN KARYAWAN
// ==========================================
let karyawanReturnTab = null;
let skipNextKaryawanTabReset = false;

function formatRupiahLabel(val) {
    const num = Number(val) || 0;
    if (num <= 0) return 'Rp 0';
    const formatted = String(formatRp(num)).trim();
    return /^rp/i.test(formatted) ? formatted : `Rp ${formatted}`;
}

function getEmployeeInitialsFallback(name) {
    if (typeof getUserInitials === 'function') return getUserInitials(name);
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'KR';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
}

async function loadAllEmployees(showRefreshToast = false) {
    try {
        const { data, error } = await supabaseClient
            .from('employees')
            .select('id, code, name, position, base_salary, attendance_bonus, deduction')
            .neq('position', 'Tidak Aktif')
            .order('code', { ascending: true });

        if (error) throw error;

        appState.allEmployees = (data || []).map(u => ({
            id: u.id,
            noid: u.code,
            nama: u.name,
            position: u.position,
            gajiPokokBase: u.base_salary || 0,
            bonusKehadiranBase: u.attendance_bonus || 0,
            potonganBase: u.deduction || 0
        }));

        appState.evalEmployeeMap = {};
        appState.allEmployees.forEach(emp => {
            appState.evalEmployeeMap[emp.id] = emp;
        });

        populateEmployeeDropdowns();
        renderKaryawanList();

        if (showRefreshToast) {
            showToast('Sukses', 'Daftar karyawan berhasil diperbarui.', 'success');
        }
    } catch (err) {
        showToast('Error', err.message || 'Gagal memuat data karyawan.', 'error');
    }
}

function populateEmployeeDropdowns() {
    const byName = [...appState.allEmployees].sort((a, b) => a.nama.localeCompare(b.nama, 'id'));

    // 1. Dropdown Penilaian Kinerja
    const evalSelect = document.getElementById('eval-employee-select');
    if (evalSelect) {
        const prevEval = evalSelect.value || 'all';
        evalSelect.innerHTML = '<option value="all">Semua Karyawan</option>' +
            byName.map(e => `<option value="${escapeAttr(e.id)}">${escapeHtml(e.nama)} (${escapeHtml(e.noid)})</option>`).join('');
        evalSelect.value = [...evalSelect.options].some(o => o.value === prevEval) ? prevEval : 'all';
    }

    // 2. Dropdown Manajemen Tugas
    const taskSelect = document.getElementById('employee-select');
    if (taskSelect) {
        const prevTask = taskSelect.value || '';
        taskSelect.innerHTML = '<option value="" disabled selected>PILIH KARYAWAN...</option>' +
            byName.map(e => `<option value="${escapeAttr(e.id)}">${escapeHtml(e.nama)} (${escapeHtml(e.noid)})</option>`).join('');

        if (prevTask && [...taskSelect.options].some(o => o.value === prevTask)) {
            taskSelect.value = prevTask;
        } else {
            taskSelect.value = '';
            appState.selectedEmployeeIdTugas = null;
            const fab = document.getElementById('btn-fab-add');
            if (fab) {
                fab.disabled = true;
                fab.classList.add('opacity-0');
            }
            document.getElementById('select-helper')?.classList.remove('hidden');
            document.getElementById('empty-tasks')?.classList.add('hidden');
            const tasksContainer = document.getElementById('tasks-container');
            if (tasksContainer) tasksContainer.innerHTML = '';
            const taskCount = document.getElementById('task-count');
            if (taskCount) taskCount.textContent = '0 TUGAS';
        }
    }

    // 3. Dropdown Hitung Gaji
    const gajiSelect = document.getElementById('karyawanSelect');
    if (gajiSelect) {
        const prevGaji = gajiSelect.value || 'all';
        gajiSelect.innerHTML = '<option value="all">Semua Karyawan</option>' +
            appState.allEmployees.map(e => `<option value="${escapeAttr(e.noid)}">${escapeHtml(e.noid)} - ${escapeHtml(e.nama)}</option>`).join('');
        gajiSelect.value = [...gajiSelect.options].some(o => o.value === prevGaji) ? prevGaji : 'all';
    }
}

function renderKaryawanList() {
    const listEl = document.getElementById('karyawanListContainer');
    const emptyEl = document.getElementById('karyawanEmpty');
    const emptyTitleEl = document.getElementById('karyawanEmptyTitle');
    const emptySubEl = document.getElementById('karyawanEmptySubtitle');
    const countBadge = document.getElementById('karyawanCountBadge');
    const searchVal = String(document.getElementById('karyawanSearchInput')?.value || '').trim().toLowerCase();

    if (!listEl || !emptyEl) return;

    const all = Array.isArray(appState.allEmployees) ? [...appState.allEmployees] : [];
    all.sort((a, b) => String(a.nama || '').localeCompare(String(b.nama || ''), 'id'));

    const filtered = !searchVal
        ? all
        : all.filter(emp =>
            String(emp.nama || '').toLowerCase().includes(searchVal) ||
            String(emp.noid || '').toLowerCase().includes(searchVal) ||
            String(emp.position || '').toLowerCase().includes(searchVal)
        );

    if (countBadge) {
        countBadge.textContent = searchVal
            ? `${filtered.length} / ${all.length} karyawan`
            : `${all.length} karyawan`;
    }

    if (filtered.length === 0) {
        listEl.innerHTML = '';
        if (emptyTitleEl) {
            emptyTitleEl.textContent = searchVal
                ? 'Karyawan tidak ditemukan'
                : 'Belum ada karyawan aktif';
        }
        if (emptySubEl) {
            emptySubEl.textContent = searchVal
                ? 'Coba kata kunci nama, ID karyawan, atau jabatan lain.'
                : 'Gunakan formulir di atas untuk menambahkan karyawan pertama.';
        }
        emptyEl.classList.remove('hidden');
        return;
    }

    emptyEl.classList.add('hidden');
    listEl.innerHTML = filtered.map(emp => {
        const safeNoid = escapeAttr(emp.noid);
        const initials = escapeHtml(getEmployeeInitialsFallback(emp.nama));
        const roleLabel = emp.position ? escapeHtml(emp.position) : '-';

        return `
            <div class="p-4 bg-white border border-slate-200 rounded-xl hover:border-blue-200 transition flex flex-col gap-3">
                <div class="flex items-start justify-between gap-3">
                    <div class="flex items-center gap-3 min-w-0">
                        <div class="w-10 h-10 rounded-full bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center shrink-0">
                            ${initials}
                        </div>
                        <div class="min-w-0">
                            <p class="text-sm font-bold text-slate-800 truncate">${escapeHtml(emp.nama)}</p>
                            <div class="flex flex-wrap items-center gap-1.5 mt-0.5">
                                <span class="text-[11px] font-semibold text-slate-500">ID: ${escapeHtml(emp.noid)}</span>
                                <span class="text-slate-300">&bull;</span>
                                <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700">${roleLabel}</span>
                            </div>
                        </div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" onclick="openEditEmployee('${safeNoid}', null)" class="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-lg transition flex items-center gap-1" title="Edit">
                            <i class="fa-solid fa-pen text-[11px]"></i> Edit
                        </button>
                        <button type="button" onclick="openDeleteEmployee('${safeNoid}')" class="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold rounded-lg transition flex items-center gap-1" title="Hapus">
                            <i class="fa-solid fa-trash text-[11px]"></i> Hapus
                        </button>
                    </div>
                </div>
                <div class="grid grid-cols-3 gap-2 pt-2.5 border-t border-slate-100 text-xs">
                    <div>
                        <p class="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Gaji Pokok</p>
                        <p class="font-semibold text-slate-700 mt-0.5 truncate">${escapeHtml(formatRupiahLabel(emp.gajiPokokBase))}</p>
                    </div>
                    <div>
                        <p class="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Bonus Hadir</p>
                        <p class="font-semibold text-slate-700 mt-0.5 truncate">${escapeHtml(formatRupiahLabel(emp.bonusKehadiranBase))}</p>
                    </div>
                    <div>
                        <p class="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Potongan</p>
                        <p class="font-semibold text-slate-700 mt-0.5 truncate">${escapeHtml(formatRupiahLabel(emp.potonganBase))}</p>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

function setReadonlyField(inputId, isReadonly) {
    const el = document.getElementById(inputId);
    if (!el) return;
    el.readOnly = isReadonly;
    el.classList.toggle('bg-slate-100', isReadonly);
    el.classList.toggle('text-slate-500', isReadonly);
    el.classList.toggle('cursor-not-allowed', isReadonly);
    el.classList.toggle('border-slate-200', isReadonly);
    el.classList.toggle('border-slate-300', !isReadonly);
}

function resetPasswordInputType(inputId) {
    const input = document.getElementById(inputId);
    if (!input) return;
    input.type = 'password';
    const icon = input.parentElement?.querySelector('button i');
    if (icon) {
        icon.classList.add('fa-eye');
        icon.classList.remove('fa-eye-slash');
    }
}

function generateUniqueEmployeeCode() {
    let newCode = '';
    do {
        newCode = Math.floor(100000 + Math.random() * 900000).toString();
    } while (appState.allEmployees.some(u => String(u.noid) === newCode));
    return newCode;
}

function resetKaryawanForm(mode = 'add', empData = null) {
    const form = document.getElementById('formKaryawan');
    if (!form) return;

    form.reset();
    resetPasswordInputType('empPassword');
    const modeInput = document.getElementById('karyawanFormMode');
    if (modeInput) modeInput.value = mode;

    const isEdit = mode === 'edit';
    const titleEl = document.getElementById('karyawanFormTitle');
    if (titleEl) titleEl.textContent = isEdit ? 'Edit Data Karyawan' : 'Tambah Data Karyawan';

    const submitBtn = document.getElementById('btnSubmitKaryawan');
    if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = isEdit ? 'Simpan Perubahan' : 'Simpan Karyawan';
    }

    const cancelTopBtn = document.getElementById('btnCancelEditKaryawan');
    if (cancelTopBtn) {
        cancelTopBtn.classList.toggle('hidden', !isEdit);
        cancelTopBtn.textContent = (isEdit && karyawanReturnTab === 'gaji')
            ? 'Kembali ke Hitung Gaji'
            : 'Batal Edit';
    }

    const cancelBottomBtn = document.getElementById('btnCancelKaryawanBottom');
    if (cancelBottomBtn) {
        cancelBottomBtn.textContent = (isEdit && karyawanReturnTab === 'gaji')
            ? 'Batal & Kembali'
            : (isEdit ? 'Batal Edit' : 'Reset Form');
    }

    const adminBox = document.getElementById('editAdminConfirmBox');
    const adminPassInput = document.getElementById('editAdminPassword');
    if (adminBox) adminBox.classList.toggle('hidden', !isEdit);
    if (adminPassInput) {
        adminPassInput.required = isEdit;
        adminPassInput.value = '';
    }

    setReadonlyField('empUsername', isEdit);
    setReadonlyField('empPassword', isEdit);

    if (isEdit && empData) {
        document.getElementById('empCode').value = empData.code || '';
        document.getElementById('empName').value = empData.name || '';
        document.getElementById('empUsername').value = empData.username || '';
        document.getElementById('empPassword').value = empData.password || '';
        document.getElementById('empPosition').value = empData.position || '';
        document.getElementById('empWorkingHours').value = empData.working_hours || 8;
        document.getElementById('empStartDate').value = empData.start_date || '';
        document.getElementById('empCheckIn').value = normalizeTimeValue(empData.check_in_target);
        document.getElementById('empCheckOut').value = normalizeTimeValue(empData.check_out_target);
        document.getElementById('empBaseSalary').value = empData.base_salary ? formatRp(empData.base_salary) : '';
        document.getElementById('empAttendanceBonus').value = empData.attendance_bonus ? formatRp(empData.attendance_bonus) : '';
        document.getElementById('empDeduction').value = empData.deduction ? formatRp(empData.deduction) : '';
    } else {
        document.getElementById('empCode').value = generateUniqueEmployeeCode();
        document.getElementById('empWorkingHours').value = 8;
    }
}

function openKaryawanPage(mode = 'add', empData = null, returnTab = null) {
    karyawanReturnTab = returnTab || null;
    resetKaryawanForm(mode, empData);
    skipNextKaryawanTabReset = true;
    switchTab('karyawan');

    const scrollArea = document.getElementById('mainScrollArea');
    if (scrollArea) scrollArea.scrollTop = 0;

    if (mode === 'edit') {
        document.getElementById('empName')?.focus({ preventScroll: true });
    }
}

function handleKaryawanTabActivated() {
    if (skipNextKaryawanTabReset) {
        skipNextKaryawanTabReset = false;
    } else {
        karyawanReturnTab = null;
        resetKaryawanForm('add');
    }
    renderKaryawanList();
}

function cancelKaryawanForm() {
    const backTab = karyawanReturnTab;
    karyawanReturnTab = null;
    resetKaryawanForm('add');
    if (backTab && backTab !== 'karyawan') {
        switchTab(backTab);
    }
}

function resetKaryawanViewAfterLogout() {
    karyawanReturnTab = null;
    skipNextKaryawanTabReset = false;
    const searchEl = document.getElementById('karyawanSearchInput');
    if (searchEl) searchEl.value = '';
    const listEl = document.getElementById('karyawanListContainer');
    if (listEl) listEl.innerHTML = '';
    const emptyEl = document.getElementById('karyawanEmpty');
    if (emptyEl) emptyEl.classList.add('hidden');
    const countBadge = document.getElementById('karyawanCountBadge');
    if (countBadge) countBadge.textContent = '0 karyawan';
    resetKaryawanForm('add');
}

// Alias kompatibilitas untuk pemanggil lama
function openKaryawanModal(mode = 'add', empData = null) {
    openKaryawanPage(mode, empData, null);
}

function closeKaryawanModal() {
    karyawanReturnTab = null;
    resetKaryawanForm('add');
}

async function submitKaryawanForm(e) {
    e.preventDefault();
    const mode = document.getElementById('karyawanFormMode').value;
    const isEdit = mode === 'edit';
    const fd = new FormData(e.target);

    const nameVal = String(fd.get('name') || '').trim();
    const positionVal = String(fd.get('position') || '').trim();
    if (!nameVal || !positionVal) {
        return showToast('Peringatan', 'Nama lengkap dan jabatan wajib diisi.', 'error');
    }

    const basePayload = {
        name: nameVal,
        position: positionVal,
        working_hours: Number(fd.get('working_hours')) || 8,
        start_date: fd.get('start_date') || null,
        check_in_target: fd.get('check_in_target') || null,
        check_out_target: fd.get('check_out_target') || null,
        base_salary: parseCurrency(fd.get('base_salary')),
        attendance_bonus: parseCurrency(fd.get('attendance_bonus')),
        deduction: parseCurrency(fd.get('deduction'))
    };

    let savedOk = false;
    await withLoading('btnSubmitKaryawan', isEdit ? 'Verifikasi...' : 'Menyimpan...', async () => {
        if (isEdit) {
            const pass = document.getElementById('editAdminPassword').value;
            if (!(await verifyAdminPassword(pass))) return;

            const noid = document.getElementById('empCode').value;
            const { error } = await supabaseClient
                .from('employees')
                .update(basePayload)
                .eq('code', noid);
            if (error) throw error;
        } else {
            const code = String(fd.get('code') || '').trim();
            if (!/^\d{6}$/.test(code)) {
                return showToast('Kode harus 6 digit angka!', 'error');
            }

            const usernameVal = String(fd.get('username') || '').trim() || null;
            const passwordVal = String(fd.get('password') || '').trim() || null;

            const { error } = await supabaseClient.from('employees').insert([{
                ...basePayload,
                code,
                username: usernameVal,
                password: passwordVal
            }]);

            if (error) {
                if (error.code === '23505') {
                    return showToast('Gagal', 'Kode karyawan atau username sudah digunakan.', 'error');
                }
                throw error;
            }
        }

        savedOk = true;
    });

    if (savedOk) {
        showToast(isEdit ? 'Data karyawan diperbarui!' : 'Karyawan berhasil ditambahkan!', 'success');
        await loadAllEmployees();
        if (typeof processAndRenderData === 'function' && Object.keys(appState.currentData || {}).length > 0) {
            processAndRenderData();
        }
        const backTab = karyawanReturnTab;
        karyawanReturnTab = null;
        resetKaryawanForm('add');
        if (backTab && backTab !== 'karyawan') {
            switchTab(backTab);
        }
    }
}

function openModalOpsi(noid) {
    const empRow = appState.currentData[noid] || appState.allEmployees.find(e => String(e.noid) === String(noid));
    const nama = empRow ? empRow.nama : '';
    appState.selectedEmployeeInfo = { noid, nama };

    document.getElementById('opsiIdKaryawan').textContent = noid;
    document.getElementById('opsiNamaKaryawan').textContent = nama;
    toggleModal('modalOpsi', true);
}

function closeModalOpsi() {
    toggleModal('modalOpsi', false);
}

async function openEditEmployee(noid, returnTab = null) {
    if (!noid) return;
    document.getElementById('loadingOverlay')?.classList.remove('hidden');
    try {
        const { data, error } = await supabaseClient
            .from('employees')
            .select('*')
            .eq('code', noid)
            .single();
        if (error) throw error;
        openKaryawanPage('edit', data, returnTab);
    } catch (err) {
        showToast('Gagal menarik data', err.message || 'Terjadi kesalahan.', 'error');
    } finally {
        document.getElementById('loadingOverlay')?.classList.add('hidden');
    }
}

async function goToEdit() {
    closeModalOpsi();
    await openEditEmployee(appState.selectedEmployeeInfo.noid, 'gaji');
}

function openDeleteEmployee(noid) {
    const empRow = appState.currentData[noid] || appState.allEmployees.find(e => String(e.noid) === String(noid));
    const nama = empRow ? empRow.nama : '';
    appState.selectedEmployeeInfo = { noid, nama };

    document.getElementById('hapusIdKaryawan').textContent = noid;
    document.getElementById('hapusNamaKaryawan').textContent = nama;
    document.getElementById('hapusNoidInput').value = noid;
    document.getElementById('hapusPasswordInput').value = '';
    toggleModal('modalHapus', true);
}

function goToHapus() {
    closeModalOpsi();
    openDeleteEmployee(appState.selectedEmployeeInfo.noid);
}

function closeModalHapus() {
    toggleModal('modalHapus', false, 'formHapusKaryawan');
}

async function submitHapusKaryawan(e) {
    e.preventDefault();
    const pass = document.getElementById('hapusPasswordInput').value;
    const noid = document.getElementById('hapusNoidInput').value;

    let deletedOk = false;
    await withLoading('btnSubmitHapus', 'Menghapus...', async () => {
        if (!(await verifyAdminPassword(pass))) return;

        const { error } = await supabaseClient
            .from('employees')
            .update({ position: 'Tidak Aktif', check_in_target: null, check_out_target: null })
            .eq('code', noid);
        if (error) throw error;
        deletedOk = true;
    });

    if (deletedOk) {
        showToast('Karyawan dihapus dari daftar aktif.', 'success');
        closeModalHapus();

        if (document.getElementById('karyawanFormMode')?.value === 'edit' &&
            String(document.getElementById('empCode')?.value || '') === String(noid)) {
            karyawanReturnTab = null;
            resetKaryawanForm('add');
        }

        await loadAllEmployees();
        const activePeriode = appState.currentPeriode || document.getElementById('periodeInput')?.value || '';
        if (typeof handlePeriodeChange === 'function' && activePeriode) {
            await handlePeriodeChange();
        }

        const evalView = document.getElementById('penilaian-view');
        if (evalView && !evalView.classList.contains('hidden')) {
            if (typeof refreshAllEvaluationData === 'function') {
                refreshAllEvaluationData(true);
            } else if (typeof loadEvaluationLogs === 'function') {
                loadEvaluationLogs(true);
            }
        }
    }
}