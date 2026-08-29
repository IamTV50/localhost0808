export type BackButtonProps = {
	to?: string;
	label?: string;
};

// Set by RequireAuth when it bounces someone here, so login can send them back.
export type LoginLocationState = {
	from?: string;
};
