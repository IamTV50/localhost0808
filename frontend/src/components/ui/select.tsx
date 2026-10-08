import { Check, ChevronDown } from 'lucide-react';
import { Select as SelectPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/* Adapted from shadcn's generated select: no radius, no shadow, no zoom or slide. The trigger is
   drawn like an input so the two stack as one form, and the list drops below it like a dropdown. */
/* The label, separator and scroll-button parts are dropped rather than restyled; regenerate them
   from the cli the day something needs one. */

function Select({ ...props }: ComponentProps<typeof SelectPrimitive.Root>) {
	return <SelectPrimitive.Root data-slot="select" {...props} />;
}

function SelectGroup({ ...props }: ComponentProps<typeof SelectPrimitive.Group>) {
	return <SelectPrimitive.Group data-slot="select-group" {...props} />;
}

function SelectValue({ ...props }: ComponentProps<typeof SelectPrimitive.Value>) {
	return <SelectPrimitive.Value data-slot="select-value" {...props} />;
}

function SelectTrigger({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Trigger>) {
	return (
		<SelectPrimitive.Trigger
			data-slot="select-trigger"
			className={cn(
				'flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-none border border-line-strong bg-paper px-[13px] py-[11px] font-mono text-sm leading-[normal] whitespace-nowrap text-ink transition-[border-color] hover:border-ink focus:border-ink focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-solid focus-visible:outline-ink disabled:cursor-not-allowed data-[placeholder]:text-ink-muted [&_svg]:pointer-events-none [&_svg]:shrink-0',
				className,
			)}
			{...props}
		>
			{children}
			<SelectPrimitive.Icon asChild>
				<ChevronDown className="text-ink-muted" size={16} strokeWidth={1.5} />
			</SelectPrimitive.Icon>
		</SelectPrimitive.Trigger>
	);
}

function SelectContent({
	className,
	children,
	position = 'popper',
	sideOffset = 4,
	...props
}: ComponentProps<typeof SelectPrimitive.Content>) {
	return (
		<SelectPrimitive.Portal>
			<SelectPrimitive.Content
				data-slot="select-content"
				className={cn(
					'relative z-50 max-h-(--radix-select-content-available-height) min-w-[8rem] overflow-x-hidden overflow-y-auto rounded-none border border-line-strong bg-paper-raised text-ink',
					className,
				)}
				position={position}
				sideOffset={sideOffset}
				{...props}
			>
				<SelectPrimitive.Viewport
					className={cn(
						'p-1',
						position === 'popper' && 'w-full min-w-(--radix-select-trigger-width)',
					)}
				>
					{children}
				</SelectPrimitive.Viewport>
			</SelectPrimitive.Content>
		</SelectPrimitive.Portal>
	);
}

function SelectItem({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Item>) {
	return (
		<SelectPrimitive.Item
			data-slot="select-item"
			className={cn(
				'relative flex w-full cursor-pointer items-center gap-2 rounded-none py-1.5 pr-8 pl-2 text-control text-ink outline-hidden select-none focus:bg-paper-sunken data-[disabled]:cursor-not-allowed data-[disabled]:text-ink-faint [&_svg]:pointer-events-none [&_svg]:shrink-0',
				className,
			)}
			{...props}
		>
			<span data-slot="select-item-indicator" className="absolute right-2 flex items-center justify-center">
				<SelectPrimitive.ItemIndicator>
					<Check size={15} strokeWidth={1.5} />
				</SelectPrimitive.ItemIndicator>
			</span>
			<SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
		</SelectPrimitive.Item>
	);
}

export {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
};
