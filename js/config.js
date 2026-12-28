// ==========================================
// KONFIGURASI SUPABASE, KONSTANTA & STATE
// ==========================================
const SUPABASE_CONFIG = {
    url: 'https://tigszfvmbpvznotykryx.supabase.co',
    anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRpZ3N6ZnZtYnB2em5vdHlrcnl4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM3MzQwMjcsImV4cCI6MjA5OTMxMDAyN30.O0-y9FI_sikkPVig2XNDJ_zlTnfJZv-hRirPurs8yQc'
};

const supabaseClient = (window.supabase && typeof window.supabase.createClient === 'function')
    ? window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey)
    : null;

const ALLOWED_ROLES = ['bendahara', 'hrd', 'owner'];
const TAB_KEYS = ['penilaian', 'tugas', 'gaji'];
const SESSION_STORAGE_KEY = 'hris_session';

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

        // Manajemen Tugas
        currentTasks: [],
        selectedEmployeeIdTugas: null,
        taskRequestSeq: 0,

        // Penilaian Kinerja
        currentEvalLogs: [],
        currentEvalStatusFilter: 'all',
        evalRealtimeSubscription: null,
        evalRealtimeTimer: null,
        evalTaskTypeMap: {},
        evalRequestSeq: 0,

        // Penjaga agar event listener tidak ganda saat logout-login ulang
        eventsBound: false
    };
}

const appState = createInitialState();

function resetAppState() {
    const keepEventsBound = appState.eventsBound;
    Object.assign(appState, createInitialState(), { eventsBound: keepEventsBound });
}
