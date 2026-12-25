/* Keep the existing named-draft visual editor inside Course Catalogue.
 * Does not touch the visual editor's internal state, database calls or UI.
 * Requires catalogue-editor.js, visual-catalogue-editor.js, integrated.js. */
(() => {
  'use strict';
  const style = document.createElement('style');
  style.textContent = `
    #mspInlineCatalogueEditor[hidden] {display:none!important}
    #view-catalogue.msp-editing-live > .toolbar,
    #view-catalogue.msp-editing-live > #resultCount,
    #view-catalogue.msp-editing-live > #catalogueResults {display:none!important}
    #view-catalogue.msp-editing-live #mspCatalogueAdminRoot .msp-catalogue-access {display:none!important}
    #mspInlineCatalogueEditor {margin:14px 0 32px}
    #mspInlineCatalogueEditor .msp-edit-header {display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin:0 0 14px;padding:12px 16px;border:1px solid var(--g2,#e2e8f0);border-radius:10px;background:#fff}
    #mspInlineCatalogueEditor .msp-edit-header p {color:var(--g5,#64748b);font-size:12px;margin:2px 0}
    #view-admin #visualCatalogueAdmin {display:none!important}
    #view-admin .msp-admin-shortcuts {display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    #view-admin #mspAdministrationDashboard {margin-bottom:20px}
  `;
  document.head.appendChild(style);
  let editorOpen = false;
  let wrapper;
  function ensure() {
    const catalogue = document.getElementById('view-catalogue');
    const editor = document.getElementById('visualCatalogueAdmin');
    if (!catalogue || !editor) return false;
    if (!wrapper) {
      wrapper = document.createElement('section');
      wrapper.id = 'mspInlineCatalogueEditor';
      wrapper.hidden = true;
      wrapper.innerHTML = `<div class="msp-edit-header"><div><strong>Catalogue draft editor</strong><p>Changes are private until you save and publish the selected draft.</p></div><button id="mspBackToCourseCatalogue" type="button" class="btn btn-gh">← Back to catalogue</button></div>`;
      catalogue.appendChild(wrapper);
      wrapper.querySelector('#mspBackToCourseCatalogue').addEventListener('click', close);
    }
    if (editor.parentElement !== wrapper) wrapper.appendChild(editor);
    editor.hidden = false;
    return true;
  }
  function authorized() {
    return window.MSPAdvisorIntegrated?.isAdmin?.() === true;
  }
  function show() {
    if (!authorized()) { window.MSPAdvisorIntegrated?.openAccount?.(); return; }
    if (!ensure()) { alert('The catalogue editor is not ready. Refresh and retry.'); return; }
    const view = document.getElementById('view-catalogue');
    if (typeof window.switchView === 'function') window.switchView('catalogue');
    view.classList.add('msp-editing-live');
    wrapper.hidden = false;
    editorOpen = true;
    wrapper.scrollIntoView({block:'start'});
  }
  function close() {
    if (!ensure()) return;
    // Do not discard the editor's in-memory draft. It remains available on reopening.
    document.getElementById('view-catalogue').classList.remove('msp-editing-live');
    wrapper.hidden = true;
    editorOpen = false;
  }
  // Capture before the legacy catalogue handler can open the obsolete editor,
  // or other navigation code can route to the Administration page.
  document.addEventListener('click', event => {
    const button = event.target.closest('#mspCatalogueAdminToggle, [data-open-visual-catalogue]');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (editorOpen) close(); else show();
  }, true);
  window.addEventListener('msp-open-visual-catalogue', show);
  // Preserve the draft state when browsing other sections of the planner.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensure);
  else ensure();
})();
