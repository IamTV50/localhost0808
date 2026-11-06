import { Loader2, Trash2, X } from 'lucide-react';
import { VisuallyHidden } from 'radix-ui';
import { useRef, useState } from 'react';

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
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { NoteDialogProps } from '../../types';
import NotePreview from '../NotePreview/NotePreview';

const CONTENT_MAX_CHARS = 5_000_000;
const TITLE_MAX = 200;

function groupDigits(value: number): string {
	return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function NoteDialog({ open, note, saving, deleting, error, onOpenChange, onSave, onDelete }: NoteDialogProps) {
	const [title, setTitle] = useState(note?.title ?? '');
	const [length, setLength] = useState(note?.content.length ?? 0);
	const [contentChanged, setContentChanged] = useState(false);
	const [tab, setTab] = useState(note === null ? 'write' : 'preview');
	const [preview, setPreview] = useState(note?.content ?? '');
	const [confirmClose, setConfirmClose] = useState(false);
	const [confirmDelete, setConfirmDelete] = useState(false);

	const contentRef = useRef<HTMLTextAreaElement>(null);
	const previewRef = useRef<HTMLDivElement>(null);

	const overLimit = length > CONTENT_MAX_CHARS;
	// Matches the backend, which asks for one alphanumeric character rather than merely a non-blank string.
	const titleUnusable = !/[\p{L}\p{N}]/u.test(title);
	const busy = saving || deleting;
	const dirty = contentChanged || title !== (note?.title ?? '');

	function read(): string {
		return contentRef.current?.value ?? '';
	}

	function handleTab(next: string) {
		// Parsing happens here rather than on keystroke, so typing stays instant however long the note gets.
		if (next === 'preview') setPreview(read());

		setTab(next);
	}

	function handleOpenChange(next: boolean) {
		if (!next && dirty && !busy) {
			setConfirmClose(true);
			return;
		}

		onOpenChange(next);
	}

	async function save(): Promise<boolean> {
		const typed = title;
		const saved = await onSave(typed.trim(), read());

		if (saved === null) return false;

		// What was typed while the request was out is kept, so only a title nobody touched since takes the saved one's trimming.
		setTitle((current) => (current === typed ? saved.title : current));
		setContentChanged(read() !== saved.content);

		return true;
	}

	return (
		<>
			<Dialog open={open} onOpenChange={handleOpenChange}>
				<DialogContent
					showCloseButton={false}
					aria-describedby={undefined}
					className="flex h-[min(92dvh,100%)] w-full max-w-[794px] flex-col gap-0 overflow-hidden bg-paper p-0"
					onOpenAutoFocus={(event) => {
						// Radix focuses the first tabbable element and selects its text, which on an existing note means offering to overwrite the title nobody came here to change.
						if (note === null) return;

						event.preventDefault();
						previewRef.current?.focus();
					}}
				>
					{/* Radix requires a title on every dialog; the visible one is the editable field below. */}
					<VisuallyHidden.Root>
						<DialogTitle>{note === null ? 'new note' : note.title}</DialogTitle>
					</VisuallyHidden.Root>

					<div className="flex shrink-0 items-center gap-3 border-b border-line p-3">
						<Input
							className="flex-1 border-transparent bg-transparent hover:border-line-strong"
							value={title}
							maxLength={TITLE_MAX}
							placeholder="untitled"
							aria-label="note title"
							onChange={(event) => setTitle(event.target.value)}
						/>

						{note !== null && (
							<Button
								className="text-danger transition-[border-color,color] hover:border-danger"
								variant="outline"
								size="icon"
								type="button"
								aria-label="delete note"
								disabled={busy}
								onClick={() => setConfirmDelete(true)}
							>
								<Trash2 size={20} strokeWidth={1.5} />
							</Button>
						)}

						<Button
							variant="outline"
							size="icon"
							type="button"
							aria-label="close"
							onClick={() => handleOpenChange(false)}
						>
							<X size={20} strokeWidth={1.5} />
						</Button>
					</div>

					<Tabs
						className="flex min-h-0 flex-1 flex-col gap-0"
						value={tab}
						onValueChange={handleTab}
					>
						<TabsList className="w-full shrink-0 px-3" variant="line">
							<TabsTrigger value="write">write</TabsTrigger>
							<TabsTrigger value="preview">preview</TabsTrigger>
						</TabsList>

						{/* forceMount keeps the textarea in the dom across tab switches, so the caret, the scroll position and the undo stack survive a look at the preview. */}
						<TabsContent
							className="hidden min-h-0 flex-1 flex-col gap-2 p-3 data-[state=active]:flex"
							value="write"
							forceMount
						>
							<p className={cn('shrink-0 text-meta', overLimit ? 'text-danger' : 'text-ink-muted')}>
								{groupDigits(length)} / {groupDigits(CONTENT_MAX_CHARS)}
							</p>

							<Textarea
								className={cn(
									'min-h-0 flex-1 resize-none overflow-auto',
									overLimit && 'border-danger hover:border-danger focus:border-danger',
								)}
								ref={contentRef}
								defaultValue={note?.content ?? ''}
								placeholder="markdown or plain text"
								aria-label="note content"
								spellCheck={false}
								onChange={(event) => {
									const element = event.currentTarget;
									const saved = note?.content ?? '';

									// textLength rather than value.length: reading .value would copy the whole note on every keystroke, so it is only read when the lengths match.
									setLength(element.textLength);
									setContentChanged(element.textLength !== saved.length || element.value !== saved);
								}}
							/>
						</TabsContent>

						<TabsContent className="min-h-0 flex-1 overflow-y-auto p-3" ref={previewRef} value="preview">
							<NotePreview markdown={preview} />
						</TabsContent>
					</Tabs>

					<div className="flex shrink-0 items-center justify-end gap-4 border-t border-line p-3">
						{error !== null && <p className="mr-auto text-meta text-danger">{error}</p>}

						<Button type="button" disabled={!dirty || overLimit || titleUnusable || busy} onClick={() => void save()}>
							{saving
								? <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} />
								: 'save'}
						</Button>
					</div>
				</DialogContent>
			</Dialog>

			{/* Siblings of the dialog rather than children: closing both in one tick from inside would unmount two focus scopes at once. */}
			<AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>unsaved changes</AlertDialogTitle>
						<AlertDialogDescription>
							this note has edits that have not been saved.
						</AlertDialogDescription>
					</AlertDialogHeader>

					<AlertDialogFooter>
						<AlertDialogCancel>keep editing</AlertDialogCancel>

						{/* Discarding is a loss, so hover turns it --danger; at rest it is the ordinary bordered button, because saving is the likelier answer and stays the only filled button here. */}
						<AlertDialogAction
							className="transition-[border-color,color] hover:border-danger-hover hover:text-danger-hover"
							variant="outline"
							onClick={() => {
								setConfirmClose(false);
								onOpenChange(false);
							}}
						>
							discard changes
						</AlertDialogAction>

						<AlertDialogAction
							disabled={overLimit || titleUnusable}
							onClick={() => {
								setConfirmClose(false);
								void save().then((ok) => {
									if (ok) onOpenChange(false);
								});
							}}
						>
							save
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			<AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>delete this note</AlertDialogTitle>
						<AlertDialogDescription>
							<span className="text-ink underline underline-offset-2">{note?.title}</span>
							{' '}goes for good. there is no undo.
						</AlertDialogDescription>
					</AlertDialogHeader>

					<AlertDialogFooter>
						<AlertDialogCancel>cancel</AlertDialogCancel>

						<AlertDialogAction
							variant="destructive"
							onClick={() => {
								setConfirmDelete(false);
								onDelete();
							}}
						>
							delete note
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

export default NoteDialog;
