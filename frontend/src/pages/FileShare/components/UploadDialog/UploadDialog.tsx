import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';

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
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { api, unwrap } from '@/lib/api';
import { formatBytes, fullLink } from '@/lib/format';
import { cn, formatStamp } from '@/lib/utils';
import { message } from '../../config';
import { send } from '../../send';
import type { ShareUsage, UploadDialogProps, Uploaded } from '../../types';
import CopyButton from '../CopyButton/CopyButton';

const CUSTOM = 'custom';

function UploadDialog({ config, onClose, onUploaded }: UploadDialogProps) {
	const [file, setFile] = useState<File | null>(null);
	const [dragging, setDragging] = useState(false);
	// Null until touched, so the server's default is what shows without being copied in here.
	const [expiry, setExpiry] = useState<string | null>(null);
	const [customHours, setCustomHours] = useState('');
	const [isPublic, setIsPublic] = useState(false);

	const [usage, setUsage] = useState<ShareUsage | null>(null);
	const [sent, setSent] = useState(0);
	const [uploading, setUploading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [uploaded, setUploaded] = useState<Uploaded | null>(null);
	const running = useRef<AbortController | null>(null);

	// Only a hint under the form, so a failure leaves it out rather than putting an error there.
	const loadUsage = useCallback(() => {
		unwrap(api.GET('/api/shares/usage')).then(setUsage).catch(() => {});
	}, []);

	useEffect(loadUsage, [loadUsage]);

	useEffect(() => () => running.current?.abort(), []);

	const { max_file_bytes: maxBytes, expiry_max_hours: maxHours, expiry_presets_hours: presets } = config;
	const choice = expiry ?? String(config.expiry_default_hours);
	const hours = Number(choice === CUSTOM ? customHours : choice);
	const hoursFit = Number.isInteger(hours) && hours >= 1 && hours <= maxHours;

	function pick(picked: File | undefined) {
		if (picked === undefined) return;

		setError(null);
		setFile(null);

		if (picked.size === 0) setError('that file is empty.');
		else if (picked.size > maxBytes) setError(`that file is ${formatBytes(picked.size)}. the limit is ${formatBytes(maxBytes)}.`);
		else setFile(picked);
	}

	function drop(event: DragEvent) {
		event.preventDefault();
		setDragging(false);

		if (uploading) return;
		if (event.dataTransfer.files.length > 1) setError('one file at a time.');
		else pick(event.dataTransfer.files[0]);
	}

	async function upload() {
		if (file === null) return;

		const controller = new AbortController();
		running.current = controller;
		setUploading(true);
		setSent(0);
		setError(null);

		try {
			setUploaded(await send(file, { expiryHours: hours, isPublic }, { signal: controller.signal, onProgress: setSent }));
			onUploaded();
			setFile(null);
			// Each file is made public on purpose, never because the last one was.
			setIsPublic(false);
		} catch (cause: unknown) {
			if (!controller.signal.aborted) setError(message(cause));
		} finally {
			setUploading(false);
			loadUsage();
		}
	}

	const percent = file === null ? 0 : Math.floor((sent / file.size) * 100);

	return (
		// A stray click or Escape does not throw away a half-sent file; the cancel button does that on purpose.
		<Dialog open onOpenChange={(open) => !open && !uploading && onClose()}>
			<DialogContent className="sm:max-w-md" showCloseButton={!uploading}>
				<DialogHeader>
					<DialogTitle>new link</DialogTitle>
					<DialogDescription>{uploaded === null ? 'a file, and how long its link lasts.' : 'the file is up.'}</DialogDescription>
				</DialogHeader>

				{uploaded === null
					? (
						<div className="flex flex-col gap-3">
							<label
								className={cn(
									'flex min-h-32 cursor-pointer flex-col items-center justify-center gap-1 border border-line-strong bg-paper-raised p-4 text-center text-control transition-[border-color] hover:border-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-[3px] has-focus-visible:outline-solid has-focus-visible:outline-accent-blue',
									dragging && 'border-ink',
									uploading && 'cursor-not-allowed hover:border-line-strong',
								)}
								onDragOver={(event) => {
									event.preventDefault();
									setDragging(true);
								}}
								onDragLeave={() => setDragging(false)}
								onDrop={drop}
							>
								<input
									className="sr-only"
									type="file"
									aria-label="file"
									disabled={uploading}
									onChange={(event) => {
										pick(event.target.files?.[0]);
										// Or picking the same file again after a refusal would not count as a change.
										event.target.value = '';
									}}
								/>

								{file === null
									? <span className="text-ink-muted">drop a file here, or pick one.</span>
									: (
										<>
											<span className="max-w-full break-all text-ink">{file.name}</span>
											<span className="text-meta text-ink-muted">{formatBytes(file.size)}</span>
										</>
									)}
							</label>

							<div className="flex gap-3">
								<Select value={choice} onValueChange={setExpiry} disabled={uploading}>
									<SelectTrigger aria-label="expires after">
										<SelectValue />
									</SelectTrigger>

									<SelectContent>
										{presets.map((preset) => (
											<SelectItem key={preset} value={String(preset)}>expires after {preset} h</SelectItem>
										))}
										<SelectItem value={CUSTOM}>expires after...</SelectItem>
									</SelectContent>
								</Select>

								{choice === CUSTOM && (
									<Input
										className="w-28 shrink-0"
										type="number"
										aria-label="hours until it expires"
										placeholder="hours"
										min={1}
										max={maxHours}
										step={1}
										value={customHours}
										disabled={uploading}
										onChange={(event) => setCustomHours(event.target.value)}
									/>
								)}
							</div>

							{choice === CUSTOM && customHours !== '' && !hoursFit && (
								<p className="text-meta text-danger">whole hours, from 1 to {maxHours}.</p>
							)}

							<div className="flex items-start gap-3 py-1">
								<Switch id="public-link" checked={isPublic} disabled={uploading} aria-describedby="public-link-help" onCheckedChange={setIsPublic} />

								<div className="flex flex-col">
									<label className="cursor-pointer text-control text-ink" htmlFor="public-link">public link</label>
									<p className="text-meta text-ink-muted" id="public-link-help">
										{isPublic
											? 'on: anyone with the link gets the file, until it expires.'
											: 'off: the link only opens for you, signed in.'}
									</p>
								</div>
							</div>

							{uploading && (
								<div className="flex items-center gap-3">
									<Progress value={percent} aria-label="upload progress" />
									<span className="w-9 shrink-0 text-right text-meta text-ink-muted tabular-nums">{percent}%</span>
								</div>
							)}

							{error !== null && <p className="text-control text-danger">{error}</p>}
						</div>
					)
					: (
						<div className="flex flex-col gap-3">
							<p className="text-control break-all text-ink">{uploaded.filename}</p>

							<div className="flex items-center gap-3">
								<Input
									className="text-ellipsis"
									type="text"
									readOnly
									aria-label="link"
									value={fullLink(uploaded.url)}
									onFocus={(event) => event.target.select()}
								/>
								<CopyButton path={uploaded.url} label={uploaded.filename} />
							</div>

							<p className="text-meta text-ink-muted">
								expires {formatStamp(uploaded.expiresAt)}.
								{!uploaded.isPublic && ' it is private, so the link only opens for you, signed in.'}
							</p>
						</div>
					)}

				{usage !== null && (
					<p className="border-t border-line pt-3 text-meta text-ink-muted">
						{formatBytes(usage.used_bytes)} of {formatBytes(usage.max_bytes)} used
					</p>
				)}

				{uploaded === null
					? (
						<DialogFooter>
							<Button variant="outline" type="button" onClick={() => (uploading ? running.current?.abort() : onClose())}>cancel</Button>

							<Button type="button" disabled={file === null || !hoursFit || uploading} onClick={() => void upload()}>
								{uploading ? <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} /> : 'upload'}
							</Button>
						</DialogFooter>
					)
					: (
						<DialogFooter>
							<Button variant="outline" type="button" onClick={() => setUploaded(null)}>upload another</Button>

							<DialogClose asChild>
								<Button type="button">done</Button>
							</DialogClose>
						</DialogFooter>
					)}
			</DialogContent>
		</Dialog>
	);
}

export default UploadDialog;
