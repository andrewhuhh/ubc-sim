// The one money format, shared by every screen: $2,984.00, thousands always comma-separated.
const NUM = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const money = (cents) => (cents < 0 ? '-$' : '$') + NUM.format(Math.abs(cents) / 100);
