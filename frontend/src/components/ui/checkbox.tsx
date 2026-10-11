import { Check } from 'lucide-react';
import { Checkbox as CheckboxPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/* Adapted from shadcn's generated checkbox: no radius, no shadow, and checked is the same fill every
   primary control uses rather than a tinted one. */
function Checkbox({ className, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>) {
	return (
		<CheckboxPrimitive.Root
			data-slot="checkbox"
			className={cn(
				'peer size-4 shrink-0 cursor-pointer rounded-none border border-line-strong bg-paper transition-[border-color] outline-none hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-solid focus-visible:outline-accent-blue disabled:cursor-not-allowed disabled:border-line-strong disabled:bg-paper-sunken data-[state=checked]:border-fill-line data-[state=checked]:bg-fill data-[state=checked]:text-fill-ink',
				className,
			)}
			{...props}
		>
			<CheckboxPrimitive.Indicator
				data-slot="checkbox-indicator"
				className="grid place-content-center text-current"
			>
				<Check size={12} strokeWidth={1.5} />
			</CheckboxPrimitive.Indicator>
		</CheckboxPrimitive.Root>
	);
}

export { Checkbox };
