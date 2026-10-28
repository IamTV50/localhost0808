import { Minus, Plus } from 'lucide-react';
import { useId } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { COUNT_MAX, COUNT_MIN, clampCount, readCount } from '../../rules';
import type { CountStepperProps } from '../../types';

function CountStepper({ label, value, disabled = false, onChange, onBlur }: CountStepperProps) {
	const id = useId();
	const count = readCount(value);

	// From an empty or out-of-range field a step lands on the nearest count the api would take, rather than stepping from it.
	function step(by: number) {
		onChange(String(count === null ? clampCount(Number(value) || COUNT_MIN) : clampCount(count + by)));
	}

	return (
		<div className="flex flex-col gap-1">
			<label className="text-meta text-ink-muted" htmlFor={id}>{label}</label>

			<div className="flex items-stretch gap-2">
				<Button
					className="h-auto w-[38px]"
					variant="outline"
					size="icon"
					type="button"
					aria-label={`${label} down`}
					disabled={disabled || (count !== null && count <= COUNT_MIN)}
					onClick={() => step(-1)}
				>
					<Minus size={16} strokeWidth={1.5} />
				</Button>

				<Input
					className="min-w-0 flex-1 text-center tabular-nums"
					id={id}
					type="text"
					inputMode="numeric"
					autoComplete="off"
					maxLength={String(COUNT_MAX).length}
					value={value}
					disabled={disabled}
					onChange={(event) => onChange(event.target.value.replace(/\D/g, ''))}
					onBlur={onBlur}
				/>

				<Button
					className="h-auto w-[38px]"
					variant="outline"
					size="icon"
					type="button"
					aria-label={`${label} up`}
					disabled={disabled || (count !== null && count >= COUNT_MAX)}
					onClick={() => step(1)}
				>
					<Plus size={16} strokeWidth={1.5} />
				</Button>
			</div>
		</div>
	);
}

export default CountStepper;
