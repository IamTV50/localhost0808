import { Progress as ProgressPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/* Adapted from shadcn's generated progress: no radius, the sunken track the palette names for it, and no easing between values. */
function Progress({ className, value, ...props }: ComponentProps<typeof ProgressPrimitive.Root>) {
	return (
		<ProgressPrimitive.Root
			data-slot="progress"
			className={cn('relative h-2 w-full overflow-hidden rounded-none bg-paper-sunken', className)}
			value={value}
			{...props}
		>
			{/* The one thing a utility cannot cover: a width that is a number at run time. */}
			<ProgressPrimitive.Indicator
				data-slot="progress-indicator"
				className="h-full bg-ink"
				style={{ width: `${value ?? 0}%` }}
			/>
		</ProgressPrimitive.Root>
	);
}

export { Progress };
