import { Loader2 } from 'lucide-react';
import { Button } from '../../../../components/ui/button';
import type { NoteCardProps } from '../../types';

/* sv-SE is the shortest route to `2026-08-30 14:21`; the api sends utc and this renders it where the reader is. */
const stamp = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short' });

function format(iso: string): string {
	return stamp.format(new Date(iso));
}

function NoteCard({ note, busy, onOpen }: NoteCardProps) {
	return (
		<Button
			variant="outline"
			className="aspect-square h-auto w-full flex-col items-start justify-between gap-3 overflow-hidden p-[13px] text-left whitespace-normal"
			type="button"
			onClick={() => onOpen(note)}
		>
			<span className="line-clamp-5 w-full text-body break-words text-ink">{note.title}</span>

			{busy
				? <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} />
				: (
					<span className="w-full text-meta text-ink-faint">
						<span className="block truncate">created {format(note.date_created)}</span>
						<span className="block truncate">updated {format(note.date_last_updated)}</span>
					</span>
				)}
		</Button>
	);
}

export default NoteCard;
