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
  let updating = false;                      // a submitted student is changing some parts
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

  const brand = () => `<div class="brand"><img src="logo.png" alt="" onerror="this.remove()"><div>${esc(info.college)}<span>${esc(info.systemName)}</span></div></div>`;
  const semester = () => ({ 1: '1st', 2: '2nd', 3: '3rd' }[info.semester] || info.semester + 'th') + ' semester, ' + info.session;

  function noticePage() {
    if (info.state === 'none') return draw('<div class="body"><h1>Registration has not started</h1><p>Please come back after the notice is on the university website.</p></div>');
    const n = now(), soon = n < info.opens, closed = n >= info.closes;
    const names = info.parts.map(p => p.code.split('-')[0]).filter((x, i, all) => all.indexOf(x) === i).join(', ').replace(/, ([^,]*)$/, ' and $1');
    draw(`<div class="top">${brand()}<div>${esc(semester())}</div><h1>Choose your ${esc(names)} papers</h1>
      <div class="sun"><b class="big">${soon ? 'Opens in ' + left(info.opens - n) : closed ? 'Registration is closed' : left(info.closes - n) + ' left'}</b>
      <div class="two"><div>${soon ? 'Opens' : 'Opened'}<br><b>${esc(when(info.opens))}</b></div><div>${closed ? 'Closed' : 'Closes'}<br><b>${esc(when(info.closes))}</b></div></div></div></div>
      <div class="body"><p>For students whose enrolment number starts with <b>${esc(info.prefix)}</b>. You can register once.${info.flow.edit ? ' You can change your choices until registration closes.' : ''}</p>
      <div class="rows">${info.parts.map(p => `<div class="row" style="justify-content:flex-start"><div class="num">${p.rank}</div><div><b>${esc(p.name)}</b><br><span class="mute">Rank ${p.rank} papers, get ${p.given}</span></div></div>`).join('')}</div>
      <p class="small">${info.flow.drafts ? 'If you rank every paper but do not submit, your saved choices will be used when registration closes.' : 'You are registered only after you press Submit.'}</p>
      ${info.noticeLink ? `<a href="${esc(/^https?:/i.test(info.noticeLink) ? info.noticeLink : '#')}" target="_blank" rel="noopener">Read the official notice</a>` : ''}
      <p class="small mute">Contact: ${esc(info.contact)}</p></div>
      <div class="foot">${soon ? '<button class="go" disabled>Not open yet</button>' : `<button class="go" id="start">${closed ? 'See my registration' : 'Start or continue registration'}</button>`}</div>`);
    on('start', () => (me ? home() : detailsPage()));
  }

  function detailsPage() {
    draw(`<div class="body"><button class="link" id="back">Back to notice</button><h1>Student details</h1>
      <div class="f"><label for="enrol">Enrolment number</label><input id="enrol" inputmode="numeric" autocomplete="off" maxlength="${info.length}" placeholder="${esc(info.prefix)}…" value="${esc(form.enrol)}"></div>
      <div class="f"><label for="name">Full name, as on the merit list</label><input id="name" autocomplete="name" autocapitalize="characters" value="${esc(form.name)}"></div>
      <div class="f"><label for="major">Major</label><select id="major"><option value="">Choose</option>${info.majors.map(m => `<option ${m === form.major ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></div>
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
    me = r; choices = {}; updating = false;
    const kept = store.read();
    // Choices that had not reached the server when the phone lost its connection.
    const source = r.status === 'draft' && kept.token === token && kept.unsaved ? kept.choices : r.choices;
    info.parts.forEach((p, i) => { const ok = r.options[i].list.map(s => s.code); choices[p.code] = ((source || {})[p.code] || []).filter(c => ok.includes(c)).slice(0, r.options[i].need); });
    if (source !== r.choices) changed();
  }

  const done = i => me.options[i].fixed || choices[info.parts[i].code].length >= me.options[i].need;
  // While updating, only the parts touched by the course change can be edited.
  const mayEdit = i => !updating || updating === 'edit' || me.pending.parts.includes(info.parts[i].code);
  const ready = i => done(i) || !mayEdit(i);
  const allDone = () => info.parts.every((p, i) => ready(i));

  function home() {
    if (me.result && me.result.rows.length) return resultPage();
    if (me.pending && isOpen() && now() < me.pending.until) return pendingPage();
    if (me.status !== 'draft') return receiptPage();
    if (!isOpen() || me.published) return closedPage();
    const started = info.parts.some(p => choices[p.code].length);
    part = Math.max(0, info.parts.findIndex((p, i) => !done(i)));
    if (!started) return rankPage();
    draw(`<div class="body"><h1>Continue registration</h1><p>Your choices are saved. Continue from where you stopped.</p>
      <div class="sun"><b class="big">You have not submitted yet</b><div>Submit before <b>${esc(when(info.closes))}</b>. ${left(info.closes - now())} left.</div></div>
      <div class="rows">${info.parts.map((p, i) => `<div class="row"><span>${esc(p.name)}</span><b>${me.options[i].fixed ? 'Fixed' : choices[p.code].length + ' of ' + me.options[i].need}</b></div>`).join('')}</div>
      <button class="link" id="out">This is not me</button></div>
      <div class="foot"><button class="go" id="go">${allDone() ? 'Review your preferences' : 'Continue'}</button></div>`);
    on('go', () => (allDone() ? reviewPage() : rankPage()));
    on('out', signOut);
  }

  function signOut() { clearTimeout(timer); unsaved = false; store.clear(); token = ''; me = null; choices = {}; form = { enrol: '', name: '', major: '', email: '' }; noticePage(); }

  function closedPage() {
    draw(`<div class="body"><h1>Registration is closed</h1><p>${allDone() && !me.published && info.flow.drafts ? 'Your saved choices are complete and will be counted as your registration.' : (allDone() ? 'You did not press Submit' : 'You did not finish ranking your papers') + ', so you are not registered.' + (!me.published ? '' : info.flow.hod ? ' Please meet the Head of your Department now to register from the seats left.' : ' Please contact the coordinator now.')}</p>
      <p>Contact: ${esc(info.contact)}</p></div>`);
  }

  function pendingPage() {
    updating = false;
    draw(`<div class="body"><h1>The list of papers has changed</h1><p>You are still registered. You may update your choices, but you do not have to.</p>
      <div class="sun"><b class="big">${left(me.pending.until - now())} to update</b><div>Last time: <b>${esc(when(me.pending.until))}</b></div></div>
      <div class="rows">${me.pending.text.map(t => `<div class="row">${esc(t)}</div>`).join('')}</div>
      <p class="small">If you do nothing, your old choices are kept.${me.pending.text.some(t => /^New: /.test(t)) ? ' <b>In the new course, a paper will be given to you from the seats left.</b>' : ''}${me.pending.text.some(t => /^Stop /.test(t)) ? ' A stopped paper is skipped, and your next choice is used.' : ''}</p>
      <p class="err" id="err" role="alert"></p><button class="alt" id="keep">Keep my choices</button><button class="link" id="see">See my registration</button></div>
      <div class="foot"><button class="go" id="upd">Update my choices</button></div>`);
    on('see', receiptPage);
    on('upd', () => { updating = true; part = info.parts.findIndex((p, i) => mayEdit(i)); rankPage(); window.scrollTo(0, 0); });
    on('keep', async () => { say(''); busy('keep', 'Saving…'); try { load(await call('keep', { token })); receiptPage(); } catch (e) { say(e.message); $('keep').disabled = false; $('keep').textContent = 'Keep my choices'; } });
  }

  function resultPage() {
    const v = me.result, s = me.student, can = v.open && v.rows.some(r => r.others.length);
    draw(`<div class="top"><h1>Your papers</h1><p>${esc(s.name)}, ${esc(s.enrol)}<br>${esc(s.major)}</p></div>
      <div class="body"><div class="rows">${v.rows.map((r, i) => `<div class="row" style="display:grid;gap:6px;justify-content:stretch"><span class="mute small">${esc(r.name)}</span><b style="font-size:19px">${esc(r.title)}</b><span class="small">${esc(r.code)}. ${/^Not selected/.test(r.how) ? 'Your choices were full, so this paper was given.' : /^Preference/.test(r.how) ? 'Your choice number ' + esc(r.how.replace(/\D/g, '')) + '.' : /^HoD/.test(r.how) ? 'Registered through your HoD.' : esc(r.how) + '.'}</span>${v.open && r.others.length ? `<button class="link" data-ch="${i}">Ask for another paper</button>` : ''}</div>`).join('')}</div>
      ${v.asked.length ? `<div><b>Your change requests</b>${v.asked.map(a => `<p>${esc(a.title)}: <b>${esc(a.answer)}</b></p>`).join('')}</div>` : ''}
      ${can ? `<p class="small">You can ask for another paper from your own choices until <b>${esc(when(v.until))}</b>. If a seat is free, the change is made at once.</p>` : ''}
      <p class="small mute">Contact: ${esc(info.contact)}</p><p class="err" id="err" role="alert"></p><button class="link" id="out">Sign out on this phone</button></div>
      <div class="foot"><button class="go" id="pdf">Download PDF</button></div>`);
    on('out', signOut);
    on('pdf', async () => { busy('pdf', 'Making the PDF…'); try { await pdf(); } catch (e) { say('The PDF could not be made. Check your internet and try again.'); } $('pdf').disabled = false; $('pdf').textContent = 'Download PDF'; });
    app.querySelectorAll('[data-ch]').forEach(b => b.addEventListener('click', () => askPage(v.rows[+b.dataset.ch])));
  }
  function askPage(r) {
    draw(`<div class="body"><button class="link" id="back">Back to my papers</button><h1>Ask for another paper</h1><p>Now: <b>${esc(r.title)}</b></p>
      <p>These are your own choices. If a seat is free, your paper changes at once${info.flow.once ? ' and you cannot change back' : ''}.</p>
      <div class="list">${r.others.map((o, i) => `<button class="add" data-o="${i}"><span>${esc(o.title)}<small>${esc(o.code)}</small></span></button>`).join('')}</div><p class="err" id="err" role="alert"></p></div>
      <div class="foot"><button class="go" id="ok" disabled>Choose a paper</button></div>`);
    let to = null;
    on('back', resultPage);
    app.querySelectorAll('[data-o]').forEach(b => b.addEventListener('click', () => {
      to = r.others[+b.dataset.o];
      app.querySelectorAll('[data-o]').forEach(x => { x.style.outline = x === b ? '3px solid var(--main)' : ''; x.setAttribute('aria-pressed', x === b); });
      $('ok').disabled = false; $('ok').textContent = 'Ask for this paper';
    }));
    on('ok', async () => {
      busy('ok', 'Checking…'); say('');
      try {
        const x = await call('ask', { token, part: r.part, from: r.code, to: to.code }); load(x);
        draw(`<div class="body"><h1>${esc(x.answer)}</h1><p>${x.answer === 'Approved' ? 'Your paper is now <b>' + esc(to.title) + '</b>.' : 'Your paper stays <b>' + esc(r.title) + '</b>.'}</p></div><div class="foot"><button class="go" id="done">See my papers</button></div>`);
        on('done', resultPage);
      } catch (e) { say(e.message); $('ok').disabled = false; $('ok').textContent = 'Ask for this paper'; }
    });
  }

  function rankPage() {
    const p = info.parts[part], o = me.options[part], list = choices[p.code], y = window.scrollY;
    const title = code => (o.list.find(s => s.code === code) || {}).title;
    const nextOpen = info.parts.findIndex((x, i) => !ready(i)), full = list.length >= o.need;
    const foot = !done(part) ? `<button class="go" disabled>Choose ${o.need - list.length} more</button>`
      : `<button class="go" id="next">${nextOpen < 0 ? 'Review your preferences' : 'Next: ' + esc(info.parts[nextOpen].code)}</button>`;
    app.innerHTML = `<div class="tabs">${info.parts.map((x, i) => `<button data-part="${i}" class="${done(i) ? 'ok' : ''}" aria-pressed="${i === part}" ${mayEdit(i) ? '' : 'disabled'}>${esc(x.code)} ${me.options[i].fixed ? 'fixed' : choices[x.code].length + '/' + me.options[i].need}</button>`).join('')}</div>
      <div class="body">${o.fixed
        ? `<div><h1>${esc(p.name)}</h1></div><div class="warn"><b>${esc(o.fixed.title)}</b><span>${esc(o.fixed.code)}. This paper is fixed for ${esc(me.student.major)}. There is nothing to choose here.</span></div>`
        : `<div><h1>Rank ${o.need} papers</h1><p class="mute">${esc(p.name)}</p></div>
        <div class="list">${list.map((code, i) => `<div class="pick"><b>${i + 1}</b><span>${esc(title(code))}</span><button data-up="${i}" ${i ? '' : 'disabled'} aria-label="Move up: ${esc(title(code))}">↑</button><button data-del="${i}" aria-label="Remove: ${esc(title(code))}">✕</button></div>`).join('')}
        ${full ? '' : `<div class="gap">Tap a paper to make it preference ${list.length + 1}</div>`}</div>
        <h2>More papers</h2><div class="list">${o.list.filter(s => !list.includes(s.code)).map(s => `<button class="add" data-add="${esc(s.code)}" ${full ? 'disabled' : ''}><span>${esc(s.title)}<small>${esc(s.code)}</small></span><i aria-hidden="true">+</i></button>`).join('')}</div>`}</div>
      <div class="foot"><div class="small" id="saved" role="status"></div>${foot}</div>`;
    window.scrollTo(0, y);
    showSaved();
    const edit = fn => { fn(list); changed(); rankPage(); };
    app.querySelectorAll('[data-part]').forEach(b => b.addEventListener('click', () => { part = +b.dataset.part; rankPage(); window.scrollTo(0, 0); }));
    app.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => edit(l => { if (l.length < o.need) l.push(b.dataset.add); })));
    app.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => edit(l => l.splice(+b.dataset.del, 1))));
    app.querySelectorAll('[data-up]').forEach(b => b.addEventListener('click', () => edit(l => { const i = +b.dataset.up; l.splice(i - 1, 0, l.splice(i, 1)[0]); })));
    on('next', () => { flush(); if (nextOpen < 0) return reviewPage(); part = nextOpen; rankPage(); window.scrollTo(0, 0); });
  }

  // ---------- Saving: on the phone at once, on the server a few seconds later ----------
  function changed() {
    if (updating) return showSaved();          // the old choices stay on the server until the update is submitted
    unsaved = true;
    store.write({ token, choices, unsaved: true });
    clearTimeout(timer); timer = setTimeout(flush, (info.saveSeconds || 4) * 1000);
    showSaved();
  }
  function showSaved(text) {
    const e = $('saved'); if (!e) return;
    if (updating) { e.textContent = 'Your old choices count until you submit the update.'; return; }
    e.textContent = text || (unsaved ? 'Saving…' : 'Saved. You can leave and continue before ' + when(info.closes) + '.');
  }
  function flush() {
    clearTimeout(timer);
    if (saving) return saving.then(() => (unsaved ? flush() : undefined));
    if (!unsaved || !me || me.status !== 'draft') return Promise.resolve();
    const sent = JSON.stringify(choices);
    unsaved = false;
    saving = call('save', { token, parts: info.parts.map(p => p.code), choices: JSON.parse(sent) }).then(() => {
      saving = null;
      if (!unsaved) store.write({ token });
      showSaved();
    }, e => {
      saving = null; unsaved = true;
      if (e.kind === 'auth') { signOut(); return; }
      if (e.kind === 'submitted' || e.kind === 'closed' || e.kind === 'changed') { unsaved = false; refresh(); return; }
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
      ${info.parts.map((p, i) => `<div class="rows"><div class="row"><h2>${esc(p.name)}</h2>${me.options[i].fixed || !mayEdit(i) ? '' : `<button class="link" data-change="${i}">Change</button>`}</div>${chosen(p, i)}</div>`).join('')}
      <div class="warn"><span>${info.flow.edit ? `<b>You can change your choices</b> until ${esc(when(info.closes))}.` : `<b>You can submit only once.</b> To correct a mistake before ${esc(when(info.closes))}, ask the coordinator to reopen your registration.`}</span>
      <span><b>You may get a paper you did not select.</b> This happens only if all your preferences in a course are full.</span></div>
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
        me = await call(updating === 'edit' ? 'edit' : updating ? 'update' : 'submit', { token, parts: info.parts.map(p => p.code), choices, confirm: typed() });
        unsaved = false; updating = false; store.write({ token }); receiptPage();
      } catch (e) {
        if (e.kind === 'auth') return signOut();
        if (e.kind === 'changed') { unsaved = false; return refresh().catch(start); }
        say(e.message); $('confirm').disabled = false; $('submit').disabled = false; $('submit').textContent = 'Submit preferences';
      }
    });
  }

  function chosen(p, i) {
    const o = me.options[i];
    if (o.fixed) return `<p class="small">${esc(o.fixed.title)} (fixed)</p>`;
    const list = me.status === 'draft' || updating ? choices[p.code] : me.choices[p.code] || [];
    return `<ol>${list.map(c => `<li>${esc((o.list.find(s => s.code === c) || { title: c + ' (no longer offered)' }).title)}</li>`).join('')}</ol>`;
  }

  function receiptPage() {
    const s = me.student;
    draw(`<div class="top" style="flex:1;align-content:start"><h1>Preferences submitted</h1>
      <p>${me.status === 'auto' ? 'You ranked every paper but did not press Submit, so your saved choices were counted at closing time.' : 'Download your PDF now and keep it safe. It is not sent by email.'}</p>
      <div class="card"><div><span class="mute small">Registration number</span><br><b style="font-size:25px">${esc(me.regNo)}</b></div>
      <div class="grid"><div><span class="mute">Name</span><br><b>${esc(s.name)}</b></div><div><span class="mute">Enrolment no.</span><br><b>${esc(s.enrol)}</b></div>
      <div><span class="mute">Major</span><br><b>${esc(s.major)}</b></div><div><span class="mute">Submitted</span><br><b>${esc(when(me.submitted))}</b></div>${me.attested ? `<div style="grid-column:1/-1"><span class="mute">Registered and attested by</span><br><b>${esc(me.attested.role)}, ${esc(when(me.attested.at))}</b></div>` : ''}</div>
      <button class="go" id="pdf">Download PDF</button><p class="err" id="err" role="alert"></p></div>
      <div><b>What happens next</b><p>After ${esc(when(info.closes))}, papers are allotted by merit, preference and seats. Your result will appear on this website.</p></div></div>
      <div class="body" style="flex:none">${info.parts.map((p, i) => `<div><h2>${esc(p.name)}</h2>${chosen(p, i)}</div>`).join('')}${info.flow.edit && me.status === 'submitted' && isOpen() ? '<button class="alt" id="edit">Change my choices</button>' : ''}<button class="link" id="out">Sign out on this phone</button></div>`);
    if ($('edit')) on('edit', () => { updating = 'edit'; part = 0; rankPage(); window.scrollTo(0, 0); });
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
    const got = me.result && me.result.rows.length ? me.result.rows : null;
    line((got ? 'Allotted papers, ' : 'Registration of preferences, ') + semester(), 13, true, 8);
    line('Registration number: ' + me.regNo, 12, true, 4);
    [['Name', s.name], ['Enrolment number', s.enrol], ['Major', s.major], ['Email', s.email], [me.status === 'auto' ? 'Counted at closing, not confirmed by the student' : 'Submitted', when(me.submitted)]].concat(me.attested ? [['Registered and attested by', me.attested.role + ', ' + when(me.attested.at)]] : []).forEach(r => line(r[0] + ': ' + r[1], 11));
    y += 10;
    if (got) { got.forEach(r => { line(r.name, 12, true, 2); line(r.code + '  ' + r.title, 11); y += 8; }); line('Downloaded: ' + when(now()), 10); doc.save(me.regNo + ' result.pdf'); return; }
    info.parts.forEach((p, i) => {
      const o = me.options[i];
      line(p.name, 12, true, 2);
      if (o.fixed) line('Fixed course: ' + o.fixed.code + '  ' + o.fixed.title, 10.5);
      else (me.choices[p.code] || []).forEach((c, n) => line(`${n + 1}.  ${c}  ${(o.list.find(x => x.code === c) || { title: '(no longer offered)' }).title}`, 10.5));
      y += 10;
    });
    line('This is a record of your preferences. It is not an allotment of papers.', 10);
    doc.save(me.regNo + '.pdf');
  }

  // ---------- Start ----------
  async function refresh() {
    info = await call('info'); clock = info.now - Date.now(); info.flow = info.flow || { edit: false, drafts: true, hod: true, once: true };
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
