// Seeti multi-file workspace and clipboard controls.
// This add-on keeps the original editor layout and the three default files.
(function () {
  'use strict';

  if (window.__seetiMultiFileReady) return;
  window.__seetiMultiFileReady = true;

  const DEFAULT_FILES = ['index.html', 'style.css', 'script.js'];
  const PART_FOR_FILE = { 'index.html': 'html', 'style.css': 'css', 'script.js': 'js' };
  const LANGUAGE_TYPES = [
    ['JavaScript', 'js'], ['TypeScript', 'ts'], ['React JSX', 'jsx'], ['React TSX', 'tsx'],
    ['JSON', 'json'], ['CSS', 'css'], ['SCSS', 'scss'], ['LESS', 'less'],
    ['HTML', 'html'], ['XML', 'xml'], ['SVG', 'svg'], ['Markdown', 'md'],
    ['YAML', 'yaml'], ['CSV', 'csv'], ['Shell', 'sh'], ['Python', 'py'],
    ['PHP', 'php'], ['Java', 'java'], ['C', 'c'], ['C++', 'cpp'], ['Go', 'go'], ['Rust', 'rs'], ['Text', 'txt']
  ];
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
    saveCurrent: window.saveCurrent, newProject: window.newProject,
    loadProject: window.loadProject, deleteCurrentProject: window.deleteCurrentProject,
    deleteProjectByName: window.deleteProjectByName, autoRun: window.autoRun
  };
  let activeFile = 'index.html';
  let customPartSnapshot = null;
  let currentFolder = '';

  function project() { return DB.projects[DB.current]; }
  function copyParts(parts) { return { html: parts.html || '', css: parts.css || '', js: parts.js || '' }; }
  function ensureFiles(p) {
    p.parts = p.parts || createEmptyParts();
    p.files = p.files && typeof p.files === 'object' ? p.files : {};
    p.folders = Array.isArray(p.folders) ? p.folders.filter(path => typeof path === 'string') : [];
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
    tab.textContent = name.split('/').pop();
    tab.title = 'Open ' + name;
    tab.setAttribute('role', 'tab');
    tab.tabIndex = 0;
    tab.addEventListener('click', () => openFile(name));
    tab.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openFile(name); }
    });
    return tab;
  }
  function addDrawerButton(list, label, title, action, indent) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'glass-btn';
    button.textContent = label;
    button.title = title || label;
    button.style.cssText = 'display:block;width:100%;margin:0 0 6px;text-align:left;overflow:hidden;text-overflow:ellipsis' + (indent ? ';padding-left:22px' : '');
    button.addEventListener('click', action);
    list.appendChild(button);
    return button;
  }
  function renderDrawerFiles() {
    const p = project();
    const list = document.getElementById('seetiFileList');
    if (!p || !list) return;
    ensureFiles(p);
    list.replaceChildren();
    const folderLabel = currentFolder ? '📁 /' + currentFolder : '📁 Project root';
    const heading = document.createElement('div');
    heading.textContent = folderLabel;
    heading.style.cssText = 'font-size:12px;color:#06ffa5;margin:6px 0 8px;overflow-wrap:anywhere';
    list.appendChild(heading);

    if (currentFolder) {
      const parent = currentFolder.split('/').slice(0, -1).join('/');
      addDrawerButton(list, '↩ ..', 'Go to parent folder', () => { currentFolder = parent; renderDrawerFiles(); });
    }
    const prefix = currentFolder ? currentFolder + '/' : '';
    const childFolders = new Set();
    p.folders.forEach(path => {
      if (!path.startsWith(prefix) || path === currentFolder) return;
      const remainder = path.slice(prefix.length);
      if (remainder && !remainder.includes('/')) childFolders.add(remainder);
    });
    Object.keys(p.files).forEach(path => {
      if (!path.startsWith(prefix)) return;
      const remainder = path.slice(prefix.length);
      const slash = remainder.indexOf('/');
      if (slash >= 0) childFolders.add(remainder.slice(0, slash));
    });
    [...childFolders].sort().forEach(folder => {
      addDrawerButton(list, '📁 ' + folder, 'Open folder ' + folder, () => {
        currentFolder = prefix + folder;
        renderDrawerFiles();
      });
    });
    DEFAULT_FILES.filter(name => !currentFolder).forEach(name => {
      addDrawerButton(list, (name === activeFile ? '› ' : '📄 ') + name, 'Open ' + name, () => {
        openFile(name);
        document.getElementById('history').classList.remove('open');
      });
    });
    Object.keys(p.files).filter(path => path.startsWith(prefix) && !path.slice(prefix.length).includes('/')).sort().forEach(name => {
      addDrawerButton(list, (name === activeFile ? '› ' : '📄 ') + name.split('/').pop(), 'Open ' + name, () => {
        openFile(name);
        document.getElementById('history').classList.remove('open');
      }, true);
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
    const base = name.split('/').pop();
    const label = base === 'index.html' ? 'HTML' : base === 'style.css' ? 'CSS' : base === 'script.js' ? 'JS' : (ext || 'TEXT');
    document.getElementById('langBadge').textContent = label + ' - ' + name;
    document.getElementById('copyBtn').textContent = '⎘ Copy ' + base;
  }
  function openFile(name) {
    const p = project();
    if (!p) return;
    ensureFiles(p);
    if (!PART_FOR_FILE[name] && !Object.prototype.hasOwnProperty.call(p.files, name)) return;
    if (name !== activeFile) {
      if (PART_FOR_FILE[activeFile]) {
        if (typeof previous.saveCurrent === 'function') previous.saveCurrent();
      } else persistCustomBuffer();
    }
    activeFile = name;
    if (PART_FOR_FILE[name]) {
      customPartSnapshot = null;
      combinedActive = PART_FOR_FILE[name];
      document.getElementById('lang').value = 'htmlmixed';
      cm.setOption('mode', name === 'style.css' ? 'css' : name === 'script.js' ? 'javascript' : 'htmlmixed');
    } else {
      customPartSnapshot = copyParts(p.parts);
      document.getElementById('lang').value = modeOf(name) === 'css' ? 'css' : modeOf(name) === 'javascript' ? 'javascript' : 'htmlmixed';
      cm.setOption('mode', modeOf(name));
    }
    setVal(contentOf(p, name));
    updateActiveLabels(name);
    renderTabs();
    cm.refresh();
    cm.focus();
    autoRun();
  }

  window.saveCurrent = function saveCurrentWithFiles() {
    if (PART_FOR_FILE[activeFile]) {
      if (typeof previous.saveCurrent === 'function') previous.saveCurrent();
    } else persistCustomBuffer();
  };
  cm.on('change', function saveAdditionalFile() {
    if (!PART_FOR_FILE[activeFile]) persistCustomBuffer();
  });

  function resetActiveFile() {
    const p = project();
    activeFile = 'index.html';
    customPartSnapshot = null;
    currentFolder = '';
    if (p) ensureFiles(p);
    renderTabs();
    updateActiveLabels(activeFile);
  }
  if (typeof previous.newProject === 'function') window.newProject = function () {
    previous.newProject(); resetActiveFile(); openFile('index.html');
  };
  if (typeof previous.loadProject === 'function') window.loadProject = function () {
    previous.loadProject(); resetActiveFile(); openFile('index.html');
  };
  if (typeof previous.deleteCurrentProject === 'function') window.deleteCurrentProject = function () {
    previous.deleteCurrentProject(); resetActiveFile(); openFile('index.html');
  };
  if (typeof previous.deleteProjectByName === 'function') window.deleteProjectByName = function (name, event) {
    previous.deleteProjectByName(name, event);
    if (DB.projects[DB.current]) { resetActiveFile(); openFile('index.html'); }
  };

  function validPath(path) {
    if (!path || path.length > 180 || path.startsWith('/') || path.endsWith('/')) return false;
    return path.split('/').every(part => part && part !== '.' && part !== '..' && !/[<>:"|?*\\\0]/.test(part));
  }
  function createFolder() {
    const p = project();
    ensureFiles(p);
    const suggested = currentFolder ? currentFolder + '/new-folder' : 'new-folder';
    let path = prompt('Folder name (nested paths like src/components allowed)', suggested);
    if (path === null) return;
    path = path.trim();
    if (!validPath(path) || DEFAULT_FILES.includes(path)) { alert('Please enter a valid folder path.'); return; }
    if (p.folders.includes(path)) { alert('That folder already exists.'); return; }
    p.folders.push(path);
    p.time = Date.now();
    saveDB();
    currentFolder = path;
    renderDrawerFiles();
    showToast('Folder created: ' + path);
  }
  function createFile(extension) {
    const p = project();
    ensureFiles(p);
    const selected = LANGUAGE_TYPES.find(item => item[1] === extension) || LANGUAGE_TYPES[0];
    const defaultName = (currentFolder ? currentFolder + '/' : '') + 'new-file.' + selected[1];
    let path = prompt('New ' + selected[0] + ' file path', defaultName);
    if (path === null) return;
    path = path.trim();
    if (!validPath(path) || DEFAULT_FILES.includes(path)) { alert('Please enter a valid file path. The default files cannot be replaced.'); return; }
    if (Object.prototype.hasOwnProperty.call(p.files, path)) { alert('That file already exists. Choose a different path.'); return; }
    window.saveCurrent();
    path.split('/').slice(0, -1).forEach((_, index, parents) => {
      const folder = parents.slice(0, index + 1).join('/');
      if (folder && !p.folders.includes(folder)) p.folders.push(folder);
    });
    p.files[path] = '';
    p.time = Date.now();
    saveDB();
    currentFolder = path.includes('/') ? path.split('/').slice(0, -1).join('/') : '';
    openFile(path);
    showToast(selected[0] + ' file created');
  }
  function deleteFile() {
    if (PART_FOR_FILE[activeFile]) { showToast('Default files cannot be deleted.'); return; }
    if (!confirm('Delete "' + activeFile + '"? This cannot be undone.')) return;
    const p = project();
    persistCustomBuffer();
    delete p.files[activeFile];
    p.time = Date.now();
    saveDB();
    const parent = activeFile.includes('/') ? activeFile.split('/').slice(0, -1).join('/') : '';
    activeFile = 'index.html';
    customPartSnapshot = null;
    currentFolder = parent;
    openFile('index.html');
    showToast('File deleted');
  }
  function downloadFile() {
    const blob = new Blob([cm.getValue()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = activeFile.split('/').pop();
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function writeClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    const helper = document.createElement('textarea');
    helper.value = text; helper.setAttribute('readonly', '');
    helper.style.position = 'fixed'; helper.style.opacity = '0';
    document.body.appendChild(helper); helper.select();
    const ok = document.execCommand('copy'); helper.remove();
    if (!ok) throw new Error('Clipboard permission is unavailable');
  }
  async function copySelection() {
    const selected = cm.getSelection();
    await writeClipboard(selected || cm.getValue());
    showToast(selected ? 'Selection copied' : activeFile + ' copied');
  }
  async function cutSelection() {
    const selected = cm.getSelection();
    await writeClipboard(selected || cm.getValue());
    if (selected) cm.replaceSelection(''); else cm.setValue('');
    showToast('Cut to clipboard');
  }
  async function pasteClipboard() {
    let text;
    try {
      if (!navigator.clipboard || !navigator.clipboard.readText) throw new Error('Clipboard read unavailable');
      text = await navigator.clipboard.readText();
    } catch (error) { text = prompt('Clipboard access is unavailable here. Paste your text below:'); }
    if (text !== null && text !== undefined) { cm.replaceSelection(text); cm.focus(); }
  }
  function addButton(id, label, title, action) {
    const button = document.createElement('button');
    button.id = id; button.className = 'glass-btn'; button.type = 'button';
    button.textContent = label; button.title = title; button.addEventListener('click', action);
    return button;
  }
  function installControls() {
    const top = document.getElementById('top');
    const copy = document.getElementById('copyBtn');
    const drawer = document.getElementById('history');
    const projectHeading = drawer.querySelector('h3');
    const sectionTitle = document.createElement('h3');
    sectionTitle.textContent = '🗂 Project files & languages';
    sectionTitle.style.cssText = 'margin-top:18px;font-size:15px';
    const controls = document.createElement('div');
    controls.id = 'seetiFileControls';
    controls.style.cssText = 'margin-top:10px';
    const fileList = document.createElement('div');
    fileList.id = 'seetiFileList';
    fileList.style.cssText = 'margin-top:10px;max-height:34vh;overflow-y:auto';

    const languageSelect = document.createElement('select');
    languageSelect.id = 'seetiLanguageSelect';
    languageSelect.className = 'glass-select';
    languageSelect.style.cssText = 'width:100%;margin-bottom:8px';
    LANGUAGE_TYPES.forEach(([label, ext]) => {
      const option = document.createElement('option');
      option.value = ext;
      option.textContent = label + ' (.' + ext + ')';
      languageSelect.appendChild(option);
    });
    controls.appendChild(languageSelect);
    const createLanguageFile = addButton('newFileBtn', '＋ Create language file', 'Create a file using the selected language', () => createFile(languageSelect.value));
    createLanguageFile.style.cssText = 'width:100%;margin-bottom:7px';
    controls.appendChild(createLanguageFile);
    const createFolderButton = addButton('newFolderBtn', '📁 Create folder', 'Create a project folder', createFolder);
    createFolderButton.style.cssText = 'width:100%;margin-bottom:7px';
    controls.appendChild(createFolderButton);
    const deleteButton = addButton('deleteFileBtn', '🗑 Delete active file', 'Delete the active non-default file', deleteFile);
    deleteButton.style.cssText = 'width:100%;margin-bottom:7px';
    controls.appendChild(deleteButton);
    drawer.insertBefore(sectionTitle, projectHeading.nextSibling);
    drawer.insertBefore(controls, sectionTitle.nextSibling);
    drawer.insertBefore(fileList, controls.nextSibling);

    [
      addButton('copyFileBtn', '⎘ Copy', 'Copy selection or active file', () => copySelection().catch(() => showToast('Clipboard copy was blocked'))),
      addButton('cutFileBtn', '✂ Cut', 'Cut selection or active file', () => cutSelection().catch(() => showToast('Clipboard access was blocked'))),
      addButton('pasteFileBtn', 'Paste', 'Paste from clipboard at the cursor', () => pasteClipboard()),
      addButton('selectAllFileBtn', 'Select all', 'Select all text in the active file', () => { cm.execCommand('selectAll'); cm.focus(); }),
      addButton('downloadFileBtn', '⬇ File', 'Download the active file', downloadFile)
    ].forEach(button => top.insertBefore(button, copy));
    const style = document.createElement('style');
    style.textContent = '#tabs{overflow-x:auto;flex-shrink:0}#tabs .tab{white-space:nowrap}#seetiFileList button{font-family:monospace}';
    document.head.appendChild(style);
  }

  window.copyCode = function () { copySelection().catch(() => showToast('Clipboard copy was blocked')); };
  window.switchCombinedTab = function (part) {
    openFile(part === 'css' ? 'style.css' : part === 'js' ? 'script.js' : 'index.html');
  };
  if (typeof previous.autoRun === 'function') {
    window.autoRun = function runPreviewWithAdditionalAssets() {
      previous.autoRun();
      const p = project();
      if (!p || !p.files) return;
      const styles = [];
      const scripts = [];
      Object.keys(p.files).forEach(path => {
        const ext = extensionOf(path);
        if (ext === 'css') styles.push(p.files[path]);
        if (ext === 'js') scripts.push(p.files[path]);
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
