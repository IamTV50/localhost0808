import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { NotePreviewProps } from '../../types';

/* react-markdown reparses the whole document on every render, and a note may hold five million characters, so the preview reads the first slice and says so rather than locking the tab up. */
const PREVIEW_MAX = 200_000;

function NotePreview({ markdown }: NotePreviewProps) {
	const truncated = markdown.length > PREVIEW_MAX;

	return (
		<div className="note-markdown">
			{truncated && (
				<p className="mb-4 text-meta text-ink-muted">
					preview stops at the first 200 000 characters. the whole note still saves.
				</p>
			)}

			{/* No rehype-raw and so no sanitizer either; react-markdown drops raw html by default. See ADR 2. */}
			<Markdown remarkPlugins={[remarkGfm]}>
				{truncated ? markdown.slice(0, PREVIEW_MAX) : markdown}
			</Markdown>
		</div>
	);
}

export default NotePreview;
