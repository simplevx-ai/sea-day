// 바다 날씨 — 낚시·캠핑·해루질 하기 좋은 날 + 물때표 달력. 자료: Open-Meteo(날씨·파고·수온·바다 높이, 키 없음), 물때는 음력으로 계산
const APP_VERSION = '1.9.4';
const KEY = 'sea-day-state';
const $ = (s, el = document) => el.querySelector(s);
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let S = (() => { try { return Object.assign({ spot: null, act: 'fish', cache: {} }, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return { spot: null, act: 'fish', cache: {} }; } })();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { try { localStorage.setItem(KEY, JSON.stringify(Object.assign({}, S, { cache: {} }))); } catch (e2) { /* 저장 공간이 꽉 차도 화면은 계속 동작 */ } } };
if (!S.spot) S.spot = SPOTS.find((s) => s.n === '부산 해운대');
if (S.act === 'swim') S.act = 'haeru'; // 바다수영은 해루질로 합침 (v1.5.0)
let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2400); }

// ── 날씨 그림 ──
const WMO = { 0: ['☀️', '맑음'], 1: ['🌤', '대체로 맑음'], 2: ['⛅', '구름 조금'], 3: ['☁️', '흐림'], 45: ['🌫', '안개'], 48: ['🌫', '안개'], 51: ['🌦', '약한 이슬비'], 53: ['🌦', '이슬비'], 55: ['🌧', '이슬비'], 56: ['🌧', '어는 비'], 57: ['🌧', '어는 비'], 61: ['🌦', '약한 비'], 63: ['🌧', '비'], 65: ['🌧', '강한 비'], 66: ['🌧', '어는 비'], 67: ['🌧', '어는 비'], 71: ['🌨', '약한 눈'], 73: ['🌨', '눈'], 75: ['❄️', '많은 눈'], 77: ['🌨', '싸락눈'], 80: ['🌦', '소나기'], 81: ['🌧', '소나기'], 82: ['⛈', '강한 소나기'], 85: ['🌨', '눈 소나기'], 86: ['❄️', '강한 눈 소나기'], 95: ['⛈', '천둥 번개'], 96: ['⛈', '천둥·우박'], 99: ['⛈', '천둥·우박'] };
const wmo = (c) => WMO[c] || ['🌡', '-'];
const f0 = (v) => String(Math.round(v) || 0);
const DOW = ['일', '월', '화', '수', '목', '금', '토'];

// ── 물때(음력) ──
const lunarFmt = (() => { try { return new Intl.DateTimeFormat('ko-KR-u-ca-dangi', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' }); } catch (e) { return null; } })();
function lunar(dateStr) {
  if (!lunarFmt) return null;
  const p = lunarFmt.formatToParts(new Date(dateStr + 'T12:00:00+09:00'));
  const m = +(p.find((x) => x.type === 'month') || {}).value, d = +(p.find((x) => x.type === 'day') || {}).value;
  return m && d ? { m, d } : null;
}
// 7물때식(서해): 음력 10일=1물 … 22일=13물, 23일=조금, 24일=무시 (1일=7물) / 8물때식(남·동해): 9일=1물 … 22일=14물, 23일=조금 (1일=8물)
function mulddae(lday, sea) {
  if (!lday) return null;
  if (sea === 7) { const k = (((lday - 10) % 15) + 15) % 15; const name = k <= 12 ? (k + 1) + '물' : k === 13 ? '조금' : '무시'; const strong = k >= 5 && k <= 7, weak = k >= 13 || k <= 0; return { name, strength: strong ? '사리 (물살 셈)' : weak ? '조금 (물살 약함)' : '중간 물' }; }
  const k = (((lday - 9) % 15) + 15) % 15; const name = k <= 13 ? (k + 1) + '물' : '조금'; const strong = k >= 6 && k <= 8, weak = k === 14 || k === 0; return { name, strength: strong ? '사리 (물살 셈)' : weak ? '조금 (물살 약함)' : '중간 물' };
}

// ── 자료 받기 ──
async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw Object.assign(new Error(`예보 서버가 지금 답을 못 주고 있어요 (${r.status})`), { status: r.status });
  let j = null; try { j = await r.json(); } catch (e) { /* 엉뚱한 글이 오거나 받다가 끊김 */ }
  if (!j || j.error) throw new Error('예보 서버가 엉뚱한 답을 보냈어요');
  return j;
}
// 빈 답({})을 예보로 착각하지 않게 모양을 확인한다
const has = (o, ks) => !!o && ks.every((k) => Array.isArray(o[k]));
const okF = (f) => !!f && has(f.hourly, ['time', 'temperature_2m', 'precipitation_probability', 'precipitation', 'weather_code', 'wind_speed_10m', 'wind_gusts_10m', 'uv_index']) && has(f.daily, ['time', 'weather_code', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_probability_max', 'precipitation_sum', 'wind_speed_10m_max', 'wind_gusts_10m_max', 'uv_index_max', 'sunrise', 'sunset']) && f.daily.time.length > 0;
const okM = (m) => !!m && has(m.hourly, ['time', 'wave_height', 'wave_period', 'sea_surface_temperature', 'sea_level_height_msl']);
// old: 앞서 받아 둔 예보(바다 자료만 못 받으면 그 값을 씀) · first: 바다 자료가 늦을 때 날씨부터 넘겨줄 곳
async function load(spot, old, first) {
  const q = `latitude=${spot.lat}&longitude=${spot.lon}&timezone=Asia%2FSeoul`;
  const fUrl = `https://api.open-meteo.com/v1/forecast?${q}&forecast_days=7&wind_speed_unit=ms&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,uv_index,visibility&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,uv_index_max,sunrise,sunset`;
  const mUrl = `https://marine-api.open-meteo.com/v1/marine?${q}&forecast_days=7&past_days=1&hourly=wave_height,wave_period,swell_wave_height,sea_surface_temperature,sea_level_height_msl,ocean_current_velocity`;
  const sea = getJSON(mUrl).then((m) => (okM(m) ? { m, sea: '' } : { m: null, sea: 'fail' }), (e) => ({ m: null, sea: e.status === 400 ? '' : 'fail' })); // 400 = 그 위치에 바다 자료가 없음
  const f = await getJSON(fUrl);
  if (!okF(f)) throw new Error('예보 서버가 빈 답을 보냈어요');
  const t = first && setTimeout(() => first({ f, m: null, sea: 'wait', at: Date.now() }), 1500);
  const s = await sea; clearTimeout(t);
  return { f, m: s.m || (s.sea && old && old.m) || null, sea: s.sea, at: Date.now() };
}

// ── 하루 정리 ──
function dayStats(data, date) {
  const f = data.f, m = data.m;
  const di = f.daily.time.indexOf(date);
  const hrs = [];
  f.hourly.time.forEach((t, i) => { if (t.startsWith(date)) hrs.push({ t, h: +t.slice(11, 13), temp: f.hourly.temperature_2m[i], pop: f.hourly.precipitation_probability[i], rain: f.hourly.precipitation[i], code: f.hourly.weather_code[i], wind: f.hourly.wind_speed_10m[i], gust: f.hourly.wind_gusts_10m[i], uv: f.hourly.uv_index[i] }); });
  if (m && m.hourly) {
    const idx = new Map(m.hourly.time.map((t, i) => [t, i]));
    hrs.forEach((x) => { const i = idx.get(x.t); if (i != null) { x.wave = m.hourly.wave_height[i]; x.period = m.hourly.wave_period[i]; x.sst = m.hourly.sea_surface_temperature[i]; x.lvl = m.hourly.sea_level_height_msl[i]; } });
  }
  const day = hrs.filter((x) => x.h >= 6 && x.h <= 19);
  const max = (a, k) => { const v = a.map((x) => x[k]).filter((v) => v != null); return v.length ? Math.max(...v) : null; };
  const avg = (a, k) => { const v = a.map((x) => x[k]).filter((v) => v != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const codes = day.map((x) => x.code);
  return {
    date, hrs,
    code: f.daily.weather_code[di], tmax: f.daily.temperature_2m_max[di], tmin: f.daily.temperature_2m_min[di],
    pop: f.daily.precipitation_probability_max[di], rain: f.daily.precipitation_sum[di],
    wind: max(day, 'wind') ?? f.daily.wind_speed_10m_max[di], gust: max(day, 'gust') ?? f.daily.wind_gusts_10m_max[di],
    uv: f.daily.uv_index_max[di], sunrise: (f.daily.sunrise[di] || '').slice(11), sunset: (f.daily.sunset[di] || '').slice(11),
    wave: max(day, 'wave'), sst: avg(hrs, 'sst'), thunder: codes.some((c) => c >= 95),
    tides: tides(data, date),
  };
}

// 바다 높이(시간별)에서 만조·간조 찾기 — 앞뒤 값으로 분 단위까지 맞춤
function tides(data, date) {
  const m = data.m; if (!m || !m.hourly || !m.hourly.sea_level_height_msl) return [];
  const t = m.hourly.time, v = m.hourly.sea_level_height_msl, out = [];
  for (let i = 1; i < v.length - 1; i++) {
    const a = v[i - 1], b = v[i], c = v[i + 1];
    if (a == null || b == null || c == null) continue;
    const hi = b >= a && b > c, lo = b <= a && b < c;
    if (!hi && !lo) continue;
    const den = a - 2 * b + c; const off = den ? (a - c) / (2 * den) : 0; const h = b - ((a - c) * off) / 4;
    const when = new Date(t[i] + ':00+09:00'); when.setMinutes(when.getMinutes() + Math.round(off * 60));
    const ds = when.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
    if (ds === date) out.push({ type: hi ? '만조' : '간조', time: when.toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }), h: Math.round(h * 100) / 100, ms: when.getTime() });
  }
  return out;
}

// ── 해루질: 간조 2시간 전 ~ 간조 1시간 뒤를 '물 빠진 시간'으로 보고 그때의 파고·바람·조류를 봄 ──
// 기준: 해루질넷(간조 2시간 전 진입, 물 많이 빠지는 날), 산장보더(바람 5m/s 이상 매우 나쁨, 2~3m/s 이하 아주 좋음)
const hourCache = new WeakMap();
function hourMap(dt) {
  if (hourCache.has(dt)) return hourCache.get(dt);
  const map = new Map(), f = dt.f.hourly, m = dt.m && dt.m.hourly;
  f.time.forEach((t, i) => map.set(t, { t, temp: f.temperature_2m[i], pop: f.precipitation_probability[i], code: f.weather_code[i], wind: f.wind_speed_10m[i], gust: f.wind_gusts_10m[i], vis: f.visibility ? f.visibility[i] : null }));
  if (m) m.time.forEach((t, i) => { const o = map.get(t) || { t }; o.wave = m.wave_height ? m.wave_height[i] : null; o.cur = m.ocean_current_velocity ? m.ocean_current_velocity[i] : null; o.sst = m.sea_surface_temperature ? m.sea_surface_temperature[i] : null; map.set(t, o); });
  hourCache.set(dt, map); return map;
}
const hourKey = (ms) => new Date(ms).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 13).replace(' ', 'T') + ':00';
const hm = (ms) => new Date(ms).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false });
const cms = (kmh) => Math.round((kmh / 3.6) * 100); // km/h → cm/s
function haeruWindow(dt, low) {
  const map = hourMap(dt), hs = [];
  for (let k = -2; k <= 1; k++) { const o = map.get(hourKey(low.ms + k * 3600e3)); if (o) hs.push(o); }
  const vals = (k) => hs.map((x) => x[k]).filter((v) => v != null);
  const mx = (k) => { const v = vals(k); return v.length ? Math.max(...v) : null; };
  const mn = (k) => { const v = vals(k); return v.length ? Math.min(...v) : null; };
  const av = (k) => { const v = vals(k); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const dayOf = (ms) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  const w = { low, prevDay: dayOf(low.ms - 2 * 3600e3) !== dayOf(low.ms), from: hm(low.ms - 2 * 3600e3), to: hm(low.ms + 3600e3), wave: mx('wave'), wind: mx('wind'), cur: av('cur'), sst: av('sst'), vis: mn('vis'), pop: mx('pop'), temp: mn('temp'), fog: hs.some((x) => x.code === 45 || x.code === 48) };
  let p = 0; const r = [];
  const minus = (n, why) => { p += n; r.push(why); };
  // 파고가 가장 중요: 가장 크게 깎음
  if (w.wave != null) { if (w.wave > 1.0) minus(90, `🌊 파고 ${w.wave.toFixed(1)}m — 위험, 들어가지 마세요`); else if (w.wave > 0.8) minus(70, `🌊 파고 ${w.wave.toFixed(1)}m — 매우 높음, 넘어질 위험`); else if (w.wave > 0.5) minus(45, `🌊 파고 ${w.wave.toFixed(1)}m — 높음, 물이 일렁이고 탁해요`); else if (w.wave > 0.3) minus(20, `🌊 파고 ${w.wave.toFixed(1)}m — 약간 있음, 바닥이 덜 보여요`); }
  if (w.wind != null) { if (w.wind >= 8) minus(50, `💨 바람 ${f0(w.wind)}m/s — 위험`); else if (w.wind >= 5) minus(30, `💨 바람 ${f0(w.wind)}m/s — 셈, 물이 일렁여 바닥이 잘 안 보여요`); else if (w.wind >= 3) minus(10, `💨 바람 ${f0(w.wind)}m/s — 조금 있음`); }
  if (w.cur != null) { if (w.cur >= 3.5) minus(25, `🌀 조류 약 ${cms(w.cur)}cm/s — 빠름, 밀물이 빨리 들어와요`); else if (w.cur >= 2.5) minus(10, `🌀 조류 약 ${cms(w.cur)}cm/s — 조금 빠름`); }
  if (w.fog || (w.vis != null && w.vis < 1000)) minus(25, `🌫 안개${w.vis != null ? ` (보이는 거리 ${w.vis < 1000 ? Math.round(w.vis) + 'm' : (w.vis / 1000).toFixed(1) + 'km'})` : ''} — 길 잃을 위험`);
  if (w.pop >= 60) minus(15, `☔ 비 올 확률 ${w.pop}%`);
  if (w.sst != null) { if (w.sst < 8) minus(20, `🌡 수온 ${w.sst.toFixed(1)}℃ — 매우 차가움, 방수복·장갑 필수`); else if (w.sst < 12) minus(10, `🌡 수온 ${w.sst.toFixed(1)}℃ — 차가움, 방수복 필요`); }
  if (w.temp != null) { if (w.temp < 0) minus(15, `🥶 기온 ${w.temp.toFixed(1)}℃ 영하 — 손발 시림`); else if (w.temp < 5) minus(5, `🥶 기온 ${w.temp.toFixed(1)}℃ — 쌀쌀`); }
  return Object.assign(w, { p, r, s: Math.max(0, 100 - p) });
}

// ── 점수(100점에서 빼기) ──
function score(act, d, hasSea) {
  const r = []; let s = 100;
  const minus = (n, why) => { s -= n; r.push(why); };
  if (d.thunder) minus(act === 'haeru' ? 80 : 50, '⛈ 천둥 번개 예보 — 물가·갯벌은 특히 위험');
  if (act !== 'camp' && act !== 'haeru' && !hasSea) r.push(data.sea ? '🌊 파고를 아직 못 받아서 점수에 빠져 있어요' : 'ℹ️ 이 위치는 바다 자료가 없어요 (내륙)');
  if (act === 'haeru') {
    if (!hasSea) minus(100, data.sea ? '🌊 파고·물때를 아직 못 받아서 해루질 점수를 낼 수 없어요' : '🏞 바다가 아닌 곳이라 해루질 점수를 낼 수 없어요');
    else {
      // 1) 물이 얼마나 빠지나: 물때 + 그날 바다 높이 차이
      if (d.md) {
        if (d.md.strength.startsWith('조금')) minus(30, `🌙 ${d.md.name}(조금) — 물이 덜 빠져요`);
        else if (d.md.strength.startsWith('중간')) minus(10, `🌗 ${d.md.name} — 물이 보통으로 빠져요`);
        else r.push(`🌕 ${d.md.name}(사리) — 물이 많이 빠져 좋아요. 대신 밀물이 빨라요`);
      }
      const hv = d.tides.map((t) => t.h);
      const range = hv.length >= 2 ? Math.max(...hv) - Math.min(...hv) : null;
      d.range = range;
      if (range != null && range < 1.0) minus(20, `📏 만조·간조 높이 차이 ${range.toFixed(1)}m — 작아서 갯벌이 덜 드러나요`);
      // 2) 그날 간조 중 가장 나은 때의 파고·바람·조류
      const lows = d.tides.filter((t) => t.type === '간조');
      if (!lows.length) minus(40, '이날은 간조 자료가 없어요');
      else {
        d.hws = lows.map((t) => haeruWindow(data, t));
        const w = d.hws.slice().sort((a, b) => a.p - b.p || a.low.h - b.low.h)[0];
        d.hw = w; s -= w.p; r.push(...w.r.map((x) => `${x} (간조 ${w.low.time} 앞뒤)`));
        // 3) (옛 바다수영 내용) 낮 간조일 때 더위·자외선, 물이 따뜻한 날
        const day = w.low.ms && (() => { const h = +new Date(w.low.ms).toLocaleString('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', hour12: false }); return h >= 9 && h <= 17; })();
        if (day && d.tmax >= 33) minus(10, `🥵 낮 ${f0(d.tmax)}℃ — 폭염, 물·그늘 챙기기`);
        if (day && d.uv >= 8) r.push(`☀️ 자외선 매우 강함(${f0(d.uv)}) — 선크림·모자·래시가드`);
        if (d.sst != null && d.sst >= 22) r.push(`🏊 물 ${f0(d.sst)}℃ — 따뜻해서 물놀이·수영도 좋아요 (안전요원 있는 곳)`);
      }
    }
  } else if (act === 'fish') {
    if (d.wave != null) { if (d.wave > 1.5) minus(60, `🌊 파도 ${d.wave.toFixed(1)}m — 위험`); else if (d.wave > 1.0) minus(30, `🌊 파도 ${d.wave.toFixed(1)}m — 높음`); else if (d.wave > 0.5) minus(10, `🌊 파도 ${d.wave.toFixed(1)}m — 약간 있음`); }
    if (d.wind > 11) minus(60, `💨 바람 ${f0(d.wind)}m/s — 위험`); else if (d.wind > 8) minus(35, `💨 바람 ${f0(d.wind)}m/s — 강함`); else if (d.wind > 5) minus(15, `💨 바람 ${f0(d.wind)}m/s — 조금 셈`);
    if (d.pop >= 70) minus(25, `☔ 비 올 확률 ${d.pop}%`); else if (d.pop >= 40) minus(10, `☔ 비 올 확률 ${d.pop}%`);
    if (d.tmax < 0) minus(15, `🥶 낮 최고 ${f0(d.tmax)}℃`); else if (d.tmin < -5) minus(10, `🥶 아침 ${f0(d.tmin)}℃`);
    if (d.sst != null) { if (d.sst < 8) minus(15, `🌡 수온 ${d.sst.toFixed(1)}℃ — 매우 낮음, 입질이 약할 수 있어요`); else if (d.sst < 12) minus(5, `🌡 수온 ${d.sst.toFixed(1)}℃ — 낮은 편`); }
  } else if (act === 'camp') {
    if (d.pop >= 60) minus(40, `☔ 비 올 확률 ${d.pop}%`); else if (d.pop >= 30) minus(15, `☔ 비 올 확률 ${d.pop}%`);
    if (d.rain >= 5) minus(20, `🌧 비 ${f0(d.rain)}mm`);
    if (d.wind >= 10) minus(40, `💨 바람 ${f0(d.wind)}m/s — 텐트 위험`); else if (d.wind >= 7) minus(20, `💨 바람 ${f0(d.wind)}m/s — 셈`);
    if (d.gust >= 14) minus(20, `💨 돌풍 ${f0(d.gust)}m/s`);
    if (d.tmin < 0) minus(25, `🥶 밤 ${d.tmin.toFixed(1)}℃ — 영하, 난방 필수`); else if (d.tmin < 5) minus(10, `🥶 밤 ${f0(d.tmin)}℃ — 쌀쌀`);
    if (d.tmax >= 33) minus(25, `🥵 낮 ${f0(d.tmax)}℃ — 폭염`); else if (d.tmax >= 30) minus(10, `🥵 낮 ${f0(d.tmax)}℃ — 더움`);
  }
  s = Math.max(0, Math.round(s));
  const lv = s >= 75 ? 'good' : s >= 50 ? 'mid' : 'bad';
  return { s, lv, txt: { good: '좋음', mid: '보통', bad: '나쁨' }[lv], r };
}

const ACTS = { fish: ['🎣', '낚시'], camp: ['⛺', '캠핑'], haeru: ['🦀', '해루질'], cal: ['📅', '물때표'] };
let data = null, sel = null, busy = false, err = '', reqNo = 0;

async function refresh(force) {
  const no = ++reqNo; // 장소를 바꾸거나 다시 누르면 앞 요청의 늦은 답은 버린다
  const key = S.spot.lat.toFixed(3) + ',' + S.spot.lon.toFixed(3);
  let c = (S.cache || {})[key]; if (!c || !okF(c.f) || !c.f.daily.time.some((x) => x >= todayStr())) c = null;
  if (c) data = c; // 받아 둔 예보가 있으면 그것부터 보여 준다
  err = ''; busy = !(c && !force && !c.sea && Date.now() - c.at < 30 * 60 * 1000); render();
  if (!busy) return;
  try {
    const d = await load(S.spot, c, c ? null : (part) => { if (no === reqNo) { data = part; render(); } });
    if (no !== reqNo) return;
    data = d; S.cache = { [key]: d }; save();
  } catch (e) {
    if (no !== reqNo) return;
    err = /[가-힣]/.test(e.message) ? e.message : '인터넷 연결을 확인해 주세요';
  }
  busy = false; render();
}
// 화면 맨 위 알림 칸: 새로 받는 중 · 못 받음 · 파고만 못 받음 (다시 받기 단추는 맨 아래에서 한꺼번에 연결)
const RETRY = '<button class="btn primary block" data-retry style="margin-top:10px">🔄 다시 받기</button>';
function netNote(hasSea) {
  const at = new Date(data.at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  if (busy) return data.sea === 'wait' ? '<div class="card"><b>⏳ 파고·물때를 받는 중…</b><div class="muted small">날씨부터 보여 드려요. 점수에는 아직 파고가 빠져 있어요.</div></div>' : `<div class="card"><b>⏳ 새 예보를 받는 중…</b><div class="muted small">아래는 ${at}에 받은 예보예요.</div></div>`;
  if (err) return `<div class="card"><b>⚠️ 새 예보를 받지 못했어요</b><div class="muted small">${esc(err)}<br>아래는 ${at}에 받은 예보예요.</div>${RETRY}</div>`;
  if (data.sea) return `<div class="card"><b>⚠️ 파고·물때를 받지 못했어요</b><div class="muted small">${hasSea ? '날씨는 새것이고, 파고·물때는 앞서 받은 값이에요.' : '날씨만 보여 드려요. 점수에 파고가 빠져 있으니 바다에 나가기 전에 꼭 다시 받아 보세요.'}</div>${RETRY}</div>`;
  return '';
}

function tideSvg(d) {
  const pts = d.hrs.filter((x) => x.lvl != null);
  if (pts.length < 4) return '';
  const vs = pts.map((x) => x.lvl), lo = Math.min(...vs), hi = Math.max(...vs), W = 340, H = 110, pad = 14;
  const X = (h) => pad + (h / 23) * (W - pad * 2), Y = (v) => H - pad - ((v - lo) / (hi - lo || 1)) * (H - pad * 2);
  const path = pts.map((x, i) => (i ? 'L' : 'M') + X(x.h).toFixed(1) + ',' + Y(x.lvl).toFixed(1)).join(' ');
  const marks = d.tides.map((t) => { const [hh, mm] = t.time.split(':').map(Number); const x = X(hh + mm / 60), y = Y(t.h); return `<circle cx="${x}" cy="${y}" r="4" fill="${t.type === '만조' ? '#0369a1' : '#f97316'}"/><text x="${x}" y="${t.type === '만조' ? y - 8 : y + 16}" text-anchor="middle" font-size="11" fill="#334155">${t.time}</text>`; }).join('');
  const nowH = new Date().getHours() + new Date().getMinutes() / 60;
  const isToday = d.date === new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  return `<svg viewBox="0 0 ${W} ${H}" class="tide"><path d="${path} L${X(pts[pts.length - 1].h)},${H - pad} L${X(pts[0].h)},${H - pad} Z" fill="#bae6fd" opacity=".6"/><path d="${path}" fill="none" stroke="#0284c7" stroke-width="2.5"/>${isToday ? `<line x1="${X(nowH)}" x2="${X(nowH)}" y1="6" y2="${H - pad}" stroke="#ef4444" stroke-dasharray="3 3"/>` : ''}${marks}<text x="${pad}" y="${H - 1}" font-size="10" fill="#94a3b8">0시</text><text x="${W / 2}" y="${H - 1}" font-size="10" fill="#94a3b8" text-anchor="middle">12시</text><text x="${W - pad}" y="${H - 1}" font-size="10" fill="#94a3b8" text-anchor="end">24시</text></svg>`;
}

// ── 핵심 4가지(파고·바람·수온·기온) 크게 — 활동마다 순서와 좋음/나쁨 기준이 다름 ──
const LV = { good: '좋음', mid: '보통', bad: '나쁨' };
const lvOf = (v, good, mid, lowerBetter = true) => v == null ? '' : lowerBetter ? (v <= good ? 'good' : v <= mid ? 'mid' : 'bad') : (v >= good ? 'good' : v >= mid ? 'mid' : 'bad');
const KEYT = { fish: [0.5, 1.0, 5, 8, 12, 8], camp: [0.5, 1.0, 6, 9, 15, 10], haeru: [0.3, 0.5, 3, 5, 12, 8] };

// ── 파고 3시간마다 (가장 중요) ──
function waveStrip(act, d) {
  const pts = [0, 3, 6, 9, 12, 15, 18, 21].map((h) => d.hrs.find((x) => x.h === h) || { h });
  if (!pts.some((x) => x.wave != null)) return '';
  const T = KEYT[act], top = Math.max(1.5, ...pts.map((x) => x.wave || 0));
  const isToday = d.date === new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  const nowH = new Date().getHours();
  const inLow = (h) => act === 'haeru' && d.hws && d.hws.some((w) => { const t = new Date(d.date + 'T' + String(h).padStart(2, '0') + ':00:00+09:00').getTime(); return t >= w.low.ms - 2 * 3600e3 - 90 * 60e3 && t <= w.low.ms + 3600e3 + 90 * 60e3; });
  const big = pts.filter((x) => x.wave != null).sort((a, b) => b.wave - a.wave)[0];
  return `<div class="card wavecard"><h2>🌊 파고 3시간마다 <small>가장 중요</small></h2>
    <div class="wstrip">${pts.map((x) => { const lv = lvOf(x.wave, T[0], T[1]); const hgt = x.wave != null ? Math.max(6, Math.round((x.wave / top) * 100)) : 0;
      const now = isToday && nowH >= x.h && nowH < x.h + 3;
      return `<div class="wcol ${lv} ${now ? 'now' : ''}"><b>${x.wave != null ? x.wave.toFixed(2) : '-'}</b><div class="wbar"><i style="height:${hgt}%"></i></div><span>${x.h}시</span>${now ? '<em>지금</em>' : inLow(x.h) ? '<em>🦀간조</em>' : ''}</div>`; }).join('')}</div>
    <div class="muted small">단위 m · 초록 ${T[0]}m 이하 좋음 · 노랑 ${T[1]}m까지 보통 · 빨강 그 위 나쁨 (${ACTS[act][1]} 기준)${big ? ` · 이날 가장 높은 때 ${big.h}시 ${big.wave.toFixed(1)}m` : ''}</div></div>`;
}

function keyStats(act, d) {
  const hw = act === 'haeru' ? d.hw : null;
  const wave = hw ? hw.wave : d.wave, wind = hw ? hw.wind : d.wind, sst = hw && hw.sst != null ? hw.sst : d.sst;
  const T = KEYT[act];
  const tempV = hw && hw.temp != null ? hw.temp : d.tmin;
  const tempLv = lvOf(tempV, 5, 0, false);
  const it = {
    wave: { ic: '🌊', n: '파고', v: wave != null ? wave.toFixed(hw ? 2 : 1) + 'm' : '-', lv: lvOf(wave, T[0], T[1]) },
    wind: { ic: '💨', n: '바람', v: wind != null ? wind.toFixed(1) + 'm/s' : '-', lv: lvOf(wind, T[2], T[3]) },
    sst: { ic: '🌡', n: '수온', v: sst != null ? sst.toFixed(1) + '℃' : '-', lv: act === 'camp' ? '' : lvOf(sst, T[4], T[5], false) },
    temp: { ic: '🌤', n: hw ? '기온' : '최저 기온', v: tempV != null ? tempV.toFixed(1) + '℃' : '-', lv: tempLv, sub: hw ? '' : `최고 ${f0(d.tmax)}° / 최저 ${f0(d.tmin)}°` },
  };
  const order = { haeru: ['wave', 'wind', 'sst', 'temp'], fish: ['wave', 'wind', 'sst', 'temp'], camp: ['wind', 'temp', 'wave', 'sst'] }[act];
  return `<div class="keys ${act}">${order.map((k, i) => { const x = it[k]; return `<div class="key ${x.lv} ${i === 0 ? 'main' : ''}"><span class="kn">${x.ic} ${x.n}${i === 0 && act === 'haeru' ? ' · 가장 중요' : ''}</span><b>${x.v}</b>${x.lv ? `<em>${LV[x.lv]}</em>` : ''}${x.sub ? `<small>${x.sub}</small>` : ''}${i === 0 && hw ? `<small>간조 ${esc(hw.low.time)} 앞뒤(${esc(hw.from)}~${esc(hw.to)}) 기준 · 파고·바람·수온·기온 모두 이 시간 값</small>` : ''}</div>`; }).join('')}</div>`;
}

function render() {
  const v = $('#view');
  document.querySelectorAll('.acts button').forEach((b) => b.classList.toggle('on', b.dataset.act === S.act));
  $('#spotName').textContent = S.spot.n;
  if (S.act === 'cal') return renderCal(v);
  if (!data) { v.innerHTML = `<div class="card center">${busy ? '⏳ 예보를 받는 중…' : `<b>예보를 받지 못했어요</b><div class="muted" style="margin-top:6px">${esc(err || '인터넷 연결을 확인해 주세요')}</div>${RETRY}`}</div>`; return; }
  const hasSea = !!(data.m && data.m.hourly && data.m.hourly.wave_height && data.m.hourly.wave_height.some((x) => x != null));
  const t0 = todayStr(), left = data.f.daily.time.filter((x) => x >= t0); // 어제 받아 둔 예보면 지난날은 뺀다
  const days = (left.length ? left : data.f.daily.time).map((dt) => { const d = dayStats(data, dt); const l = lunar(dt); d.lunar = l; d.md = mulddae(l && l.d, S.spot.sea); d.sc = score(S.act, d, hasSea); return d; });
  if (!sel || !days.some((d) => d.date === sel)) sel = days[0].date;
  const best = days.slice().sort((a, b) => b.sc.s - a.sc.s)[0];
  const d = days.find((x) => x.date === sel);
  const label = (dt) => { const t = new Date(dt + 'T12:00:00+09:00'); const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }); return dt === today ? '오늘' : `${t.getMonth() + 1}/${t.getDate()}(${DOW[t.getDay()]})`; };
  const [ai, an] = ACTS[S.act];
  const hint = S.act === 'fish' ? `많은 낚시인이 <b>만조 앞뒤 1~2시간</b>처럼 물이 움직이는 때를 노립니다. 물때는 ${d.md ? esc(d.md.strength) : '-'}.${S.spot.b ? `<br>⚓ 방파제: 테트라포드(삼발이) 위는 미끄럽고 빠지면 혼자 못 나옵니다 — 출입 금지 표시가 있으면 들어가지 말고, 구명조끼를 입으세요.${S.spot.t ? '<br>ℹ️ ' + esc(S.spot.t) : ''}` : ''}`
    : S.act === 'haeru' ? `${d.hw ? `가장 좋은 때: <b>간조 ${esc(d.hw.low.time)}</b> — ${d.hw.prevDay ? '전날 밤 ' : ''}${esc(d.hw.from)}쯤 들어가서 간조가 지나면 바로 나오세요.` : '해루질은 <b>간조 2시간 전</b>에 들어가서 간조가 지나면 나옵니다.'}<br>⚠️ 구명조끼·2명 이상·밀물 시간 확인. 마을어장·양식장은 채취 금지, 금어기·금지 크기를 지키세요.${haeruRule(S.spot)}<br>🏊 물에 들어가 수영할 때는 해수욕장 개장 기간·안전요원이 있는 곳에서만, 이안류(바다 쪽으로 빠지는 물살)에 주의하세요.`
    : S.act === 'camp' ? `해 뜨는 시각 ${esc(d.sunrise)} · 해 지는 시각 ${esc(d.sunset)} · 밤 최저 ${f0(d.tmin)}℃`
      : '';
  v.innerHTML = `
    ${netNote(hasSea)}
    ${photoCard(S.spot)}
    ${mapCard(S.spot)}
    ${S.act === 'haeru' ? speciesCard(S.spot) : ''}
    <div class="best ${best.sc.lv}">${ai} 이번 주 ${an} 하기 가장 좋은 날: <b>${label(best.date)}</b> <span>${best.sc.s}점 · ${best.sc.txt}</span></div>
    <div class="days">${days.map((x) => `<button class="day ${x.date === sel ? 'sel' : ''}" data-d="${x.date}">
      <div class="dl">${label(x.date)}</div><div class="de">${wmo(x.code)[0]}</div>
      <div class="badge ${x.sc.lv}">${x.sc.txt}</div><div class="ds">${x.sc.s}점</div>
      <div class="dm">${x.md ? esc(x.md.name) : ''}</div>
      <div class="dt">${f0(x.tmax)}° / ${f0(x.tmin)}°</div>
      ${x.wave != null ? `<div class="dw">🌊${x.wave.toFixed(1)}m</div>` : ''}<div class="dw">💨${f0(x.wind)}m/s</div>${x.sst != null ? `<div class="dw">🌡${f0(x.sst)}℃</div>` : ''}</button>`).join('')}</div>
    <div class="card">
      <div class="dhead"><div><div class="big">${label(d.date)} ${wmo(d.code)[0]} ${wmo(d.code)[1]}</div>
        <div class="muted">${d.lunar ? `음력 ${d.lunar.m}월 ${d.lunar.d}일` : ''}</div></div>
        <div class="score ${d.sc.lv}"><b>${d.sc.s}</b><span>${ai} ${d.sc.txt}</span></div></div>
      ${keyStats(S.act, d)}
      ${d.sc.r.length ? `<ul class="why">${d.sc.r.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : `<div class="why ok">👍 ${an} 하기 좋은 날씨예요</div>`}
      <div class="hint">${hint}</div>
    </div>
    ${hasSea ? waveStrip(S.act, d) : ''}
    ${S.act === 'haeru' && d.hws && d.hws.length ? `<div class="card"><h2>🦀 해루질 시간 (간조별)</h2>
      ${d.hws.map((w) => { const lv = w.s >= 75 ? 'good' : w.s >= 50 ? 'mid' : 'bad'; return `<div class="hwin"><div><b>간조 ${esc(w.low.time)}</b><span>${w.prevDay ? '전날 ' : ''}${esc(w.from)} ~ ${esc(w.to)} · 물 높이 ${w.low.h > 0 ? '+' : ''}${w.low.h.toFixed(2)}m</span></div><div class="badge ${lv}">${{ good: '좋음', mid: '보통', bad: '나쁨' }[lv]}</div>
        <div class="hvals"><span>🌊 파고 ${w.wave != null ? w.wave.toFixed(1) + 'm' : '-'}</span><span>💨 바람 ${w.wind != null ? w.wind.toFixed(1) + 'm/s' : '-'}</span><span>🌀 조류 ${w.cur != null ? '약 ' + cms(w.cur) + 'cm/s' : '-'}</span><span>🌡 수온 ${w.sst != null ? w.sst.toFixed(1) + '℃' : '-'}</span></div></div>`; }).join('')}
      <div class="muted small">점수가 깎이는 기준: 파고 0.3m · 바람 3m/s · 조류 약 70cm/s를 넘을 때(높을수록 많이). 시간대 점수에는 물때(사리·조금)가 빠져 있어요.${d.range != null ? ` 이날 만조·간조 높이 차이 약 ${d.range.toFixed(1)}m.` : ''} 조류·바다 높이는 예보 모델 값이라 실제와 다를 수 있어요.</div></div>` : ''}
    ${hasSea ? `<div class="card"><h2>🌊 물때 · 만조/간조</h2>
      ${d.md ? `<div class="mul"><div><b>${esc(d.md.name)}</b><span>물때 (${S.spot.sea === 7 ? '서해 7물때식' : '남·동해 8물때식'})</span></div><div><b>${esc(d.md.strength.split(' ')[0])}</b><span>${esc((d.md.strength.match(/\((.*)\)/) || [])[1] || '')}</span></div></div>` : ''}
      ${d.tides.length ? `<div class="tides">${d.tides.map((t) => `<div class="${t.type === '만조' ? 'hi' : 'lo'}"><span>${t.type}</span><b>${t.time}</b><small>${t.h > 0 ? '+' : ''}${t.h.toFixed(2)}m</small></div>`).join('')}</div>${tideSvg(d)}
        <div class="muted small">만조·간조 시각은 바다 예보 모델 값이라 실제와 30분 이상 다를 수 있어요. 갯벌·바닷길은 꼭 국립해양조사원 물때표로 확인하세요.</div>` : '<div class="muted">이 위치는 만조·간조 자료가 없어요.</div>'}
    </div>` : data.sea ? '' : `<div class="card muted">🏞 바다가 아닌 곳이라 물때·파고·수온은 없어요. 날씨만 보여 드려요.</div>`}
    <div class="card"><h2>📊 이날 한눈에</h2>
      <div class="grid4">
        <div><b>${f0(d.tmax)}° / ${f0(d.tmin)}°</b><span>최고 / 최저</span></div>
        <div><b>${d.pop ?? '-'}%</b><span>비 올 확률${d.rain ? ` · ${d.rain.toFixed(1)}mm` : ''}</span></div>
        <div><b>${d.wind != null ? d.wind.toFixed(1) : '-'}m/s</b><span>바람 (돌풍 ${f0(d.gust)})</span></div>
        <div><b>${d.wave != null ? d.wave.toFixed(1) + 'm' : '-'}</b><span>낮 최고 파고</span></div>
        <div><b>${d.sst != null ? d.sst.toFixed(1) + '℃' : '-'}</b><span>바다 수온</span></div>
        <div><b>${d.uv != null ? f0(d.uv) : '-'}</b><span>자외선</span></div>
        <div><b>${esc(d.sunrise)}</b><span>해 뜸</span></div>
        <div><b>${esc(d.sunset)}</b><span>해 짐</span></div>
      </div>
      <table class="hours"><tr><th>시간</th><th>파고</th><th></th><th>기온</th><th>비</th><th>바람</th><th>수온</th></tr>
        ${d.hrs.filter((x) => x.h % 3 === 0).map((x) => `<tr><td>${x.h}시</td><td><b>${x.wave != null ? x.wave.toFixed(1) : '-'}</b></td><td>${wmo(x.code)[0]}</td><td>${f0(x.temp)}°</td><td>${x.pop ?? '-'}%</td><td>${f0(x.wind)}</td><td>${x.sst != null ? f0(x.sst) + '°' : '-'}</td></tr>`).join('')}
      </table><div class="muted small">바람 단위 m/s · 파고 단위 m</div>
    </div>
    <div class="card links"><h2>🔗 공식 정보로 다시 확인</h2>
      <a class="btn" target="_blank" rel="noopener" href="https://www.weather.go.kr/w/ocean/forecast/daily-forecast.do">기상청 바다 날씨 (풍랑특보)</a>
      <a class="btn" target="_blank" rel="noopener" href="https://www.khoa.go.kr/oceangrid/gis/category/reference/distribution.do">국립해양조사원 바다누리 (물때·조석)</a>
      <div class="muted small" style="margin-top:8px">예보 자료: Open-Meteo (날씨·파도·수온·바다 높이) · 업데이트 ${new Date(data.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}<br>점수는 참고용입니다. 풍랑특보·안전 안내를 꼭 따르세요.</div>
    </div>
    <div class="card"><h2>앱 정보</h2><div class="muted">바다 날씨 v${APP_VERSION}<br>폰 홈 화면에 추가: 크롬 ⋮ → '홈 화면에 추가'</div>${window.updButton ? updButton(APP_VERSION) : ''}</div>`;
  v.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { sel = b.dataset.d; render(); }));
  initMap(S.spot);
  bindSpecies();
}

// ── 물때표 달력: 음력으로 물때를 계산해 한 달을 보여 줌. 만조·간조 시각은 예보가 있는 7일만 ──
const ymd = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const todayStr = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
let calYM = null, calSel = null;
function renderCal(v) {
  const t = todayStr();
  if (!calYM) calYM = t.slice(0, 7);
  if (!calSel) calSel = t;
  const [Y, M] = calYM.split('-').map(Number);
  const first = new Date(Y, M - 1, 1).getDay(), last = new Date(Y, M, 0).getDate();
  const sea = S.spot.sea;
  const fdays = data ? data.f.daily.time : [];
  const cells = [];
  for (let i = 0; i < first; i++) cells.push('<div class="cc empty"></div>');
  for (let dd = 1; dd <= last; dd++) {
    const ds = ymd(Y, M, dd), l = lunar(ds), md = mulddae(l && l.d, sea), dow = (first + dd - 1) % 7;
    const cls = !md ? '' : md.strength.startsWith('사리') ? 'sari' : md.strength.startsWith('조금') ? 'jogum' : 'mid';
    cells.push(`<button class="cc ${cls} ${ds === t ? 'today' : ''} ${ds === calSel ? 'sel' : ''} ${dow === 0 ? 'sun' : dow === 6 ? 'sat' : ''}" data-cd="${ds}">
      <b>${dd}</b><span class="cm">${md ? esc(md.name) : ''}</span><span class="cl">${l ? (l.d === 1 || dd === 1 ? l.m + '.' : '') + l.d : ''}</span>${fdays.includes(ds) ? '<i class="ctd"></i>' : ''}</button>`);
  }
  // 고른 날 자세히
  const l = lunar(calSel), md = mulddae(l && l.d, sea);
  const sd = new Date(calSel + 'T12:00:00+09:00');
  let tideHtml = `<div class="muted small">만조·간조 시각은 <b>오늘부터 7일</b>까지만 보여요 (바다 높이 예보). 달력의 물때는 음력으로 계산해 몇 달 뒤까지 볼 수 있어요.</div>`;
  if ((!data || data.sea) && calSel >= t && new Date(calSel) - new Date(t) < 7 * 864e5) tideHtml = busy ? '<div class="muted small">⏳ 만조·간조 시각을 받는 중…</div>' : `<div class="muted small">만조·간조 시각을 받지 못했어요. 인터넷 연결을 확인해 주세요.</div>${RETRY}`;
  if (data && fdays.includes(calSel)) {
    const d = dayStats(data, calSel);
    if (d.tides.length) tideHtml = `<div class="tlist">${d.tides.map((x) => `<div class="${x.type === '만조' ? 'hi' : 'lo'}">${x.type === '만조' ? '🔵 만조' : '🟠 간조'} <b>${esc(x.time)}</b> <span>${x.h > 0 ? '+' : ''}${x.h.toFixed(2)}m</span></div>`).join('')}</div>${tideSvg(d)}`;
  }
  const meaning = !md ? '' : md.strength.startsWith('사리') ? '물이 가장 많이 들고 많이 빠지는 때예요. 갯벌이 넓게 드러나 해루질에 좋지만 밀물이 빨라요. 물살이 세서 낚시는 채비가 흘러요.'
    : md.strength.startsWith('조금') ? '물이 적게 들고 적게 빠지는 때예요. 물살이 약해 배낚시·찌낚시가 편하지만 갯벌은 덜 드러나요.'
      : '물 높이 차이가 보통인 때예요. 사리 쪽으로 갈수록 물이 많이 빠져요.';
  v.innerHTML = `
    <div class="card">
      <div class="calhead"><button data-cm="-1" aria-label="이전 달">◀</button><b>${Y}년 ${M}월</b><button data-cm="1" aria-label="다음 달">▶</button><button class="btn small" data-ct>오늘</button></div>
      <div class="muted small">📍 ${esc(S.spot.n)} · ${sea === 7 ? '서해식 7물때' : '남해·동해·제주식 8물때'} · 음력으로 계산</div>
      <div class="cal">${DOW.map((w, i) => `<div class="cw ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</div>`).join('')}${cells.join('')}</div>
      <div class="clegend"><span class="sari">사리 · 물 많이 빠짐</span><span class="mid">중간 물</span><span class="jogum">조금 · 물 덜 빠짐</span><span><i class="ctd"></i> 만조·간조 시각 있음</span></div>
    </div>
    <div class="card">
      <div class="big">${sd.getMonth() + 1}월 ${sd.getDate()}일(${DOW[sd.getDay()]}) · ${md ? esc(md.name) : '-'}</div>
      <div class="muted">${l ? `음력 ${l.m}월 ${l.d}일` : ''}${md ? ' · ' + esc(md.strength) : ''}</div>
      <p class="small" style="margin:8px 0">${meaning}</p>
      ${tideHtml}
    </div>
    <div class="card"><h2>앱 정보</h2><div class="muted">바다 날씨 v${APP_VERSION}<br>폰 홈 화면에 추가: 크롬 ⋮ → '홈 화면에 추가'</div>${window.updButton ? updButton(APP_VERSION) : ''}</div>`;
  v.querySelectorAll('[data-cd]').forEach((b) => (b.onclick = () => { calSel = b.dataset.cd; renderCal(v); }));
  v.querySelectorAll('[data-cm]').forEach((b) => (b.onclick = () => { const n = new Date(Y, M - 1 + +b.dataset.cm, 1); calYM = ymd(n.getFullYear(), n.getMonth() + 1, 1).slice(0, 7); renderCal(v); }));
  v.querySelector('[data-ct]').onclick = () => { calYM = t.slice(0, 7); calSel = t; renderCal(v); };
}

// ── 장소 사진: 위키미디어 공용(자유 이용 사진)에서 장소 가까이 찍힌 것만 골라 photos.js 에 둠. 저작자·라이선스 함께 표시 ──
function photoCard(sp) {
  const ps = (window.PHOTOS || {})[sp.n];
  if (!ps || !ps.length) return '';
  return `<div class="photos">${ps.map((x) => `<a href="${esc(x.p)}" target="_blank" rel="noopener"><img src="${esc(x.u)}" alt="${esc(sp.n)} 사진" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"><span>📷 ${x.d ? `약 ${x.d}km 옆에서 · ` : ''}${esc(x.a || '작자 미상')} · ${esc(x.l)}</span></a>`).join('')}</div>`;
}

// ── 포인트 지도: 장소를 누르면 지도에 포인트를 표시하고, 내 위치가 있으면 화살표·거리·방향으로 안내 ──
// 지도: Leaflet + OpenStreetMap(키 없음). 길찾기는 카카오맵·네이버 지도·구글 지도 앱/웹으로 넘김
let myPos = null, lmap = null;
const DIR8 = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
function bearing(a, b) { const r = Math.PI / 180, y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r), x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r); return (Math.atan2(y, x) / r + 360) % 360; }
function kmBetween(a, b) { const R = 6371, r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lon - a.lon) * r; const x = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); }
function mapCard(sp) {
  if (!sp || sp.lat == null) return '';
  const kind = sp.h ? '🦀 해루질 포인트' : sp.b ? '⚓ 방파제' : '📍 바다 장소';
  const nm = encodeURIComponent(sp.n);
  return `<div class="card mapcard"><h2>🗺️ ${kind} 위치</h2>
    <div id="lmap" class="lmap"><div class="muted center" style="padding-top:80px">지도를 불러오는 중…</div></div>
    <div id="mapinfo" class="mapinfo">${myPos ? '' : '<button class="btn" data-mypos>📍 내 위치에서 화살표로 보기</button>'}</div>
    <div class="maplinks">
      <a class="btn" target="_blank" rel="noopener" href="https://map.kakao.com/link/to/${nm},${sp.lat},${sp.lon}">카카오맵 길찾기</a>
      <a class="btn" href="nmap://route/car?dlat=${sp.lat}&dlng=${sp.lon}&dname=${nm}&appname=simplevx-ai.github.io">네이버 지도 앱</a>
      <a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${sp.lat},${sp.lon}">구글 지도</a>
    </div>
    <div class="muted small">빨간 표시가 ${sp.h ? '해루질 포인트' : '장소'}예요. 위치는 <b>대략</b>이라 현장 안내판·통제 구역을 꼭 확인하세요.${sp.h ? ' 해루질은 간조 때 드러나는 갯벌·바위 쪽으로 들어가고, 밀물 전에 화살표 반대로 나오세요.' : ''}</div>
  </div>`;
}
function loadLeaflet() {
  if (window.L) return Promise.resolve();
  if (loadLeaflet.p) return loadLeaflet.p;
  loadLeaflet.p = new Promise((ok, no) => {
    const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = 'lib/leaflet.css'; document.head.appendChild(c);
    const j = document.createElement('script'); j.src = 'lib/leaflet.js'; j.onload = ok; j.onerror = (e) => { loadLeaflet.p = null; no(e); }; document.head.appendChild(j);
  });
  return loadLeaflet.p;
}
async function initMap(sp) {
  const box = document.getElementById('lmap'); if (!box) return;
  const btn = document.querySelector('[data-mypos]');
  if (btn) btn.onclick = () => {
    if (!navigator.geolocation) return toast('위치를 쓸 수 없는 기기예요');
    btn.textContent = '📍 위치를 찾는 중…';
    navigator.geolocation.getCurrentPosition((pos) => { myPos = { lat: pos.coords.latitude, lon: pos.coords.longitude }; initMap(S.spot); const i = document.getElementById('mapinfo'); if (i && i.querySelector('[data-mypos]')) i.querySelector('[data-mypos]').remove(); },
      () => { btn.textContent = '📍 내 위치에서 화살표로 보기'; toast('위치 권한을 허용해 주세요'); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 300000 });
  };
  try { await loadLeaflet(); } catch (e) { box.innerHTML = '<div class="muted center" style="padding-top:80px">지도를 못 불러왔어요 (인터넷 확인)</div>'; return; }
  if (!document.body.contains(box)) return;
  if (lmap) { try { lmap.remove(); } catch (e) {} lmap = null; }
  box.innerHTML = '';
  const pt = [sp.lat, sp.lon];
  lmap = L.map(box, { zoomControl: true, attributionControl: true }).setView(pt, 14);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(lmap);
  // 포인트: 퍼지는 원 + 큰 빨간 표시 + 아래를 가리키는 화살표 말풍선
  L.circle(pt, { radius: 250, color: '#ef4444', weight: 2, fillColor: '#ef4444', fillOpacity: 0.12, dashArray: '6 6' }).addTo(lmap);
  L.marker(pt, { icon: L.divIcon({ className: '', html: '<div class="pin"><span class="pulse"></span><span class="dot"></span></div>', iconSize: [36, 36], iconAnchor: [18, 18] }) }).addTo(lmap);
  L.marker(pt, { icon: L.divIcon({ className: '', html: `<div class="callout">${sp.h ? '🦀 해루질 포인트' : sp.b ? '⚓ 방파제' : '📍 여기'}<b>⬇</b></div>`, iconSize: [140, 56], iconAnchor: [70, 74] }), interactive: false }).addTo(lmap);
  const info = document.getElementById('mapinfo');
  if (myPos) {
    const me = [myPos.lat, myPos.lon], km = kmBetween(myPos, sp), deg = bearing(myPos, sp);
    L.marker(me, { icon: L.divIcon({ className: '', html: '<div class="me">나</div>', iconSize: [30, 30], iconAnchor: [15, 15] }) }).addTo(lmap);
    L.polyline([me, pt], { color: '#2563eb', weight: 4, dashArray: '10 8' }).addTo(lmap);
    // 선 위 화살표 3개 (포인트 쪽을 가리킴)
    [0.3, 0.55, 0.8].forEach((t) => L.marker([me[0] + (pt[0] - me[0]) * t, me[1] + (pt[1] - me[1]) * t], { icon: L.divIcon({ className: '', html: `<div class="arw" style="transform:rotate(${deg - 90}deg)">➤</div>`, iconSize: [24, 24], iconAnchor: [12, 12] }), interactive: false }).addTo(lmap));
    lmap.fitBounds([me, pt], { padding: [40, 60], maxZoom: 16 });
    if (info) info.innerHTML = `<div class="dirbox"><span class="bigarw" style="transform:rotate(${deg}deg)">⬆</span><div><b>${DIR8[Math.round(deg / 45) % 8]}쪽 ${km < 1 ? Math.round(km * 1000) + 'm' : km.toFixed(km < 10 ? 1 : 0) + 'km'}</b><div class="muted small">내 위치 → ${esc(sp.n)} (곧은 거리, 지도 위쪽이 북쪽)</div></div></div>`;
  }
  setTimeout(() => lmap && lmap.invalidateSize(), 200);
}

// ── 해루질 종류 카드: 장소에서 잡히는 것(문어·낙지·꽃게 등)을 버튼으로, 누르면 간편 설명·제철·금어기·금지체장 ──
const mmdd = (dt) => dt.getMonth() * 100 + 100 + dt.getDate();
function speciesState(sp, sea) {
  const now = new Date(), md = mmdd(now), m = now.getMonth() + 1;
  const inR = (rs) => (rs || []).some(([a, b]) => (a <= b ? md >= a && md <= b : md >= a || md <= b));
  let ban = false;
  if (!sp.banOnly || sp.banOnly.includes(sea)) ban = sea === '제주' && sp.banJ ? inR(sp.banJ) : inR(sp.banR);
  return { ban, hot: (sp.season || []).includes(m), village: /마을어장 (핵심|대표) 품목/.test(sp.village || '') };
}
function speciesCard(spot) {
  if (!window.SPECIES) return '';
  const own = (window.CATCH || {})[spot.n];
  const list = (own || (window.SEA_COMMON || {})[spot.g] || []).filter((k) => SPECIES[k]);
  if (!list.length) return '';
  const note = (window.CNOTE || {})[spot.n];
  return `<div class="card spcard"><h2>🦀 여기서 잡히는 것</h2>
    <div class="muted small">${own ? '블로그·카페·유튜브·기사에서 이 장소로 확인된 것' : `이 장소 자료는 없어요 — ${esc(spot.g)}에서 흔한 것(참고)`} · 눌러서 설명 보기</div>
    <div class="spchips">${list.map((k) => { const x = SPECIES[k], st = speciesState(x, spot.g); return `<button class="spchip${st.ban ? ' ban' : ''}" data-sp="${esc(k)}">${x.emoji} ${esc(x.chip || x.k.replace(/\(.*\)/, ''))}${st.ban ? ' <b class="tag r">금어기</b>' : st.hot ? ' <b class="tag g">제철</b>' : ''}${st.village ? ' <b class="tag y">마을어장</b>' : ''}</button>`; }).join('')}</div>
    <div id="spinfo"></div>
    ${note ? `<div class="spnote">📝 ${esc(note)}</div>` : ''}
    <details class="sprules"><summary>📜 해루질 공통 규칙 (도구·벌금·조례)</summary><ul>${(window.HAERU_RULES || []).map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
      <div class="muted small">근거: 수산자원관리법·시행령(국가법령정보센터, 2026-12-16 확인). 시·도 고시로 더 엄해질 수 있어요. 현장 안내판·어촌계 안내가 먼저예요.</div></details>
  </div>`;
}
function bindSpecies() {
  const box = document.getElementById('spinfo'); if (!box) return;
  document.querySelectorAll('[data-sp]').forEach((b) => (b.onclick = () => {
    const on = b.classList.contains('on');
    document.querySelectorAll('[data-sp]').forEach((x) => x.classList.remove('on'));
    if (on) { box.innerHTML = ''; return; }
    b.classList.add('on');
    const x = SPECIES[b.dataset.sp], st = speciesState(x, S.spot.g);
    const months = (x.season || []).length ? x.season.map((m) => m + '월').join('·') : '해루질 대상으로 권하지 않음';
    box.innerHTML = `<div class="spdetail">
      <div class="sph">${x.emoji} <b>${esc(x.k)}</b>${st.ban ? ' <b class="tag r">지금 금어기</b>' : st.hot ? ' <b class="tag g">지금 제철</b>' : ''}</div>
      <p>${esc(x.desc)}</p>
      <dl>
        <dt>사는 곳</dt><dd>${esc(x.where)}</dd>
        <dt>잘 나오는 달</dt><dd>${esc(months)}</dd>
        <dt>요령</dt><dd>${esc(x.tip)}</dd>
        <dt>금어기</dt><dd${st.ban ? ' class="warn"' : ''}>${esc(x.ban)}${x.banNote ? ' · ' + esc(x.banNote) : ''}</dd>
        <dt>금지 크기</dt><dd>${esc(x.size)}</dd>
        <dt>마을어장</dt><dd${st.village ? ' class="warn"' : ''}>${esc(x.village)}</dd>
      </dl>
      <div class="muted small">근거: ${esc(x.src)}</div></div>`;
  }));
}

// 장소별 해루질 주의 (조사: 강원 조례·제주 마을어장 야간 금지·체험장 유료 등)
function haeruRule(sp) {
  const out = [];
  if (sp.t) out.push('ℹ️ ' + esc(sp.t));
  else if (sp.g === '제주' || (sp.lat < 33.6 && sp.lon > 126.1 && sp.lon < 127)) out.push('ℹ️ 제주는 마을어장 야간 해루질 금지 — 개방어장만 가능해요');
  else if (sp.lat > 37.05 && sp.lon > 128.3) out.push('ℹ️ 강원 조례: 마을어장의 정착성 수산물(전복·해삼·소라 등) 채취 제한');
  return out.length ? '<br>' + out.join('<br>') : '';
}

// ── 장소 고르기 ──
// 지역(시·군) = 장소 이름의 첫 낱말 (예: '포항 구룡포' → 포항). 바다 묶음 안에서 지도 순서대로
const regionOf = (s) => (s && s.n ? s.n.split(' ')[0] : '');
function regionsOf(g) {
  const m = new Map();
  SPOTS.filter((s) => s.g === g).forEach((s) => { const r = regionOf(s); if (!m.has(r)) m.set(r, []); m.get(r).push(s); });
  return [...m].map(([name, list]) => ({ name, list }));
}
function openPicker() {
  const p = $('#picker');
  const groups = ['서해', '남해', '동해', '제주'];
  p.innerHTML = `<div class="ptop"><b>장소 고르기</b><button data-close>✕</button></div>
    <button class="btn primary block" data-geo>📍 지금 내 위치</button>
    <form id="gf" class="sbox"><input id="gq" placeholder="바다 이름 찾기 (예: 대부도, 애월)"><button class="btn">찾기</button></form>
    <div id="gres"></div>
    <div class="honly"><label><input type="checkbox" id="honly"> 🦀 해루질 장소만 (${SPOTS.filter((s) => s.h).length}곳)</label><label><input type="checkbox" id="bonly"> ⚓ 방파제만 (${SPOTS.filter((s) => s.b).length}곳)</label></div>
    ${groups.map((g) => { const rs = regionsOf(g); return `<div class="pg">${g} <small>${rs.length}개 지역 · ${SPOTS.filter((s) => s.g === g).length}곳</small></div>
      <div class="rgs">${rs.map((r) => `<button class="rg${r.name === regionOf(S.spot) && S.spot.g === g ? ' on' : ''}" data-rg="${esc(g + '|' + r.name)}">${esc(r.name)} <small>${r.list.length}</small></button>`).join('')}</div>
      ${rs.map((r) => `<div class="pl" data-rgl="${esc(g + '|' + r.name)}"${r.name === regionOf(S.spot) && S.spot.g === g ? '' : ' hidden'}><div class="rh">📍 ${esc(r.name)} <small>${r.list.length}곳</small></div>${r.list.map((s) => `<button data-spot="${esc(s.n)}" class="${s.n === S.spot.n ? 'on' : ''}">${s.h ? '🦀 ' : s.b ? '⚓ ' : ''}${(window.PHOTOS || {})[s.n] ? '📷' : ''}${esc(s.n)}</button>`).join('')}</div>`).join('')}`; }).join('')}`;
  p.hidden = false;
  const pick = (s) => { S.spot = s; save(); p.hidden = true; data = null; sel = null; refresh(); };
  p.querySelector('[data-close]').onclick = () => (p.hidden = true);
  p.querySelectorAll('[data-spot]').forEach((b) => (b.onclick = () => pick(SPOTS.find((s) => s.n === b.dataset.spot))));
  // 글자를 넣는 대로 아래 목록에서 바로 걸러 보여 주기
  $('#honly').onchange = $('#bonly').onchange = () => $('#gq').oninput();
  // 지역 버튼: 누르면 그 지역(시·군) 장소만 펼침, 다시 누르면 접음
  p.querySelectorAll('[data-rg]').forEach((b) => (b.onclick = () => {
    const key = b.dataset.rg, g = key.split('|')[0], open = !b.classList.contains('on');
    p.querySelectorAll('[data-rg]').forEach((x) => { if (x.dataset.rg.startsWith(g + '|')) x.classList.toggle('on', open && x === b); });
    p.querySelectorAll('[data-rgl]').forEach((pl) => { if (pl.dataset.rgl.startsWith(g + '|')) pl.hidden = !(open && pl.dataset.rgl === key); });
  }));
  // 글자를 넣거나 해루질·방파제만 고르면: 지역 버튼 대신 맞는 장소를 지역별로 모두 펼쳐 보여 줌
  $('#gq').oninput = () => {
    const q = $('#gq').value.trim().replace(/\s/g, ''); const ho = $('#honly').checked, bo = $('#bonly').checked; const filt = !!(q || ho || bo); const rExact = q && SPOTS.some((x) => regionOf(x) === q); // '포항'처럼 지역 이름을 그대로 넣으면 그 지역만
    p.querySelectorAll('.rgs').forEach((x) => (x.hidden = filt));
    p.querySelectorAll('.pg').forEach((x) => (x.hidden = false));
    const shownG = {};
    p.querySelectorAll('[data-rgl]').forEach((pl) => {
      let n = 0; const rname = pl.dataset.rgl.split('|')[1].replace(/\s/g, '');
      pl.querySelectorAll('[data-spot]').forEach((b) => { const sp = SPOTS.find((x) => x.n === b.dataset.spot); const ok = (!q || (rExact ? rname === q : b.dataset.spot.replace(/\s/g, '').includes(q) || rname.includes(q))) && ((!ho && !bo) || (ho && sp && sp.h) || (bo && sp && sp.b)); b.hidden = !ok; if (ok) n++; });
      if (filt) { pl.hidden = !n; if (n) shownG[pl.dataset.rgl.split('|')[0]] = 1; }
      else pl.hidden = !p.querySelector(`[data-rg="${CSS.escape(pl.dataset.rgl)}"].on`);
    });
    if (filt) p.querySelectorAll('.pg').forEach((x) => (x.hidden = !shownG[x.firstChild.textContent.trim()]));
  };
  const seaOf = (lat, lon) => ((lat >= 34.6 && lon < 127.0) || (lat >= 34.1 && lat < 34.6 && lon < 126.45) ? 7 : 8); // 서해(7물때식): 경기·충남·전북·전남 서쪽 바다
  // 지금 내 위치: 지역 이름(동·읍·면)을 찾아 보여 주고, 가까운 바다 장소도 함께 보여 줌
  const kmTo = (a, b) => { const R = 6371, r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lon - a.lon) * r; const x = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
  const shortProv = (x) => { const m = { 전라남: '전남', 전라북: '전북', 전북: '전북', 경상남: '경남', 경상북: '경북', 충청남: '충남', 충청북: '충북' }; const t = x.replace(/특별자치도|특별자치시|광역시|특별시|도$/, ''); return m[t] || t; };
  async function placeName(lat, lon) {
    try {
      const j = await getJSON(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=ko`);
      const prov = shortProv(j.principalSubdivision || '');
      const adm = ((j.localityInfo || {}).administrative || []);
      const lv = (n) => (adm.find((x) => x.adminLevel === n) || {}).name;
      const parts = [prov, lv(6) || j.city, lv(8) || j.locality].filter((x, i, arr) => x && arr.indexOf(x) === i && !/대한민국/.test(x)).filter((x, i, arr) => !(i === 0 && arr[1] && arr[1].startsWith(x)));
      if (parts.length) return parts.join(' ');
    } catch (e) {}
    try {
      const j = await getJSON(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&accept-language=ko&zoom=14`);
      const a = j.address || {};
      const parts = [shortProv(a.province || a.state || ''), a.city || a.county, a.borough, a.suburb || a.town || a.village].filter(Boolean);
      if (parts.length) return parts.join(' ');
    } catch (e) {}
    return '';
  }
  p.querySelector('[data-geo]').onclick = () => {
    if (!navigator.geolocation) return toast('위치를 쓸 수 없는 기기예요');
    const out = $('#gres'); out.innerHTML = '<div class="muted">📍 위치를 찾는 중…</div>';
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const lat = +pos.coords.latitude.toFixed(3), lon = +pos.coords.longitude.toFixed(3);
      out.innerHTML = '<div class="muted">📍 지역 이름을 찾는 중…</div>';
      const name = await Promise.race([placeName(lat, lon), new Promise((ok) => setTimeout(() => ok(''), 8000))]); // 이름이 늦으면 가까운 바다부터 보여 준다
      const near = SPOTS.map((s) => ({ s, km: kmTo({ lat, lon }, s) })).sort((a, b) => a.km - b.km).slice(0, 6);
      const me = { g: '내 위치', n: name ? `내 위치 (${name})` : '내 위치', lat, lon, sea: seaOf(lat, lon) };
      const inland = near[0].km > 12;
      out.innerHTML = `<div class="geobox"><div><b>📍 ${esc(name || '지역 이름을 못 찾았어요')}</b><div class="muted small">${lat}, ${lon}${inland ? ' · 바다에서 먼 곳이에요' : ''}</div></div>
        <button class="btn primary" data-me>이 위치로 보기</button></div>
        <div class="pg">가까운 바다 (${inland ? '해루질·바다 점수는 아래 장소를 고르세요' : '가까운 순'})</div>
        <div class="pl">${near.map((x, i) => `<button data-near="${i}">${esc(x.s.n)} <small>${x.km < 10 ? x.km.toFixed(1) : Math.round(x.km)}km</small></button>`).join('')}</div>`;
      out.querySelector('[data-me]').onclick = () => pick(me);
      out.querySelectorAll('[data-near]').forEach((b) => (b.onclick = () => pick(near[+b.dataset.near].s)));
    }, () => { out.innerHTML = ''; toast('위치 사용을 허락해 주세요'); }, { timeout: 10000, enableHighAccuracy: true });
  };
  $('#gf').onsubmit = async (e) => {
    e.preventDefault(); const q = $('#gq').value.trim(); if (!q) return;
    const out = $('#gres'); out.innerHTML = '<div class="muted">찾는 중…</div>';
    try {
      const j = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=ko&countryCode=KR`);
      const rs = j.results || [];
      out.innerHTML = rs.length ? `<div class="pl">${rs.map((r, i) => `<button data-g="${i}">${esc(r.name)} <small>${esc(r.admin1 || '')}</small></button>`).join('')}</div>` : '<div class="muted">찾지 못했어요. 시·군 이름으로 찾아 보세요.</div>';
      out.querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => { const r = rs[+b.dataset.g]; pick({ g: '찾기', n: (/[가-힣]/.test(r.name) ? r.name : q) + (r.admin1 ? ' (' + r.admin1.replace(/특별자치도|특별자치시|광역시|특별시/, '') + ')' : ''), lat: +r.latitude.toFixed(3), lon: +r.longitude.toFixed(3), sea: seaOf(r.latitude, r.longitude) }); }));
    } catch (err) { out.innerHTML = '<div class="muted">찾지 못했어요 (인터넷 확인)</div>'; }
  };
}

document.querySelectorAll('.acts button').forEach((b) => (b.onclick = () => { S.act = b.dataset.act; save(); render(); }));
$('#spotBtn').onclick = openPicker;
$('#reload').onclick = () => refresh(true);
$('#view').addEventListener('click', (e) => { if (e.target.closest('[data-retry]')) refresh(true); });
render(); refresh();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
