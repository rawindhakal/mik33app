// The site moved to mig33app.com: anyone who opens the old address (including an installed PWA) is sent across.
if (location.hostname === 'mik33.s3vya.tech') {
  location.replace('https://mig33app.com' + location.pathname + location.search + location.hash);
}
