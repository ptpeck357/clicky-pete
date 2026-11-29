import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { adminPlugin, adminCssExcludePlugin } from './vite-plugin-admin.ts';
import { collections } from './scripts/site-routes.mjs';
import { COLLECTION_COPY } from './src/config/collectionCopy.ts';

// COLLECTION_COPY is keyed by collection name, so renaming a collection in the admin would
// otherwise drop its heading and metadata without a word.
const orphanedCopy = Object.keys(COLLECTION_COPY).filter((name) => !collections.includes(name));
if (orphanedCopy.length > 0) {
	throw new Error(`COLLECTION_COPY names collections that are not in photos.json: ${orphanedCopy.join(', ')}`);
}

export default defineConfig({
	// The collection names at build time, the same list the sitemap and prerendered pages use.
	// Only the names ship, not the manifest. A collection published from the admin appears here
	// at the next build, as it does in the sitemap.
	define: {
		__SITE_COLLECTIONS__: JSON.stringify(collections),
	},
	resolve: {
		alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
	},
	plugins: [react(), adminCssExcludePlugin(), tailwindcss(), adminPlugin()],
});
