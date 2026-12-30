// ==========================================
// KONFIGURASI MULTI-SUPABASE, KONSTANTA & STATE
// ==========================================
const SUPABASE_PROJECTS = {
    vip: {
        id: 'vip',
        brandName: 'HRIS VIP',
        pageTitle: 'HRIS & Tugas VIP',
        pdfTitle: 'Laporan Rincian Gaji Karyawan VIP',
        pdfFilePrefix: 'Rincian_Gaji_VIP',
        hostnames: ['hrisvip.vercel.app', 'viprinting.github.io'],
        url: 'https://tigszfvmbpvznotykryx.supabase.co',
        anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRpZ3N6ZnZtYnB2em5vdHlrcnl4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM3MzQwMjcsImV4cCI6MjA5OTMxMDAyN30.O0-y9FI_sikkPVig2XNDJ_zlTnfJZv-hRirPurs8yQc'
    },
    blimi: {
        id: 'blimi',
        brandName: 'HRIS BLIMI',
        pageTitle: 'HRIS & Tugas BLIMI',
        pdfTitle: 'Laporan Rincian Gaji Karyawan BLIMI',
        pdfFilePrefix: 'Rincian_Gaji_BLIMI',
        hostnames: ['hrisblimi.vercel.app'],
        url: 'https://ymyxlaunlfdpbovidatw.supabase.co',
        anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlteXhsYXVubGZkcGJvdmlkYXR3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM3NjkwOTAsImV4cCI6MjA5OTM0NTA5MH0.3Gji3wGmjQt_J5BfaELGz_-VT4MY39H6G1V7PyDCI90'
    }
};

const DEFAULT_PROJECT_ID = 'vip';

function resolveActiveProject() {
    const host = (window.location.hostname || '').toLowerCase();
    for (const proj of Object.values(SUPABASE_PROJECTS)) {
        if (proj.hostnames.includes(host)) {
            return proj;
        }
    }

    // Khusus localhost / preview Vercel, izinkan ?project=vip|blimi untuk pengujian
    const isLocalOrPreview =
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '' ||
        host.endsWith('.vercel.app');

    if (isLocalOrPreview) {
        const params = new URLSearchParams(window.location.search);
        const qp = (params.get('project') || '').trim().toLowerCase();
        if (qp && SUPABASE_PROJECTS[qp]) {
            return SUPABASE_PROJECTS[qp];
        }
    }

    return SUPABASE_PROJECTS[DEFAULT_PROJECT_ID];
}

const ACTIVE_PROJECT = resolveActiveProject();

function isProjectConfigured(project) {
    const url = String(project?.url || '').trim().replace(/\/+$/, '');
    const key = String(project?.anonKey || '').trim();
    return (
        /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) &&
        key.length >= 20 &&
        !/^ISI_/i.test(key) &&
        !/^sb_secret_/i.test(key)
    );
}

const SUPABASE_CONFIG = {
    url: String(ACTIVE_PROJECT.url || '').trim().replace(/\/+$/, ''),
    anonKey: String(ACTIVE_PROJECT.anonKey || '').trim()
};

const IS_SUPABASE_CONFIGURED = isProjectConfigured(ACTIVE_PROJECT);

const supabaseClient = (
    IS_SUPABASE_CONFIGURED &&
    window.supabase &&
    typeof window.supabase.createClient === 'function'
)
    ? window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, {
          auth: {
              persistSession: false,
              autoRefreshToken: false,
              detectSessionInUrl: false,
              storageKey: `hris-auth-${ACTIVE_PROJECT.id}`
          }
      })
    : null;

const ALLOWED_ROLES = ['bendahara', 'hrd', 'owner'];
const TAB_KEYS = ['penilaian', 'tugas', 'gaji', 'karyawan', 'libur'];
const SESSION_STORAGE_KEY = `hris_session_${ACTIVE_PROJECT.id}`;

const HARI_OPTIONS = [
    { val: 1, label: 'Senin' },
    { val: 2, label: 'Selasa' },
    { val: 3, label: 'Rabu' },
    { val: 4, label: 'Kamis' },
    { val: 5, label: 'Jumat' },
    { val: 6, label: 'Sabtu' },
    { val: 0, label: 'Minggu (Libur)', fullWidth: true }
];

const DAY_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function createInitialState() {
    return {
        currentUser: null,
        allEmployees: [],
        evalEmployeeMap: {},

        // HRIS & Gaji
        cachedPayroll: [],
        cachedDraft: [],
        currentData: {},
        currentPeriode: '',
        expandedNoid: null,
        selectedEmployeeInfo: { noid: null, nama: null },
        payrollRealtimeSubscription: null,
        payrollRealtimeTimer: null,
        payrollNotifyTimer: null,
        payrollRequestSeq: 0,
        payrollDirty: false,
        payrollPendingRefresh: false,
        payrollPendingPeriods: [],
        payrollRealtimeStatus: 'idle',
        isSavingPayroll: false,
        lastPayrollLocalWriteAt: 0,

        // Manajemen Tugas
        currentTasks: [],
        selectedEmployeeIdTugas: null,
        taskRequestSeq: 0,

        // Penilaian Kinerja
        currentEvalLogs: [],
        currentEvalStatusFilter: 'all',
        currentEvalSubTab: 'scheduled',
        evalRealtimeSubscription: null,
        evalRealtimeTimer: null,
        evalTaskTypeMap: {},
        evalRequestSeq: 0,

        // Laporan Pekerjaan Belum Terdaftar (public.unlisted_task_logs)
        currentUnlistedTaskLogs: [],
        unlistedTaskError: null,
        unlistedTaskRequestSeq: 0,
        unlistedTaskRealtimeTimer: null,

        // Hari Libur (public.holidays)
        holidays: [],
        holidaysLoaded: false,
        holidaysLoading: false,
        pendingDeleteHolidayId: null,
        holidayRealtimeSubscription: null,
        holidayRealtimeTimer: null,

        // Penjaga agar event listener tidak ganda saat logout-login ulang
        eventsBound: false,
        payrollVisibilityBound: false
    };
}

const appState = createInitialState();

function resetAppState() {
    const keepEventsBound = appState.eventsBound;
    const keepPayrollVisibilityBound = appState.payrollVisibilityBound;
    Object.assign(appState, createInitialState(), {
        eventsBound: keepEventsBound,
        payrollVisibilityBound: keepPayrollVisibilityBound
    });
}
