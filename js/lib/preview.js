/* 자료실 미리보기(2026-12-30): 내려받지 않고 화면에서 내용을 본다. 파일은 내려받기와 같은 요청(libraryFile)으로 받는다.
   PDF는 pdf.js, 엑셀은 SheetJS, 워드(docx)는 mammoth, 사진·영상은 브라우저 기능. 한글(hwp)·파워포인트·옛 워드(doc)는 지원하지 않는다.
   파일 내용은 글자로만 넣는다(HTML로 끼워 넣지 않는다). */
(() => {
  const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/';
  const PDFJS = CDN + 'pdf.js/3.11.174/pdf.min.js';
  const PDFWORKER = CDN + 'pdf.js/3.11.174/pdf.worker.min.js';
  const SHEETJS = CDN + 'xlsx/0.18.5/xlsx.full.min.js';
  const MAMMOTH = CDN + 'mammoth/1.8.0/mammoth.browser.min.js';
  const ROWS = 500, COLS = 60, PAGES = 30;
  const KINDS = { pdf: 'pdf', xlsx: 'sheet', xlsm: 'sheet', xls: 'sheet', xlsb: 'sheet', docx: 'docx', jpg: 'image', jpeg: 'image', png: 'image', mp4: 'video', m4v: 'video', mov: 'video', webm: 'video' };
  const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm' };
  const extOf = (name) => (String(name).match(/\.([a-z0-9]+)$/i) || ['', ''])[1].toLowerCase();

  const loading = {};
  function load(url) {
    if (!loading[url]) {
      loading[url] = new Promise((ok, no) => {
        const s = document.createElement('script');
        UI.setLib(s, url);
        s.onload = ok;
        s.onerror = () => { delete loading[url]; s.remove(); no(new Error('미리보기 도구를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.')); };
        document.head.append(s);
      });
    }
    return loading[url];
  }

  /* ---------- 종류별 그리기. body에 넣고, 닫을 때 정리할 것은 done에 담는다. ---------- */
  async function showPdf(bytes, body, done, open) {
    /* 작업 스크립트를 함께 불러 두면 별도 작업자 없이 화면에서 처리한다(보안 정책상 바깥 작업자는 못 띄운다). */
    await load(PDFWORKER);
    await load(PDFJS);
    const lib = window.pdfjsLib;
    lib.GlobalWorkerOptions.workerSrc = PDFWORKER;
    const doc = await lib.getDocument({ data: bytes, isEvalSupported: false, cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/', cMapPacked: true }).promise;
    done.push(() => doc.destroy());
    const total = Math.min(doc.numPages, PAGES);
    body.replaceChildren();
    for (let n = 1; n <= total && open(); n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const width = Math.max(280, body.clientWidth - 4);
      const view = page.getViewport({ scale: (width / base.width) * Math.min(2, window.devicePixelRatio || 1) });
      const canvas = h('canvas', { class: 'pv-page', width: Math.floor(view.width), height: Math.floor(view.height), role: 'img', 'aria-label': n + '쪽' });
      body.append(canvas);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: view }).promise;
    }
    if (doc.numPages > total) body.append(h('p', { class: 'sub' }, '앞의 ' + total + '쪽만 보여 줍니다(전체 ' + doc.numPages + '쪽). 나머지는 내려받아 확인해 주세요.'));
  }

  function sheetTable(ws) {
    if (!ws || !ws['!ref']) return h('p', { class: 'sub' }, '내용이 없는 시트입니다.');
    const all = XLSX.utils.decode_range(ws['!ref']);
    /* 서식만 있는 빈 줄·칸은 잘라낸다. */
    let lastR = -1, lastC = -1;
    Object.keys(ws).forEach((k) => {
      if (k[0] === '!' || ws[k].v === undefined || ws[k].v === '') return;
      const p = XLSX.utils.decode_cell(k);
      if (p.r > lastR) lastR = p.r;
      if (p.c > lastC) lastC = p.c;
    });
    if (lastR < 0) return h('p', { class: 'sub' }, '내용이 없는 시트입니다.');
    const hiddenC = (c) => !!(ws['!cols'] && ws['!cols'][c] && ws['!cols'][c].hidden);
    const hiddenR = (r) => !!(ws['!rows'] && ws['!rows'][r] && ws['!rows'][r].hidden);
    const spans = {}, covered = new Set();
    (ws['!merges'] || []).forEach((m) => {
      /* 병합 범위까지는 표를 넓힌다(내용이 시작 칸에 있을 때). */
      const first = ws[XLSX.utils.encode_cell(m.s)];
      if (first && first.v !== undefined && first.v !== '') { lastR = Math.max(lastR, m.e.r); lastC = Math.max(lastC, m.e.c); }
    });
    const endR = Math.min(lastR, all.s.r + ROWS - 1), endC = Math.min(lastC, all.s.c + COLS - 1);
    (ws['!merges'] || []).forEach((m) => {
      let rows = 0, cols = 0, top = -1, left = -1;
      for (let r = m.s.r; r <= Math.min(m.e.r, endR); r++) if (!hiddenR(r)) { rows++; if (top < 0) top = r; }
      for (let c = m.s.c; c <= Math.min(m.e.c, endC); c++) if (!hiddenC(c)) { cols++; if (left < 0) left = c; }
      if (!rows || !cols) return;
      for (let r = m.s.r; r <= Math.min(m.e.r, endR); r++) for (let c = m.s.c; c <= Math.min(m.e.c, endC); c++) covered.add(r + ':' + c);
      covered.delete(top + ':' + left);
      spans[top + ':' + left] = { rows, cols, from: XLSX.utils.encode_cell(m.s) };
    });
    const cols = [];
    for (let c = all.s.c; c <= endC; c++) if (!hiddenC(c)) cols.push(c);
    const widthOf = (c) => Math.min(360, Math.max(28, Math.round((ws['!cols'] && ws['!cols'][c] && ws['!cols'][c].wpx) || 72)));
    const trs = [];
    for (let r = all.s.r; r <= endR; r++) {
      if (hiddenR(r)) continue;
      trs.push(h('tr', null, cols.map((c) => {
        const key = r + ':' + c;
        if (covered.has(key)) return null;
        const sp = spans[key];
        const cell = ws[sp ? sp.from : XLSX.utils.encode_cell({ r, c })];
        const text = cell ? String(cell.w !== undefined ? cell.w : (cell.v !== undefined ? cell.v : '')) : '';
        return h('td', { colspan: sp ? sp.cols : 1, rowspan: sp ? sp.rows : 1, class: cell && cell.t === 'n' ? 'num' : '' }, text);
      })));
    }
    const table = h('table', { class: 'pv-sheet' }, h('colgroup', null, cols.map((c) => h('col', { style: 'width:' + widthOf(c) + 'px' }))), h('tbody', null, trs));
    table.style.width = cols.reduce((s, c) => s + widthOf(c), 0) + 'px';
    const cut = lastR > endR || lastC > endC;
    return h('div', null, h('div', { class: 'pv-scroll' }, table), cut ? h('p', { class: 'sub' }, '표가 커서 앞부분만 보여 줍니다. 전체는 내려받아 확인해 주세요.') : null);
  }

  /* 엑셀 안에 넣은 사진(작업표준서 등). 자리는 알 수 없어 표 아래에 모아 보여 준다. */
  function sheetPictures(wb, done) {
    const files = wb.files || {};
    const names = Object.keys(files).filter((n) => /xl\/media\/[^/]+\.(png|jpe?g|gif)$/i.test(n));
    if (!names.length) return null;
    const imgs = names.slice(0, 60).map((n) => {
      const data = files[n] && files[n].content;
      if (!data) return null;
      const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: MIME[extOf(n)] }));
      done.push(() => URL.revokeObjectURL(url));
      return h('img', { src: url, alt: '문서 속 사진', loading: 'lazy' });
    }).filter(Boolean);
    return imgs.length ? h('div', { class: 'pv-media' }, h('h3', null, '문서에 들어 있는 사진 ' + imgs.length + '장'), imgs) : null;
  }

  async function showSheet(bytes, body, done) {
    await load(SHEETJS);
    const wb = XLSX.read(bytes, { type: 'array', cellStyles: true, bookFiles: true, sheetRows: ROWS + 1 });
    const info = (wb.Workbook && wb.Workbook.Sheets) || [];
    const names = wb.SheetNames.filter((n, i) => !(info[i] && info[i].Hidden));
    const area = h('div');
    const tabs = h('div', { class: 'seg pv-tabs' });
    const pick = (name) => {
      tabs.replaceChildren(...names.map((n) => h('button', { type: 'button', class: 'seg-btn' + (n === name ? ' on' : ''), onclick: () => pick(n) }, n)));
      area.replaceChildren(sheetTable(wb.Sheets[name]));
    };
    tabs.hidden = names.length < 2;
    body.replaceChildren(h('p', { class: 'sub' }, '글자와 숫자 위주로 보여 줍니다. 색·테두리·도형·인쇄 모양은 원본과 다릅니다.'), tabs, area);
    pick(names[0]);
    const pics = sheetPictures(wb, done);
    if (pics) body.append(pics);
  }

  /* mammoth가 만든 HTML에서 정해 둔 태그와 속성만 옮긴다. */
  const TAGS = ['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'STRONG', 'EM', 'B', 'I', 'U', 'S', 'SUP', 'SUB', 'BR', 'IMG', 'A'];
  function clean(node) {
    if (node.nodeType === 3) return document.createTextNode(node.nodeValue);
    if (node.nodeType !== 1) return null;
    const kids = Array.from(node.childNodes).map(clean).filter(Boolean);
    if (!TAGS.includes(node.tagName) || node.tagName === 'A') { const f = document.createDocumentFragment(); f.append(...kids); return f; }
    const el = document.createElement(node.tagName);
    if (node.tagName === 'IMG') {
      const src = node.getAttribute('src') || '';
      if (!/^data:image\/(png|jpe?g|gif);base64,/i.test(src)) return null;
      el.src = src;
      el.alt = '문서 속 사진';
    }
    ['colspan', 'rowspan'].forEach((a) => { if (node.hasAttribute(a)) el.setAttribute(a, String(Number(node.getAttribute(a)) || 1)); });
    el.append(...kids);
    return el;
  }
  async function showDocx(bytes, body) {
    await load(MAMMOTH);
    const out = await window.mammoth.convertToHtml({ arrayBuffer: bytes.buffer });
    const parsed = new DOMParser().parseFromString(out.value, 'text/html');
    const doc = h('div', { class: 'pv-doc' }, Array.from(parsed.body.childNodes).map(clean).filter(Boolean));
    body.replaceChildren(h('p', { class: 'sub' }, '글과 표, 사진 위주로 보여 줍니다. 쪽 모양은 원본과 다릅니다.'), doc);
  }

  function showMedia(kind, bytes, ext, body, done, name) {
    const url = URL.createObjectURL(new Blob([bytes], { type: MIME[ext] }));
    done.push(() => URL.revokeObjectURL(url));
    body.replaceChildren(kind === 'image'
      ? h('img', { class: 'pv-img', src: url, alt: name })
      : h('video', { class: 'pv-img', src: url, controls: true, playsinline: true, controlslist: 'nodownload' }));
  }

  /* ---------- 창 ---------- */
  function open(it) {
    const ext = extOf(it.name), kind = KINDS[ext];
    if (!kind) return;
    const done = [];
    let shown = true;
    const body = h('div', { class: 'pv-body' }, h('p', { class: 'sub pv-wait', role: 'status' }, '불러오는 중입니다(' + UI.size(it.size) + '). 큰 파일은 처음 한 번만 오래 걸립니다.'));
    const x = h('button', { class: 'vmodal-x', type: 'button', 'aria-label': '닫기', onclick: () => close() }, '×');
    const save = h('button', { class: 'btn', type: 'button' }, UI.icon('download'), '내려받기');
    save.onclick = () => UI.libDownload(it, save);
    const box = h('div', { class: 'lic-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': it.title + ' 미리보기', onclick: (e) => { if (e.target === box) close(); } },
      h('div', { class: 'lic-modal-box pv-box' },
        h('div', { class: 'lic-modal-head' }, h('h2', null, it.title), h('div', { class: 'pv-actions' }, save, x)),
        body));
    const from = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const close = () => {
      shown = false;
      box.remove();
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('hashchange', close);
      document.body.classList.remove('no-scroll');
      done.splice(0).forEach((f) => { try { f(); } catch (e) { /* 정리 실패는 무시 */ } });
      if (from && from.isConnected) from.focus();
    };
    document.addEventListener('keydown', onKey);
    window.addEventListener('hashchange', close);
    document.body.classList.add('no-scroll');
    document.body.append(box);
    x.focus();

    (async () => {
      const wait = body.firstChild;
      /* 보기 도구는 파일을 받는 동안 함께 불러온다(실패하면 그릴 때 다시 시도한다). */
      ({ pdf: [PDFWORKER, PDFJS], sheet: [SHEETJS], docx: [MAMMOTH] }[kind] || []).forEach((u) => load(u).catch(() => {}));
      const bytes = await UI.libBytes(it, (pct) => { wait.textContent = '불러오는 중 ' + pct + '%'; });
      if (!shown) return;
      if (kind === 'pdf') await showPdf(bytes.data, body, done, () => shown);
      else if (kind === 'sheet') await showSheet(bytes.data, body, done);
      else if (kind === 'docx') await showDocx(bytes.data, body);
      else showMedia(kind, bytes.data, ext, body, done, it.name);
      if (!shown) done.splice(0).forEach((f) => f());
    })().catch((e) => {
      if (shown) body.replaceChildren(h('p', { class: 'form-error' }, '미리 볼 수 없습니다. ' + (e && /[가-힣]/.test(e.message) ? e.message : '파일이 암호로 잠겼거나 깨졌을 수 있습니다. 내려받아 확인해 주세요.')));
      if (e && !/[가-힣]/.test(e.message)) console.warn(e);
    });
  }

  UI.libPreview = open;
  UI.canPreview = (name) => !!KINDS[extOf(name)];
})();
