import { cva } from 'class-variance-authority';
import type { VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/* Adapted from shadcn's generated badge: no radius, no ring, meta-sized text, and a 1px border on
   every variant, so a badge reads as a small box of the same family as the buttons. */
const badgeVariants = cva(
	'inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-none border px-1.5 font-mono text-meta leading-[1.6] whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:shrink-0',
	{
		variants: {
			variant: {
				default: 'border-fill-line bg-fill text-fill-ink',
				outline: 'border-line-strong bg-transparent text-ink-muted',
				success: 'border-success bg-transparent text-success',
			},
		},
		defaultVariants: {
			variant: 'default',
		},
	},
);

function Badge({
	className,
	variant = 'default',
	asChild = false,
	...props
}: ComponentProps<'span'> &
	VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
	const Comp = asChild ? Slot.Root : 'span';

	return (
		<Comp
			data-slot="badge"
			data-variant={variant}
			className={cn(badgeVariants({ variant }), className)}
			{...props}
		/>
	);
}

export { Badge, badgeVariants };
