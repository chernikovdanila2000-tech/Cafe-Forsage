// Мобільне меню
const toggle = document.querySelector('.nav-toggle');
if (toggle) {
  toggle.addEventListener('click', () => {
    const open = document.body.classList.toggle('nav-open');
    toggle.setAttribute('aria-expanded', String(open));
  });
  document.querySelectorAll('.nav a').forEach((link) =>
    link.addEventListener('click', () => {
      document.body.classList.remove('nav-open');
      toggle.setAttribute('aria-expanded', 'false');
    })
  );
}

// Гарне вікно підтвердження замість системного confirm().
const L = document.documentElement.lang === 'en'
  ? { cancel: 'Cancel', ok: 'Confirm', yes: 'Yes' }
  : { cancel: 'Скасувати', ok: 'Підтвердити', yes: 'Так' };
const ICONS = {
  gift: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 16 2 2 4-4"/></svg>',
  question: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/></svg>',
  warn: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
};

function askConfirm({ title, text, list, ok, icon = 'question', danger = false }) {
  if (typeof HTMLDialogElement !== 'function') return Promise.resolve(window.confirm([title, text, ...(list || [])].filter(Boolean).join('\n')));
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = `confirm${danger ? ' confirm-danger' : ''}`;
    dialog.innerHTML = `
      <div class="confirm-icon">${ICONS[icon] || ICONS.question}</div>
      ${title ? '<h3 class="confirm-title"></h3>' : ''}
      ${text ? '<p class="confirm-text"></p>' : ''}
      ${list && list.length ? '<ul class="confirm-list"></ul>' : ''}
      <div class="confirm-actions">
        <button type="button" class="btn btn-ghost" value="cancel"></button>
        <button type="button" class="btn ${danger ? 'btn-dark' : 'btn-accent'}" value="ok"></button>
      </div>`;
    if (title) dialog.querySelector('.confirm-title').textContent = title;
    if (text) dialog.querySelector('.confirm-text').textContent = text;
    if (list && list.length) list.forEach((item) => { const li = document.createElement('li'); li.textContent = item; dialog.querySelector('.confirm-list').append(li); });
    const [no, yes] = dialog.querySelectorAll('.confirm-actions button');
    no.textContent = L.cancel;
    yes.textContent = ok || (danger ? L.yes : L.ok);
    let answer = false;
    no.addEventListener('click', () => dialog.close());
    yes.addEventListener('click', () => { answer = true; dialog.close(); });
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(answer); });
    document.body.append(dialog);
    dialog.showModal();
    yes.focus();
  });
}

const fromData = (el) => ({
  title: el.dataset.confirmTitle,
  text: el.dataset.confirm,
  ok: el.dataset.confirmOk,
  icon: el.dataset.confirmIcon || ('confirmDanger' in el.dataset ? 'warn' : 'question'),
  danger: 'confirmDanger' in el.dataset,
});

// Форми з підтвердженням (скасування, видалення тощо).
document.querySelectorAll('form[data-confirm]').forEach((form) => {
  form.addEventListener('submit', async (event) => {
    if (form.dataset.confirmed) { delete form.dataset.confirmed; return; }
    event.preventDefault();
    if (await askConfirm(fromData(form))) { form.dataset.confirmed = '1'; form.requestSubmit ? form.requestSubmit() : form.submit(); }
  });
});

// Кнопки годин у графіку: підтвердження з датою й часом.
document.querySelectorAll('button[data-confirm]').forEach((button) => {
  button.addEventListener('click', async (event) => {
    if (button.dataset.confirmed) { delete button.dataset.confirmed; return; }
    event.preventDefault();
    if (await askConfirm(fromData(button))) { button.dataset.confirmed = '1'; button.click(); }
  });
});

// Запис одразу на кілька годин: лічильник, ліміт і підтвердження зі списком.
document.querySelectorAll('form[data-multi]').forEach((form) => {
  const max = Number(form.dataset.multi);
  const boxes = [...form.querySelectorAll('input[name="slot"]')];
  const count = form.querySelector('.slots-count');
  const submit = form.querySelector('.slots-submit button');
  const update = () => {
    const picked = boxes.filter((b) => b.checked);
    boxes.forEach((b) => {
      b.disabled = !b.checked && picked.length >= max;
      b.closest('.slot').classList.toggle('is-picked', b.checked);
    });
    if (count) count.textContent = count.dataset.template.replace('{n}', picked.length);
    if (submit) submit.disabled = picked.length === 0;
  };
  boxes.forEach((b) => b.addEventListener('change', update));
  form.addEventListener('submit', async (event) => {
    if (form.dataset.confirmed) { delete form.dataset.confirmed; return; }
    event.preventDefault();
    const picked = boxes.filter((b) => b.checked).map((b) => b.dataset.when);
    if (!picked.length) return;
    if (await askConfirm({ title: form.dataset.confirmMany, text: form.dataset.confirmText, list: picked, ok: form.dataset.confirmOk, icon: 'calendar' })) {
      form.dataset.confirmed = '1';
      form.requestSubmit ? form.requestSubmit() : form.submit();
    }
  });
  update();
});

// Сторінка підтвердження номера: перевіряємо, чи номер уже підтверджено в Telegram.
const verifyWait = document.querySelector('[data-verify-status]');
if (verifyWait) {
  const check = async () => {
    try {
      const res = await fetch(verifyWait.dataset.verifyStatus, { credentials: 'same-origin', cache: 'no-store' });
      const data = await res.json();
      if (data.verified) { window.location.href = verifyWait.dataset.next || '/dashboard'; return; }
    } catch { /* спробуємо ще раз */ }
    setTimeout(check, 3000);
  };
  setTimeout(check, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
}

// Оплата пари/групи: підсумок змінюється, коли учень обирає, скільки вас.
document.querySelectorAll('form[data-party]').forEach((form) => {
  const each = Number(form.dataset.each);
  const out = form.querySelector('[data-total]');
  if (!out || !each) return;
  const update = () => {
    const picked = form.querySelector('input[data-people]:checked');
    if (!picked) return;
    const sum = each * Number(picked.dataset.people);
    out.textContent = out.textContent.replace(/^[\d\s ., ]+/, `${sum.toLocaleString(document.documentElement.lang === 'en' ? 'en-GB' : 'uk-UA')} `);
  };
  form.addEventListener('change', update);
});

// Квитанція: показуємо назву обраного файлу.
document.querySelectorAll('form[data-receipt]').forEach((form) => {
  const input = form.querySelector('input[type=file]');
  const name = form.querySelector('[data-receipt-name]');
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    form.querySelector('.receipt-drop').classList.toggle('has-file', Boolean(file));
    if (file && name) name.textContent = `✓ ${file.name}`;
  });
});

// Запис на пробний урок: показуємо час обраного викладача, вкладки днів і підсумок перед підтвердженням.
document.querySelectorAll('form[data-trial-form]').forEach((form) => {
  form.classList.add('js');
  const panels = [...form.querySelectorAll('.bk-panel')];
  const summary = form.querySelector('[data-summary]');
  const teacherName = (id) => {
    const input = form.querySelector(`input[name=teacher][value="${id}"]`);
    return input ? input.closest('label').querySelector('b').textContent : '';
  };
  const showPanel = () => {
    const picked = form.querySelector('input[name=teacher]:checked');
    const owner = picked ? picked.value : (panels[0] && panels[0].dataset.owner);
    panels.forEach((p) => {
      const on = p.dataset.owner === owner;
      p.hidden = !on;
      p.querySelectorAll('input').forEach((i) => { i.disabled = !on; if (!on) i.checked = false; });
    });
  };
  const showDay = (panel, date) => {
    panel.querySelectorAll('.bk-day').forEach((b) => b.classList.toggle('is-on', b.dataset.day === date));
    panel.querySelectorAll('.bk-times').forEach((f) => { f.hidden = f.dataset.day !== date; });
  };
  panels.forEach((panel) => {
    const first = panel.querySelector('.bk-day');
    const checked = panel.querySelector('input[name=slot]:checked');
    if (first) showDay(panel, checked ? checked.closest('.bk-times').dataset.day : first.dataset.day);
    panel.addEventListener('click', (e) => {
      const btn = e.target.closest('.bk-day');
      if (btn) showDay(panel, btn.dataset.day);
    });
  });
  const updateSummary = () => {
    const slot = form.querySelector('input[name=slot]:checked');
    if (!summary) return;
    if (!slot) { summary.hidden = true; return; }
    const [owner, date, time] = slot.value.split('|');
    const day = new Date(`${date}T12:00:00Z`).toLocaleDateString(document.documentElement.lang === 'en' ? 'en-GB' : 'uk-UA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    const who = owner === 'any' ? (document.documentElement.lang === 'en' ? 'we’ll match a teacher' : 'підберемо викладача') : teacherName(owner);
    summary.textContent = `${day}, ${time} · ${who}`;
    summary.hidden = false;
  };
  form.addEventListener('change', (e) => {
    if (e.target.name === 'teacher') { showPanel(); updateSummary(); document.getElementById('step-time')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    if (e.target.name === 'slot') { updateSummary(); document.getElementById('step-contact')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
  form.addEventListener('submit', (e) => {
    if (!form.checkValidity()) { e.preventDefault(); form.reportValidity(); return; }
    const btn = form.querySelector('.bk-submit');
    if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
  });
  showPanel();
  updateSummary();
});

// Приклад завдання з уроку: відповідь підсвічується, наприкінці — результат.
document.querySelectorAll('[data-quiz]').forEach((quiz) => {
  const total = quiz.querySelectorAll('.quiz-q').length;
  const result = quiz.querySelector('[data-quiz-result]');
  const en = document.documentElement.lang === 'en';
  quiz.addEventListener('click', (e) => {
    const btn = e.target.closest('.quiz-opt');
    if (!btn) return;
    const q = btn.closest('.quiz-q');
    if (q.dataset.done) return;
    q.dataset.done = btn.dataset.ok;
    q.querySelectorAll('.quiz-opt').forEach((b) => { b.disabled = true; if (b.dataset.ok === '1') b.classList.add('is-ok'); });
    if (btn.dataset.ok !== '1') btn.classList.add('is-bad');
    const done = quiz.querySelectorAll('.quiz-q[data-done]');
    if (done.length === total) {
      const right = [...done].filter((x) => x.dataset.done === '1').length;
      result.textContent = en ? `${right} of ${total} correct! On the trial lesson we’ll find your exact level.` : `${right} з ${total} правильно! На пробному уроці визначимо ваш точний рівень.`;
    }
  });
});

// Кнопка запису внизу екрана: ховаємо, коли видно блок запису або підвал.
(() => {
  const bar = document.querySelector('[data-sticky-cta]');
  if (!bar || !('IntersectionObserver' in window)) return;
  const targets = [document.getElementById('trial'), document.querySelector('.site-footer'), document.querySelector('.hero-actions'), document.querySelector('.profile-side .panel'), document.querySelector('.teachers-cta')].filter(Boolean);
  const seen = new Set();
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => (en.isIntersecting ? seen.add(en.target) : seen.delete(en.target)));
    bar.classList.toggle('is-hidden', seen.size > 0);
  });
  targets.forEach((x) => io.observe(x));
  document.body.classList.add('has-sticky-cta');
})();

// Відео викладача вантажиться лише після натискання (швидша сторінка, без сторонніх cookie до перегляду).
document.querySelectorAll('[data-video]').forEach((box) => {
  box.addEventListener('click', () => {
    if (box.querySelector('iframe')) return;
    const frame = document.createElement('iframe');
    frame.src = box.dataset.video;
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.title = box.querySelector('.video-play')?.getAttribute('aria-label') || 'Video';
    box.append(frame);
  });
});

// Згода на cookie: «Прийняти все» вмикає Google (Consent Mode) і Meta Pixel; «Лише необхідні» — нічого стороннього.
(() => {
  const box = document.querySelector('[data-consent]');
  const set = (value) => {
    document.cookie = `consent=${value}; path=/; max-age=${180 * 86400}; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`;
    if (value === 'all') {
      if (window.gtag) gtag('consent', 'update', { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted' });
      if (window.inkPixel) window.inkPixel();
    } else if (window.gtag) {
      gtag('consent', 'update', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' });
    }
    if (box) box.hidden = true;
  };
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-consent-set]');
    if (btn) set(btn.dataset.consentSet);
    if (e.target.closest('[data-consent-open]') && box) box.hidden = false;
    // Натискання «Записатися» — окрема подія для реклами й аналітики.
    const link = e.target.closest('[data-track]');
    if (link) {
      if (window.gtag) gtag('event', link.dataset.track);
      if (window.fbq) fbq('trackCustom', 'BookClick');
    }
  });
})();

// Форма прогресу: поля балу показуємо лише для тесту.
document.querySelectorAll('[data-progress-form]').forEach((form) => {
  const sync = () => {
    const kind = form.querySelector('input[name="kind"]:checked')?.value;
    form.querySelectorAll('[data-for]').forEach((el) => { el.hidden = el.dataset.for !== kind; });
  };
  form.addEventListener('change', sync);
  sync();
});

// Форма відгуку в адмінці: показуємо поля лише для обраного типу.
document.querySelectorAll('[data-review-form]').forEach((form) => {
  const sync = () => {
    const kind = form.elements.kind.value;
    form.querySelectorAll('[data-kinds]').forEach((el) => { el.hidden = !el.dataset.kinds.split(' ').includes(kind); });
  };
  form.elements.kind.addEventListener('change', sync);
  sync();
});

// Сертифікати: збільшення в модальному вікні (без JavaScript — відкривається у новій вкладці).
(() => {
  const dialog = document.querySelector('[data-zoom-dialog]');
  if (!dialog || typeof dialog.showModal !== 'function') return;
  const img = dialog.querySelector('img');
  document.querySelectorAll('[data-zoom]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    img.src = a.href;
    img.alt = a.querySelector('img')?.alt || '';
    dialog.showModal();
  }));
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
})();
