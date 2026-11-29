// DOM 界面层：主菜单 / 暂停 / 结算。放在 #app 内部，随伪横屏一起旋转（浏览器自动处理点击坐标）。
import { HEROES, HERO_IDS } from '../data/heroes.js';
import { MODES, MODE_IDS } from '../modes/index.js';
import { drawPortrait } from '../render/sprites.js';

const $ = (sel) => document.querySelector(sel);

export class Screens {
  constructor({ onStart, onResume, onRestart, onMenu, sfx }) {
    this.cb = { onStart, onResume, onRestart, onMenu };
    this.sfx = sfx;
    const saved = JSON.parse(localStorage.getItem('ba_prefs') || '{}');
    this.sel = { mode: saved.mode in MODES ? saved.mode : 'gemgrab', hero: saved.hero in HEROES ? saved.hero : 'spark', difficulty: saved.difficulty || 'normal' };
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
    $('#btn-start').onclick = () => { this.click(); this.save(); this.cb.onStart({ ...this.sel }); };
    this.refresh();
  }
  refresh() {
    document.querySelectorAll('.mode-card').forEach((b) => b.classList.toggle('selected', b.dataset.id === this.sel.mode));
    document.querySelectorAll('.hero-card').forEach((b) => b.classList.toggle('selected', b.dataset.id === this.sel.hero));
    document.querySelectorAll('#difficulty button').forEach((b) => b.classList.toggle('selected', b.dataset.d === this.sel.difficulty));
    const h = HEROES[this.sel.hero];
    $('#hero-info').innerHTML = `<b>${h.name}</b> · ${h.title}　生命 ${h.hp}<br><span>${h.desc}</span>`;
  }
  show(name) {
    for (const s of ['menu', 'pause', 'result']) $('#screen-' + s).hidden = s !== name;
    $('#hud-buttons').hidden = name === 'menu';
  }
  showResult(game, playerId) {
    const me = game.fighterById(playerId);
    const r = game.result;
    let title, cls;
    if (r.ffa) {
      const rank = me?.rank ?? 1;
      title = rank === 1 ? '🏆 第 1 名！' : `第 ${rank} 名`; cls = rank <= 2 ? 'win' : 'lose';
    } else if (r.winner == null) { title = '平局'; cls = 'draw'; }
    else if (r.winner === me?.team) { title = '胜利！'; cls = 'win'; }
    else { title = '失败'; cls = 'lose'; }
    const el = $('#result-title'); el.textContent = title; el.className = cls;
    $('#result-reason').textContent = r.reason || '';
    const rows = game.fighters.slice().sort((a, b) => (a.team - b.team) || (b.kills - a.kills)).map((f) =>
      `<tr class="${f.id === playerId ? 'me' : ''} t${f.team === me?.team ? 'a' : 'b'}"><td>${f.name}</td><td>${HEROES[f.heroId].name}</td><td>${f.kills}</td><td>${f.deaths}</td><td>${Math.round(f.damageDealt)}</td></tr>`).join('');
    $('#result-table').innerHTML = `<tr><th>玩家</th><th>角色</th><th>击倒</th><th>阵亡</th><th>伤害</th></tr>${rows}`;
    this.show('result');
    this.sfx.play(cls === 'win' ? 'win' : 'lose');
  }
}
