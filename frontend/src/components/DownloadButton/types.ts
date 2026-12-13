import type { ComponentProps } from 'react';
import type { Button } from '@/components/ui/button';

export type DownloadButtonProps = {
	shareId: string;
	variant?: ComponentProps<typeof Button>['variant'];
};
