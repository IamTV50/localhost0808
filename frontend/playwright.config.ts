import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 5199);

export default defineConfig({
	testDir: './tests',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	// Playwright's default is half the cores, which on GitHub's 2-core runner is one worker for the whole suite.
	workers: process.env.CI ? '100%' : undefined,
	reporter: [[process.env.CI ? 'github' : 'list'], ['html', { open: 'never' }]],
	use: {
		baseURL: `http://localhost:${PORT}`,
		locale: 'en-GB',
		timezoneId: 'UTC',
		trace: 'on-first-retry',
	},
	projects: [
		{ name: 'desktop', use: { ...devices['Desktop Chrome'] } },
		// Only the shell changes shape at 400px, where the sidebar becomes a drawer; every other page just narrows, so repeating its spec here proved nothing.
		{ name: 'narrow', testMatch: 'shell.spec.ts', use: { ...devices['Desktop Chrome'], viewport: { width: 400, height: 800 } } },
	],
	webServer: {
		// A production build rather than the dev server: each test's fresh context would otherwise fetch every source module one by one, and this is what ships.
		command: `pnpm exec vite build && pnpm exec vite preview --port ${PORT} --strictPort`,
		url: `http://localhost:${PORT}`,
		reuseExistingServer: !process.env.CI,
		// Every /api call is answered by the test's mock; pointing the proxy at a closed port means one that slips through can never reach a real backend.
		env: { VITE_DEV_API_TARGET: 'http://127.0.0.1:9' },
	},
});
