import { defineConfig } from 'vite';

// https://vitejs.dev/config
export default defineConfig({
  define: {
    'process.env.GITHUB_OWNER': JSON.stringify(process.env.GITHUB_OWNER || 'brandy-agents-updates-disabled'),
    'process.env.GITHUB_REPO': JSON.stringify(process.env.GITHUB_REPO || 'brandy-agents'),
    'process.env.GOOSE_BUNDLE_NAME': JSON.stringify(process.env.GOOSE_BUNDLE_NAME || 'Brandy Agents'),
  },
});
