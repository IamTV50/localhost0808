import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/* Adapted from shadcn's generated alert: no radius, and neutral, as the palette has every info and warning. The destructive variant is dropped; regenerate it the day something needs one. */
function Alert({ className, ...props }: ComponentProps<'div'>) {
	return (
		<div
			data-slot="alert"
			role="alert"
			className={cn(
				'grid w-full grid-cols-[0_1fr] items-start gap-y-1 rounded-none border border-line-strong bg-paper-raised px-4 py-3 text-control text-ink has-[>svg]:grid-cols-[16px_1fr] has-[>svg]:gap-x-3 [&>svg]:translate-y-0.5',
				className,
			)}
			{...props}
		/>
	);
}

function AlertTitle({ className, ...props }: ComponentProps<'div'>) {
	return <div data-slot="alert-title" className={cn('col-start-2 font-medium', className)} {...props} />;
}

function AlertDescription({ className, ...props }: ComponentProps<'div'>) {
	return (
		<div data-slot="alert-description" className={cn('col-start-2 text-ink-muted', className)} {...props} />
	);
}

export { Alert, AlertDescription, AlertTitle };
