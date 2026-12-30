/** Lives on the web, so it can grow without a new version of the app. */
export const GUIDE = 'https://hibrandy.com/agents/guide';

export const openGuide = () => void window.electron.openExternal(GUIDE);
