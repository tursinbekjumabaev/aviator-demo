/* Aviator ULTRA PRO+ — script
   Features included:
   - LocalStorage for balance/stats/leaderboard/theme
   - Local multiplayer simulation
   - AutoBet / AutoCashout
   - 3D trail neon particles
   - Replay mode for last round
   - Sound pack + perf mode
   - Theme editor + presets
   - Admin local controls (force crash)
*/

// ------- Config / State -------
const LS_KEYS = {
  BAL: 'avi_bal',
  STATS: 'avi_stats',
  LB: 'avi_leaderboard',
  THEME: 'avi_theme',
  SETTINGS: 'avi_settings'
};

const DEFAULTS = {
  balance: 1000,
  stats: { rounds:0, wins:0, totalMult:0 },
  leaderboard: [],
  theme: { bg:'#0d1117', accent:'#22c55e', trail:'#ff8c00', preset:'dark' },
  settings: { perf:'auto' }
};

let state = {
  balance: DEFAULTS.balance,
  stats: DEFAULTS.stats,
  leaderboard: DEFAULTS.leaderboard,
  theme: DEFAULTS.theme,
  settings: DEFAULTS.settings
};

// Round state
let running = false;
let crashed = false;
let multiplier = 1.00;
let loopTimer = null;
let graphX = 0;
let replayData = null;
let adminUnlocked = false;
let forcedCrashAt = null;

// DOM
const $ = sel => document.querySelector(sel);
const $$ = sel => document.querySelectorAll(sel);

const balanceEl = $('#balance');
const betEl = $('#bet');
const startBtn = $('#startBtn');
const cashBtn = $('#cashBtn');
const autoBetToggle = $('#autoBetToggle');
const autoBetAmount = $('#autoBetAmount');
const autoCashToggle = $('#autoCashToggle');
const autoCashVal = $('#autoCashVal');
const multiplierEl = $('#multiplier');
const msgEl = $('#msg');
const graph = $('#graph');
const trail = $('#trail');
const plane = $('#plane');
const playersDiv = $('#players');
const lbDiv = $('#leaderboard');
const statRounds = $('#statRounds');
const statWins = $('#statWins');
const statWinRate = $('#statWinRate');
const statAvg = $('#statAvg');

const s_start = $('#s_start');
const s_cash = $('#s_cash');
const s_crash = $('#s_crash');
const s_bg = $('#s_bg');
const s_click = $('#s_click');

const themeBtn = $('#themeBtn');
const perfBtn = $('#perfBtn');
const adminBtn = $('#adminBtn');
const themeBg = $('#themeBg');
const themeAccent = $('#themeAccent');
const themeTrail = $('#themeTrail');
const themePreset = $('#themePreset');
const saveThemeBtn = $('#saveThemeBtn');
const perfMode = $('#perfMode');

const replayBtn = $('#replayBtn');
const replayOpenBtn = $('#replayOpenBtn');
const replayPlayBtn = $('#replayPlayBtn');
const lastRoundMult = $('#lastRoundMult');

const adminKey = $('#adminKey');
const adminApplyBtn = $('#adminApplyBtn');
const forceCrashBtn = $('#forceCrashBtn');
const clearStorageBtn = $('#clearStorageBtn');
const exportStatsBtn = $('#exportStatsBtn');

// Canvas contexts
graph.width = graph.clientWidth;
graph.height = graph.clientHeight;
trail.width = graph.width;
trail.height = graph.height;
const gctx = graph.getContext('2d');
const tctx = trail.getContext('2d');

// Performance tuning
let TARGET_FPS = 60;
let FRAME_INTERVAL = 1000 / TARGET_FPS;
function setPerf(mode){
  if(mode === 'high'){ TARGET_FPS = 60; }
  else if(mode === 'low'){ TARGET_FPS = 30; }
  else { // auto simple logic
    TARGET_FPS = window.devicePixelRatio > 1.5 ? 30 : 60;
  }
  FRAME_INTERVAL = 1000 / TARGET_FPS;
}

// ------- LocalStorage helpers -------
function saveState(){
  localStorage.setItem(LS_KEYS.BAL, JSON.stringify(state.balance));
  localStorage.setItem(LS_KEYS.STATS, JSON.stringify(state.stats));
  localStorage.setItem(LS_KEYS.LB, JSON.stringify(state.leaderboard));
  localStorage.setItem(LS_KEYS.THEME, JSON.stringify(state.theme));
  localStorage.setItem(LS_KEYS.SETTINGS, JSON.stringify(state.settings));
}
function loadState(){
  try{
    const b = JSON.parse(localStorage.getItem(LS_KEYS.BAL));
    const st = JSON.parse(localStorage.getItem(LS_KEYS.STATS));
    const lb = JSON.parse(localStorage.getItem(LS_KEYS.LB));
    const th = JSON.parse(localStorage.getItem(LS_KEYS.THEME));
    const sett = JSON.parse(localStorage.getItem(LS_KEYS.SETTINGS));
    if(b != null) state.balance = b;
    if(st) state.stats = st;
    if(lb) state.leaderboard = lb;
    if(th) state.theme = th;
    if(sett) state.settings = sett;
  }catch(e){
    console.warn('loadState err', e);
  }
}
function clearStorage(){
  localStorage.removeItem(LS_KEYS.BAL);
  localStorage.removeItem(LS_KEYS.STATS);
  localStorage.removeItem(LS_KEYS.LB);
  localStorage.removeItem(LS_KEYS.THEME);
  localStorage.removeItem(LS_KEYS.SETTINGS);
  location.reload();
}

// ------- UI update -------
function uiUpdate(){
  balanceEl.textContent = Math.max(0, Math.floor(state.balance));
  statRounds.textContent = state.stats.rounds;
  statWins.textContent = state.stats.wins;
  const rate = state.stats.rounds ? Math.round((state.stats.wins/state.stats.rounds)*100) : 0;
  statWinRate.textContent = rate + '%';
  const avg = state.stats.rounds ? (state.stats.totalMult/state.stats.rounds) : 0;
  statAvg.textContent = avg ? avg.toFixed(2) + 'x' : '0.00x';

  // leaderboard
  renderLeaderboard();
}
function renderLeaderboard(){
  lbDiv.innerHTML = '';
  state.leaderboard.slice(0,40).forEach(it=>{
    const div = document.createElement('div'); div.className = 'item';
    const left = document.createElement('div'); left.innerHTML = `<strong>${it.name}</strong><div class="small muted">${it.bet} bet</div>`;
    const right = document.createElement('div');
    if(it.result === 'cashout') right.innerHTML = `<div class="won">+${it.win}</div><div class="small muted">${it.mult}x</div>`;
    else right.innerHTML = `<div class="crash">CRASH</div><div class="small muted">${it.mult}x</div>`;
    div.appendChild(left); div.appendChild(right); lbDiv.appendChild(div);
  });
}
function pushLB(entry){
  state.leaderboard.unshift(entry);
  if(state.leaderboard.length > 200) state.leaderboard.length = 200;
  saveState();
  renderLeaderboard();
}

// ------- Players simulation -------
const SIM_NAMES = ["Ali","Bekzod","Samir","Diyor","Nodir","Husan","Azamat","Bobur","Timur","Asilbek","Gulshan","Malika"];
function populatePlayers(){
  playersDiv.innerHTML = '';
  for(let i=0;i<8;i++){
    const n = SIM_NAMES[Math.floor(Math.random()*SIM_NAMES.length)];
    const b = 5 + Math.floor(Math.random()*200);
    const div = document.createElement('div'); div.className='player';
    div.innerHTML = `<span>${n}</span><span class="small muted">${b} bet</span>`;
    playersDiv.appendChild(div);
  }
}

// Simulate rounds by bots occasionally to populate LB
function simulateBotsActivity(){
  const rounds = 1 + Math.floor(Math.random()*3);
  for(let i=0;i<rounds;i++){
    setTimeout(()=>{
      const name = SIM_NAMES[Math.floor(Math.random()*SIM_NAMES.length)];
      const bet = 5 + Math.floor(Math.random()*300);
      const willCash = Math.random() < 0.7;
      const mult = +(1 + Math.random()*8).toFixed(2);
      if(willCash){
        const win = Math.floor(bet * mult);
        pushLB({name, bet, result:'cashout', mult, win, time:Date.now()});
      } else {
        pushLB({name, bet, result:'crash', mult, time:Date.now()});
      }
    }, 200 + Math.random()*1400);
  }
  populatePlayers();
}

// ------- Graph + Trail engine -------
function clearGraph(){
  gctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#07101a';
  gctx.fillRect(0,0,graph.width,graph.height);
  tctx.clearRect(0,0,trail.width,trail.height);
  graphX = 0;
}
function drawPoint(){
  const accent = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#22c55e';
  const py = Math.max(2, Math.min(graph.height - Math.round(multiplier*15), graph.height-2));
  gctx.fillStyle = accent;
  gctx.fillRect(graphX, py, 3, 3);
  spawnTrail(graphX, py);
  graphX += 1;
}
function spawnTrail(px, py){
  const color = getComputedStyle(document.body).getPropertyValue('--trail').trim() || '#ff8c00';
  // draw fading circle
  const size = 4 + Math.random()*8;
  const life = 20 + Math.floor(Math.random()*20);
  let age = 0;
  function step(){
    age++;
    const alpha = Math.max(0, 1 - age / life);
    tctx.beginPath();
    const grad = tctx.createRadialGradient(px, py, 0, px, py, size);
    grad.addColorStop(0, `rgba(255,200,80,${alpha})`);
    grad.addColorStop(0.5, `rgba(255,120,20,${alpha*0.7})`);
    grad.addColorStop(1, `rgba(0,0,0,0)`);
    tctx.fillStyle = grad;
    tctx.fillRect(px-size, py-size, size*2, size*2);
    if(age < life) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// ------- Replay system -------
function saveReplay(round){
  replayData = round; // store last round object
  lastRoundMult.textContent = round.finalMult.toFixed(2) + 'x';
  // also store in LS
  localStorage.setItem('avi_replay', JSON.stringify(replayData));
}
function loadReplay(){
  try{
    const r = JSON.parse(localStorage.getItem('avi_replay'));
    if(r) replayData = r;
  }catch(e){}
}

// ------- Core game logic -------
function startRound(auto=false){
  if(running) return;
  let bet = Math.floor(Number(betEl.value) || 0);
  if(auto && autoBetToggle.checked){
    bet = Math.max(1, Math.floor(Number(autoBetAmount.value) || bet));
  }
  if(bet < 1){ msg('Bet kiriting'); return; }
  if(bet > state.balance){ msg('Balans yetarli emas'); flash(); return; }

  s_click.play();

  // prepare round state
  running = true; crashed = false; multiplier = 1.00;
  graphX = 0;
  clearGraph();
  multiplierEl.textContent = multiplier.toFixed(2) + 'x';
  startBtn.disabled = true; cashBtn.disabled = false;
  msg('');
  s_start.play();
  s_bg.volume = 0.45; s_bg.play();

  // deduct bet
  state.balance -= bet;
  state.stats.rounds += 1;
  saveState(); uiUpdate();

  // compute crash point (admin override possible)
  let crashPoint = +(1 + Math.random()*8).toFixed(2);
  if(forcedCrashAt){ crashPoint = forcedCrashAt; forcedCrashAt = null; }
  // collect replay data
  const round = { bet, events: [], start: Date.now(), crashPoint };

  // main loop (frame-based)
  const startTime = performance.now();
  let lastTick = startTime;
  function tick(now){
    const dt = now - lastTick;
    if(dt < FRAME_INTERVAL){
      if(running) loopTimer = requestAnimationFrame(tick);
      return;
    }
    lastTick = now;
    // multiplier growth (slightly accelerating)
    multiplier += 0.02 + Math.min(0.12, multiplier*0.0025);
    multiplier = +multiplier.toFixed(3);
    multiplierEl.textContent = multiplier.toFixed(2) + 'x';
    // draw
    if(graphX < graph.width - 4) drawPoint();
    // plane move
    plane.style.transform = `translate(${Math.min(graphX + 16, graph.width - 40)}px, -${multiplier*4}px) rotate(${Math.min(20, multiplier)}deg)`;
    // record tick for replay occasionally
    if(Math.random() < 0.4) round.events.push({ t: Date.now(), mult: multiplier });

    // Auto cashout?
    if(autoCashToggle.checked){
      const target = Number(autoCashVal.value) || 1.01;
      if(multiplier >= target && running && !crashed){
        doCashout(round, true);
        return;
      }
    }
    // check crash
    if(multiplier >= round.crashPoint){
      doCrash(round);
      return;
    }
    // safety if reach right edge
    if(graphX >= graph.width - 10){
      doCrash(round);
      return;
    }
    if(running) loopTimer = requestAnimationFrame(tick);
  }
  loopTimer = requestAnimationFrame(tick);
}

function doCashout(round, auto=false){
  if(!running || crashed) return;
  // finalize
  running = false;
  crashed = false;
  cancelAnimationFrame(loopTimer);
  const bet = round.bet;
  const win = Math.floor(bet * multiplier);
  state.balance += win;
  state.stats.wins += 1;
  state.stats.totalMult = (state.stats.totalMult || 0) + multiplier;
  round.finalMult = multiplier;
  round.result = 'cashout';
  round.win = win;
  round.end = Date.now();
  saveReplay(round);
  pushLB({name:'You', bet, result:'cashout', mult:multiplier.toFixed(2), win, time:Date.now()});
  uiUpdate(); saveState();
  startBtn.disabled = false; cashBtn.disabled = true;
  msg(`🎉 Cashout +${win} (${multiplier.toFixed(2)}x)`);
  s_cash.play();
  s_bg.pause();
  // small plane pop effect
  plane.style.transform += ' scale(1.04)';
  setTimeout(()=>plane.style.transform = plane.style.transform.replace(' scale(1.04)',''), 260);

  // simulate other players
  simulateBotsActivity();
}

function doCrash(round){
  if(!running) return;
  running = false;
  crashed = true;
  cancelAnimationFrame(loopTimer);
  round.finalMult = multiplier;
  round.result = 'crash';
  round.end = Date.now();
  saveReplay(round);
  pushLB({name:'You', bet:round.bet, result:'crash', mult:multiplier.toFixed(2), time:Date.now()});
  // stats
  state.stats.totalMult = (state.stats.totalMult || 0) + multiplier;
  uiUpdate(); saveState();
  multiplierEl.textContent = 'CRASH!';
  msg(`💥 Crash at ${multiplier.toFixed(2)}x`);
  s_crash.play();
  s_bg.pause();
  // plane crash animation
  plane.style.opacity = '0';
  setTimeout(()=>{ plane.style.opacity = '1'; plane.style.transform = 'translate(20px,0) scale(1)'; }, 450);
  startBtn.disabled = false; cashBtn.disabled = true;

  simulateBotsActivity();
}

// ------- Replay playback -------
let replayPlaying = false;
function openReplay(){
  loadReplay();
  if(!replayData){ msg('No replay saved'); return; }
  replayPlayBtn.disabled = false;
  $('#lastRoundMult').textContent = replayData.finalMult ? replayData.finalMult.toFixed(2)+'x' : '—';
  msg('Replay loaded');
}
function playReplay(){
  if(!replayData || replayPlaying) return;
  replayPlaying = true;
  clearGraph();
  multiplier = 1.0;
  plane.style.transform = 'translate(60px,0)';
  multiplierEl.textContent = 'Replay';
  let i=0;
  const events = replayData.events || [];
  const total = Math.max(200, Math.floor((replayData.finalMult || 1) * 40));
  function step(){
    if(i >= total){ replayPlaying=false; multiplierEl.textContent = (replayData.finalMult||1).toFixed(2)+'x'; msg('Replay ended'); return; }
    multiplier += 0.03;
    multiplierEl.textContent = multiplier.toFixed(2)+'x';
    drawPoint();
    plane.style.transform = `translate(${Math.min(graphX + 16, graph.width - 40)}px, -${multiplier*4}px)`;
    i++;
    requestAnimationFrame(step);
  }
  step();
}

// ------- Theme / Presets / Editor -------
function applyTheme(theme){
  // set CSS variables
  document.documentElement.style.setProperty('--bg', theme.bg);
  document.documentElement.style.setProperty('--panel', shade(theme.bg, -6));
  document.documentElement.style.setProperty('--accent', theme.accent);
  document.documentElement.style.setProperty('--trail', theme.trail);
  themeBg.value = theme.bg; themeAccent.value = theme.accent; themeTrail.value = theme.trail;
  state.theme = {...theme}; saveState();
  // body class for preset if present
  document.body.className = theme.preset || '';
}
function presetToTheme(p){
  if(p === 'dark') return {bg:'#0d1117', accent:'#22c55e', trail:'#ff8c00', preset:'dark'};
  if(p === 'light') return {bg:'#f5f7fb', accent:'#0b8cff', trail:'#66c2ff', preset:'light'};
  if(p === 'red') return {bg:'#12060b', accent:'#ff3366', trail:'#ff66aa', preset:'red'};
  if(p === 'blue') return {bg:'#071022', accent:'#4cc9ff', trail:'#66e0ff', preset:'blue'};
  if(p === 'gold') return {bg:'#0e0a05', accent:'#ffd166', trail:'#ffd166', preset:'gold'};
  return state.theme;
}
function shade(hex, percent) {
  // basic shade function
  try{
    const c = hex.replace('#','');
    const num = parseInt(c,16);
    let r = (num >> 16) + percent;
    let g = ((num >> 8) & 0x00FF) + percent;
    let b = (num & 0x0000FF) + percent;
    r = Math.max(0, Math.min(255, r));
    g = Math.max(0, Math.min(255, g));
    b = Math.max(0, Math.min(255, b));
    return '#' + ( (1<<24) + (r<<16) + (g<<8) + b ).toString(16).slice(1);
  }catch(e){ return hex; }
}

// ------- Admin functions -------
function applyAdmin(){
  const key = adminKey.value || '';
  if(key === 'letmein_local_admin'){
    adminUnlocked = true; forceCrashBtn.disabled = false; msg('Admin unlocked (local)');
  } else {
    adminUnlocked = false; forceCrashBtn.disabled = true; msg('Admin key wrong');
  }
}
function forceCrashValue(){
  if(!adminUnlocked) return;
  const val = prompt('Force crash at multiplier (e.g. 2.5):');
  const n = parseFloat(val);
  if(!isNaN(n) && n > 1.0){ forcedCrashAt = n; msg('Forced crash next round at '+n+'x'); } else msg('Invalid value');
}

// ------- Utilities -------
function msg(t){ msgEl.textContent = t || ''; }
function flash(){
  const el = balanceEl.parentElement;
  el.style.transition = 'transform 0.08s';
  el.style.transform = 'translateX(6px)';
  setTimeout(()=> el.style.transform = '', 80);
}
function saveState(){ saveStateToLS(); }
function saveStateToLS(){ localStorage.setItem(LS_KEYS.BAL, JSON.stringify(state.balance)); localStorage.setItem(LS_KEYS.STATS, JSON.stringify(state.stats)); localStorage.setItem(LS_KEYS.LB, JSON.stringify(state.leaderboard)); localStorage.setItem(LS_KEYS.THEME, JSON.stringify(state.theme)); localStorage.setItem(LS_KEYS.SETTINGS, JSON.stringify(state.settings)); }

// ------- Init / Event wiring -------
function init(){
  loadState();
  // ensure stats shape
  state.stats = state.stats || {rounds:0,wins:0,totalMult:0};
  // set DOM fields
  uiUpdate();
  populatePlayers();
  renderLeaderboard();
  loadReplay();

  // apply theme
  applyTheme(state.theme || DEFAULTS.theme);
  // perf
  setPerf(state.settings.perf || 'auto');
  if(state.settings.perf) perfMode.value = state.settings.perf;

  // events
  startBtn.addEventListener('click', ()=> startRound(false));
  cashBtn.addEventListener('click', ()=> { if(running) doCashout({bet: Number(betEl.value)||0}); });
  autoBetToggle.addEventListener('change', ()=> s_click.play());
  replayOpenBtn.addEventListener('click', openReplay);
  replayPlayBtn.addEventListener('click', playReplay);
  saveThemeBtn.addEventListener('click', ()=> {
    const t = { bg: themeBg.value, accent: themeAccent.value, trail: themeTrail.value, preset:'custom' };
    applyTheme(t); msg('Theme saved');
  });
  themePreset.addEventListener('change', ()=> {
    const p = themePreset.value; applyTheme(presetToTheme(p));
  });
  themeBtn.addEventListener('click', ()=> {
    // rotate through some presets
    const next = themePreset.value === 'dark' ? 'red' : themePreset.value === 'red' ? 'blue' : themePreset.value === 'blue' ? 'gold' : 'light';
    themePreset.value = next; applyTheme(presetToTheme(next));
  });
  perfMode.addEventListener('change', ()=> {
    state.settings.perf = perfMode.value; setPerf(perfMode.value); saveStateToLS();
  });

  // admin
  adminApplyBtn.addEventListener('click', applyAdmin);
  forceCrashBtn.addEventListener('click', forceCrashValue);
  adminBtn.addEventListener('click', ()=> {
    // show/hide admin in simple way
    const panel = adminKey.parentElement.parentElement;
    panel.style.display = panel.style.display === 'none' ? '' : 'none';
  });

  clearStorageBtn.addEventListener('click', ()=> { if(confirm('Clear local data?')) clearStorage(); });
  exportStatsBtn.addEventListener('click', ()=> {
    const data = { balance: state.balance, stats: state.stats, leaderboard: state.leaderboard };
    const blob = new Blob([JSON.stringify(data, null, 2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'aviator_stats.json'; a.click();
  });

  // keyboard: space to cashout / start
  document.addEventListener('keydown', e=>{
    if(e.code === 'Space'){
      e.preventDefault();
      if(running) { doCashout({bet: Number(betEl.value)||0}); }
      else startRound(false);
    }
  });

  // periodic bot activity
  setInterval(simulateBotsActivity, 4000 + Math.random()*3000);

  // autosave
  setInterval(()=> saveStateToLS(), 2500);

  // initial UI micro interactions
  uiUpdate();
}
init();
