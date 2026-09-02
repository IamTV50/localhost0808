import { ChevronDown } from 'lucide-react';
import { Accordion as AccordionPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/* Adapted from shadcn's generated accordion: no radius, no underline on hover, and the open/close
   animation is dropped - nothing in this interface slides. The chevron rotating is the whole
   transition. */

function Accordion({ ...props }: ComponentProps<typeof AccordionPrimitive.Root>) {
	return <AccordionPrimitive.Root data-slot="accordion" {...props} />;
}

function AccordionItem({ className, ...props }: ComponentProps<typeof AccordionPrimitive.Item>) {
	return <AccordionPrimitive.Item data-slot="accordion-item" className={cn(className)} {...props} />;
}

function AccordionTrigger({ className, children, ...props }: ComponentProps<typeof AccordionPrimitive.Trigger>) {
	return (
		<AccordionPrimitive.Header className="flex">
			<AccordionPrimitive.Trigger
				data-slot="accordion-trigger"
				className={cn(
					'flex flex-1 cursor-pointer items-center justify-between gap-4 rounded-none text-left text-control text-ink-muted transition-[color] outline-none hover:text-ink disabled:cursor-not-allowed [&[data-state=open]]:text-ink [&[data-state=open]>svg]:rotate-0',
					className,
				)}
				{...props}
			>
				{children}
				<ChevronDown
					className="pointer-events-none -rotate-90 shrink-0 transition-transform"
					size={16}
					strokeWidth={1.5}
				/>
			</AccordionPrimitive.Trigger>
		</AccordionPrimitive.Header>
	);
}

function AccordionContent({ className, children, ...props }: ComponentProps<typeof AccordionPrimitive.Content>) {
	return (
		<AccordionPrimitive.Content data-slot="accordion-content" className="overflow-hidden text-control" {...props}>
			<div className={cn(className)}>{children}</div>
		</AccordionPrimitive.Content>
	);
}

export { Accordion, AccordionContent, AccordionItem, AccordionTrigger };
