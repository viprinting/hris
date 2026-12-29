// ==========================================
// MODUL: HITUNG GAJI (HRIS)
// ==========================================
async function initAppHRIS() {
    const today = new Date();
    // Gunakan tanggal 1 agar tidak overflow di tanggal 29-31 (mis. 31 Maret -> 3 Maret)
    const prevMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    document.getElementById('periodeInput').value =
        `${prevMonth.getFullYear()}-${String(prevMonth.getMonth() + 1).padStart(2, '0')}`;

    document.getElementById('loadingOverlay').classList.remove('hidden');
    await handlePeriodeChange();
}

async function handlePeriodeChange() {
    const periode = document.getElementById('periodeInput').value;
    if (!periode) return;

    appState.currentPeriode = periode;
    document.getElementById('loadingOverlay').classList.remove('hidden');

    try {
        const [resGaji, resDraft] = await Promise.all([
            supabaseClient.from('gaji').select('*').eq('periode', periode),
            supabaseClient.from('gaji_edit').select('*').eq('periode', periode)
        ]);

        if (resGaji.error) throw resGaji.error;
        if (resDraft.error) throw resDraft.error;

        appState.cachedPayroll = resGaji.data || [];
        appState.cachedDraft = resDraft.data || [];

        const checkAllEl = document.getElementById('checkAll');
        if (checkAllEl) checkAllEl.checked = false;

        processAndRenderData();
    } catch (err) {
        showToast('Error', err.message || 'Gagal memuat data penggajian.', 'error');
    } finally {
        document.getElementById('loadingOverlay').classList.add('hidden');
    }
}

function handleKaryawanChange() {
    processAndRenderData();
}

function toggleAccordion(noid) {
    appState.expandedNoid = appState.expandedNoid === noid ? null : noid;

    document.querySelectorAll('.detail-row').forEach(row => row.classList.add('hidden'));
    document.querySelectorAll('.chevron-icon').forEach(icon => icon.classList.remove('rotate-180'));

    if (appState.expandedNoid) {
        document.getElementById(`detail-${appState.expandedNoid}`)?.classList.remove('hidden');
        document.getElementById(`chevron-${appState.expandedNoid}`)?.classList.add('rotate-180');
    }
}

function processAndRenderData() {
    const periodeText = formatPeriodeLabel(appState.currentPeriode);
    const labelKeseluruhan = document.getElementById('labelPeriodeKeseluruhan');
    if (labelKeseluruhan) labelKeseluruhan.textContent = periodeText;
    const saveLabel = document.getElementById('savePeriodeLabel');
    if (saveLabel) saveLabel.textContent = periodeText;

    if (appState.allEmployees.length === 0) {
        appState.currentData = {};
        renderTable();
        return;
    }

    const selectedNoid = document.getElementById('karyawanSelect').value;
    const usersToDisplay = selectedNoid === 'all'
        ? appState.allEmployees
        : appState.allEmployees.filter(u => String(u.noid) === String(selectedNoid));

    const pastDataMap = Object.fromEntries(appState.cachedPayroll.map(p => [String(p.noid), p]));
    const draftDataMap = Object.fromEntries(appState.cachedDraft.map(d => [String(d.noid), d]));

    appState.currentData = {};

    usersToDisplay.forEach(u => {
        const key = String(u.noid);
        const saved = pastDataMap[key];
        const draft = draftDataMap[key];
        const isLocked = Boolean(saved && saved.total_gaji !== null && saved.total_gaji !== undefined);
        const isDraft = !isLocked && Boolean(draft);
        const source = isLocked ? saved : (isDraft ? draft : null);

        const kehadiran = source && source.total_kehadiran !== null && source.total_kehadiran !== undefined
            ? Number(source.total_kehadiran)
            : '';
        const absen = source && source.absen_izin !== null && source.absen_izin !== undefined
            ? Number(source.absen_izin)
            : '';
        const lembur = source && source.lembur !== null && source.lembur !== undefined
            ? Number(source.lembur)
            : '';
        const bonus = source && source.bonus !== null && source.bonus !== undefined
            ? Number(source.bonus)
            : '';
        const gajiPokok = isLocked ? Number(saved.gaji_pokok) : Number(u.gajiPokokBase);

        const calcKehadiran = kehadiran === '' ? 0 : Number(kehadiran);
        const calcAbsen = absen === '' ? 0 : Number(absen);
        const calcLembur = lembur === '' ? 0 : Number(lembur);
        const calcBonus = bonus === '' ? 0 : Number(bonus);

        // Rumus prorata sesuai sistem: floor((gajiPokok / (hadir + absen)) / 100) * 100
        const potonganPerAbsen = calculatePotonganPerAbsen(gajiPokok, calcKehadiran, calcAbsen, 0);
        const totalPotongan = isLocked ? Number(saved.potongan) : (potonganPerAbsen * calcAbsen);
        const totalGaji = isLocked ? Number(saved.total_gaji) : (gajiPokok + calcLembur + calcBonus - totalPotongan);

        appState.currentData[key] = {
            id: source ? source.id : null,
            noid: u.noid,
            nama: u.nama,
            bonusKehadiranBase: Number(u.bonusKehadiranBase) || 0,
            potonganBase: potonganPerAbsen,
            kehadiran,
            absen,
            lembur,
            gajiPokok,
            bonus,
            totalPotongan,
            totalGaji,
            isLocked,
            isDraft
        };
    });

    renderTable();
    document.getElementById('bottomBar').classList.remove('translate-y-full');
}

function toggleCheckAll(source) {
    document.querySelectorAll('.row-checkbox:not(:disabled)').forEach(cb => {
        cb.checked = source.checked;
    });
}

function syncCheckAllState() {
    const checkAll = document.getElementById('checkAll');
    if (!checkAll) return;
    const boxes = Array.from(document.querySelectorAll('.row-checkbox:not(:disabled)'));
    checkAll.checked = boxes.length > 0 && boxes.every(cb => cb.checked);
}

function buildSalaryInput(row, field, type, extraCls, placeholder, value) {
    const baseInputCls = 'table-input w-full px-2 py-1 border rounded outline-none transition tabular-nums';
    const stateCls = row.isLocked
        ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
        : 'border-slate-300 focus:ring-1 focus:ring-blue-500 bg-white placeholder-slate-300';
    const numericAttrs = type === 'number' ? 'type="number" min="0"' : 'type="text" inputmode="numeric"';

    return `<input ${numericAttrs} placeholder="${escapeAttr(placeholder)}" data-id="${escapeAttr(row.noid)}" data-field="${field}" value="${escapeAttr(value)}" class="${baseInputCls} ${stateCls} ${extraCls}" ${row.isLocked ? 'disabled' : ''}>`;
}

function renderTable() {
    const tbody = document.getElementById('tableBody');
    tbody.innerHTML = '';

    const rows = Object.values(appState.currentData);
    if (rows.length === 0) {
        tbody.innerHTML = '<tr><td colspan="11" class="px-4 py-12 text-center text-slate-500">Tidak ada data karyawan aktif.</td></tr>';
        updateTotalGajiKeseluruhan();
        return;
    }

    rows.forEach(row => {
        const safeNoid = escapeAttr(row.noid);
        const safeNama = escapeHtml(row.nama);

        const badge = row.isLocked
            ? '<span class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-green-100 text-green-700 mt-1 border border-green-200">Terbit</span>'
            : row.isDraft
            ? '<span class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-100 text-amber-700 mt-1 border border-amber-200">Draft</span>'
            : '';

        const lemburFormatted = row.lembur !== '' ? formatRp(row.lembur) : '';
        const bonusFormatted = row.bonus !== '' ? formatRp(row.bonus) : '';
        const bonusPlaceholder = formatRp(row.bonusKehadiranBase);
        const totalColor = row.isLocked ? 'text-slate-500' : 'text-blue-700';

        const tr = document.createElement('tr');
        tr.className = 'hover:bg-slate-50 transition cursor-pointer md:cursor-auto border-b border-slate-100 md:border-none';
        tr.onclick = () => {
            if (window.innerWidth < 768) toggleAccordion(String(row.noid));
        };

        tr.innerHTML = `
            <td class="px-3 py-3 text-center border-b border-slate-100 md:border-none" onclick="event.stopPropagation()">
                <input type="checkbox" onchange="syncCheckAllState()" class="row-checkbox w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50" value="${safeNoid}" ${row.isLocked ? 'disabled' : ''}>
            </td>
            <td class="px-3 py-3 text-slate-700 tabular-nums whitespace-nowrap">${escapeHtml(row.noid)}</td>
            <td class="px-3 py-3">
                <div class="flex justify-between items-center">
                    <div>
                        <div class="font-medium text-slate-900">${safeNama}</div>
                        ${badge}
                    </div>
                    <div class="flex items-center gap-2">
                        <button type="button" onclick="event.stopPropagation(); openModalOpsi('${safeNoid}')" class="text-slate-500 hover:bg-slate-200 hover:text-slate-800 p-1.5 rounded-lg transition" title="Opsi" aria-label="Opsi karyawan ${escapeAttr(row.nama)}">
                            <i class="fa-solid fa-ellipsis-vertical"></i>
                        </button>
                        <svg id="chevron-${safeNoid}" class="chevron-icon w-5 h-5 text-slate-400 md:hidden transition-transform duration-200" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
                    </div>
                </div>
            </td>
            <td class="hidden md:table-cell px-2 py-3">${buildSalaryInput(row, 'kehadiran', 'number', 'text-center', '-', row.kehadiran)}</td>
            <td class="hidden md:table-cell px-2 py-3">${buildSalaryInput(row, 'absen', 'number', 'text-center', '-', row.absen)}</td>
            <td class="hidden md:table-cell px-3 py-3 text-right whitespace-nowrap"><span class="block text-right text-slate-700 py-1 font-medium tabular-nums whitespace-nowrap">Rp ${formatRp(row.gajiPokok)}</span></td>
            <td class="hidden md:table-cell px-2 py-3">${buildSalaryInput(row, 'lembur', 'text', 'text-right', '-', lemburFormatted)}</td>
            <td class="hidden md:table-cell px-2 py-3">${buildSalaryInput(row, 'bonus', 'text', 'text-right', bonusPlaceholder, bonusFormatted)}</td>
            <td class="hidden md:table-cell px-3 py-3 text-right whitespace-nowrap"><span class="block text-right text-slate-700 py-1 font-medium tabular-nums whitespace-nowrap potongan-base-label-${safeNoid}">Rp ${formatRp(row.potonganBase)}</span></td>
            <td class="hidden md:table-cell px-3 py-3 text-right whitespace-nowrap"><span class="block text-right text-red-600 font-medium py-1 tabular-nums whitespace-nowrap total-potongan-label-${safeNoid}">Rp ${formatRp(row.totalPotongan)}</span></td>
            <td class="hidden md:table-cell px-4 py-3 text-right font-bold tabular-nums whitespace-nowrap ${totalColor} total-label-${safeNoid}">Rp ${formatRp(row.totalGaji)}</td>
        `;
        tbody.appendChild(tr);

        const trDetail = document.createElement('tr');
        trDetail.id = `detail-${row.noid}`;
        trDetail.className = 'detail-row hidden md:hidden bg-slate-100/60 shadow-inner border-b border-slate-200';
        trDetail.innerHTML = `
            <td colspan="11" class="px-4 py-4">
                <div class="flex flex-col gap-3">
                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <label class="block text-xs font-medium text-slate-500 mb-1">Hadir</label>
                            ${buildSalaryInput(row, 'kehadiran', 'number', '', '-', row.kehadiran)}
                        </div>
                        <div>
                            <label class="block text-xs font-medium text-slate-500 mb-1">Absen/Izin</label>
                            ${buildSalaryInput(row, 'absen', 'number', '', '-', row.absen)}
                        </div>
                    </div>
                    <div>
                        <label class="block text-xs font-medium text-slate-500 mb-1">Gaji Pokok</label>
                        <div class="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded text-slate-700 font-medium text-sm tabular-nums whitespace-nowrap">Rp ${formatRp(row.gajiPokok)}</div>
                    </div>
                    <div>
                        <label class="block text-xs font-medium text-slate-500 mb-1">Lembur (Rp)</label>
                        ${buildSalaryInput(row, 'lembur', 'text', '', '-', lemburFormatted)}
                    </div>
                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <label class="block text-xs font-medium text-slate-500 mb-1">Bonus (Rp)</label>
                            ${buildSalaryInput(row, 'bonus', 'text', '', bonusPlaceholder, bonusFormatted)}
                        </div>
                        <div>
                            <label class="block text-xs font-medium text-slate-500 mb-1">Pot. Base</label>
                            <div class="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded text-slate-700 font-medium text-sm tabular-nums whitespace-nowrap potongan-base-label-${safeNoid}">Rp ${formatRp(row.potonganBase)}</div>
                        </div>
                    </div>
                    <div>
                        <label class="block text-xs font-medium text-slate-500 mb-1">Total Potongan</label>
                        <div class="px-2 py-1.5 bg-red-50 border border-red-100 rounded text-red-600 font-medium text-sm tabular-nums whitespace-nowrap total-potongan-label-${safeNoid}">Rp ${formatRp(row.totalPotongan)}</div>
                    </div>
                    <div class="flex justify-between items-center mt-2 pt-3 border-t border-slate-200">
                        <span class="text-sm font-semibold text-slate-700">Total Gaji:</span>
                        <span class="font-bold text-lg tabular-nums whitespace-nowrap ${totalColor} total-label-${safeNoid}">Rp ${formatRp(row.totalGaji)}</span>
                    </div>
                </div>
            </td>
        `;
        tbody.appendChild(trDetail);
    });

    document.querySelectorAll('.table-input:not([disabled])').forEach(input => {
        input.addEventListener('input', handleInputChange);
    });
    updateTotalGajiKeseluruhan();
}

function updateTotalGajiKeseluruhan() {
    const total = Object.values(appState.currentData).reduce((sum, row) => sum + (Number(row.totalGaji) || 0), 0);
    const summaryEl = document.getElementById('summaryTotalGaji');
    if (summaryEl) summaryEl.textContent = `Rp ${formatRp(total)}`;
}

function handleInputChange(e) {
    const noid = e.target.getAttribute('data-id');
    const field = e.target.getAttribute('data-field');
    const row = appState.currentData[noid];
    if (!row) return;

    let rawVal = e.target.value;
    let numericVal;

    if (field === 'lembur' || field === 'bonus') {
        const masked = applyCurrencyMask(e.target, row[field], e.inputType);
        numericVal = masked.numericVal;
        rawVal = masked.formattedVal;
    } else {
        if (rawVal === '') {
            numericVal = '';
        } else {
            const parsed = parseInt(rawVal, 10);
            numericVal = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
            rawVal = String(numericVal);
            if (e.target.value !== rawVal) e.target.value = rawVal;
        }
    }

    row[field] = numericVal;

    // Sinkronisasi input desktop dan accordion mobile
    document.querySelectorAll(`input[data-id="${CSS.escape(noid)}"][data-field="${field}"]`).forEach(el => {
        if (el !== e.target && el.value !== rawVal) el.value = rawVal;
    });

    const numKehadiran = row.kehadiran === '' ? 0 : Number(row.kehadiran);
    const numAbsen = row.absen === '' ? 0 : Number(row.absen);
    const numLembur = row.lembur === '' ? 0 : Number(row.lembur);
    const numGajiPokok = Number(row.gajiPokok) || 0;
    const numBonus = Number(row.bonus) || 0;

    if (field === 'absen' || field === 'kehadiran') {
        const potonganPerAbsen = calculatePotonganPerAbsen(numGajiPokok, numKehadiran, numAbsen, 0);
        row.potonganBase = potonganPerAbsen;
        row.totalPotongan = potonganPerAbsen * numAbsen;

        const escapedNoid = CSS.escape(noid);
        document.querySelectorAll(`.potongan-base-label-${escapedNoid}`).forEach(el => {
            el.textContent = `Rp ${formatRp(potonganPerAbsen)}`;
        });
        document.querySelectorAll(`.total-potongan-label-${escapedNoid}`).forEach(el => {
            el.textContent = `Rp ${formatRp(row.totalPotongan)}`;
        });
    }

    row.totalGaji = numGajiPokok + numLembur + numBonus - (Number(row.totalPotongan) || 0);
    document.querySelectorAll(`.total-label-${CSS.escape(noid)}`).forEach(el => {
        el.textContent = `Rp ${formatRp(row.totalGaji)}`;
    });
    updateTotalGajiKeseluruhan();
}

function buildPayrollDraftPayload(row) {
    return {
        noid: row.noid,
        nama: row.nama,
        periode: appState.currentPeriode,
        total_kehadiran: Number(row.kehadiran) || 0,
        absen_izin: Number(row.absen) || 0,
        lembur: Number(row.lembur) || 0,
        bonus: Number(row.bonus) || 0,
        potongan: Number(row.totalPotongan) || 0,
        total_gaji: Number(row.totalGaji) || 0
    };
}

async function saveData() {
    const dataToSave = Object.values(appState.currentData).filter(
        row => row.kehadiran !== '' && row.absen !== '' && !row.isLocked
    );
    if (dataToSave.length === 0) {
        return showToast('Tidak ada data yang perlu disimpan sementara.', 'error');
    }

    await withLoading('btnSimpan', 'Menyimpan...', async () => {
        // Update draft yang sudah ada berdasarkan ID & insert yang baru (lebih aman daripada delete-lalu-insert)
        const existingRows = dataToSave.filter(row => row.isDraft && row.id !== null && row.id !== undefined);
        const newPayloads = dataToSave
            .filter(row => !(row.isDraft && row.id !== null && row.id !== undefined))
            .map(buildPayrollDraftPayload);

        for (const row of existingRows) {
            const payload = buildPayrollDraftPayload(row);
            const { data: updated, error: updErr } = await supabaseClient
                .from('gaji_edit')
                .update(payload)
                .eq('id', row.id)
                .select('id');

            if (updErr) throw updErr;
            if (!updated || updated.length === 0) {
                newPayloads.push(payload);
            }
        }

        if (newPayloads.length > 0) {
            const { error: insErr } = await supabaseClient.from('gaji_edit').insert(newPayloads);
            if (insErr) throw insErr;
        }

        showToast(`Berhasil menyimpan ${dataToSave.length} data ke Draft Sementara!`, 'success');
        await handlePeriodeChange();
    });
}

async function terbitkanData() {
    const checkedBoxes = document.querySelectorAll('.row-checkbox:checked');
    if (checkedBoxes.length === 0) {
        return showToast('Pilih minimal satu karyawan untuk diterbitkan!', 'error');
    }

    const selectedNoids = Array.from(checkedBoxes).map(cb => String(cb.value));
    const eligibleRows = selectedNoids
        .map(noid => appState.currentData[noid])
        .filter(row => row && !row.isLocked && row.kehadiran !== '' && row.absen !== '');

    if (eligibleRows.length === 0) {
        return showToast('Gagal: Pastikan kolom Hadir dan Absen sudah diisi.', 'error');
    }

    const skippedCount = selectedNoids.length - eligibleRows.length;
    const confirmMsg = skippedCount > 0
        ? `Terbitkan ${eligibleRows.length} data gaji? (${skippedCount} karyawan dilewati karena Hadir/Absen belum lengkap.) Data yang terbit akan dikunci permanen.`
        : `Terbitkan ${eligibleRows.length} data gaji periode ${formatPeriodeLabel(appState.currentPeriode)}? Data yang terbit akan dikunci permanen.`;

    if (!confirm(confirmMsg)) return;

    await withLoading('btnTerbitkan', 'Proses...', async () => {
        const dataToPublish = eligibleRows.map(row => ({
            noid: row.noid,
            nama: row.nama,
            periode: appState.currentPeriode,
            total_kehadiran: Number(row.kehadiran) || 0,
            absen_izin: Number(row.absen) || 0,
            gaji_pokok: Number(row.gajiPokok) || 0,
            lembur: Number(row.lembur) || 0,
            bonus: Number(row.bonus) || 0,
            potongan: Number(row.totalPotongan) || 0,
            total_gaji: Number(row.totalGaji) || 0
        }));

        // Hapus draft HANYA untuk karyawan yang benar-benar diterbitkan
        const publishedNoids = dataToPublish.map(d => d.noid);

        const { error: insErr } = await supabaseClient.from('gaji').insert(dataToPublish);
        if (insErr) throw insErr;

        const { error: delDraftErr } = await supabaseClient
            .from('gaji_edit')
            .delete()
            .in('noid', publishedNoids)
            .eq('periode', appState.currentPeriode);

        if (delDraftErr) {
            showToast('Peringatan', 'Gaji berhasil diterbitkan, tetapi draft lama gagal dihapus: ' + delDraftErr.message, 'info');
        } else {
            const extraInfo = skippedCount > 0 ? ` (${skippedCount} dilewati)` : '';
            showToast(`Berhasil menerbitkan ${dataToPublish.length} data gaji!${extraInfo}`, 'success');
        }

        await handlePeriodeChange();
    });
}

function downloadPDF() {
    if (Object.keys(appState.currentData).length === 0) {
        return showToast('Tidak ada data gaji untuk di-download!', 'error');
    }
    if (!window.jspdf || !window.jspdf.jsPDF) {
        return showToast('Error', 'Library PDF belum termuat. Periksa koneksi internet Anda.', 'error');
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('p', 'pt', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    let startY = 50;

    doc.setFontSize(16);
    doc.setFont(undefined, 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(ACTIVE_PROJECT.pdfTitle, pageWidth / 2, startY, { align: 'center' });

    startY += 20;
    doc.setFontSize(11);
    doc.setFont(undefined, 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`Periode: ${formatPeriodeLabel(appState.currentPeriode)}`, pageWidth / 2, startY, { align: 'center' });

    startY += 15;
    doc.setFont(undefined, 'bold');
    doc.setTextColor(29, 78, 216);
    doc.text(`Grand Total: ${document.getElementById('summaryTotalGaji').innerText}`, pageWidth / 2, startY, { align: 'center' });
    startY += 30;

    Object.values(appState.currentData).forEach((row, index) => {
        if (startY > pageHeight - 180) {
            doc.addPage();
            startY = 50;
        }

        doc.setFillColor(241, 245, 249);
        doc.rect(40, startY, pageWidth - 80, 22, 'F');
        doc.setFontSize(11);
        doc.setFont(undefined, 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(`${index + 1}. ${row.nama} (ID: ${row.noid})`, 48, startY + 15);
        startY += 40;

        const leftX = 50;
        const leftValX = 140;
        const rightX = 320;
        const rightValX = 410;

        doc.setFontSize(10);
        doc.setFont(undefined, 'normal');
        doc.setTextColor(71, 85, 105);

        doc.text('Kehadiran', leftX, startY);
        doc.text(`: ${row.kehadiran === '' ? '0' : row.kehadiran} Hari`, leftValX, startY);
        doc.text('Absen/Izin', rightX, startY);
        doc.text(`: ${row.absen === '' ? '0' : row.absen} Hari`, rightValX, startY);
        startY += 20;

        doc.text('Gaji Pokok', leftX, startY);
        doc.text(`: Rp ${formatRp(row.gajiPokok)}`, leftValX, startY);
        doc.text('Bonus', rightX, startY);
        doc.text(`: Rp ${formatRp(row.bonus)}`, rightValX, startY);
        startY += 20;

        doc.text('Lembur', leftX, startY);
        doc.text(`: Rp ${formatRp(row.lembur)}`, leftValX, startY);
        doc.setTextColor(220, 38, 38);
        doc.text('Total Potongan', rightX, startY);
        doc.text(`: Rp ${formatRp(row.totalPotongan)}`, rightValX, startY);
        startY += 25;

        doc.setFont(undefined, 'bold');
        doc.setTextColor(29, 78, 216);
        doc.text('TOTAL DITERIMA', leftX, startY);
        doc.text(`: Rp ${formatRp(row.totalGaji)}`, leftValX, startY);
        startY += 20;

        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(1);
        doc.line(40, startY, pageWidth - 40, startY);
        startY += 20;
    });

    doc.save(`${ACTIVE_PROJECT.pdfFilePrefix}_${appState.currentPeriode}.pdf`);
    showToast('Rincian PDF berhasil diunduh!', 'success');
}
