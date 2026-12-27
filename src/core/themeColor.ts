/**
 * Syncs <meta name="theme-color"> and document root background for seamless
 * Android edge-to-edge status bar blending across light, dark, and reader themes.
 */
export function applyEdgeThemeColor(color: string): void {
  if (typeof document === 'undefined') return;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = color;
}
