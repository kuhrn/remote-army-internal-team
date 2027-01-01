// Remembers the page a signed-out visitor asked for (e.g. #applications from the hiring address), so that signing in
// opens it. Kept in this browser for 30 minutes and used once.
const KEY = 'ra-after-login', KEEP = 30 * 60_000;
type Box = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function rememberPage(page: string, box: Box = localStorage, now = Date.now()) {
  if (page) box.setItem(KEY, `${now}|${page}`);
}

export function takePage(box: Box = localStorage, now = Date.now()): string {
  const [at, ...page] = (box.getItem(KEY) ?? '').split('|');
  box.removeItem(KEY);
  return now - Number(at) < KEEP ? page.join('|') : '';
}
