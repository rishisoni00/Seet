// Seeti language execution adapters. The existing editor UI and default files are
// left intact; this script adds its Run action to the existing project drawer.
(function () {
  'use strict';
  if (window.__seetiRuntimeAdapter) return;
  window.__seetiRuntimeAdapter = true;

  const RUNTIME_LIST = 'https://emkc.org/api/v2/piston/runtimes';
  const EXECUTE = 'https://emkc.org/api/v2/piston/execute';
  const RUNTIME_BY_EXT = {
    py: ['python'], pyw: ['python'], php: ['php'], java: ['java'],
    c: ['c'], h: ['c'], cpp: ['cpp'], cc: ['cpp'], cxx: ['cpp'],
    go: ['go'], rs: ['rust'], sh: ['bash'], bash: ['bash']
  };
  const MODE_BY_EXT = {
    html: 'html', htm: 'html', svg: 'html', css: 'css', js: 'js', mjs: 'js', cjs: 'js',
    jsx: 'jsx', ts: 'ts', tsx: 'tsx', scss: 'scss', less: 'less', json: 'json'
  };
  let runtimesPromise;

  function activeFilename() {
    const tab = document.querySelector('#tabs .tab.active');
    return tab ? tab.textContent.trim() : 'index.html';
  }
  function extension(filename) {
    const dot = filename.lastIndexOf('.');
    return dot < 0 ? '' : filename.slice(dot + 1).toLowerCase();
  }
  function projectData() {
    const p = DB.projects[DB.current] || {};
    return { parts: p.parts || {}, files: p.files || {} };
  }
  function loadScript(url) {
    return new Promise((resolve, reject) => {
      const existing = [...document.scripts].find(script => script.src === url);
      if (existing && existing.dataset.loaded === 'true') return resolve();
      const script = existing || document.createElement('script');
      script.src = url;
      script.onload = () => { script.dataset.loaded = 'true'; resolve(); };
      script.onerror = () => reject(new Error('Could not load runtime: ' + url));
      if (!existing) document.head.appendChild(script);
    });
  }
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
  }
  function page(body, head) {
    return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<style>body{font:14px monospace;padding:12px;color:#222}pre{white-space:pre-wrap;overflow-wrap:anywhere}.error{color:#b00020}</style>' +
      (head || '') + '</head><body>' + body + '</body></html>';
  }
  function showPreview(html) {
    const frame = document.getElementById('preview');
    frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals');
    frame.srcdoc = html;
  }
  function status(text) {
    const target = document.getElementById('seetiExecutionStatus');
    if (target) target.textContent = text;
  }
  function log(text, kind) {
    if (typeof addLog === 'function') addLog(text, kind || 'log-info');
  }
  function errorPage(error) {
    const message = error && error.message ? error.message : String(error);
    showPreview(page('<h3>Execution error</h3><pre class="error">' + escapeHtml(message) + '</pre>'));
    status('Execution failed');
    log('❌ ' + message, 'log-error');
  }
  function selectedCode() { return cm.getValue(); }
  function sourceCodeFor(name) {
    const data = projectData();
    const defaults = { 'index.html': data.parts.html || '', 'style.css': data.parts.css || '', 'script.js': data.parts.js || '' };
    return Object.prototype.hasOwnProperty.call(defaults, name) ? defaults[name] : (data.files[name] || '');
  }
  function runHtml(code) {
    showPreview(code);
    status('HTML rendered in the preview');
  }
  function runCss(code) {
    const data = projectData();
    let html = data.parts.html || '<!doctype html><html><head></head><body></body></html>';
    const style = '<style>' + code.replace(/<\/style/gi, '<\\/style') + '</style>';
    if (/<\/head\s*>/i.test(html)) html = html.replace(/<\/head\s*>/i, style + '</head>');
    else html = style + html;
    showPreview(html);
    status('CSS applied to the HTML preview');
  }
  function runJavaScript(code) {
    const data = projectData();
    let html = data.parts.html || '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>';
    const css = data.parts.css || '';
    const script = '<script>' + code.replace(/<\/script/gi, '<\\/script') + '<\/script>';
    const style = '<style>' + css.replace(/<\/style/gi, '<\\/style') + '</style>';
    if (/<\/body\s*>/i.test(html)) html = html.replace(/<\/body\s*>/i, style + script + '</body>');
    else html += style + script;
    showPreview(html);
    status('JavaScript running in the preview');
  }
  function runTypeScript(code) {
    const tsUrl = 'https://cdn.jsdelivr.net/npm/typescript@5.7.3/lib/typescript.js';
    loadScript(tsUrl).then(() => {
      const output = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None } }).outputText;
      runJavaScript(output);
      status('TypeScript transpiled and running (runtime requires internet)');
    }).catch(errorPage);
  }
  function runReact(code, isTsx) {
    const babelUrl = 'https://cdn.jsdelivr.net/npm/@babel/standalone@7.26.10/babel.min.js';
    const reactUrl = 'https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.production.min.js';
    const domUrl = 'https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.production.min.js';
    Promise.all([loadScript(reactUrl), loadScript(domUrl), loadScript(babelUrl)]).then(() => {
      let jsSource = code;
      if (isTsx) {
        return loadScript('https://cdn.jsdelivr.net/npm/typescript@5.7.3/lib/typescript.js').then(() => {
          jsSource = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None, jsx: ts.JsxEmit.React } }).outputText;
          return renderReact(jsSource);
        });
      }
      const transformed = Babel.transform(jsSource, { presets: ['react', 'env'] }).code;
      return renderReact(transformed);
    }).catch(errorPage);

    function renderReact(js) {
      const safe = js.replace(/<\/script/gi, '<\\/script');
      const markup = '<div id="root"></div><script>' +
        'try{(function(){' + safe + '\n}).call(window);if(typeof App!=="undefined")ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(App));' +
        'else if(typeof defaultExport!=="undefined")ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(defaultExport));' +
        '}catch(e){document.body.insertAdjacentHTML("beforeend","<pre class=error></pre>");document.querySelector("pre.error").textContent=e.stack||e.message;}' +
        '<\/script>';
      showPreview(page(markup,
        '<script src="https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.production.min.js"><\/script>' +
        '<script src="https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.production.min.js"><\/script>'));
      status('React ' + (isTsx ? 'TSX' : 'JSX') + ' transpiled and running (runtime requires internet)');
    }
  }
  function getRuntimes() {
    if (!runtimesPromise) {
      runtimesPromise = fetch(RUNTIME_LIST).then(response => {
        if (!response.ok) throw new Error('Compiler runtime list unavailable (HTTP ' + response.status + ')');
        return response.json();
      });
    }
    return runtimesPromise;
  }
  async function runNative(language, filename, code) {
    status(language + ' compiler loading…');
    log('ℹ ' + language + ' source is sent to Piston, a third-party online compiler. Do not send secrets or private code.', 'log-alert');
    const runtimes = await getRuntimes();
    const runtime = runtimes.find(item => item.language === language);
    if (!runtime) throw new Error('Piston currently has no runtime for ' + language + '.');
    const result = await fetch(EXECUTE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: runtime.language,
        version: runtime.version,
        files: [{ name: filename.split('/').pop(), content: code }],
        stdin: '', args: [], compile_timeout: 10000, run_timeout: 5000,
        compile_memory_limit: -1, run_memory_limit: -1
      })
    });
    if (!result.ok) throw new Error('Compiler service returned HTTP ' + result.status + '. Try again later.');
    const output = await result.json();
    const compile = output.compile && [output.compile.stdout, output.compile.stderr].filter(Boolean).join('\n');
    const run = output.run && [output.run.stdout, output.run.stderr].filter(Boolean).join('\n');
    const all = [compile, run].filter(Boolean).join('\n');
    const exitCode = output.run && output.run.code;
    showPreview(page('<h3>' + escapeHtml(language) + ' output (exit ' + escapeHtml(exitCode == null ? '—' : exitCode) + ')</h3><pre>' + escapeHtml(all || 'Program completed with no output.') + '</pre>'));
    status(language + ' execution complete (online compiler)');
    log('▶ ' + language + ' executed via online compiler', exitCode === 0 || exitCode == null ? 'log-success' : 'log-error');
  }
  async function runPython(code) { return runNative('python', activeFilename(), code); }
  function runJson(code) {
    const parsed = JSON.parse(code);
    showPreview(page('<h3>Valid JSON</h3><pre>' + escapeHtml(JSON.stringify(parsed, null, 2)) + '</pre>'));
    status('JSON parsed successfully (JSON is data, not an executable language)');
  }
  async function executeActive() {
    const name = activeFilename();
    const ext = extension(name);
    const kind = MODE_BY_EXT[ext];
    const code = selectedCode();
    status('Preparing ' + (ext || 'file') + '…');
    try {
      if (kind === 'html') return runHtml(code);
      if (kind === 'css') return runCss(code);
      if (kind === 'js') return runJavaScript(code);
      if (kind === 'ts') return await runTypeScript(code);
      if (kind === 'jsx') return runReact(code, false);
      if (kind === 'tsx') return runReact(code, true);
      if (kind === 'json') return runJson(code);
      if (kind === 'scss') {
        await loadScript('https://cdn.jsdelivr.net/npm/sass.js@0.11.1/dist/sass.sync.js');
        const compiler = new Sass();
        compiler.compile(code, result => {
          if (result.status !== 0) return errorPage(new Error(result.formatted || result.message));
          runCss(result.text);
        });
        status('SCSS compiled (runtime requires internet)');
        return;
      }
      if (kind === 'less') {
        await loadScript('https://cdn.jsdelivr.net/npm/less@4.2.0/dist/less.min.js');
        const result = await less.render(code);
        runCss(result.css);
        status('LESS compiled (runtime requires internet)');
        return;
      }
      if (RUNTIME_BY_EXT[ext]) {
        const language = RUNTIME_BY_EXT[ext][0];
        return await runNative(language, name, code);
      }
      if (['xml', 'md', 'markdown', 'txt', 'yaml', 'yml', 'csv'].includes(ext)) {
        showPreview(page('<pre>' + escapeHtml(code) + '</pre>'));
        status(ext.toUpperCase() + ' is a data/markup file; displayed, not executed');
        return;
      }
      status('No execution runtime for .' + (ext || 'unknown') + ' files.');
      log('ℹ This file type supports editing only; it is not executable in the browser.', 'log-alert');
    } catch (error) { errorPage(error); }
  }
  function installRunControl() {
    const drawer = document.getElementById('history');
    if (!drawer || document.getElementById('seetiRunLanguage')) return;
    const heading = document.createElement('h3');
    heading.textContent = '▶ Run language';
    heading.style.cssText = 'margin-top:16px;font-size:15px';
    const button = document.createElement('button');
    button.id = 'seetiRunLanguage';
    button.type = 'button';
    button.className = 'glass-btn';
    button.textContent = '▶ Run active file';
    button.style.cssText = 'width:100%;margin-top:8px';
    button.addEventListener('click', executeActive);
    const note = document.createElement('div');
    note.id = 'seetiExecutionStatus';
    note.setAttribute('role', 'status');
    note.style.cssText = 'font-size:11px;color:#9AA3B2;margin:7px 0 12px;line-height:1.4';
    note.textContent = 'Web previews are local. Python/C/C++/Go/Rust/Java/PHP/Shell execution sends source to online Piston. Some transpilers require internet.';
    const fileList = document.getElementById('seetiFileList');
    if (fileList) fileList.insertAdjacentElement('afterend', heading);
    else drawer.appendChild(heading);
    heading.insertAdjacentElement('afterend', button);
    button.insertAdjacentElement('afterend', note);
  }
  installRunControl();
  window.runActiveLanguage = executeActive;
})();
