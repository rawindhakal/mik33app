fetch('/api/app/status').then((r) => r.json()).then((s) => {
  if (!s.safetyEmail) return;
  const a = document.querySelector('[data-mail]');
  a.textContent = s.safetyEmail;
  a.href = `mailto:${s.safetyEmail}`;
  document.querySelector('[data-contact]').hidden = false;
}).catch(() => {});
