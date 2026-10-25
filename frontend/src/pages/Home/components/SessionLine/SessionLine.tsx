import { useEffect, useState } from 'react';
import type { SessionLineProps } from '../../types';

function SessionLine({ exp }: SessionLineProps) {
	const [now, setNow] = useState(Date.now);

	const left = exp * 1000 - now;

	useEffect(() => {
		if (left <= 0) return;

		// Wakes just past the next minute boundary rather than every 60s from mount, so the number never lags by most of a minute.
		const timer = window.setTimeout(() => setNow(Date.now()), (left % 60_000) + 50);

		return () => window.clearTimeout(timer);
	}, [left]);

	if (left <= 0) return <p>session has ended.</p>;

	const minutes = Math.floor(left / 60_000);

	if (minutes === 0) return <p>session ends in under a minute.</p>;

	return (
		<p>
			session ends in <span className="text-accent-rust">{minutes}</span> min.
		</p>
	);
}

export default SessionLine;
