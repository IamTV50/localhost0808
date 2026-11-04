import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, ApiError, unwrap } from '@/lib/api';
import { formatStamp } from '@/lib/utils';
import type { NotesLocationState, NoteSummary } from '@/types';

const SHOWN = 5;

function RecentNotes() {
	const [notes, setNotes] = useState<NoteSummary[] | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;

		unwrap(api.GET('/api/notes', { params: { query: { limit: SHOWN } } }))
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

			{notes !== null && notes.length === 0 && <p className="text-body text-ink-muted">no notes yet</p>}

			{notes !== null && notes.length > 0 && (
				<ul className="flex flex-col divide-y divide-line border-y border-line">
					{notes.map((note) => (
						<li key={note.id}>
							<Link
								className="flex h-[38px] items-center justify-between gap-4 text-body text-ink-muted transition-colors hover:text-ink"
								to="/notes"
								state={{ open: note } satisfies NotesLocationState}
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
		</section>
	);
}

export default RecentNotes;
