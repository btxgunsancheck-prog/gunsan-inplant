/* 우수개선현황 일괄 올리기(2026-12-15): ScoreCard 엑셀(xlsb·xlsx)의 '우수개선현황' 시트에서 건별 내용과 사진을 읽어 한 번에 올린다.
   개선활동 결과표가 10줄 간격으로 이어진 시트다. 사진은 그림이 놓인 위치(행·열)로 건과 개선 전/후를 가른다. */
(() => {
  const pad = (n) => String(n).padStart(2, '0');
  const LABELS = ['팀', '직장(공정)', '활동기간', '담당자', '문제점', '개선내용', '기대효과', '개선전', '개선후'];
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp' };
  const txt = (v) => String(v === null || v === undefined ? '' : v).replace(/\r/g, '').trim();
  const squash = (s) => txt(s).split('\n').map((l) => l.trim()).filter(Boolean).join('\n').replace(/^▶\s*/gm, '').trim();

  /* ---------- 시트 읽기 ---------- */
  function parseCards(grid, rowOffset) {
    const starts = [];
    grid.forEach((row, i) => { if (row.some((v) => /개선활동\s*결과표/.test(txt(v)))) starts.push(i); });
    return starts.map((s, k) => {
      const end = k + 1 < starts.length ? starts[k + 1] : grid.length;
      const block = grid.slice(s, end);
      let seq = 0, year = '';
      block[0].forEach((v) => { const m = txt(v).match(/(\d{4})-사내-(\d+)/); if (m) { year = m[1]; seq = Number(m[2]); } });
      const val = (label) => {
        for (const row of block) {
          for (let j = 0; j < row.length; j++) {
            if (txt(row[j]).replace(/\s/g, '') !== label) continue;
            for (let q = j + 1; q < row.length; q++) {
              const t = txt(row[q]);
              if (!t) continue;
              return LABELS.includes(t.replace(/\s/g, '')) ? '' : t;
            }
            return '';
          }
        }
        return '';
      };
      const effect = val('기대효과');
      const mq = effect.match(/정성적\s*효과\s*[:：]\s*([\s\S]*?)(?=▶?\s*정량적\s*효과|$)/);
      const mn = effect.match(/정량적\s*효과\s*[:：]\s*([\s\S]*)$/);
      const quant = mn ? squash(mn[1]) : '';
      const won = quant.match(/(\d+(?:\.\d+)?)\s*만\s*원/);
      return {
        seq, year, startRow: rowOffset + s, endRow: rowOffset + end,
        process: val('직장(공정)'), period: val('활동기간'), owner: val('담당자'),
        issue: squash(val('문제점')), counter: squash(val('개선내용')),
        qual: mq ? squash(mq[1]) : (mn ? '' : squash(effect)), quant,
        amount: won ? String(Number((Number(won[1]) / 100).toFixed(2))) : '',
        before: [], after: []
      };
    });
  }

  /* 활동기간 문자열에서 날짜를 고른다. 끝 날짜 우선, 월·일이 틀린 오타(2026.92.12 등)는 건너뛴다. */
  function pickDate(period, year) {
    const found = [];
    const re = /(\d{4})\.(\d{1,2})\.(\d{1,2})(?!\d)/g;
    let m;
    while ((m = re.exec(period))) {
      const mo = Number(m[2]), d = Number(m[3]);
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) found.push(m[1] + '-' + pad(mo) + '-' + pad(d));
    }
    const inYear = found.filter((x) => x.slice(0, 4) === String(year));
    return inYear.length ? inYear[inYear.length - 1] : '';
  }

  /* ---------- 사진 읽기(xlsx와 xlsb 모두) ---------- */
  async function sheetPictures(buf, sheetName) {
    const T = window.XlsTools;
    const z = await T.unzipAll(buf);
    const td = new TextDecoder();
    const xml = async (name) => { const b = await z.get(name); return b ? new DOMParser().parseFromString(td.decode(b), 'application/xml') : null; };
    const resolve = (base, target) => {
      if (target.startsWith('/')) return target.slice(1);
      const parts = base.split('/'); parts.pop();
      target.split('/').forEach((t) => { if (t === '..') parts.pop(); else if (t !== '.') parts.push(t); });
      return parts.join('/');
    };
    const rels = async (file) => {
      const dir = file.slice(0, file.lastIndexOf('/') + 1), base = file.slice(file.lastIndexOf('/') + 1);
      const d = await xml(dir + '_rels/' + base + '.rels');
      const m = {};
      if (d) [...d.getElementsByTagName('Relationship')].forEach((r) => { m[r.getAttribute('Id')] = { type: r.getAttribute('Type'), to: resolve(file, r.getAttribute('Target')) }; });
      return m;
    };
    let sheetFile = '';
    if (z.has('xl/workbook.xml')) {
      const wb = await xml('xl/workbook.xml');
      const sh = [...wb.getElementsByTagName('sheet')].find((x) => x.getAttribute('name') === sheetName);
      const rid = sh && (sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || sh.getAttribute('r:id'));
      const r = await rels('xl/workbook.xml');
      if (rid && r[rid]) sheetFile = r[rid].to;
    } else if (z.has('xl/workbook.bin')) {
      /* xlsb: 통합 문서의 시트 목록(BrtBundleSh, 기록 번호 156)에서 이름과 관계 번호를 읽는다. */
      const b = await z.get('xl/workbook.bin');
      const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
      let i = 0, rid = '';
      while (i < b.length) {
        let t = b[i++];
        if (t & 0x80) t = (t & 0x7f) | ((b[i++] & 0x7f) << 7);
        let len = 0, sh = 0, c;
        do { c = b[i++]; len |= (c & 0x7f) << sh; sh += 7; } while (c & 0x80);
        if (t === 156) {
          const nl = dv.getUint32(i + 8, true);
          const id = new TextDecoder('utf-16le').decode(b.subarray(i + 12, i + 12 + nl * 2));
          const p = i + 12 + nl * 2;
          const ml = dv.getUint32(p, true);
          const name = new TextDecoder('utf-16le').decode(b.subarray(p + 4, p + 4 + ml * 2));
          if (name === sheetName) { rid = id; break; }
        }
        i += len;
      }
      const r = await rels('xl/workbook.bin');
      if (rid && r[rid]) sheetFile = r[rid].to;
    }
    if (!sheetFile) return [];
    const dr = Object.values(await rels(sheetFile)).find((r) => /\/drawing$/.test(r.type));
    if (!dr) return [];
    const drawing = await xml(dr.to);
    const drRels = await rels(dr.to);
    if (!drawing) return [];
    const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const num = (el, tag) => { const n = el && el.getElementsByTagNameNS('*', tag)[0]; return n ? Number(n.textContent) : null; };
    const out = [];
    for (const a of [...drawing.documentElement.children]) {
      const blip = a.getElementsByTagNameNS('*', 'blip')[0];
      const from = a.getElementsByTagNameNS('*', 'from')[0], to = a.getElementsByTagNameNS('*', 'to')[0];
      if (!blip || !from) continue;
      const rel = drRels[blip.getAttributeNS(R, 'embed') || blip.getAttribute('r:embed')];
      if (!rel) continue;
      const ext = (rel.to.split('.').pop() || '').toLowerCase();
      if (!MIME[ext]) continue;
      const c1 = num(from, 'col'), c2 = to ? num(to, 'col') : c1;
      out.push({ row: num(from, 'row'), c1, c2, rel: rel.to, ext, bytes: null });
    }
    const used = {};
    out.forEach((p) => { used[p.rel] = (used[p.rel] || 0) + 1; });
    const keep = out.filter((p) => used[p.rel] < 4);   /* 건마다 반복되는 로고 제외 */
    for (const p of keep) p.bytes = await z.get(p.rel);
    return keep.filter((p) => p.bytes);
  }

  const imgSize = (bytes, ext) => new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob([bytes], { type: MIME[ext] }));
    const el = new Image();
    el.onload = () => resolve({ w: el.naturalWidth, h: el.naturalHeight, url });
    el.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    el.src = url;
  });

  /* ---------- 화면 ---------- */
  window.BestImport = function () {
    const wrap = h('div', { class: 'best-import' });
    const file = h('input', { type: 'file', accept: '.xlsb,.xlsx,.xlsm', 'aria-label': 'ScoreCard 엑셀 파일' });
    const status = h('p', { class: 'hint' });
    const preview = h('div');
    let busy = false;

    file.onchange = async () => {
      const f = file.files[0];
      if (!f || busy) return;
      busy = true;
      preview.replaceChildren(UI.skeleton(4));
      status.textContent = '파일을 읽는 중입니다. 사진이 많으면 잠시 걸립니다.';
      try {
        await window.XlsTools.loadSheet();
        const buf = await f.arrayBuffer();
        const names = window.XLSX.read(buf, { type: 'array', bookSheets: true }).SheetNames;
        const name = names.find((n) => /우수개선/.test(n));
        if (!name) throw new Error("'우수개선현황' 시트를 찾을 수 없습니다.");
        const wb = window.XLSX.read(buf, { type: 'array', sheets: name });
        const ws = wb.Sheets[name];
        const rg = window.XLSX.utils.decode_range(ws['!ref']);
        const grid = window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
        const cards = parseCards(grid, rg.s.r).filter((c) => c.seq && c.issue);
        if (!cards.length) throw new Error('개선활동 결과표를 찾지 못했습니다.');
        const pics = await sheetPictures(buf, name);
        for (const p of pics) {
          const size = await imgSize(p.bytes, p.ext);
          if (!size) continue;
          if (size.w / size.h > 3.5 || size.h < 60) { URL.revokeObjectURL(size.url); continue; }   /* 라벨·띠 그림 제외 */
          p.url = size.url;
          const card = cards.filter((c) => c.startRow <= p.row).pop();
          if (!card) { URL.revokeObjectURL(size.url); continue; }
          ((p.c1 + p.c2) / 2 < 6.5 ? card.before : card.after).push(p);
        }
        cards.forEach((c) => {
          [c.before, c.after].forEach((l) => l.sort((a, b) => a.c1 - b.c1));
          c.over = c.before.length > 3 || c.after.length > 3;
          c.before = c.before.slice(0, 3); c.after = c.after.slice(0, 3);
          c.year = c.year || String(new Date().getFullYear());
          c.date = pickDate(c.period, c.year);
        });
        /* 같은 번호가 또 나오면(샘플) 사진 없는 쪽을 제외로 표시한다. */
        const seen = {};
        cards.forEach((c) => { c.dup = !!seen[c.seq]; seen[c.seq] = true; c.use = !c.dup && (c.before.length + c.after.length) > 0; });
        await show(cards, name);
      } catch (e) {
        preview.replaceChildren(h('p', { class: 'sub' }, e.message || '파일을 읽지 못했습니다.'));
      } finally { busy = false; status.textContent = ''; }
    };

    async function show(cards, sheetName) {
      const year = cards[0].year;
      let info = { items: [] };
      try { info = await Api.call('bestImportInfo', { year }); } catch (e) { UI.toast(e.message, true); }
      const replaceOld = h('input', { type: 'checkbox', checked: true });
      const thumbs = (list) => h('div', { class: 'bi-thumbs' }, list.length ? list.map((p) => h('img', { src: p.url, alt: '' })) : h('span', { class: 'sub' }, '없음'));
      const rows = cards.map((c) => {
        const chk = h('input', { type: 'checkbox', checked: c.use, 'aria-label': c.seq + '번 올리기' });
        chk.onchange = () => { c.use = chk.checked; refresh(); };
        const date = h('input', { type: 'date', value: c.date, min: year + '-01-01', max: year + '-12-31', 'aria-label': c.seq + '번 일자' });
        date.onchange = () => { c.date = date.value; refresh(); };
        const note = c.dup ? '번호 중복(샘플)' : !(c.before.length + c.after.length) ? '사진 없음' : c.over ? '사진 4장 이상은 3장까지' : !c.date ? '일자를 직접 골라 주세요' : '';
        return h('tr', null, h('td', null, chk), h('td', { class: 'num' }, c.seq), h('td', null, c.process || '-'),
          h('td', null, h('div', { class: 'bi-period' }, c.period || '-'), date),
          h('td', null, c.owner || '-'), h('td', { class: 'bi-issue' }, c.issue.slice(0, 60)),
          h('td', null, thumbs(c.before)), h('td', null, thumbs(c.after)), h('td', { class: 'sub' }, note));
      });
      const summary = h('p', { class: 'sub' });
      const btn = h('button', { class: 'btn', type: 'button' }, '올리기');
      const progress = h('p', { class: 'hint' });
      const refresh = () => {
        const n = cards.filter((c) => c.use).length;
        const noDate = cards.filter((c) => c.use && !c.date).length;
        summary.textContent = year + '년 ' + n + '건을 올립니다.' + (noDate ? ' (일자가 없는 ' + noDate + '건은 일자를 골라 주세요)' : '');
        btn.disabled = !n || noDate > 0;
      };
      refresh();
      btn.onclick = async () => {
        const use = cards.filter((c) => c.use);
        const oldIds = replaceOld.checked ? info.items.map((x) => x.id) : [];
        const ask = '기존 우수개선 ' + oldIds.length + '건을 삭제하고 ' + use.length + '건을 새로 올립니다. 계속할까요?';
        if (!window.confirm(ask)) return;
        btn.disabled = true;
        try {
          const total = use.reduce((s, c) => s + c.before.length + c.after.length, 0);
          let done = 0;
          const items = [];
          for (const c of use) {
            const ids = { before: [], after: [] };
            for (const side of ['before', 'after']) {
              for (const p of c[side]) {
                progress.textContent = '사진 올리는 중 ' + (++done) + ' / ' + total;
                const pf = new File([p.bytes], 'p.' + p.ext, { type: MIME[p.ext] });
                pf.cropRatio = 4 / 3;
                const data = await ImageTool.compress(pf);
                ids[side].push((await Api.call('bestPhoto', { year, data })).fileId);
              }
            }
            items.push({ seq: c.seq, date: c.date, process: c.process, period: c.period, owner: c.owner, issue: c.issue, counter: c.counter,
              qual: c.qual, quant: c.quant, amount: c.amount, issuePhotos: ids.before, counterPhotos: ids.after });
          }
          progress.textContent = '저장하는 중입니다.';
          const res = await Api.call('bestImport', { year, removeIds: oldIds, items });
          UI.toast('우수개선 ' + res.added + '건을 올렸고 기존 ' + res.removed + '건을 삭제했습니다.');
          cards.forEach((c) => { c.use = false; });
          preview.replaceChildren(h('p', { class: 'sub' }, '완료했습니다. 우수개선현황에서 확인해 주세요.'), h('a', { class: 'btn', href: '#/kpi/best' }, '우수개선현황 보기'));
        } catch (e) { UI.toast(e.message, true); progress.textContent = ''; btn.disabled = false; }
      };
      preview.replaceChildren(
        h('p', { class: 'sub' }, "'" + sheetName + "' 시트에서 " + cards.length + '건을 찾았습니다. 사진이 없거나 번호가 겹치는 건은 제외로 표시했습니다.'),
        h('div', { class: 'table-wrap' }, h('table', { class: 'data bi-table' },
          h('thead', null, h('tr', null, ['올림', '번호', '직장(공정)', '활동기간 / 일자', '담당자', '문제점', '개선 전', '개선 후', '비고'].map((x) => h('th', null, x)))),
          h('tbody', null, rows))),
        h('label', { class: 'check-row' }, replaceOld, ' 기존에 등록된 우수개선 ' + info.items.length + '건을 모두 삭제하고 교체'),
        summary, h('div', { class: 'row-btns' }, btn), progress);
    }

    fill(wrap, h('h2', { class: 'block-h' }, '우수개선 일괄 올리기'),
      h('p', { class: 'sub' }, "ScoreCard 엑셀(예: 2026년 KPI ScoreCard (군산HDI팀)기준 11월)을 고르면 '우수개선현황' 시트의 개선활동 결과표를 건별로 읽고, 사진은 개선 전/후로 나눠 올립니다. 마감한 달의 건도 올릴 수 있고 이미 마감한 수치는 바뀌지 않습니다."),
      UI.field('ScoreCard 엑셀 파일', file), status, preview);
    return wrap;
  };
  window.BestImport.pictures = sheetPictures;
})();
