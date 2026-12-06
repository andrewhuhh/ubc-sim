// The notice a banned player gets instead of the game (ui/shell.js): suspended until a date or expelled, and the reason.
const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/banletter.css', document.baseURI).href;
document.head.append(styles);

/** Covers the page with the letter for ban { until, reason } (until null = permanent). */
export function showBanLetter(ban) {
  const until = ban?.until ? new Date(ban.until).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' }) : null;
  const el = document.createElement('div');
  el.className = 'ban-letter';
  el.setAttribute('role', 'alertdialog');
  el.setAttribute('aria-modal', 'true');
  const art = document.createElement('article');
  const head = document.createElement('small');
  head.textContent = 'Office of the Dean · Academic misconduct';
  const title = document.createElement('h1');
  title.textContent = until ? 'Suspended until ' + until : 'Permanently expelled';
  art.append(head, title);
  if (ban?.reason) {
    const p = document.createElement('p');
    p.textContent = ban.reason;
    art.append(p);
  }
  el.append(art);
  document.body.append(el);
  return el;
}
