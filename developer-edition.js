/*
 * Seeti Developer Edition — isolated project lifecycle fixes.
 *
 * Developer note: keep project switching here independent from changeLang().
 * changeLang() saves the editor buffer before changing modes, which is unsafe
 * after DB.current has already been updated (it can copy the previous project
 * into the newly selected one).
 */
(function () {
  'use strict';

  // Keep the editor caret and language/project selectors behaving like standard
  // text inputs and native dropdowns, while preserving the app's dark theme.
  const editorStyle = document.createElement('style');
  editorStyle.textContent = `
    .CodeMirror,
    .CodeMirror-lines,
    .CodeMirror pre { cursor: text !important; }
    .CodeMirror-cursor { border-left: 1px solid #fff !important; }
    .glass-select { cursor: pointer; }
    .glass-select option { background-color: #181820; color: #fff; }
  `;
  document.head.appendChild(editorStyle);

  function activateProject(name) {
    const project = DB.projects[name];
    if (!project) return;

    DB.current = name;
    project.parts = project.parts || createEmptyParts();
    project.lang = project.lang || 'htmlmixed';
    combinedActive = 'html';

    const lang = document.getElementById('lang');
    lang.value = project.lang;
    document.getElementById('isolateBadge').textContent = '● Isolated - ' + name;

    const tabs = document.getElementById('tabs');
    if (project.lang === 'htmlmixed') {
      tabs.style.display = 'flex';
      tabs.innerHTML = '<div class="tab active" onclick="switchCombinedTab(\'html\',this)">🌐 index.html</div>' +
        '<div class="tab" onclick="switchCombinedTab(\'css\',this)">🎨 style.css</div>' +
        '<div class="tab" onclick="switchCombinedTab(\'js\',this)">⚡ script.js</div>';
      setVal(project.parts.html);
      cm.setOption('mode', 'htmlmixed');
      document.getElementById('langBadge').textContent = 'HTML - index.html';
      document.getElementById('copyBtn').textContent = '⎘ Copy HTML';
    } else {
      tabs.style.display = 'none';
      const part = project.lang === 'javascript' ? 'js' : project.lang === 'css' ? 'css' : 'html';
      const mode = project.lang === 'xml' ? 'xml' : project.lang;
      setVal(project.parts[part]);
      cm.setOption('mode', mode);
      document.getElementById('langBadge').textContent =
        part === 'js' ? 'JS - script.js' : part === 'css' ? 'CSS - style.css' : 'HTML - index.html';
      document.getElementById('copyBtn').textContent = '⎘ Copy ' + (part === 'js' ? 'JS' : part === 'css' ? 'CSS' : 'HTML');
    }

    document.querySelectorAll('#tabs .tab').forEach((tab, index) => {
      tab.classList.toggle('active', index === 0);
    });
    cm.refresh();
    saveDB();
    autoRun();
  }

  // Save the old editor buffer before changing DB.current, then load the
  // destination directly without running changeLang()'s save-on-entry path.
  window.loadProject = function loadProjectIsolated() {
    saveCurrent();
    const name = document.getElementById('project').value;
    if (!DB.projects[name]) return;
    activateProject(name);
  };

  // Every new project gets fresh parts and its own initial editor state.
  window.newProject = function createProjectIsolated() {
    saveCurrent();
    let name = prompt('Project name?', 'Seeti ' + (Object.keys(DB.projects).length + 1));
    if (!name) return;
    name = name.trim();
    if (!name) return;
    if (DB.projects[name]) {
      alert('Ye naam pehle se hai - Purana overwrite nahi hoga. Alag naam do.');
      return;
    }

    DB.projects[name] = {
      parts: createEmptyParts(),
      lang: 'htmlmixed',
      time: Date.now()
    };
    activateProject(name);
    showToast('Naya Project bana - Khaali + Alag - ' + name);
    setTimeout(() => cm.focus(), 300);
  };
})();
