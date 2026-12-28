// ==========================================
// SHARED HELPERS & UI UTILITIES
// ==========================================
const formatRp = (num) => new Intl.NumberFormat('id-ID').format(Number(num) || 0);

const parseCurrency = (val) => {
    if (val === null || val === undefined) return null;
    const digits = val.toString().replace(/\D/g, '');
    return digits === '' ? null : Number(digits);
};

const formatYMD = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Deterministik di semua browser/WebView (menggantikan toLocaleDateString('en-CA'))
const getTodayLocalStr = () => formatYMD(new Date());

function formatPeriodeLabel(periodeStr) {
    if (!periodeStr || !/^\d{4}-\d{2}$/.test(periodeStr)) return periodeStr || '-';
    const [year, month] = periodeStr.split('-').map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString('id-ID', {
        month: 'long',
        year: 'numeric'
    });
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeAttr(value) {
    return escapeHtml(value);
}

function escapeIlikePattern(value) {
    return String(value ?? '').replace(/[\\%_]/g, '\\$&');
}

function parseScheduleDays(scheduleDays) {
    if (Array.isArray(scheduleDays)) {
        return scheduleDays
            .map(d => parseInt(String(d).trim(), 10))
            .filter(n => !Number.isNaN(n) && n >= 0 && n <= 6);
    }
    if (typeof scheduleDays === 'string') {
        return scheduleDays
            .replace(/[{}]/g, '')
            .split(',')
            .map(s => s.trim())
            .filter(s => s !== '')
            .map(s => parseInt(s, 10))
            .filter(n => !Number.isNaN(n) && n >= 0 && n <= 6);
    }
    return [];
}

function normalizeTimeValue(timeStr) {
    if (!timeStr) return '';
    return String(timeStr).slice(0, 5);
}

function calculatePotonganPerAbsen(gajiPokok, hadir, absen, fallback = 0) {
    const totalHari = hadir + absen;
    return totalHari > 0 ? Math.floor((gajiPokok / totalHari) / 100) * 100 : fallback;
}

function applyCurrencyMask(inputEl, prevNumericVal, inputType) {
    const rawVal = inputEl.value;
    const cursor = inputEl.selectionStart || 0;
    let digitsBeforeCursor = rawVal.substring(0, cursor).replace(/\D/g, '').length;
    let cleanStr = rawVal.replace(/\D/g, '');
    let numericVal = cleanStr === '' ? '' : parseInt(cleanStr, 10);

    if (
        inputType === 'deleteContentBackward' &&
        numericVal === prevNumericVal &&
        cleanStr.length > 0 &&
        digitsBeforeCursor > 0
    ) {
        cleanStr = cleanStr.substring(0, digitsBeforeCursor - 1) + cleanStr.substring(digitsBeforeCursor);
        digitsBeforeCursor = Math.max(0, digitsBeforeCursor - 1);
        numericVal = cleanStr === '' ? '' : parseInt(cleanStr, 10);
    } else if (
        inputType === 'deleteContentForward' &&
        numericVal === prevNumericVal &&
        cleanStr.length > 0 &&
        digitsBeforeCursor < cleanStr.length
    ) {
        cleanStr = cleanStr.substring(0, digitsBeforeCursor) + cleanStr.substring(digitsBeforeCursor + 1);
        numericVal = cleanStr === '' ? '' : parseInt(cleanStr, 10);
    }

    const formattedVal = cleanStr !== '' ? formatRp(numericVal) : '';
    inputEl.value = formattedVal;

    let newCursor = 0;
    let digitCount = 0;
    for (let i = 0; i < formattedVal.length; i++) {
        if (digitCount === digitsBeforeCursor) break;
        if (/\d/.test(formattedVal[i])) digitCount++;
        newCursor = i + 1;
    }

    if (document.activeElement === inputEl) {
        inputEl.setSelectionRange(newCursor, newCursor);
    }

    return { numericVal, formattedVal };
}

function setInitialCurrencyVal(e) {
    const clean = e.target.value.replace(/\D/g, '');
    e.target.dataset.prevVal = clean === '' ? '' : String(parseInt(clean, 10));
}

function formatInputCurrency(e) {
    const input = e.target;
    const prev = input.dataset.prevVal !== undefined && input.dataset.prevVal !== ''
        ? parseInt(input.dataset.prevVal, 10)
        : '';
    const { numericVal } = applyCurrencyMask(input, prev, e.inputType);
    input.dataset.prevVal = numericVal === '' ? '' : String(numericVal);
}

function togglePasswordVisibility(inputId, btnEl) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';

    const icon = btnEl?.querySelector('i');
    if (icon) {
        icon.classList.toggle('fa-eye', !isPassword);
        icon.classList.toggle('fa-eye-slash', isPassword);
    }
}

function toggleModal(modalId, isOpen, resetFormId = null) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.toggle('hidden', !isOpen);
    if (!isOpen && resetFormId) {
        document.getElementById(resetFormId)?.reset();
    }
}

function showToast(param1, param2, param3) {
    let title = '';
    let message = '';
    let type = 'success';

    if (param3 !== undefined) {
        title = param1;
        message = param2;
        type = param3;
    } else {
        message = param1;
        type = param2 || 'success';
        title = type === 'success' ? 'Sukses' : (type === 'error' ? 'Error' : 'Info');
    }

    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    const bg = type === 'success' ? 'bg-emerald-600' : (type === 'error' ? 'bg-rose-600' : 'bg-slate-800');
    const icon = type === 'success'
        ? '<i class="fa-solid fa-check-circle"></i>'
        : (type === 'error' ? '<i class="fa-solid fa-triangle-exclamation"></i>' : '<i class="fa-solid fa-info-circle"></i>');

    toast.className = `p-3 ${bg} text-white rounded-xl shadow-xl transform transition-all duration-300 translate-y-[-100%] opacity-0 flex items-center gap-3`;
    toast.innerHTML = `
        <div class="text-xl shrink-0 opacity-90">${icon}</div>
        <div class="flex-1 min-w-0">
            <h4 class="font-bold text-[11px] uppercase tracking-wider opacity-90 leading-tight">${escapeHtml(title)}</h4>
            <p class="text-xs font-medium mt-0.5 leading-tight break-words">${escapeHtml(message)}</p>
        </div>
    `;

    container.appendChild(toast);
    requestAnimationFrame(() => {
        setTimeout(() => {
            toast.classList.remove('translate-y-[-100%]', 'opacity-0');
            toast.classList.add('translate-y-0', 'opacity-100');
        }, 10);
    });

    setTimeout(() => {
        toast.classList.remove('translate-y-0', 'opacity-100');
        toast.classList.add('translate-y-[-100%]', 'opacity-0');
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

async function withLoading(btnId, loadingText, action) {
    const btn = document.getElementById(btnId);
    if (!btn) return await action();

    const originalHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<div class="loader mr-2 inline-block border-white/30 border-t-white"></div> ${escapeHtml(loadingText)}`;
    btn.classList.add('opacity-80', 'cursor-not-allowed');

    try {
        return await action();
    } catch (err) {
        console.error(`Error pada aksi [${btnId}]:`, err);
        showToast('Error', err?.message || 'Terjadi kesalahan yang tidak diketahui.', 'error');
        return undefined;
    } finally {
        btn.disabled = false;
        btn.innerHTML = originalHtml;
        btn.classList.remove('opacity-80', 'cursor-not-allowed');
    }
}

function refreshIcons() {
    if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
        lucide.createIcons();
    }
}

function formatEvalDate(dateStr) {
    if (!dateStr) return '-';
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
    });
}

function formatEvalTimestamp(ts) {
    if (!ts) return '';
    // Normalisasi offset pendek (+00 -> +00:00) agar aman di Safari/iOS WebView
    const normalized = String(ts).trim().replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00');
    const dt = new Date(normalized);
    if (Number.isNaN(dt.getTime())) return String(ts);
    const tgl = dt.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
    const jam = dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false }).replace('.', ':');
    return `${tgl}, ${jam}`;
}
