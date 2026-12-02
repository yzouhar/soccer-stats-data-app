const form = document.getElementById('account-form');
const errorMessage = document.getElementById('error-message');
const submitButton = form.querySelector('button[type="submit"]');
const idleLabel = submitButton.textContent;
const mode = form.dataset.mode;

if (localStorage.getItem('isAuthenticated') === 'true') location.replace('/dashboard.html');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorMessage.textContent = '';

  const { name, email, password, confirmPassword } = Object.fromEntries(new FormData(form));
  const registering = mode === 'register';
  if (registering && !name.trim()) {
    errorMessage.textContent = 'Enter your name.';
    form.elements.namedItem('name').focus();
    return;
  }
  if (registering && password !== confirmPassword) {
    errorMessage.textContent = 'The passwords must match.';
    form.elements.namedItem('confirmPassword').focus();
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = registering ? 'Creating account…' : 'Signing in…';

  try {
    const response = await fetch('/api/auth/' + mode, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name?.trim(), email: email.trim(), password })
    });
    const data = await response.json();
    if (!response.ok) {
      errorMessage.textContent = data.error || 'Please try again.';
      return;
    }

    localStorage.setItem('userName', data.user.name);
    localStorage.setItem('userRole', data.user.role);
    localStorage.setItem('userEmail', data.user.email);
    localStorage.setItem('isAuthenticated', 'true');
    location.replace('/dashboard.html');
  } catch {
    errorMessage.textContent = 'Soccerats is unavailable. Try again shortly.';
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = idleLabel;
  }
});
