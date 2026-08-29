import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
	plugins: [react()],
	server: {
		// The SPA calls the API at a relative /api path, so in dev this proxy
		// makes both halves one origin and there is no CORS to configure.
		proxy: {
			'/api': { target: 'http://127.0.0.1:8000', changeOrigin: true },
		},
	},
})
