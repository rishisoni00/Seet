// Seeti multi-file workspace and clipboard controls.
// Loaded by the service worker after the existing editor UI, so the original
// layout and the three default files remain unchanged.
(function () {
  'use strict';

  if (window.__seetiMultiFileReady) return;
  window.__seetiMultiFileReady = true;

  const DEFAULT_FILES = ['index.html', 'style.css', 'script.js'];
  const PART_FOR_FILE = { 'index.html': 'html', 'style.css': 'css', 'script.js': 'js' };
  const MODE_FOR_FILE = {
    html: 'htmlmixed', htm: 'htmlmixed', svg: 'xml', xml: 'xml',
    css: 'css', scss: 'css', less: 'css',
    js: 'javascript', mjs: 'javascript', cjs: 'javascript',
    ts: 'javascript', tsx: 'javascript', jsx: 'javascript', json: 'javascript',
    txt: 'text/plain', md: 'text/plain', markdown: 'text/plain',
    yml: 'text/plain', yaml: 'text/plain', csv: 'text/plain',
    sh: 'text/plain', py: 'text/plain', php: 'text/plain', java: 'text/plain',
    c: 'text/plain', h: 'text/plain', cpp: 'text/plain', go: 'text/plain', rs: 'text/plain'
  };

  const previous = {
    saveCurrent: window.saveCurrent,
    newProject: window.newProject,
    loadProject: window.loadProject,
    deleteCurrentProject: window.deleteCurrentProject,
    deleteProjectByName: window.deleteProjectByName,
    autoRun: window.autoRun
  };
  let activeFile = 'index.html';
  let customPartSnapshot = null;

  function project() { return DB.projects[DB.current]; }
  function copyParts(parts) { return { html: parts.html || '', css: parts.css || '', js: parts.js || '' }; }
  function ensureFiles(p) {
    p.parts = p.parts || createEmptyParts();
    p.files = p.files && typeof p.files === 'object' ? p.files : {};
    Object.keys(p.files).forEach(name => {
      if (DEFAULT_FILES.includes(name)) delete p.files[name];
      else if (typeof p.files[name] !== 'string') p.files[name] = '';
    });
  }
  function extensionOf(name) {
    const dot = name.lastIndexOf('.');
    return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
  }
  function modeOf(name) { return MODE_FOR_FILE[extensionOf(name)] || 'text/plain'; }
  function contentOf(p, name) {
    const part = PART_FOR_FILE[name];
    return part ? (p.parts[part] || '') : (p.files[name] || '');
  }
  function persistCustomBuffer() {
    if (!activeFile || PART_FOR_FILE[activeFile]) return;
    const p = project();
    if (!p) return;
    ensureFiles(p);
    p.files[activeFile] = cm.getValue();
    if (customPartSnapshot) p.parts = copyParts(customPartSnapshot);
    p.time = Date.now();
    saveDB();
  }
  function makeTab(name) {
    const tab = document.createElement('div');
    tab.className = 'tab' + (name === activeFile ? ' active' : '');
    tab.textContent = name;
    tab.title = 'Open ' + name;
    tab.setAttribute('role', 'tab');
    tab.tabIndex = 0;
    tab.addEventListener('click', () => openFile(name));
    tab.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openFile(name); }
    });
    return tab;
  }
  function renderDrawerFiles() {
    const p = project();
    const list = document.getElementById('seetiFileList');
    if (!p || !list) return;
    ensureFiles(p);
    list.replaceChildren();
    DEFAULT_FILES.concat(Object.keys(p.files).sort()).forEach(name => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'glass-btn';
      button.textContent = (name === activeFile ? '› ' : '') + name;
      button.title = 'Open ' + name;
      button.style.cssText = 'display:block;width:100%;margin:0 0 7px;text-align:left;overflow:hidden;text-overflow:ellipsis';
      button.addEventListener('click', () => { openFile(name); document.getElementById('history').classList.remove('open'); });
      list.appendChild(button);
    });
  }
  function renderTabs() {
    const p = project();
    if (!p) return;
    ensureFiles(p);
    const tabs = document.getElementById('tabs');
    tabs.style.display = 'flex';
    tabs.replaceChildren(...DEFAULT_FILES.concat(Object.keys(p.files).sort()).map(makeTab));
    renderDrawerFiles();
  }
  function updateActiveLabels(name) {
    const ext = extensionOf(name).toUpperCase();
    const label = name === 'index.html' ? 'HTML' : name === 'style.css' ? 'CSS' : name === 'script.js' ? 'JS' : (ext || 'TEXT');
    document.getElementById('langBadge').textContent = label + ' - ' + name;
    document.getElementById('copyBtn').textContent = '⎘ Copy ' + name;
  }
  function openFile(name) {
    const p = project();
    if (!p) return;
    ensureFiles(p);
    if (name !== activeFile) {
      if (PART_FOR_FILE[activeFile]) {
        if (typeof previous.saveCurrent === 'function') previous.saveCurrent();
      } else {
        persistCustomBuffer();
      }
    }
    activeFile = name;
    if (PART_FOR_FILE[name]) {
      customPartSnapshot = null;
      const part = PART_FOR_FILE[name];
      combinedActive = part;
      document.getElementById('lang').value = 'htmlmixed';
      cm.setOption('mode', name === 'style.css' ? 'css' : name === 'script.js' ? 'javascript' : 'htmlmixed');
      setVal(contentOf(p, name));
    } else {
      customPartSnapshot = copyParts(p.parts);
      document.getElementById('lang').value = modeOf(name) === 'css' ? 'css' : modeOf(name) === 'javascript' ? 'javascript' : 'htmlmixed';
      cm.setOption('mode', modeOf(name));
      setVal(contentOf(p, name));
    }
    updateActiveLabels(name);
    renderTabs();
    cm.refresh();
    cm.focus();
    autoRun();
  }

  // Keep the legacy project model intact while storing every additional file in
  // project.files. The legacy change handler still runs first; custom edits then
  // restore the default-file snapshot before persisting the new file buffer.
  window.saveCurrent = function saveCurrentWithFiles() {
    if (PART_FOR_FILE[activeFile]) {
      if (typeof previous.saveCurrent === 'function') previous.saveCurrent();
    } else {
      persistCustomBuffer();
    }
  };
  cm.on('change', function saveAdditionalFile() {
    if (!PART_FOR_FILE[activeFile]) persistCustomBuffer();
  });

  function resetActiveFile() {
    const p = project();
    activeFile = 'index.html';
    customPartSnapshot = null;
    if (p) ensureFiles(p);
    renderTabs();
    updateActiveLabels(activeFile);
  }
  if (typeof previous.newProject === 'function') {
    window.newProject = function newProjectWithFiles() {
      previous.newProject();
      resetActiveFile();
      openFile('index.html');
    };
  }
  if (typeof previous.loadProject === 'function') {
    window.loadProject = function loadProjectWithFiles() {
      previous.loadProject();
      resetActiveFile();
      openFile('index.html');
    };
  }
  if (typeof previous.deleteCurrentProject === 'function') {
    window.deleteCurrentProject = function deleteProjectWithFiles() {
      previous.deleteCurrentProject();
      resetActiveFile();
      openFile('index.html');
    };
  }
  if (typeof previous.deleteProjectByName === 'function') {
    window.deleteProjectByName = function deleteNamedProjectWithFiles(name, event) {
      previous.deleteProjectByName(name, event);
      if (DB.projects[DB.current]) {
        resetActiveFile();
        openFile('index.html');
      }
    };
  }

  function validFileName(name) {
    return name && name.length <= 120 && !/[\\/\0]/.test(name) &&
      !/[<>:"|?*]/.test(name) && name !== '.' && name !== '..' &&
      !DEFAULT_FILES.includes(name);
  }
  function createFile() {
    const p = project();
    ensureFiles(p);
    let name = prompt('New file name (for example: app.js, data.json, README.md)', 'new-file.js');
    if (name === null) return;
    name = name.trim();
    if (!validFileName(name)) { alert('Please enter a valid file name. The three default files cannot be replaced.'); return; }
    if (Object.prototype.hasOwnProperty.call(p.files, name)) { alert('That file already exists. Choose a different name.'); return; }
    window.saveCurrent();
    p.files[name] = '';
    p.time = Date.now();
    saveDB();
    openFile(name);
    showToast('File created: ' + name);
  }
  function deleteFile() {
    if (PART_FOR_FILE[activeFile]) { showToast('Default files cannot be deleted.'); return; }
    if (!confirm('Delete "' + activeFile + '"? This cannot be undone.')) return;
    const name = activeFile;
    const p = project();
    persistCustomBuffer();
    delete p.files[name];
    p.time = Date.now();
    saveDB();
    activeFile = 'index.html';
    customPartSnapshot = null;
    openFile('index.html');
    showToast('File deleted: ' + name);
  }
  function downloadFile() {
    const blob = new Blob([cm.getValue()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = activeFile;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function writeClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.style.position = 'fixed';
    helper.style.opacity = '0';
    document.body.appendChild(helper);
    helper.select();
    const ok = document.execCommand('copy');
    helper.remove();
    if (!ok) throw new Error('Clipboard permission is unavailable');
  }
  async function copySelection() {
    const selected = cm.getSelection();
    await writeClipboard(selected || cm.getValue());
    showToast(selected ? 'Selection copied' : activeFile + ' copied');
  }
  async function cutSelection() {
    const selected = cm.getSelection();
    const text = selected || cm.getValue();
    await writeClipboard(text);
    if (selected) cm.replaceSelection('');
    else cm.setValue('');
    showToast('Cut to clipboard');
  }
  async function pasteClipboard() {
    let text;
    try {
      if (!navigator.clipboard || !navigator.clipboard.readText) throw new Error('Clipboard read unavailable');
      text = await navigator.clipboard.readText();
    } catch (error) {
      text = prompt('Clipboard access is unavailable here. Paste your text below:');
    }
    if (text !== null && text !== undefined) {
      cm.replaceSelection(text);
      cm.focus();
    }
  }
  function selectAll() { cm.execCommand('selectAll'); cm.focus(); }
  function addButton(id, label, title, action) {
    const button = document.createElement('button');
    button.id = id;
    button.className = 'glass-btn';
    button.type = 'button';
    button.textContent = label;
    button.title = title;
    button.addEventListener('click', action);
    return button;
  }
  function installControls() {
    const top = document.getElementById('top');
    const copy = document.getElementById('copyBtn');
    const drawer = document.getElementById('history');
    const list = document.createElement('div');
    list.id = 'seetiFileList';
    list.style.cssText = 'margin-top:10px;max-height:42vh;overflow-y:auto';
    const create = addButton('newFileBtn', '＋ Create new file', 'Create a file in this project', createFile);
    create.style.cssText = 'width:100%;margin-top:12px;margin-bottom:12px';
    const sectionTitle = document.createElement('h3');
    sectionTitle.textContent = '🗂 Project files';
    sectionTitle.style.marginTop = '18px';
    drawer.insertBefore(sectionTitle, drawer.children[1] || null);
    drawer.insertBefore(create, sectionTitle.nextSibling);
    drawer.insertBefore(list, create.nextSibling);
    const controls = [
      addButton('deleteFileBtn', '🗑 File', 'Delete the active non-default file', deleteFile),
      addButton('copyFileBtn', '⎘ Copy', 'Copy selection or active file', () => copySelection().catch(() => showToast('Clipboard copy was blocked'))),
      addButton('cutFileBtn', '✂ Cut', 'Cut selection or active file', () => cutSelection().catch(() => showToast('Clipboard access was blocked'))),
      addButton('pasteFileBtn', 'Paste', 'Paste from clipboard at the cursor', () => pasteClipboard()),
      addButton('selectAllFileBtn', 'Select all', 'Select all text in the active file', selectAll),
      addButton('downloadFileBtn', '⬇ File', 'Download the active file', downloadFile)
    ];
    controls.forEach(button => top.insertBefore(button, copy));
    const style = document.createElement('style');
    style.textContent = '#tabs{overflow-x:auto;flex-shrink:0}#tabs .tab{white-space:nowrap}#seetiFileList button{font-family:monospace}';
    document.head.appendChild(style);
  }

  window.copyCode = function copyActiveFile() {
    copySelection().catch(() => showToast('Clipboard copy was blocked'));
  };
  window.switchCombinedTab = function switchFileTab(part) {
    const name = part === 'css' ? 'style.css' : part === 'js' ? 'script.js' : 'index.html';
    openFile(name);
  };
  if (typeof previous.autoRun === 'function') {
    window.autoRun = function runPreviewWithAdditionalAssets() {
      previous.autoRun();
      const p = project();
      if (!p || !p.files) return;
      const styles = [];
      const scripts = [];
      Object.keys(p.files).forEach(name => {
        const ext = extensionOf(name);
        if (ext === 'css') styles.push(p.files[name]);
        if (ext === 'js') scripts.push(p.files[name]);
      });
      const frame = document.getElementById('preview');
      if (styles.length) frame.srcdoc += '\n<style>\n' + styles.join('\n') + '\n</style>';
      if (scripts.length) frame.srcdoc += '\n<script>\n' + scripts.join('\n').replace(/<\/script/gi, '<\\/script') + '\n<\/script>';
    };
  }

  ensureFiles(project());
  installControls();
  renderTabs();
  openFile('index.html');
})();
