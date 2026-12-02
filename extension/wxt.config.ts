import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifestVersion: 3,
  manifest: {
    name: 'Dark-Shield',
    description: 'Extensión de Dark-Shield en desarrollo.',
  },
  webExt: {
    disabled: true,
  },
});
