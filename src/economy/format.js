// The one money format, shared by every screen: $2,984.00, thousands always comma-separated.
const NUM = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const money = (cents) => (cents < 0 ? '-$' : '$') + NUM.format(Math.abs(cents) / 100);

// A signed amount for a toast part: +$18.00 in the positive intent, -$49.00 in the negative one.
export const signed = (cents) => ({ text: (cents < 0 ? '-$' : '+$') + NUM.format(Math.abs(cents) / 100), intent: cents < 0 ? 'neg' : 'pos' });
