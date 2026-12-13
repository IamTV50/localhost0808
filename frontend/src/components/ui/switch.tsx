import { Switch as SwitchPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/* Adapted from shadcn's generated switch: no radius, no shadow, no slide, and on is the same fill every primary control uses. The small size is dropped. */
function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
	return (
		<SwitchPrimitive.Root
			data-slot="switch"
			className={cn(
				'peer inline-flex h-[20px] w-[36px] shrink-0 cursor-pointer items-center rounded-none border border-line-strong bg-paper p-[3px] transition-[border-color] hover:border-ink disabled:cursor-not-allowed disabled:border-line-strong disabled:bg-paper-sunken data-[state=checked]:justify-end data-[state=checked]:border-fill-line data-[state=checked]:bg-fill',
				className,
			)}
			{...props}
		>
			<SwitchPrimitive.Thumb
				data-slot="switch-thumb"
				className="pointer-events-none block size-3 rounded-none bg-line-strong data-[state=checked]:bg-fill-ink"
			/>
		</SwitchPrimitive.Root>
	);
}

export { Switch };
