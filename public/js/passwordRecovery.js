/* global document, window, fetch */

// Handles both recovery forms: requesting a reset link
// by email, and setting a new password from the link.
// The page tells us which one it is via data-mode
(() => {
  const form = document.getElementById('recovery');
  const message = document.getElementById('message');
  const submit = form.querySelector('button');
  const reset = form.dataset.mode === 'reset';
  const token = window.location.hash.slice(1);
  if (reset) {
    // The token arrived after the '#' in the URL. Remove
    // it from the address bar right away, so it is not
    // kept in browser history or copied by accident
    window.history.replaceState(null, '', window.location.pathname);
    if (!/^[a-f0-9]{64}$/.test(token)) {
      form.hidden = true;
      message.textContent =
        'This link is incomplete. Request a new link below.';
      return;
    }
  }
  submit.disabled = false;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const body = reset
      ? {
          token,
          password: form.elements.password.value,
          passwordConfirm: form.elements.passwordConfirm.value
        }
      : { email: form.elements.email.value };
    if (reset && body.password !== body.passwordConfirm) {
      message.textContent = 'The passwords do not match.';
      return;
    }
    submit.disabled = true;
    message.textContent = 'Please wait…';
    try {
      const endpoint = reset ? 'resetpassword' : 'forgotpassword';
      const response = await fetch(`/api/v1/users/${endpoint}`, {
        method: reset ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (response.status === 429) {
        message.textContent = 'Too many requests. Please try again later.';
        return;
      }
      const result = await response.json();
      if (!response.ok) {
        message.textContent = result.message || 'Please try again later.';
        return;
      }
      form.hidden = true;
      if (reset) window.location.replace('/me');
      else message.textContent = result.message;
    } catch {
      message.textContent = 'Could not reach Natours. Please try again.';
    } finally {
      submit.disabled = false;
    }
  });
})();
