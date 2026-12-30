// ==========================================
// NAVIGASI TAB & AUTENTIKASI
// ==========================================
const TAB_META = {
    penilaian: {
        title: 'Penilaian Kinerja',
        subtitle: 'Pantau tugas terjadwal & laporan pekerjaan belum terdaftar'
    },
    tugas: {
        title: 'Manajemen Tugas',
        subtitle: 'Kelola daftar tugas rutin & sekali pakai per karyawan'
    },
    gaji: {
        title: 'Hitung Gaji',
        subtitle: 'Rekap kehadiran, lembur, potongan & slip gaji karyawan'
    },
    karyawan: {
        title: 'Karyawan',
        subtitle: 'Tambah, perbarui, dan kelola daftar karyawan aktif'
    },
    libur: {
        title: 'Hari Libur',
        subtitle: 'Kelola libur nasional, cuti bersama, dan libur khusus selain Minggu'
    }
};

function getUserInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'HR';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
}

function updateHeaderDateWita() {
    const el = document.getElementById('headerDatePill');
    if (!el) return;
    try {
        el.textContent = new Intl.DateTimeFormat('id-ID', {
            timeZone: 'Asia/Makassar',
            weekday: 'short',
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        }).format(new Date());
    } catch (e) {
        el.textContent = '';
    }
}

function openSidebar() {
    const sidebar = document.getElementById('appSidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    if (sidebar) sidebar.classList.remove('-translate-x-full');
    if (backdrop) backdrop.classList.remove('hidden');
}

function closeSidebar() {
    const sidebar = document.getElementById('appSidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    if (sidebar) sidebar.classList.add('-translate-x-full');
    if (backdrop) backdrop.classList.add('hidden');
}

function toggleSidebar() {
    const sidebar = document.getElementById('appSidebar');
    if (!sidebar) return;
    if (sidebar.classList.contains('-translate-x-full')) {
        openSidebar();
    } else {
        closeSidebar();
    }
}

if (typeof window !== 'undefined' && !window.__hrisSidebarKeyBound) {
    window.__hrisSidebarKeyBound = true;
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeSidebar();
    });
}

function switchTab(tab) {
    if (!TAB_KEYS.includes(tab)) return;

    TAB_KEYS.forEach(key => {
        const viewEl = document.getElementById(`${key}-view`);
        const tabEl = document.getElementById(`tab-${key}`);
        if (!viewEl || !tabEl) return;

        const isActive = key === tab;
        viewEl.classList.toggle('hidden', !isActive);
        tabEl.classList.toggle('is-active', isActive);
        tabEl.setAttribute('aria-current', isActive ? 'page' : 'false');
    });

    const meta = TAB_META[tab];
    const titleEl = document.getElementById('activePageTitle');
    const subEl = document.getElementById('activePageSubtitle');
    if (meta && titleEl) titleEl.textContent = meta.title;
    if (meta && subEl) subEl.textContent = meta.subtitle;

    const scrollArea = document.getElementById('mainScrollArea');
    if (scrollArea) scrollArea.scrollTop = 0;

    closeSidebar();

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
    if (tab === 'karyawan' && appState.currentUser) {
        if (typeof handleKaryawanTabActivated === 'function') {
            handleKaryawanTabActivated();
        }
    }
    if (tab === 'libur' && appState.currentUser) {
        if (typeof handleHolidaysTabActivated === 'function') {
            handleHolidaysTabActivated();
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
    const userInfoEl = document.getElementById('userInfo');
    if (userInfoEl) userInfoEl.textContent = user.name || '-';
    const roleBadgeEl = document.getElementById('userRoleBadge');
    if (roleBadgeEl) roleBadgeEl.textContent = user.position || '';
    const avatarEl = document.getElementById('userAvatarInitials');
    if (avatarEl) avatarEl.textContent = getUserInitials(user.name);
    const mobileBrandEl = document.getElementById('mobileBrandName');
    if (mobileBrandEl && typeof ACTIVE_PROJECT !== 'undefined') {
        mobileBrandEl.textContent = ACTIVE_PROJECT.brandName;
    }
    updateHeaderDateWita();
    closeSidebar();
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
    closeSidebar();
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
        tableBody.innerHTML = '<tr><td colspan="4" class="px-4 py-12 text-center text-slate-500">Pilih periode penggajian untuk memuat data.</td></tr>';
    }
    const summaryEl = document.getElementById('summaryTotalGaji');
    if (summaryEl) summaryEl.textContent = 'Rp 0';
    const labelPeriode = document.getElementById('labelPeriodeKeseluruhan');
    if (labelPeriode) labelPeriode.textContent = '-';
    document.getElementById('bottomBar')?.classList.add('translate-y-full');

    // Tutup modal & reset tampilan halaman pengelolaan
    closeTaskModal();
    if (typeof resetKaryawanViewAfterLogout === 'function') {
        resetKaryawanViewAfterLogout();
    } else if (typeof closeKaryawanModal === 'function') {
        closeKaryawanModal();
    }
    closeModalOpsi();
    closeModalHapus();
    if (typeof resetHolidaysViewAfterLogout === 'function') {
        resetHolidaysViewAfterLogout();
    } else if (typeof closeHolidaysModal === 'function') {
        closeHolidaysModal();
    }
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

    closeSidebar();
    localStorage.removeItem(SESSION_STORAGE_KEY);
    document.getElementById('loginView').classList.remove('hidden');
    document.getElementById('appView').classList.add('hidden');
    document.getElementById('loginUsername').value = '';
    document.getElementById('loginPassword').value = '';
    const userInfoEl = document.getElementById('userInfo');
    if (userInfoEl) userInfoEl.textContent = '';
    const roleBadgeEl = document.getElementById('userRoleBadge');
    if (roleBadgeEl) roleBadgeEl.textContent = '';
    const avatarEl = document.getElementById('userAvatarInitials');
    if (avatarEl) avatarEl.textContent = 'HR';

    showToast('Sukses', 'Anda telah keluar.', 'success');
}
