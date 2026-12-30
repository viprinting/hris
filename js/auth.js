// ==========================================
// NAVIGASI TAB & AUTENTIKASI
// ==========================================
function switchTab(tab) {
    if (!TAB_KEYS.includes(tab)) return;

    const activeCls = 'flex-1 px-4 py-3 text-white font-bold border-b-4 border-white whitespace-nowrap text-sm transition-all text-center';
    const inactiveCls = 'flex-1 px-4 py-3 text-blue-200 font-medium border-b-4 border-transparent hover:text-white whitespace-nowrap text-sm transition-all text-center';

    TAB_KEYS.forEach(key => {
        const viewEl = document.getElementById(`${key}-view`);
        const tabEl = document.getElementById(`tab-${key}`);
        if (!viewEl || !tabEl) return;

        const isActive = key === tab;
        viewEl.classList.toggle('hidden', !isActive);
        tabEl.className = isActive ? activeCls : inactiveCls;
    });

    if (tab === 'penilaian' && appState.currentUser) {
        if (typeof refreshAllEvaluationData === 'function') {
            refreshAllEvaluationData();
        } else {
            loadEvaluationLogs();
        }
    }
    if (tab === 'gaji' && appState.currentUser) {
        if (typeof handlePayrollTabActivated === 'function') {
            handlePayrollTabActivated();
        }
    }
    refreshIcons();
}

async function verifyAdminPassword(password) {
    if (!appState.currentUser || !supabaseClient) return false;
    if (!password) {
        showToast('Password admin wajib diisi!', 'error');
        return false;
    }

    let query = supabaseClient.from('employees').select('password');
    if (appState.currentUser.id !== undefined && appState.currentUser.id !== null) {
        query = query.eq('id', appState.currentUser.id);
    } else {
        query = query.eq('username', appState.currentUser.username);
    }

    const { data: userDb, error } = await query.maybeSingle();
    if (error) {
        showToast('Gagal verifikasi', error.message || 'Koneksi ke server bermasalah.', 'error');
        return false;
    }
    if (!userDb || userDb.password !== password) {
        showToast('Password admin salah!', 'error');
        return false;
    }
    return true;
}

async function onAuthenticated(user, welcomeTitle, welcomeMsg) {
    appState.currentUser = user;
    document.getElementById('userInfo').textContent = `${user.name} (${user.position})`;
    document.getElementById('loginView').classList.add('hidden');
    document.getElementById('appView').classList.remove('hidden');

    showToast(welcomeTitle, welcomeMsg, 'success');

    await loadAllEmployees();
    if (typeof initAppHolidays === 'function') {
        await initAppHolidays();
    }
    initAppPenilaian();
    initAppTugas();
    await initAppHRIS();
    switchTab('penilaian');
}

function clearSessionAndShowLogin() {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    document.getElementById('loginView').classList.remove('hidden');
    document.getElementById('appView').classList.add('hidden');
}

async function checkSession() {
    if (!supabaseClient) {
        const errMsg = !IS_SUPABASE_CONFIGURED
            ? `Konfigurasi Supabase untuk ${ACTIVE_PROJECT.brandName} belum diisi di js/config.js.`
            : 'Koneksi database gagal dimuat. Periksa koneksi internet Anda.';
        showToast('Error', errMsg, 'error');
        clearSessionAndShowLogin();
        return;
    }

    const savedSession = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!savedSession) {
        clearSessionAndShowLogin();
        return;
    }

    try {
        const parsed = JSON.parse(savedSession);
        if (!parsed || !parsed.username || !ALLOWED_ROLES.includes(String(parsed.position || '').toLowerCase())) {
            clearSessionAndShowLogin();
            return;
        }

        // Validasi ulang ke server agar admin yang dinonaktifkan otomatis keluar
        let query = supabaseClient
            .from('employees')
            .select('id, code, name, username, position');
        query = (parsed.id !== undefined && parsed.id !== null)
            ? query.eq('id', parsed.id)
            : query.eq('username', parsed.username);

        const { data: freshUser, error } = await query.maybeSingle();

        if (error) {
            // Jika hanya kendala jaringan sementara, beri peringatan dan izinkan login ulang
            console.warn('Validasi sesi gagal:', error.message);
            showToast('Koneksi Bermasalah', 'Tidak dapat memverifikasi sesi. Silakan login kembali.', 'error');
            clearSessionAndShowLogin();
            return;
        }

        const role = String(freshUser?.position || '').toLowerCase();
        if (!freshUser || !ALLOWED_ROLES.includes(role)) {
            showToast('Sesi Berakhir', 'Akun tidak aktif atau tidak memiliki akses.', 'error');
            clearSessionAndShowLogin();
            return;
        }

        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(freshUser));
        await onAuthenticated(freshUser, 'Sesi dipulihkan', `Selamat datang kembali, ${freshUser.name}!`);
    } catch (err) {
        clearSessionAndShowLogin();
    }
}

async function handleLogin(e) {
    e.preventDefault();
    if (!supabaseClient) {
        const errMsg = !IS_SUPABASE_CONFIGURED
            ? `Konfigurasi Supabase untuk ${ACTIVE_PROJECT.brandName} belum diisi di js/config.js.`
            : 'Library Supabase belum tersedia.';
        return showToast('Error', errMsg, 'error');
    }

    const userIn = document.getElementById('loginUsername').value.trim();
    const passIn = document.getElementById('loginPassword').value;

    if (!userIn || !passIn) {
        return showToast('Login Gagal', 'Username dan password wajib diisi.', 'error');
    }

    await withLoading('btnLogin', 'Memeriksa...', async () => {
        const { data, error } = await supabaseClient
            .from('employees')
            .select('id, code, name, username, password, position')
            .ilike('username', escapeIlikePattern(userIn))
            .maybeSingle();

        if (error) {
            return showToast('Login Gagal', error.message || 'Gagal menghubungi server.', 'error');
        }
        if (!data) {
            return showToast('Login Gagal', 'Username tidak ditemukan.', 'error');
        }
        if (data.password !== passIn) {
            return showToast('Login Gagal', 'Password salah!', 'error');
        }

        const jabatan = String(data.position || '').toLowerCase();
        if (!ALLOWED_ROLES.includes(jabatan)) {
            return showToast('Akses Ditolak', 'Khusus Owner, HRD, atau Bendahara.', 'error');
        }

        const sessionData = { ...data };
        delete sessionData.password;
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessionData));

        await onAuthenticated(sessionData, 'Berhasil', `Selamat datang, ${sessionData.name}!`);
    });
}

function resetViewsAfterLogout() {
    // Reset Penilaian
    const evalContainer = document.getElementById('eval-logs-container');
    if (evalContainer) evalContainer.innerHTML = '';
    const unlistedContainer = document.getElementById('eval-unlisted-container');
    if (unlistedContainer) unlistedContainer.innerHTML = '';
    document.getElementById('loading-eval-unlisted')?.classList.add('hidden');
    document.getElementById('empty-eval-unlisted')?.classList.add('hidden');
    const scheduledSubBadge = document.getElementById('badge-eval-subtab-scheduled');
    if (scheduledSubBadge) scheduledSubBadge.innerText = '0';
    const unlistedSubBadge = document.getElementById('badge-eval-subtab-unlisted');
    if (unlistedSubBadge) unlistedSubBadge.innerText = '0';
    const unlistedCountLabel = document.getElementById('unlisted-task-count-label');
    if (unlistedCountLabel) unlistedCountLabel.innerText = '0 LAPORAN';
    const unlistedSummary = document.getElementById('eval-unlisted-summary');
    if (unlistedSummary) {
        unlistedSummary.innerHTML = '';
        unlistedSummary.classList.add('hidden');
    }
    if (typeof setUnlistedModeFilter === 'function') setUnlistedModeFilter('all', false);
    if (typeof setEvalSubTab === 'function') setEvalSubTab('scheduled', false);

    // Reset Tugas
    const tasksContainer = document.getElementById('tasks-container');
    if (tasksContainer) tasksContainer.innerHTML = '';
    const taskCount = document.getElementById('task-count');
    if (taskCount) taskCount.textContent = '0 TUGAS';
    const fab = document.getElementById('btn-fab-add');
    if (fab) {
        fab.disabled = true;
        fab.classList.add('opacity-0');
    }
    document.getElementById('select-helper')?.classList.remove('hidden');
    document.getElementById('empty-tasks')?.classList.add('hidden');

    // Reset Gaji
    const tableBody = document.getElementById('tableBody');
    if (tableBody) {
        tableBody.innerHTML = '<tr><td colspan="11" class="px-4 py-12 text-center text-slate-500">Pilih periode penggajian untuk memuat data.</td></tr>';
    }
    const summaryEl = document.getElementById('summaryTotalGaji');
    if (summaryEl) summaryEl.textContent = 'Rp 0';
    const labelPeriode = document.getElementById('labelPeriodeKeseluruhan');
    if (labelPeriode) labelPeriode.textContent = '-';
    document.getElementById('bottomBar')?.classList.add('translate-y-full');

    // Tutup modal yang mungkin masih terbuka
    closeTaskModal();
    closeKaryawanModal();
    closeModalOpsi();
    closeModalHapus();
    if (typeof closeHolidaysModal === 'function') closeHolidaysModal();
    if (typeof closeDeleteHolidayModal === 'function') closeDeleteHolidayModal();
    const holInfoEl = document.getElementById('payrollHolidayInfo');
    if (holInfoEl) { holInfoEl.classList.add('hidden'); holInfoEl.innerHTML = ''; }
}

function handleLogout() {
    cleanupEvalRealtime();
    if (typeof cleanupHolidayRealtime === 'function') {
        cleanupHolidayRealtime();
    }
    if (typeof cleanupPayrollRealtime === 'function') {
        cleanupPayrollRealtime();
    }
    resetAppState();
    resetViewsAfterLogout();

    localStorage.removeItem(SESSION_STORAGE_KEY);
    document.getElementById('loginView').classList.remove('hidden');
    document.getElementById('appView').classList.add('hidden');
    document.getElementById('loginUsername').value = '';
    document.getElementById('loginPassword').value = '';
    document.getElementById('userInfo').textContent = '';

    showToast('Sukses', 'Anda telah keluar.', 'success');
}
