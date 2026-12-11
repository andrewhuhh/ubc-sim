// Net worth as every screen shows it: the value, then the small gold NW mark (.ui-nw in kit.css).
import { money } from '../../economy/format.js';

/** The NW mark as HTML. */
export const NW = '<abbr class="ui-nw" title="Net worth">NW</abbr>';

/** A net worth in cents as HTML: "$12,345.00 NW". */
export const worthHtml = (cents) => money(cents) + NW;

/** The NW mark as a chat notice part (net/chat.js notice). */
export const NW_PART = { text: 'NW', cls: 'ui-nw' };
