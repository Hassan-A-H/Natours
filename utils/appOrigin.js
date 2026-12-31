const AppError = require('./appError');

// The public origin of this app (for example
// https://natours-eehj.onrender.com), used to build links
// we send out by email. It must come from our deployment
// configuration, never from request headers: headers can
// be faked, and a faked host would put an attacker's site
// inside a real password-reset email
module.exports = function appOrigin() {
  const configured = process.env.APP_URL || process.env.RENDER_EXTERNAL_URL;
  const fallback = `http://localhost:${process.env.PORT || 3000}`;
  try {
    const url = new URL(
      configured || (process.env.NODE_ENV === 'production' ? '' : fallback)
    );
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (
      (url.protocol === 'https:' || (local && url.protocol === 'http:')) &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password
    ) {
      return url.origin;
    }
  } catch {
    // Report the same configuration error without exposing credentials.
  }
  throw new AppError('Configure APP_URL with the public HTTPS origin.', 503);
};
