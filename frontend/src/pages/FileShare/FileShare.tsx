import { Eye, Loader2, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { api, unwrap } from '@/lib/api';
import { formatBytes, formatLeft, fullLink } from '@/lib/format';
import { formatStamp } from '@/lib/utils';
import CopyButton from './components/CopyButton/CopyButton';
import PreviewDialog from './components/PreviewDialog/PreviewDialog';
import TypeIcon from './components/TypeIcon/TypeIcon';
import Unavailable from './components/Unavailable/Unavailable';
import UploadDialog from './components/UploadDialog/UploadDialog';
import { message, useShareConfig } from './config';
import type { Share } from './types';

const TICK_MS = 30_000;

function FileShare() {
	const { config, error: configError } = useShareConfig();
	const available = config?.available === true;

	const [shares, setShares] = useState<Share[] | null>(null);
	const [listError, setListError] = useState<string | null>(null);
	const [now, setNow] = useState(() => Date.now());

	const [adding, setAdding] = useState(false);
	const [previewing, setPreviewing] = useState<Share | null>(null);
	const [deleting, setDeleting] = useState<string | null>(null);
	// Kept apart from whether the question is open, so its text does not empty as it closes.
	const [pending, setPending] = useState<Share | null>(null);
	const [asking, setAsking] = useState(false);

	const load = useCallback(() => {
		unwrap(api.GET('/api/shares'))
			.then((found) => {
				setShares(found);
				setListError(null);
			})
			.catch((cause: unknown) => setListError(message(cause)));
	}, []);

	useEffect(() => {
		if (available) load();
	}, [available, load]);

	useEffect(() => {
		const timer = window.setInterval(() => setNow(Date.now()), TICK_MS);

		return () => window.clearInterval(timer);
	}, []);

	async function remove(share: Share) {
		setAsking(false);
		setDeleting(share.id);

		try {
			await unwrap(api.DELETE('/api/shares/{share_id}', { params: { path: { share_id: share.id } } }));
			setShares((current) => current?.filter((one) => one.id !== share.id) ?? null);
			toast.success('link deleted.');
		} catch (cause: unknown) {
			toast.error(message(cause));
		} finally {
			setDeleting(null);
		}
	}

	const error = configError ?? listError;
	// A link that runs out while the page is open leaves it, as it would on a reload.
	const live = shares?.filter((share) => Date.parse(share.expires_at) > now) ?? null;
	const loading = error === null && config?.available !== false && live === null;

	return (
		<div className="mx-auto max-w-5xl px-6 pt-10 pb-6">
			<div className="mb-6 flex items-center justify-between gap-4">
				<h1 className="text-body text-ink">file share</h1>

				{available && (
					<Button type="button" onClick={() => setAdding(true)}>
						<Plus size={16} strokeWidth={1.5} />
						new link
					</Button>
				)}
			</div>

			{loading && <Loader2 className="animate-spinner text-ink-muted" size={20} strokeWidth={1.5} />}

			{error !== null && <p className="text-danger">{error}</p>}

			{config?.available === false && <Unavailable />}

			{error === null && live?.length === 0 && <p className="text-ink-muted">no links yet.</p>}

			{error === null && live !== null && live.length > 0 && (
				<Table className="border border-line">
					<TableHeader>
						<TableRow>
							<TableHead>name</TableHead>
							<TableHead>link</TableHead>
							<TableHead>created</TableHead>
							<TableHead>expires</TableHead>
							<TableHead>size</TableHead>
							<TableHead>visibility</TableHead>
							<TableHead className="w-[1%]">
								<span className="sr-only">actions</span>
							</TableHead>
						</TableRow>
					</TableHeader>

					<TableBody>
						{live.map((share) => (
							<TableRow key={share.id}>
								<TableCell>
									<div className="flex w-40 items-center gap-2">
										<TypeIcon mimeType={share.mime_type} />

										<Tooltip>
											<TooltipTrigger asChild>
												<span className="truncate text-ink">{share.filename}</span>
											</TooltipTrigger>

											<TooltipContent className="max-w-xs break-all">{share.filename}</TooltipContent>
										</Tooltip>
									</div>
								</TableCell>

								<TableCell>
									<div className="flex w-44 items-center gap-2">
										<Tooltip>
											<TooltipTrigger asChild>
												<span className="min-w-0 flex-1 truncate text-ink-muted">{share.url}</span>
											</TooltipTrigger>

											<TooltipContent className="max-w-xs break-all">{fullLink(share.url)}</TooltipContent>
										</Tooltip>

										<CopyButton path={share.url} label={share.filename} />
									</div>
								</TableCell>

								<TableCell className="text-ink-muted">{formatStamp(share.created_at)}</TableCell>

								<TableCell className="text-ink-muted">
									{formatStamp(share.expires_at)}
									<span className="block text-meta">{formatLeft(share.expires_at, now)}</span>
								</TableCell>

								<TableCell className="text-ink-muted tabular-nums">{formatBytes(share.size_bytes)}</TableCell>

								<TableCell>
									<Badge variant={share.is_public ? 'default' : 'outline'}>{share.is_public ? 'public' : 'private'}</Badge>
								</TableCell>

								<TableCell className="w-[1%]">
									<div className="flex gap-2">
										<Button
											variant="outline"
											size="icon"
											type="button"
											aria-label={`preview ${share.filename}`}
											onClick={() => setPreviewing(share)}
										>
											<Eye size={16} strokeWidth={1.5} />
										</Button>

										<Button
											variant="destructive-outline"
											size="icon"
											type="button"
											aria-label={`delete ${share.filename}`}
											disabled={deleting === share.id}
											onClick={() => {
												setPending(share);
												setAsking(true);
											}}
										>
											{deleting === share.id
												? <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} />
												: <Trash2 size={16} strokeWidth={1.5} />}
										</Button>
									</div>
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			)}

			{adding && config !== null && (
				<UploadDialog config={config} onClose={() => setAdding(false)} onUploaded={load} />
			)}

			{previewing !== null && (
				<PreviewDialog key={previewing.id} share={previewing} onClose={() => setPreviewing(null)} onGone={load} />
			)}

			<AlertDialog open={asking} onOpenChange={setAsking}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>delete this link</AlertDialogTitle>
						<AlertDialogDescription>
							<span className="break-all text-ink underline underline-offset-2">{pending?.filename}</span>
							{' '}goes for good, and its link stops working. there is no undo.
						</AlertDialogDescription>
					</AlertDialogHeader>

					<AlertDialogFooter>
						<AlertDialogCancel>cancel</AlertDialogCancel>

						<AlertDialogAction variant="destructive" onClick={() => pending !== null && void remove(pending)}>
							delete
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}

export default FileShare;
