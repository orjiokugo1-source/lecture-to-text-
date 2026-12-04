(function () {
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  var sheet = document.getElementById('sheet');
  var rec = document.getElementById('rec');
  var recl = document.getElementById('recl');
  var statusEl = document.getElementById('status');
  var lang = document.getElementById('lang');
  var title = document.getElementById('title');

  var r = null;
  var running = false;
  var interimEl = null;
  var startAt = 0;
  var wake = null;

  /* ---------- Helpers ---------- */
  function say(msg, err) {
    statusEl.textContent = msg;
    statusEl.className = err ? 'err' : '';
  }

  // localStorage: keeps the transcript on this phone, even after closing the page
  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  function stamp() {
    var s = Math.floor((Date.now() - startAt) / 1000);
    var m = Math.floor(s / 60);
    var sec = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (sec < 10 ? '0' : '') + sec;
  }

  function save() {
    store('ltt-html', sheet.innerHTML);
    store('ltt-title', title.value);
  }

  function addPara(text) {
    var p = document.createElement('p');
    p.className = 'p';
    p.contentEditable = 'true';

    var t = document.createElement('span');
    t.className = 't';
    t.contentEditable = 'false';
    t.textContent = stamp();

    p.appendChild(t);
    p.appendChild(document.createTextNode(text.trim()));
    sheet.insertBefore(p, interimEl);
    save();
  }

  function setInterim(text) {
    if (!text) {
      if (interimEl) { interimEl.remove(); interimEl = null; }
      return;
    }
    if (!interimEl) {
      interimEl = document.createElement('p');
      interimEl.className = 'p interim';
      sheet.appendChild(interimEl);
    }
    interimEl.textContent = text;
  }

  function plain() {
    var out = [];
    sheet.querySelectorAll('.p:not(.interim)').forEach(function (p) {
      var t = p.querySelector('.t');
      var stampText = t ? t.textContent : '';
      var body = p.textContent.replace(stampText, '').trim();
      out.push('[' + stampText + '] ' + body);
    });
    return (title.value ? title.value + '\n\n' : '') + out.join('\n\n');
  }

  /* ---------- Speech recognition ---------- */
  function build() {
    r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.lang = lang.value;

    r.onresult = function (e) {
      var interim = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        var txt = e.results[i][0].transcript;
        if (e.results[i].isFinal) {
          setInterim('');
          if (txt.trim()) addPara(txt);
        } else {
          interim += txt;
        }
      }
      setInterim(interim);
      window.scrollTo({ top: document.body.scrollHeight });
    };

    r.onerror = function (e) {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        running = false;
        ui();
        say('Microphone blocked. Allow microphone access for this page.', true);
      } else if (e.error === 'no-speech') {
        say('Listening. No speech heard yet.');
      } else if (e.error === 'network') {
        say('Speech service needs internet. Check your connection.', true);
      }
    };

    // Chrome stops after silence, so restart while the lecture is still running
    r.onend = function () {
      if (running) { try { r.start(); } catch (e) {} }
    };
  }

  function ui() {
    rec.classList.toggle('on', running);
    rec.setAttribute('aria-pressed', running);
    recl.textContent = running
      ? 'Stop lecture'
      : (sheet.querySelector('.p') ? 'Continue lecture' : 'Start lecture');
  }

  async function keepAwake(on) {
    try {
      if (on && navigator.wakeLock) {
        wake = await navigator.wakeLock.request('screen');
      } else if (wake) {
        await wake.release();
        wake = null;
      }
    } catch (e) {}
  }

  /* ---------- Buttons ---------- */
  rec.onclick = function () {
    if (!SR) {
      say('This browser has no speech recognition. Use Chrome on Android or desktop.', true);
      return;
    }
    if (running) {
      running = false;
      try { r.stop(); } catch (e) {}
      setInterim('');
      keepAwake(false);
      ui();
      say('Stopped. Transcript saved on this device.');
      return;
    }
    startAt = Date.now() - parseInt(load('ltt-elapsed') || '0', 10);
    build();
    running = true;
    try {
      r.start();
      say('Listening...');
      keepAwake(true);
    } catch (e) {
      running = false;
      say('Could not start. Try again.', true);
    }
    ui();
  };

  lang.onchange = function () {
    if (running) {
      try { r.stop(); } catch (e) {}
      build();
      try { r.start(); } catch (e) {}
    }
  };

  sheet.addEventListener('input', save);
  title.addEventListener('input', save);

  document.addEventListener('visibilitychange', function () {
    if (running && !document.hidden) keepAwake(true);
  });

  window.addEventListener('pagehide', function () {
    store('ltt-elapsed', String(Date.now() - startAt));
  });

  document.getElementById('copy').onclick = function () {
    var t = plain();
    if (!t.trim()) { say('Nothing to copy yet.', true); return; }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(t).then(
        function () { say('Copied.'); },
        function () { say('Copy blocked. Select the text and copy by hand.', true); }
      );
    } else {
      say('Copy not available here. Select the text and copy by hand.', true);
    }
  };

  document.getElementById('dl').onclick = function () {
    var t = plain();
    if (!t.trim()) { say('Nothing to save yet.', true); return; }
    var name = (title.value || 'lecture').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain' }));
    a.download = name + '.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    say('If nothing downloaded, use Copy text and paste into your notes app.');
  };

  document.getElementById('clear').onclick = function () {
    var btn = this;
    if (!sheet.querySelector('.p')) return;
    if (btn.dataset.arm !== '1') {
      btn.dataset.arm = '1';
      btn.textContent = 'Tap again to clear';
      setTimeout(function () { btn.dataset.arm = ''; btn.textContent = 'Clear'; }, 3000);
      return;
    }
    sheet.innerHTML = '';
    interimEl = null;
    title.value = '';
    store('ltt-elapsed', '0');
    startAt = Date.now();
    save();
    ui();
    btn.dataset.arm = '';
    btn.textContent = 'Clear';
    say('Cleared.');
  };

  document.getElementById('theme').onclick = function () {
    var d = document.documentElement;
    var dark = d.getAttribute('data-theme') === 'dark' ||
      (!d.getAttribute('data-theme') && matchMedia('(prefers-color-scheme: dark)').matches);
    d.setAttribute('data-theme', dark ? 'light' : 'dark');
  };

  /* ---------- Restore saved transcript ---------- */
  var saved = load('ltt-html');
  if (saved) sheet.innerHTML = saved;
  var savedTitle = load('ltt-title');
  if (savedTitle) title.value = savedTitle;
  ui();

  if (!SR) say('Speech recognition is not supported in this browser. Use Chrome on Android or desktop.', true);
})();
