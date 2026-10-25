import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';
import { formatStamp } from '@/lib/utils';
import type { NotePage, NoteSummary } from '@/types';

const SHOWN = 5;

function RecentNotes() {
	const [notes, setNotes] = useState<NoteSummary[] | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;

		apiFetch<NotePage>(`/notes?limit=${SHOWN}`, { auth: true })
			.then((page) => {
				if (!cancelled) setNotes(page.items);
			})
			.catch((cause: unknown) => {
				if (!cancelled) setError(cause instanceof ApiError ? cause.message : 'something went wrong');
			});

		return () => {
			cancelled = true;
		};
	}, []);

	return (
		<section className="flex flex-col gap-3">
			<h2 className="text-body text-ink">recent notes</h2>

			{notes === null && error === null && (
				<Loader2 className="animate-spinner text-ink-muted" size={20} strokeWidth={1.5} />
			)}

			{error !== null && <p className="text-body text-danger">{error}</p>}

			{notes !== null && notes.length === 0 && <p className="text-body text-ink-muted">no notes. yet.</p>}

			{notes !== null && notes.length > 0 && (
				<ul className="flex flex-col divide-y divide-line border-y border-line">
					{notes.map((note) => (
						<li key={note.id}>
							<Link
								className="flex h-[38px] items-center justify-between gap-4 text-body text-ink-muted transition-colors hover:text-ink"
								to="/notes"
							>
								<span className="truncate">{note.title}</span>

								<span className="shrink-0 text-meta text-ink-faint">
									{formatStamp(note.date_last_updated)}
								</span>
							</Link>
						</li>
					))}
				</ul>
			)}

			{error === null && notes !== null && (
				<Button className="mt-3 self-start" variant="outline" asChild>
					<Link to="/notes">cd /notes</Link>
				</Button>
			)}
		</section>
	);
}

export default RecentNotes;
