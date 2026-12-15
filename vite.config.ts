import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {createRequire} from 'node:module';
import path from 'path';
import {defineConfig, type Connect} from 'vite';

const require = createRequire(import.meta.url);
const {serveTelemetry} = require('./electron/telemetry.cjs') as typeof import('./electron/telemetry.cjs');

const telemetry: Connect.NextHandleFunction = (req, res, next) => {
  if (!serveTelemetry(req, res)) next();
};

export default defineConfig(() => {
  return {
    plugins: [
      react(), tailwindcss(),
      {
        name: 'railworks-telemetry',
        configureServer(server) { server.middlewares.use(telemetry); },
        configurePreviewServer(server) { server.middlewares.use(telemetry); },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
