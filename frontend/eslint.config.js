import js from '@eslint/js'
import stylistic from '@stylistic/eslint-plugin'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
	globalIgnores(['dist']),
	{
		files: ['**/*.{ts,tsx}'],
		extends: [
			js.configs.recommended,
			tseslint.configs.recommended,
			reactHooks.configs.flat.recommended,
			reactRefresh.configs.vite,
		],
		plugins: {
			'@stylistic': stylistic,
		},
		languageOptions: {
			globals: globals.browser,
		},
		rules: {
			// indent with tabs; a tab is displayed as 4 spaces (see .editorconfig)
			'@stylistic/indent': ['error', 'tab', { tabLength: 4 }],
			'@stylistic/jsx-indent-props': ['error', 'tab'],
			'@stylistic/no-mixed-spaces-and-tabs': 'error',
		},
	},
])
