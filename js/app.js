// ==========================================
// ENTRY POINT APLIKASI HRIS & TUGAS VIP
// ==========================================
function applyProjectBranding() {
    document.title = ACTIVE_PROJECT.pageTitle;
    const brandEl = document.getElementById('brandName');
    if (brandEl) brandEl.textContent = ACTIVE_PROJECT.brandName;
    const badgeEl = document.getElementById('loginBrandBadge');
    if (badgeEl) badgeEl.textContent = ACTIVE_PROJECT.brandName;
}

document.addEventListener('DOMContentLoaded', () => {
    applyProjectBranding();
    renderDayCheckboxes();
    setEvalStatusFilter('all', false);
    refreshIcons();
    checkSession();
});
