import { Loader2 } from 'lucide-react';
import { Button } from '../../../../components/ui/button';
import { formatStamp } from '../../../../lib/utils';
import type { NoteCardProps } from '../../types';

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
						<span className="block truncate">created {formatStamp(note.date_created)}</span>
						<span className="block truncate">updated {formatStamp(note.date_last_updated)}</span>
					</span>
				)}
		</Button>
	);
}

export default NoteCard;
