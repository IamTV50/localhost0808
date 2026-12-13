import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), 'VITE_')
	const backend = {
		target: env.VITE_DEV_API_TARGET || 'http://127.0.0.1:8000',
		changeOrigin: true,
	}

	return {
		plugins: [react(), tailwindcss()],
		resolve: {
			alias: {
				'@': fileURLToPath(new URL('./src', import.meta.url)),
			},
		},
		server: {
			// The SPA calls the API at a relative /api path, so both halves are one origin and there is no
			// CORS to configure. This proxy is what makes that true in dev; caddy does it in the container.
			proxy: {
				'/api': backend,
				// The public file links. A regex, because a plain '/f' would take the favicon and /file-share along.
				'^/f/': backend,
			},
		},
	}
})
