import { Loader2 } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { TITLE_MAX, TITLE_TAKEN, readCount, titleFault, titleKey } from '../../rules';
import type { AddSeriesDialogProps } from '../../types';
import CountStepper from '../CountStepper/CountStepper';

function AddSeriesDialog({ tracked, open, saving, error, onOpenChange, onSave }: AddSeriesDialogProps) {
	const [title, setTitle] = useState('');
	const [season, setSeason] = useState('1');
	const [episode, setEpisode] = useState('1');
	const [sent, setSent] = useState<string | null>(null);

	const trimmed = title.trim();
	const fault = title.length === 0
		? null
		: titleFault(title) ?? (tracked.has(titleKey(title)) ? TITLE_TAKEN : null);
	const refused = trimmed === sent ? error : null;
	const seasonCount = readCount(season);
	const episodeCount = readCount(episode);
	const complete = trimmed.length > 0 && fault === null && seasonCount !== null && episodeCount !== null;

	function save() {
		if (!complete) return;

		setSent(trimmed);
		onSave(trimmed, seasonCount, episodeCount);
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-sm">
				<DialogHeader>
					<DialogTitle>add series</DialogTitle>
					<DialogDescription>a title, and the last episode watched.</DialogDescription>
				</DialogHeader>

				<div className="flex flex-col gap-3">
					<Input
						type="text"
						name="title"
						placeholder="title"
						autoComplete="off"
						maxLength={TITLE_MAX}
						value={title}
						disabled={saving}
						onChange={(event) => setTitle(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === 'Enter') save();
						}}
						autoFocus
					/>

					{(fault ?? refused) !== null && <p className="text-meta text-danger">{fault ?? refused}</p>}

					<div className="grid grid-cols-2 gap-3">
						<CountStepper label="season" value={season} disabled={saving} onChange={setSeason} />
						<CountStepper label="episode" value={episode} disabled={saving} onChange={setEpisode} />
					</div>
				</div>

				<DialogFooter>
					<DialogClose asChild>
						<Button variant="outline" type="button" disabled={saving}>cancel</Button>
					</DialogClose>

					<Button type="button" disabled={!complete || saving} onClick={save}>
						{saving
							? <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} />
							: 'add series'}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

export default AddSeriesDialog;
