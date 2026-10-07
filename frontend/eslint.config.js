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
			'no-restricted-imports': ['error', {
				patterns: [{
					regex: '^(\\.\\./){3,}',
					message: 'shared code is imported through @/ (see docs/structure.md); a page-local path this deep means the file belongs higher up.',
				}],
			}],
		},
	},
	{
		// shadcn components export their cva variants beside the component; that is the shape the cli regenerates.
		files: ['src/components/ui/**/*.tsx'],
		rules: {
			'react-refresh/only-export-components': 'off',
		},
	},
])
