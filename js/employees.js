// ==========================================
// DATA KARYAWAN TERPUSAT & CRUD KARYAWAN
// ==========================================
async function loadAllEmployees() {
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

function openKaryawanModal(mode, empData = null) {
    const form = document.getElementById('formKaryawan');
    form.reset();
    resetPasswordInputType('empPassword');
    document.getElementById('karyawanFormMode').value = mode;

    const isEdit = mode === 'edit';
    document.getElementById('modalKaryawanTitle').textContent = isEdit ? 'Edit Data Karyawan' : 'Tambah Data Karyawan';
    document.getElementById('btnSubmitKaryawan').textContent = isEdit ? 'Simpan Perubahan' : 'Simpan Karyawan';

    const adminBox = document.getElementById('editAdminConfirmBox');
    const adminPassInput = document.getElementById('editAdminPassword');
    adminBox.classList.toggle('hidden', !isEdit);
    adminPassInput.required = isEdit;
    adminPassInput.value = '';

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

    toggleModal('modalKaryawan', true);
}

function closeKaryawanModal() {
    toggleModal('modalKaryawan', false, 'formKaryawan');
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

            showToast('Data karyawan diperbarui!', 'success');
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

            showToast('Karyawan berhasil ditambahkan!', 'success');
        }

        closeKaryawanModal();
        await loadAllEmployees();
        processAndRenderData();
    });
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

async function goToEdit() {
    closeModalOpsi();
    document.getElementById('loadingOverlay').classList.remove('hidden');
    try {
        const { data, error } = await supabaseClient
            .from('employees')
            .select('*')
            .eq('code', appState.selectedEmployeeInfo.noid)
            .single();
        if (error) throw error;
        openKaryawanModal('edit', data);
    } catch (err) {
        showToast('Gagal menarik data', err.message || 'Terjadi kesalahan.', 'error');
    } finally {
        document.getElementById('loadingOverlay').classList.add('hidden');
    }
}

function goToHapus() {
    closeModalOpsi();
    document.getElementById('hapusIdKaryawan').textContent = appState.selectedEmployeeInfo.noid;
    document.getElementById('hapusNamaKaryawan').textContent = appState.selectedEmployeeInfo.nama;
    document.getElementById('hapusNoidInput').value = appState.selectedEmployeeInfo.noid;
    document.getElementById('hapusPasswordInput').value = '';
    toggleModal('modalHapus', true);
}

function closeModalHapus() {
    toggleModal('modalHapus', false, 'formHapusKaryawan');
}

async function submitHapusKaryawan(e) {
    e.preventDefault();
    const pass = document.getElementById('hapusPasswordInput').value;
    const noid = document.getElementById('hapusNoidInput').value;

    await withLoading('btnSubmitHapus', 'Menghapus...', async () => {
        if (!(await verifyAdminPassword(pass))) return;

        const { error } = await supabaseClient
            .from('employees')
            .update({ position: 'Tidak Aktif', check_in_target: null, check_out_target: null })
            .eq('code', noid);
        if (error) throw error;

        showToast('Karyawan dihapus dari daftar aktif.', 'success');
        closeModalHapus();
        await loadAllEmployees();
        await handlePeriodeChange();

        if (!document.getElementById('penilaian-view').classList.contains('hidden')) {
            if (typeof refreshAllEvaluationData === 'function') {
                refreshAllEvaluationData(true);
            } else {
                loadEvaluationLogs(true);
            }
        }
    });
}
