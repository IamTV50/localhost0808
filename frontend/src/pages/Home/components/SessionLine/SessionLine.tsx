import { useEffect, useState, useSyncExternalStore } from 'react';
import { onSessionEndChanged, readSessionEnd } from '@/lib/sessionEnd';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function SessionLine() {
	const end = useSyncExternalStore(onSessionEndChanged, readSessionEnd);
	const [now, setNow] = useState(Date.now);

	const left = end === null ? 0 : end - now;

	useEffect(() => {
		if (left <= 0) return;

		// Wakes just past the next minute boundary rather than every 60s from mount, so the number never lags by most of a minute.
		const timer = window.setTimeout(() => setNow(Date.now()), (left % MINUTE) + 50);

		return () => window.clearTimeout(timer);
	}, [left]);

	if (end === null) return null;

	if (left <= 0) return <p>session has ended</p>;

	if (left < MINUTE) return <p>session ends in under a minute</p>;

	const [count, unit] = left < 2 * HOUR
		? [Math.floor(left / MINUTE), 'min']
		: left < 2 * DAY
			? [Math.floor(left / HOUR), 'h']
			: [Math.floor(left / DAY), 'days'];

	return (
		<p>
			session ends in <span className="text-accent-rust">{count}</span> {unit}
		</p>
	);
}

export default SessionLine;
