// Conversation tabs in chat (net/chat.js openDm): one per DM partner after Global, Party and Nearby. They read and
// write the conversations Messages holds (net/social.js): an inbound message opens its tab, sending goes through
// social.send like the Messages app (the server's length, rate, stranger and block checks), and reading the tab marks
// the conversation read in Messages too. A new tab shows only what is already in memory (social.history); nothing is fetched.
import { DM_ERRORS, NEW_PLAYER } from './phone/socialerrors.js';

/** Messages a new tab shows from memory. */
const SEED = 20;

/** ctx: { chat, social, tips } */
export function chatDms({ chat, social, tips }) {
  const name = (code) => social.name(code) || 'Player';

  chat.dmUnread = (code) => social.threads.find((t) => t.code === code)?.unread || 0;
  chat.dmRead = (code) => social.markRead(code);
  chat.dmOpened = (code, live) => {
    for (const m of social.history(code).filter((x) => x.id !== live).slice(-SEED)) chat.dmAdd(code, m.from === social.code ? null : m.name || social.name(code), m.body, m.from === social.code);
  };

  /** Sends text to who ({ code, name }) from chat, opening its tab; the line shows once the server has it ('sent'). */
  const send = (who, text) => {
    chat.openDm(who.code, who.name);
    social.send(who.code, text).then((r) => {
      if (!r.error) {
        if (r.message.body !== text) chat.forget(text);
        return;
      }
      chat.forget(text);
      if (DM_ERRORS[r.error] !== '') chat.system(DM_ERRORS[r.error] || "Couldn't send. Try again.");
      if (NEW_PLAYER.has(r.error)) tips?.show('newchat', chat.root);
    });
  };
  chat.dmSend = (d, text) => send(d, text);

  social.listen('sent', (m) => {
    if (chat.dms.some((d) => d.code === m.to)) chat.dmLine(m.to, null, m.body, true, m.id);
  });
  social.listen('message', (m) => {
    if (!chat.safety.isMuted(m.from)) chat.dmLine(m.from, m.name || name(m.from), m.body, false, m.id);
  });
  social.listen('threads', () => chat.drawTabs());

  return {
    send,
    /** Opens the tab with who and shows it. */
    show(who) {
      chat.setScope(chat.openDm(who.code, who.name));
    },
  };
}
