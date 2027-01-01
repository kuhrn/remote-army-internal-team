import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Two separate pages: the dashboard (index.html) and the public careers site (careers.html).
// While developing, these addresses open the careers site, and its form talks to the local hiring app (deploy/up.sh).
const careers: Plugin = {
  name: 'careers-pages',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (/^\/(careers|apply|thank-you|privacy)\/?(\?.*)?$/.test(req.url ?? '')) req.url = '/careers.html';
      next();
    });
  },
};

export default defineConfig({
  plugins: [react(), careers],
  build: { rollupOptions: { input: ['index.html', 'careers.html'] } },
  server: { proxy: { '/form-api': 'http://localhost:8081' } },
});
