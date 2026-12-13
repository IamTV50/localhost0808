import { useEffect, useState } from 'react';

import { api, ApiError, unwrap } from '@/lib/api';
import type { ShareConfig } from './types';

export function message(error: unknown): string {
	return error instanceof ApiError ? error.message : 'something went wrong';
}

/** What both pages ask before anything else: the limits, and whether sharing is on. */
export function useShareConfig(): { config: ShareConfig | null; error: string | null } {
	const [config, setConfig] = useState<ShareConfig | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;

		unwrap(api.GET('/api/shares/config'))
			.then((found) => !cancelled && setConfig(found))
			.catch((cause: unknown) => !cancelled && setError(message(cause)));

		return () => {
			cancelled = true;
		};
	}, []);

	return { config, error };
}
