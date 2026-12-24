// Opens an app from the home page. RDP apps are a file download, which leaves the page
// where it is: a new tab would only flash and close.
export function openApp(app) {
  if (app.mode === 'rdp') {
    window.location.assign(app.url);
    return;
  }
  window.open(app.url, '_blank', 'noopener');
}
