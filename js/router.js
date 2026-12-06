/* 해시 주소 처리. */
const Router = {
  routes: [],
  add(pattern, view) {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:[a-z]+/gi, (m) => { keys.push(m.slice(1)); return '([^/]+)'; }) + '$');
    if (keys.length) Router.routes.push({ re, keys, view });
    else Router.routes.unshift({ re, keys, view });
  },
  /* 다른 화면 안에 이 주소의 화면을 그릴 때 쓴다(관리자 메뉴 안에 KPI 팀 현황 등을 띄울 때). */
  find(path) {
    for (const r of Router.routes) {
      const m = path.match(r.re);
      if (m) { const params = {}; r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); }); return { view: r.view, params }; }
    }
    return null;
  },
  path() { return (location.hash || '#/').slice(1) || '/'; },
  go(path) {
    if (Router.path() === path) Router.render();
    else location.hash = path;
  },
  render() {
    const path = Router.path().split('?')[0];
    const seq = (Router.seq = (Router.seq || 0) + 1);
    App.closeMenus();
    document.body.dataset.page = path === '/' ? 'home' : (path === '/login' ? 'login' : 'sub');
    if (!App.authed()) {
      if (path !== '/login') Store.draftSet('return', Router.path());
      return Views.login();
    }
    if (App.user && App.user.mustChange && path !== '/account/password') { Router.go('/account/password'); return undefined; }
    if (UI.has('GUEST') && !/^\/(kpi\/team|kpi\/team\/[A-Z][A-Z0-9]*|kpi\/best|account\/password|account\/font|game)?$/.test(path)
      && !(UI.has('OTHER') && /^\/(board\/notice|board\/notice\/\d+|board\/plan\/\d+|plan|library)$/.test(path))) { Router.go('/'); return undefined; }
    const app = document.getElementById('app');
    for (const r of Router.routes) {
      const m = path.match(r.re);
      if (m) {
        const params = {};
        r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
        window.scrollTo(0, 0);
        return r.view(params, app, () => seq === Router.seq);
      }
    }
    app.replaceChildren(UI.hero('페이지를 찾을 수 없습니다', '주소가 바뀌었거나 없는 화면입니다.'), h('section', { class: 'section' }, UI.empty('메뉴에서 다시 골라 주세요.', 'notfound'), h('p', { class: 'center' }, h('a', { class: 'btn', href: '#/' }, '홈으로'))));
    return undefined;
  }
};
window.addEventListener('hashchange', () => Router.render());
