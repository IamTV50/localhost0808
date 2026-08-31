import { cva } from 'class-variance-authority';
import type { VariantProps } from 'class-variance-authority';
import { Tabs as TabsPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/* Adapted from shadcn's generated tabs: no radius, no shadow, no ring, and the dark: utilities are gone because the tokens already flip themselves. */
/* The active tab is marked with a 2px edge and ink text, the way the sidebar marks its active entry, rather than with a filled pill. */

function Tabs({
	className,
	orientation = 'horizontal',
	...props
}: ComponentProps<typeof TabsPrimitive.Root>) {
	return (
		<TabsPrimitive.Root
			data-slot="tabs"
			data-orientation={orientation}
			orientation={orientation}
			className={cn('group/tabs flex gap-2 data-[orientation=horizontal]:flex-col', className)}
			{...props}
		/>
	);
}

const tabsListVariants = cva(
	'group/tabs-list inline-flex w-fit items-center justify-center rounded-none text-ink-muted group-data-[orientation=vertical]/tabs:h-fit group-data-[orientation=vertical]/tabs:flex-col',
	{
		variants: {
			variant: {
				default: 'border border-line-strong',
				line: 'gap-4 border-b border-line',
			},
		},
		defaultVariants: {
			variant: 'default',
		},
	},
);

function TabsList({
	className,
	variant = 'default',
	...props
}: ComponentProps<typeof TabsPrimitive.List> & VariantProps<typeof tabsListVariants>) {
	return (
		<TabsPrimitive.List
			data-slot="tabs-list"
			data-variant={variant}
			className={cn(tabsListVariants({ variant }), className)}
			{...props}
		/>
	);
}

function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
	return (
		<TabsPrimitive.Trigger
			data-slot="tabs-trigger"
			className={cn(
				'relative inline-flex h-[34px] cursor-pointer items-center justify-center rounded-none border-transparent px-[13px] font-mono text-control whitespace-nowrap text-ink-muted transition-[color,border-color] hover:text-ink disabled:cursor-not-allowed disabled:text-ink-faint data-[state=active]:text-ink',
				'group-data-[variant=default]/tabs-list:data-[state=active]:bg-paper-raised',
				'group-data-[variant=line]/tabs-list:border-b-2 group-data-[variant=line]/tabs-list:px-0 group-data-[variant=line]/tabs-list:data-[state=active]:border-ink',
				className,
			)}
			{...props}
		/>
	);
}

function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
	return (
		<TabsPrimitive.Content data-slot="tabs-content" className={cn('flex-1 outline-none', className)} {...props} />
	);
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants };
