// DOM 界面层：主菜单 / 暂停 / 结算。放在 #app 内部，随伪横屏一起旋转（浏览器自动处理点击坐标）。
import { HEROES, HERO_IDS } from '../data/heroes.js';
import { MODES, MODE_IDS } from '../modes/index.js';
import { drawPortrait } from '../render/sprites.js';

const $ = (sel) => document.querySelector(sel);

export class Screens {
  constructor({ onStart, onResume, onRestart, onMenu, onOnline, sfx }) {
    this.cb = { onStart, onResume, onRestart, onMenu, onOnline };
    this.sfx = sfx;
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('ba_prefs') || '{}'); } catch {}
    this.sel = {
      mode: saved.mode in MODES ? saved.mode : 'gemgrab', hero: saved.hero in HEROES ? saved.hero : 'spark', difficulty: saved.difficulty || 'normal',
      players: ['solo', 'coop', 'versus'].includes(saved.players) ? saved.players : 'solo', hero2: saved.hero2 in HEROES ? saved.hero2 : 'boulder',
      name: saved.name || '', room: saved.room || '',
    };
    this.buildMenu();
    $('#btn-resume').onclick = () => { this.click(); onResume(); };
    $('#btn-restart').onclick = () => { this.click(); onRestart(); };
    $('#btn-menu').onclick = () => { this.click(); onMenu(); };
    $('#btn-again').onclick = () => { this.click(); onRestart(); };
    $('#btn-result-menu').onclick = () => { this.click(); onMenu(); };
  }
  click() { this.sfx.unlock(); this.sfx.play('click'); }
  save() { localStorage.setItem('ba_prefs', JSON.stringify(this.sel)); }

  buildMenu() {
    const modes = $('#mode-list');
    modes.innerHTML = '';
    for (const id of MODE_IDS) {
      const m = MODES[id];
      const b = document.createElement('button');
      b.className = 'card mode-card'; b.dataset.id = id;
      b.innerHTML = `<span class="mode-name">${m.name}</span><span class="tag">${m.short}</span><span class="mode-desc">${m.desc}</span>`;
      b.onclick = () => { this.click(); this.sel.mode = id; this.refresh(); };
      modes.appendChild(b);
    }
    const heroes = $('#hero-list');
    heroes.innerHTML = '';
    for (const id of HERO_IDS) {
      const h = HEROES[id];
      const b = document.createElement('button');
      b.className = 'card hero-card'; b.dataset.id = id;
      const cv = document.createElement('canvas'); cv.width = 120; cv.height = 120;
      drawPortrait(cv, id, h.colors);
      b.appendChild(cv);
      b.insertAdjacentHTML('beforeend', `<span class="hero-name">${h.name}</span><span class="hero-role">${h.role}</span>`);
      b.onclick = () => { this.click(); this.sel.hero = id; this.refresh(); };
      heroes.appendChild(b);
    }
    document.querySelectorAll('#difficulty button').forEach((b) => {
      b.onclick = () => { this.click(); this.sel.difficulty = b.dataset.d; this.refresh(); };
    });
    document.querySelectorAll('#players button[data-p]').forEach((b) => {
      b.onclick = () => { this.click(); this.sel.players = b.dataset.p; this.refresh(); };
    });
    $('#btn-p2hero').onclick = () => { this.click(); this.sel.hero2 = HERO_IDS[(HERO_IDS.indexOf(this.sel.hero2) + 1) % HERO_IDS.length]; this.refresh(); };
    $('#btn-start').onclick = () => { this.click(); this.save(); this.cb.onStart({ ...this.sel }); };
    $('#btn-online').onclick = () => { this.click(); this.save(); this.cb.onOnline?.(); };
    this.refresh();
  }
  refresh() {
    document.querySelectorAll('.mode-card').forEach((b) => b.classList.toggle('selected', b.dataset.id === this.sel.mode));
    document.querySelectorAll('.hero-card').forEach((b) => b.classList.toggle('selected', b.dataset.id === this.sel.hero));
    document.querySelectorAll('#difficulty button').forEach((b) => b.classList.toggle('selected', b.dataset.d === this.sel.difficulty));
    document.querySelectorAll('#players button[data-p]').forEach((b) => b.classList.toggle('selected', b.dataset.p === this.sel.players));
    const two = this.sel.players !== 'solo';
    $('#btn-p2hero').hidden = !two;
    $('#btn-p2hero').textContent = `P2：${HEROES[this.sel.hero2].name} ▸`;
    $('#menu-hint').innerHTML = two
      ? 'P1：WASD 移动 · 鼠标左键/空格 射击 · 右键/E/F 超级技能（也可用第 2 个手柄）<br>P2：方向键移动 · Enter 或 / 射击（自动瞄准）· 右Shift 或 . 超级技能（第 1 个手柄优先给 P2）'
      : '手机：左半屏拖动移动 · 右下摇杆拖动瞄准、松手射击、轻点自动瞄准 · 星形按钮释放超级技能<br>电脑：WASD 移动 · 鼠标左键射击 · 空格自动瞄准 · 右键/E 超级技能 · F 自动超级技能 · Esc 暂停 · 支持手柄';
    const h = HEROES[this.sel.hero];
    const m = MODES[this.sel.mode];
    $('#hero-info').innerHTML = `<b>${h.name}</b> · ${h.title}　生命 ${h.hp}<br><span>${h.desc}</span>`
      + `<br class="compact-only"><span class="compact-only mode-line">【${m.name}】${m.desc}</span>`; // 矮屏幕：模式说明挪到这里显示
  }
  show(name) {
    for (const s of ['menu', 'pause', 'result', 'online']) $('#screen-' + s).hidden = s !== name;
    $('#hud-buttons').hidden = name === 'menu' || name === 'online';
  }
  /** 联机大厅：online = OnlineClient；actions = {create, join, start, leave, back, teams} */
  bindOnline(actions) {
    const nameEl = $('#ol-name'), codeEl = $('#ol-code');
    nameEl.value = this.sel.name || `玩家${Math.floor(Math.random() * 900 + 100)}`;
    codeEl.value = this.sel.room || '';
    const remember = () => { this.sel.name = nameEl.value.trim().slice(0, 12); this.sel.room = codeEl.value.trim().toUpperCase(); this.save(); };
    $('#ol-create').onclick = () => { this.click(); codeEl.value = String(Math.floor(1000 + Math.random() * 9000)); remember(); actions.join(this.sel.name, this.sel.room); };
    $('#ol-join-btn').onclick = () => { this.click(); remember(); actions.join(this.sel.name, this.sel.room); };
    $('#ol-start').onclick = () => { this.click(); actions.start(); };
    $('#ol-leave').onclick = () => { this.click(); actions.leave(); };
    $('#ol-back').onclick = () => { this.click(); actions.back(); };
    document.querySelectorAll('#ol-teams button').forEach((b) => { b.onclick = () => { this.click(); actions.teams(b.dataset.t); }; });
  }
  setOnlineStatus(msg) { $('#ol-status').textContent = msg || ''; }
  setPing(ms) { $('#ol-ping').textContent = ms == null ? '' : `延迟 ${ms}ms`; }
  renderRoom(room, myId) {
    $('#ol-join').hidden = !!room; $('#ol-room').hidden = !room;
    if (!room) return;
    const host = room.hostId === myId;
    $('#ol-room-code').textContent = room.code;
    $('#ol-mode').textContent = `${MODES[room.config.modeId]?.name || ''} · ${{ easy: '简单', normal: '普通', hard: '困难' }[room.config.difficulty]}电脑`;
    const myTeam = room.players.find((p) => p.id === myId)?.team ?? 0;
    $('#ol-players').innerHTML = room.players.map((p) => `<tr class="${p.id === myId ? 'me' : ''} t${p.team === myTeam ? 'a' : 'b'}"><td>${esc(p.name)}${p.id === room.hostId ? ' 👑' : ''}</td><td>${HEROES[p.heroId]?.name || ''}</td><td>${MODES[room.config.modeId]?.ffa ? '各自为战' : p.team === 0 ? '蓝方' : '红方'}</td></tr>`).join('');
    document.querySelectorAll('#ol-teams button').forEach((b) => { b.classList.toggle('selected', b.dataset.t === room.config.teams); b.disabled = !host; });
    $('#ol-start').hidden = !host;
    $('#ol-hint').textContent = room.inGame ? '对战进行中…' : host ? '模式与电脑难度使用主菜单当前的选择；角色使用你在主菜单选的角色。' : '等待房主开始…（角色使用你在主菜单选的角色）';
  }

  showResult(game, playerId, { versus = null } = {}) {
    const me = game.fighterById(playerId);
    const r = game.result;
    let title, cls;
    if (versus) {
      // 本地双人对抗：谁赢了
      const [a, b] = versus.map((id) => game.fighterById(id));
      let w = null;
      if (r.ffa) w = (a.rank ?? 9) < (b.rank ?? 9) ? 'P1' : (b.rank ?? 9) < (a.rank ?? 9) ? 'P2' : null;
      else w = r.winner === a.team ? 'P1' : r.winner === b.team ? 'P2' : null;
      title = w ? `🏆 ${w} 获胜！` : '平局'; cls = w ? 'win' : 'draw';
    } else if (r.ffa) {
      const rank = me?.rank ?? 1;
      title = rank === 1 ? '🏆 第 1 名！' : `第 ${rank} 名`; cls = rank <= 2 ? 'win' : 'lose';
    } else if (r.winner == null) { title = '平局'; cls = 'draw'; }
    else if (r.winner === me?.team) { title = '胜利！'; cls = 'win'; }
    else { title = '失败'; cls = 'lose'; }
    const el = $('#result-title'); el.textContent = title; el.className = cls;
    $('#result-reason').textContent = r.reason || '';
    const rows = game.fighters.slice().sort((a, b) => (a.team - b.team) || (b.kills - a.kills)).map((f) =>
      `<tr class="${f.id === playerId ? 'me' : ''} t${f.team === me?.team ? 'a' : 'b'}"><td>${esc(f.name)}</td><td>${HEROES[f.heroId].name}</td><td>${f.kills}</td><td>${f.deaths}</td><td>${Math.round(f.damageDealt)}</td></tr>`).join('');
    $('#result-table').innerHTML = `<tr><th>玩家</th><th>角色</th><th>击倒</th><th>阵亡</th><th>伤害</th></tr>${rows}`;
    this.show('result');
    this.sfx.play(cls === 'win' ? 'win' : 'lose');
  }
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
