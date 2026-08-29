import { useContext } from 'react';
import { AuthContext } from './AuthContext';
import type { AuthContextValue } from './types';

export function useAuth(): AuthContextValue {
	const value = useContext(AuthContext);

	if (value === null) {
		throw new Error('useAuth must be called inside <AuthProvider>');
	}

	return value;
}
