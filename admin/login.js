const form = document.getElementById('login-form');
const errorEl = document.getElementById('error');

form.addEventListener('submit', async event => {
  event.preventDefault();
  errorEl.classList.add('hidden');
  const password = document.getElementById('password').value;
  let message;
  try {
    // Relative URL: /admin/login.html -> POST /admin/login
    const res = await fetch('login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    if (res.ok) {
      location.href = 'index.html';
      return;
    }
    message = res.status === 429
      ? 'Слишком много попыток. Подождите 15 минут и попробуйте снова.'
      : 'Неверный пароль.';
  } catch {
    message = 'Сервер недоступен, попробуйте позже.';
  }
  errorEl.textContent = message;
  errorEl.classList.remove('hidden');
});
