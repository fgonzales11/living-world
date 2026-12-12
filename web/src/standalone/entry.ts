/** Where a standalone copy starts (web/vite.standalone.config.ts): the pack first, so the page's first request finds it. */
import './pack.ts';
void import('../main.ts');
