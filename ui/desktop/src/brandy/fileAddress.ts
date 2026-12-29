/** Pictures and videos on this computer get an address that the window can load. */
export const FILE_SCHEME = 'brandy-file';

/** `version` makes the window load a file again after it changed. */
export const fileAddress = (file: string, version?: number): string =>
  `${FILE_SCHEME}://local/${encodeURIComponent(file)}${version ? `?v=${Math.round(version)}` : ''}`;

export const fileOfAddress = (address: string): string =>
  decodeURIComponent(new URL(address).pathname.slice(1));

/** A web page keeps its folders in its address, so it finds the files next to it. */
export const PAGE_SCHEME = 'brandy-page';

export const pageAddress = (file: string, version = 0): string => {
  const parts = file.split(/[\\/]/).filter(Boolean).map(encodeURIComponent);
  return `${PAGE_SCHEME}://local/${parts.join('/')}?v=${Math.round(version)}`;
};

export const fileOfPage = (address: string): string => {
  const file = new URL(address).pathname.split('/').map(decodeURIComponent).join('/');
  return /^\/[a-z]:\//i.test(file) ? file.slice(1) : file;
};
