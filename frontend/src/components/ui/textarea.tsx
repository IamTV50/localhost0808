import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/* Adapted from shadcn's generated textarea, against input.tsx rather than the generated classes: same border, same padding, same project outline for focus. */
/* field-sizing-content is dropped on purpose -- a note runs to millions of characters, so the box has to scroll inside its container rather than stretch to fit. */
function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
	return (
		<textarea
			data-slot="textarea"
			className={cn(
				'w-full min-w-0 rounded-none border border-line-strong bg-paper px-[13px] py-[11px] font-mono text-sm leading-[1.45] text-ink transition-[border-color] placeholder:text-ink-muted hover:border-ink focus:border-ink focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-solid focus-visible:outline-ink',
				className,
			)}
			{...props}
		/>
	);
}

export { Textarea };
