/** The repository an address of a source's own forge is in: `https://<host>/<vendor>/<repository>/…`. */
export function repositoryAt(
  { host, vendor }: { host: string; vendor: string },
  address: string,
): string | null {
  const url = new URL(address);
  if (url.host !== host || !url.pathname.startsWith(`/${vendor}/`)) return null;
  const [name, ...rest] = url.pathname.slice(vendor.length + 2).split('/');
  // A file of the account itself is in none.
  return rest.length > 0 && /^[\w.-]+$/.test(name) ? name : null;
}
