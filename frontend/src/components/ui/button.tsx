import { cva } from 'class-variance-authority';
import type { VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/* Adapted from shadcn's generated button: no radius, no shadow, 1px border, and hover moves
   opacity or border-color rather than fill. Icons keep the size they are given, so nothing here
   sets one. */
const buttonVariants = cva(
	'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-none border font-mono text-control leading-[normal] whitespace-nowrap transition-opacity disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:shrink-0',
	{
		variants: {
			variant: {
				default:
					'border-fill-line bg-fill text-fill-ink hover:opacity-85 disabled:border-line-strong disabled:bg-paper-sunken disabled:text-ink-faint disabled:hover:opacity-100',
				outline:
					'border-line-strong bg-transparent text-ink transition-[border-color] hover:border-ink disabled:border-line-strong disabled:bg-paper-sunken disabled:text-ink-faint disabled:hover:border-line-strong',
				ghost:
					'border-transparent bg-transparent text-ink-muted transition-[color] hover:text-ink',
				destructive: 'border-danger bg-danger text-paper hover:opacity-85',
				'destructive-outline':
					'border-danger bg-transparent text-danger transition-[border-color,color] hover:border-danger-hover hover:text-danger-hover disabled:border-line-strong disabled:bg-paper-sunken disabled:text-ink-faint',
				link: 'border-transparent bg-transparent text-accent-blue underline underline-offset-2 hover:opacity-85',
			},
			size: {
				default: 'px-[13px] py-[11px]',
				// The page-level call to action is a link, so it keeps body leading rather than the control's.
				wide: 'px-[26px] py-[11px] leading-[1.45]',
				icon: 'h-[34px] w-[34px] p-0',
			},
		},
		defaultVariants: {
			variant: 'default',
			size: 'default',
		},
	},
);

function Button({
	className,
	variant = 'default',
	size = 'default',
	asChild = false,
	...props
}: ComponentProps<'button'> &
	VariantProps<typeof buttonVariants> & {
		asChild?: boolean;
	}) {
	const Comp = asChild ? Slot.Root : 'button';

	return (
		<Comp
			data-slot="button"
			data-variant={variant}
			data-size={size}
			className={cn(buttonVariants({ variant, size, className }))}
			{...props}
		/>
	);
}

export { Button, buttonVariants };
