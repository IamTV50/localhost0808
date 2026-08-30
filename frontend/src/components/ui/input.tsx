import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/* Adapted from shadcn's generated input: no radius, no shadow, and the focus ring is the project
   outline rather than a rounded tailwind ring. Disabled is left to the browser — the fields only
   disable while a form is in flight, and greying them out would read as an error. */
function Input({ className, type, ...props }: ComponentProps<'input'>) {
	return (
		<input
			type={type}
			data-slot="input"
			className={cn(
				'w-full min-w-0 rounded-none border border-line-strong bg-paper px-[13px] py-[11px] font-mono text-sm leading-[normal] text-ink transition-[border-color] placeholder:text-ink-muted hover:border-ink focus:border-ink focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-solid focus-visible:outline-ink',
				className,
			)}
			{...props}
		/>
	);
}

export { Input };
