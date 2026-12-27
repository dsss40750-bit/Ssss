import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const pkgPath = path.resolve(__dirname, 'package.json');
  let appVersion = '0.0.0';
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    if (typeof pkg.version === 'string' && pkg.version.trim()) {
      appVersion = pkg.version.trim();
    }
  } catch {
    // fallback to 0.0.0
  }
  return {
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'serve-pdfjs-assets-dev',
        apply: 'serve',
        configureServer(server) {
          const pdfjsRoot = path.resolve(__dirname, 'node_modules/pdfjs-dist');
          const mimeMap: Record<string, string> = {
            '.bcmap': 'application/octet-stream',
            '.wasm': 'application/wasm',
            '.pfb': 'application/octet-stream',
            '.ttf': 'font/ttf',
            '.otf': 'font/otf',
            '.js': 'application/javascript; charset=utf-8',
            '.mjs': 'application/javascript; charset=utf-8',
            '.json': 'application/json; charset=utf-8',
            '.icc': 'application/octet-stream',
          };
          server.middlewares.use('/pdfjs', (req, res, next) => {
            const rawUrl = (req.url || '/').split('?')[0];
            let decoded = '';
            try {
              decoded = decodeURIComponent(rawUrl);
            } catch {
              res.statusCode = 400;
              res.end('Bad Request');
              return;
            }
            if (decoded === '/pdf.min.js') decoded = '/build/pdf.min.mjs';
            if (decoded === '/pdf.worker.min.js') decoded = '/build/pdf.worker.min.mjs';
            const cleanRel = decoded.replace(/^\/+/, '');
            const allowedPrefix = /^(build|cmaps|standard_fonts|wasm)\//;
            if (!allowedPrefix.test(cleanRel)) {
              next();
              return;
            }
            const targetPath = path.resolve(pdfjsRoot, cleanRel);
            if (!targetPath.startsWith(pdfjsRoot + path.sep) || !fs.existsSync(targetPath)) {
              next();
              return;
            }
            const stat = fs.statSync(targetPath);
            if (!stat.isFile()) {
              next();
              return;
            }
            const ext = path.extname(targetPath).toLowerCase();
            res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
            res.setHeader('Cache-Control', 'public, max-age=86400');
            const stream = fs.createReadStream(targetPath);
            stream.on('error', () => {
              if (!res.headersSent) {
                res.statusCode = 404;
              }
              if (!res.writableEnded) {
                res.end();
              }
            });
            res.on('close', () => {
              if (!res.writableEnded) {
                stream.destroy();
              }
            });
            stream.pipe(res);
          });
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }

          // Copy pdf.js build, cmaps, standard_fonts, and wasm decoders for 100% offline PDF rendering
          const pdfjsRoot = path.resolve(__dirname, 'node_modules/pdfjs-dist');
          const pdfJsMain = path.join(pdfjsRoot, 'build', 'pdf.min.mjs');
          const pdfJsWorker = path.join(pdfjsRoot, 'build', 'pdf.worker.min.mjs');
          const distPdfjs = path.join(distDir, 'pdfjs');
          if (fs.existsSync(pdfJsMain)) {
            fs.mkdirSync(distPdfjs, {recursive: true});
            fs.copyFileSync(pdfJsMain, path.join(distPdfjs, 'pdf.min.js'));
          }
          if (fs.existsSync(pdfJsWorker)) {
            fs.mkdirSync(distPdfjs, {recursive: true});
            fs.copyFileSync(pdfJsWorker, path.join(distPdfjs, 'pdf.worker.min.js'));
          }
          for (const sub of ['build', 'cmaps', 'standard_fonts', 'wasm']) {
            const srcSub = path.join(pdfjsRoot, sub);
            const destSub = path.join(distDir, 'pdfjs', sub);
            if (!fs.existsSync(srcSub)) continue;
            if (sub === 'build') {
              fs.cpSync(srcSub, destSub, {
                recursive: true,
                force: true,
                filter: (srcPath) => {
                  if (fs.statSync(srcPath).isDirectory()) return true;
                  const base = path.basename(srcPath);
                  if (base.endsWith('.map')) return false;
                  return base.endsWith('.min.mjs');
                },
              });
            } else {
              fs.cpSync(srcSub, destSub, {recursive: true, force: true});
            }
          }

          // Inject full precache URL list + build stamp into dist/sw.js
          const swPath = path.join(distDir, 'sw.js');
          if (fs.existsSync(swPath)) {
            const precacheSet = new Set<string>(['/', '/index.html', '/manifest.json']);
            const collectAssets = (dir: string) => {
              for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
                const full = path.join(dir, entry.name);
                const relPath = path.relative(distDir, full).replace(/\\/g, '/');
                if (entry.isDirectory()) {
                  if (relPath === 'assets/aistudio' || relPath.startsWith('assets/aistudio/')) {
                    continue;
                  }
                  // Precache app chunks, icons, pdfjs cmaps, standard_fonts, and wasm for 100% offline Arabic PDF support
                  collectAssets(full);
                } else {
                  const rel = '/' + relPath;
                  if (
                    rel !== '/sw.js' &&
                    !rel.startsWith('/assets/aistudio/') &&
                    !rel.startsWith('/src/assets/') &&
                    !rel.startsWith('/pdfjs/cmaps/') &&
                    !rel.startsWith('/pdfjs/wasm/') &&
                    /\.(html|js|mjs|css|json|png|jpe?g|webp|avif|gif|svg|ico|woff|woff2|wasm|pfb|ttf|bcmap)$/i.test(rel)
                  ) {
                    precacheSet.add(rel);
                  }
                }
              }
            };
            collectAssets(distDir);
            const buildVersion = `smax-v${Date.now().toString(36)}`;
            let swCode = fs.readFileSync(swPath, 'utf8');
            swCode = swCode.replace('__SMAX_BUILD_VERSION__', buildVersion);
            swCode = swCode.replace(
              '/*__SMAX_PRECACHE_URLS_START__*/ null /*__SMAX_PRECACHE_URLS_END__*/',
              JSON.stringify(Array.from(precacheSet), null, 2)
            );
            fs.writeFileSync(swPath, swCode, 'utf8');
          }
        },
      },
    ],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
