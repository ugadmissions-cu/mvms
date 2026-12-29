// MDE VAC Allotment System - student website.
// Subjects, majors, dates and rules all come from the backend. Nothing is fixed here.
'use strict';
(() => {
  const app = document.getElementById('app'), KEY = 'mde-vac-registration';
  const $ = id => document.getElementById(id);
  const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const when = ms => new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(ms));

  let info = null, clock = 0;                // clock: server time minus phone time
  let me = null, choices = {}, part = 0;     // the signed-in student
  let form = { enrol: '', name: '', major: '', email: '' };
  let timer = null, saving = null, unsaved = false;

  // ---------- Kept on this phone ----------
  const store = {
    read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } },
    write(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* private mode: continue without it */ } },
    clear() { try { localStorage.removeItem(KEY); } catch (e) { /* nothing to clear */ } },
  };
  let token = store.read().token || '';

  // ---------- Talking to the backend ----------
  async function call(action, data) {
    for (let attempt = 0; ; attempt++) {
      let out;
      try {
        const res = await fetch(window.API_URL, { method: 'POST', body: JSON.stringify(Object.assign({ action }, data)) });
        out = await res.json();
      } catch (e) {
        out = { ok: false, kind: 'busy', error: 'Could not reach the system. Check your internet and try again.' };
      }
      if (out.ok) return out.data;
      // A code email is never sent twice by an automatic retry.
      if (out.kind !== 'busy' || attempt >= 3 || action === 'sendCode') { const err = new Error(out.error); err.kind = out.kind; throw err; }
      await wait(1000 * 2 ** attempt + Math.random() * 1500);
    }
  }
  const now = () => Date.now() + clock;
  const isOpen = () => now() >= info.opens && now() < info.closes;

  function left(ms) {
    const m = Math.max(0, Math.floor(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24;
    if (d) return d + (d === 1 ? ' day ' : ' days ') + h + ' h';
    if (h) return h + (h === 1 ? ' hour ' : ' hours ') + (m % 60) + ' min';
    return m + (m === 1 ? ' minute' : ' minutes');
  }

  // ---------- Drawing ----------
  function draw(html) { app.innerHTML = html; window.scrollTo(0, 0); }
  function on(id, fn) { const el = $(id); if (el) el.addEventListener('click', fn); }
  function busy(id, text) { const b = $(id); if (b) { b.disabled = true; b.textContent = text; } }
  const say = text => { const e = $('err'); if (e) { e.textContent = text; e.scrollIntoView({ block: 'nearest' }); } };
  const total = () => info.parts.reduce((n, p, i) => n + (me && me.options[i].fixed ? 0 : p.rank), 0);

  const brand = () => `<div class="brand"><img src="logo.png" alt="" onerror="this.remove()"><div>${esc(info.college)}<span>${esc(info.systemName)}</span></div></div>`;
  const semester = () => ({ 1: '1st', 2: '2nd', 3: '3rd' }[info.semester] || info.semester + 'th') + ' semester, ' + info.session;

  function noticePage() {
    if (info.state === 'none') return draw('<div class="body"><h1>Registration has not started</h1><p>Please come back after the notice is on the university website.</p></div>');
    const n = now(), soon = n < info.opens, closed = n >= info.closes;
    const names = info.parts.map(p => p.code.split('-')[0]).filter((x, i, all) => all.indexOf(x) === i).join(' and ');
    draw(`<div class="top">${brand()}<div>${esc(semester())}</div><h1>Choose your ${esc(names)} courses</h1>
      <div class="sun"><b class="big">${soon ? 'Opens in ' + left(info.opens - n) : closed ? 'Registration is closed' : left(info.closes - n) + ' left'}</b>
      <div class="two"><div>${soon ? 'Opens' : 'Opened'}<br><b>${esc(when(info.opens))}</b></div><div>${closed ? 'Closed' : 'Closes'}<br><b>${esc(when(info.closes))}</b></div></div></div></div>
      <div class="body"><p>For students whose enrolment number starts with <b>${esc(info.prefix)}</b>. You can register once.</p>
      <div class="rows">${info.parts.map(p => `<div class="row" style="justify-content:flex-start"><div class="num">${p.rank}</div><div><b>${esc(p.name)}</b><br><span class="mute">Rank ${p.rank} courses, get ${p.given}</span></div></div>`).join('')}</div>
      <p class="small">If you rank every course but do not submit, your saved choices will be used when registration closes.</p>
      ${info.noticeLink ? `<a href="${esc(/^https?:/i.test(info.noticeLink) ? info.noticeLink : '#')}" target="_blank" rel="noopener">Read the official notice</a>` : ''}
      <p class="small mute">Contact: ${esc(info.contact)}</p></div>
      <div class="foot">${soon ? '<button class="go" disabled>Not open yet</button>' : `<button class="go" id="start">${closed ? 'See my registration' : 'Start or continue registration'}</button>`}</div>`);
    on('start', () => (me ? home() : detailsPage()));
  }

  function detailsPage() {
    draw(`<div class="body"><button class="link" id="back">Back to notice</button><h1>Student details</h1>
      <div class="f"><label for="enrol">Enrolment number</label><input id="enrol" inputmode="numeric" autocomplete="off" maxlength="${info.length}" placeholder="${esc(info.prefix)}…" value="${esc(form.enrol)}"></div>
      <div class="f"><label for="name">Full name, as on the merit list</label><input id="name" autocomplete="name" autocapitalize="characters" value="${esc(form.name)}"></div>
      <div class="f"><label for="major">Major subject</label><select id="major"><option value="">Choose</option>${info.majors.map(m => `<option ${m === form.major ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></div>
      <div class="f"><label for="email">Email for your code and result</label><input id="email" type="email" autocomplete="email" value="${esc(form.email)}"></div>
      <p class="err" id="err" role="alert"></p></div>
      <div class="foot"><button class="go" id="send">Send code</button></div>`);
    on('back', noticePage);
    on('send', async () => {
      form = { enrol: $('enrol').value.trim(), name: $('name').value.trim(), major: $('major').value, email: $('email').value.trim() };
      if (form.enrol.length !== info.length || !form.enrol.startsWith(info.prefix)) return say(`The enrolment number must have ${info.length} digits and start with ${info.prefix}.`);
      if (!form.name || !form.major || !form.email) return say('Fill in every box.');
      say(''); busy('send', 'Sending…');
      try { await call('sendCode', form); codePage(); } catch (e) { say(e.message); $('send').disabled = false; $('send').textContent = 'Send code'; }
    });
  }

  function codePage() {
    draw(`<div class="body"><button class="link" id="back">Change details</button><h1>Enter your code</h1>
      <p>We sent a 6-digit code to <b>${esc(form.email)}</b>. If you do not see it, check your spam folder.</p>
      <div class="f"><label for="code">Code</label><input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" style="letter-spacing:.3em;font-weight:600"></div>
      <p class="err" id="err" role="alert"></p><button class="link" id="again">Send a new code</button></div>
      <div class="foot"><button class="go" id="ok">Continue</button></div>`);
    $('code').focus();
    on('back', detailsPage);
    on('again', async () => { say(''); $('again').disabled = true; try { await call('sendCode', form); $('again').textContent = 'New code sent'; } catch (e) { say(e.message); $('again').disabled = false; } });
    on('ok', async () => {
      const code = $('code').value.trim();
      if (!/^\d{6}$/.test(code)) return say('Enter the 6 digits.');
      say(''); busy('ok', 'Checking…');
      try { const r = await call('verify', { enrol: form.enrol, code }); token = r.token; store.write({ token }); load(r); home(); }
      catch (e) { say(e.message); $('ok').disabled = false; $('ok').textContent = 'Continue'; }
    });
  }

  function load(r) {
    me = r; choices = {};
    const kept = store.read();
    // Choices that had not reached the server when the phone lost its connection.
    const source = r.status === 'draft' && kept.token === token && kept.unsaved ? kept.choices : r.choices;
    info.parts.forEach((p, i) => { const ok = r.options[i].list.map(s => s.code); choices[p.code] = ((source || {})[p.code] || []).filter(c => ok.includes(c)).slice(0, p.rank); });
    if (source !== r.choices) changed();
  }

  const done = i => me.options[i].fixed || choices[info.parts[i].code].length === info.parts[i].rank;
  const allDone = () => info.parts.every((p, i) => done(i));

  function home() {
    if (me.status !== 'draft') return receiptPage();
    if (!isOpen()) return closedPage();
    const started = info.parts.some(p => choices[p.code].length);
    part = Math.max(0, info.parts.findIndex((p, i) => !done(i)));
    if (!started) return rankPage();
    draw(`<div class="body"><h1>Continue registration</h1><p>Your choices are saved. Continue from where you stopped.</p>
      <div class="sun"><b class="big">You have not submitted yet</b><div>Submit before <b>${esc(when(info.closes))}</b>. ${left(info.closes - now())} left.</div></div>
      <div class="rows">${info.parts.map((p, i) => `<div class="row"><span>${esc(p.name)}</span><b>${me.options[i].fixed ? 'Fixed' : choices[p.code].length + ' of ' + p.rank}</b></div>`).join('')}</div>
      <button class="link" id="out">This is not me</button></div>
      <div class="foot"><button class="go" id="go">${allDone() ? 'Review your preferences' : 'Continue'}</button></div>`);
    on('go', () => (allDone() ? reviewPage() : rankPage()));
    on('out', signOut);
  }

  function signOut() { clearTimeout(timer); unsaved = false; store.clear(); token = ''; me = null; choices = {}; form = { enrol: '', name: '', major: '', email: '' }; noticePage(); }

  function closedPage() {
    draw(`<div class="body"><h1>Registration is closed</h1><p>${allDone() ? 'Your saved choices are complete and will be counted as your registration.' : 'You did not finish ranking your courses, so you are not registered.'}</p>
      <p>Contact: ${esc(info.contact)}</p></div>`);
  }

  function rankPage() {
    const p = info.parts[part], o = me.options[part], list = choices[p.code], y = window.scrollY;
    const title = code => (o.list.find(s => s.code === code) || {}).title;
    const nextOpen = info.parts.findIndex((x, i) => !done(i)), full = list.length >= p.rank;
    const foot = !done(part) ? `<button class="go" disabled>Choose ${p.rank - list.length} more</button>`
      : `<button class="go" id="next">${nextOpen < 0 ? 'Review your preferences' : 'Next: ' + esc(info.parts[nextOpen].code)}</button>`;
    app.innerHTML = `<div class="tabs">${info.parts.map((x, i) => `<button data-part="${i}" class="${done(i) ? 'ok' : ''}" aria-pressed="${i === part}">${esc(x.code)} ${me.options[i].fixed ? 'fixed' : choices[x.code].length + '/' + x.rank}</button>`).join('')}</div>
      <div class="body">${o.fixed
        ? `<div><h1>${esc(p.name)}</h1></div><div class="warn"><b>${esc(o.fixed.title)}</b><span>${esc(o.fixed.code)}. This course is fixed for ${esc(me.student.major)}. There is nothing to choose here.</span></div>`
        : `<div><h1>Rank ${p.rank} courses</h1><p class="mute">${esc(p.name)}</p></div>
        <div class="list">${list.map((code, i) => `<div class="pick"><b>${i + 1}</b><span>${esc(title(code))}</span><button data-up="${i}" ${i ? '' : 'disabled'} aria-label="Move up: ${esc(title(code))}">↑</button><button data-del="${i}" aria-label="Remove: ${esc(title(code))}">✕</button></div>`).join('')}
        ${full ? '' : `<div class="gap">Tap a course to make it preference ${list.length + 1}</div>`}</div>
        <h2>More courses</h2><div class="list">${o.list.filter(s => !list.includes(s.code)).map(s => `<button class="add" data-add="${esc(s.code)}" ${full ? 'disabled' : ''}><span>${esc(s.title)}<small>${esc(s.code)}</small></span><i aria-hidden="true">+</i></button>`).join('')}</div>`}</div>
      <div class="foot"><div class="small" id="saved" role="status"></div>${foot}</div>`;
    window.scrollTo(0, y);
    showSaved();
    const edit = fn => { fn(list); changed(); rankPage(); };
    app.querySelectorAll('[data-part]').forEach(b => b.addEventListener('click', () => { part = +b.dataset.part; rankPage(); window.scrollTo(0, 0); }));
    app.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => edit(l => { if (l.length < p.rank) l.push(b.dataset.add); })));
    app.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => edit(l => l.splice(+b.dataset.del, 1))));
    app.querySelectorAll('[data-up]').forEach(b => b.addEventListener('click', () => edit(l => { const i = +b.dataset.up; l.splice(i - 1, 0, l.splice(i, 1)[0]); })));
    on('next', () => { flush(); if (nextOpen < 0) return reviewPage(); part = nextOpen; rankPage(); window.scrollTo(0, 0); });
  }

  // ---------- Saving: on the phone at once, on the server a few seconds later ----------
  function changed() {
    unsaved = true;
    store.write({ token, choices, unsaved: true });
    clearTimeout(timer); timer = setTimeout(flush, 4000);
    showSaved();
  }
  function showSaved(text) {
    const e = $('saved'); if (!e) return;
    e.textContent = text || (unsaved ? 'Saving…' : 'Saved. You can leave and continue before ' + when(info.closes) + '.');
  }
  function flush() {
    clearTimeout(timer);
    if (saving) return saving.then(() => (unsaved ? flush() : undefined));
    if (!unsaved || !me || me.status !== 'draft') return Promise.resolve();
    const sent = JSON.stringify(choices);
    unsaved = false;
    saving = call('save', { token, choices: JSON.parse(sent) }).then(() => {
      saving = null;
      if (!unsaved) store.write({ token });
      showSaved();
    }, e => {
      saving = null; unsaved = true;
      if (e.kind === 'auth') { signOut(); return; }
      if (e.kind === 'submitted' || e.kind === 'closed') { unsaved = false; refresh(); return; }
      showSaved('Not saved yet: ' + e.message);
      timer = setTimeout(flush, 15000);
    });
    return saving;
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.addEventListener('online', () => flush());

  function reviewPage() {
    const okText = info.confirmText.toUpperCase();
    draw(`<div class="body"><h1>Review your preferences</h1><p><b>${esc(me.student.name)}</b>, ${esc(me.student.enrol)}<br>${esc(me.student.major)}, ${esc(me.student.email)}</p>
      ${info.parts.map((p, i) => `<div class="rows"><div class="row"><h2>${esc(p.name)}</h2>${me.options[i].fixed ? '' : `<button class="link" data-change="${i}">Change</button>`}</div>${chosen(p, i)}</div>`).join('')}
      <div class="warn"><span><b>You can submit only once.</b> To correct a mistake before ${esc(when(info.closes))}, ask the coordinator to reopen your registration.</span>
      <span><b>You may get a course you did not select.</b> This happens only if all your preferences in a part are full.</span></div>
      <div class="f"><label for="confirm">If your details and choices are correct, type ${esc(okText)}</label><input id="confirm" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Type here"></div>
      <p class="err" id="err" role="alert"></p></div>
      <div class="foot"><button class="go" id="submit" disabled>Submit preferences</button></div>`);
    app.querySelectorAll('[data-change]').forEach(b => b.addEventListener('click', () => { part = +b.dataset.change; rankPage(); window.scrollTo(0, 0); }));
    const typed = () => $('confirm').value.trim().replace(/\s+/g, ' ').toUpperCase();
    $('confirm').addEventListener('input', () => { $('submit').disabled = typed() !== okText; });
    on('submit', async () => {
      say(''); busy('submit', 'Submitting…'); $('confirm').disabled = true;
      try {
        await flush(); clearTimeout(timer);
        me = await call('submit', { token, choices, confirm: typed() });
        unsaved = false; store.write({ token }); receiptPage();
      } catch (e) {
        if (e.kind === 'auth') return signOut();
        say(e.message); $('confirm').disabled = false; $('submit').disabled = false; $('submit').textContent = 'Submit preferences';
      }
    });
  }

  function chosen(p, i) {
    const o = me.options[i];
    if (o.fixed) return `<p class="small">${esc(o.fixed.title)} (fixed)</p>`;
    const list = me.status === 'draft' ? choices[p.code] : me.choices[p.code] || [];
    return `<ol>${list.map(c => `<li>${esc((o.list.find(s => s.code === c) || { title: c }).title)}</li>`).join('')}</ol>`;
  }

  function receiptPage() {
    const s = me.student;
    draw(`<div class="top" style="flex:1;align-content:start"><h1>Preferences submitted</h1>
      <p>${me.status === 'auto' ? 'You ranked every course but did not press Submit, so your saved choices were counted at closing time.' : 'Download your PDF now and keep it safe. It is not sent by email.'}</p>
      <div class="card"><div><span class="mute small">Registration number</span><br><b style="font-size:25px">${esc(me.regNo)}</b></div>
      <div class="grid"><div><span class="mute">Name</span><br><b>${esc(s.name)}</b></div><div><span class="mute">Enrolment no.</span><br><b>${esc(s.enrol)}</b></div>
      <div><span class="mute">Major</span><br><b>${esc(s.major)}</b></div><div><span class="mute">Submitted</span><br><b>${esc(when(me.submitted))}</b></div></div>
      <button class="go" id="pdf">Download PDF</button><p class="err" id="err" role="alert"></p></div>
      <div><b>What happens next</b><p>After ${esc(when(info.closes))}, courses are allotted by merit, preference and seats. Your result will appear on this website.</p></div></div>
      <div class="body" style="flex:none">${info.parts.map((p, i) => `<div><h2>${esc(p.name)}</h2>${chosen(p, i)}</div>`).join('')}<button class="link" id="out">Sign out on this phone</button></div>`);
    on('out', signOut);
    on('pdf', async () => {
      busy('pdf', 'Making the PDF…');
      try { await pdf(); } catch (e) { say('The PDF could not be made. Check your internet and try again.'); }
      $('pdf').disabled = false; $('pdf').textContent = 'Download PDF';
    });
  }

  function script(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); }); }
  async function pdf() {
    if (!window.jspdf) await script('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
    const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' }), s = me.student, L = 56, W = 483;
    let y = 64;
    const line = (text, size, bold, gap) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size);
      doc.splitTextToSize(String(text).replace(/[–—]/g, '-').replace(/[‘’]/g, "'"), W).forEach(t => { if (y > 790) { doc.addPage(); y = 64; } doc.text(t, L, y); y += size * 1.35; });
      y += gap || 0;
    };
    line(info.college, 16, true); line(info.systemName, 11, false, 10);
    line('Registration of preferences, ' + semester(), 13, true, 8);
    line('Registration number: ' + me.regNo, 12, true, 4);
    [['Name', s.name], ['Enrolment number', s.enrol], ['Major', s.major], ['Email', s.email], [me.status === 'auto' ? 'Counted at closing, not confirmed by the student' : 'Submitted', when(me.submitted)]].forEach(r => line(r[0] + ': ' + r[1], 11));
    y += 10;
    info.parts.forEach((p, i) => {
      const o = me.options[i];
      line(p.name, 12, true, 2);
      if (o.fixed) line('Fixed course: ' + o.fixed.code + '  ' + o.fixed.title, 10.5);
      else (me.choices[p.code] || []).forEach((c, n) => line(`${n + 1}.  ${c}  ${(o.list.find(x => x.code === c) || {}).title || ''}`, 10.5));
      y += 10;
    });
    line('This is a record of your preferences. It is not an allotment of courses.', 10);
    doc.save(me.regNo + '.pdf');
  }

  // ---------- Start ----------
  async function refresh() {
    info = await call('info'); clock = info.now - Date.now();
    if (token && info.state !== 'none') {
      try { load(await call('get', { token })); return home(); } catch (e) { if (e.kind !== 'auth') throw e; store.clear(); token = ''; me = null; }
    }
    noticePage();
  }
  async function start() {
    if (!window.API_URL) return draw('<div class="body"><h1>Not connected yet</h1><p>Paste the web app link into config.js.</p></div>');
    try { await refresh(); } catch (e) {
      draw(`<div class="body"><h1>Please try again</h1><p>${esc(e.message)}</p></div><div class="foot"><button class="go" id="retry">Try again</button></div>`);
      on('retry', start);
    }
  }
  start();
})();
