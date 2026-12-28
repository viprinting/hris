// ==========================================
// ENTRY POINT APLIKASI HRIS & TUGAS VIP
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    renderDayCheckboxes();
    setEvalStatusFilter('all', false);
    refreshIcons();
    checkSession();
});
