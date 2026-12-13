const DEFAULTS = { enabled: true, order: 'en-top', pauseOnHover: true, vault: 'yiceng', folder: 'raw/english' };
const $ = (id) => document.getElementById(id);

chrome.storage.local.get(DEFAULTS, (cfg) => {
  $('enabled').checked = cfg.enabled;
  $('pauseOnHover').checked = cfg.pauseOnHover;
  $('vault').value = cfg.vault;
  $('folder').value = cfg.folder;
  document.querySelector(`input[name=order][value="${cfg.order}"]`).checked = true;
});

for (const id of ['enabled', 'pauseOnHover']) {
  $(id).addEventListener('change', (e) => chrome.storage.local.set({ [id]: e.target.checked }));
}
for (const id of ['vault', 'folder']) {
  $(id).addEventListener('input', (e) => {
    chrome.storage.local.set({ [id]: e.target.value.trim().replace(/^\/+|\/+$/g, '') });
  });
}
for (const r of document.querySelectorAll('input[name=order]')) {
  r.addEventListener('change', (e) => chrome.storage.local.set({ order: e.target.value }));
}
