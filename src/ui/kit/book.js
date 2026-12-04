// The paged books (the notebook, the fishing field guide) and the lease sheet share these. Below the compact
// breakpoint, or on a short screen, a book shows one page at a time with the spine on its left edge (style.css,
// the same media query). The book's root is its own backdrop: a click on it, outside the page, closes the book.
const ONE_PAGE = '(max-width: 900px), (max-height: 560px)';

export const single = () => matchMedia(ONE_PAGE).matches;

/** Runs fn when the screen crosses between one page and two. */
export const onPagesChange = (fn) => matchMedia(ONE_PAGE).addEventListener('change', fn);

/** A click that lands on root itself (its dimmed backdrop, not the page or anything on it) runs close. */
export function closeOnOutside(root, close) {
  root.addEventListener('click', (e) => { if (e.target === root) close(); });
}

/** The page that turns over: face shows as it starts, back once it passes the spine (two-page spreads only). */
export function leaf(dir, face, back = '') {
  const el = document.createElement('div');
  el.className = 'nb-leaf ' + (dir > 0 ? 'fwd' : 'back');
  el.innerHTML = '<div class="nb-page face">' + face + '</div><div class="nb-page backface">' + back + '</div>';
  return el;
}
