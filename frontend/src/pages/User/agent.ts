// Order matters: edge and opera also say chrome, and chrome also says safari.
const BROWSERS: [RegExp, string][] = [
	[/Edg\//, 'edge'],
	[/OPR\/|Opera/, 'opera'],
	[/Firefox\//, 'firefox'],
	[/Chrome\/|CriOS\//, 'chrome'],
	[/Safari\//, 'safari'],
];

// Order matters: android says linux, and an iphone says like mac os x.
const SYSTEMS: [RegExp, string][] = [
	[/Windows/, 'windows'],
	[/iPhone|iPad|iPod/, 'ios'],
	[/Android/, 'android'],
	[/Mac OS X|Macintosh/, 'macos'],
	[/CrOS/, 'chromeos'],
	[/Linux/, 'linux'],
];

/** "firefox on windows" from a user agent, or the raw string when it names neither, or "unknown device" when there is none. */
export function describeAgent(agent: string | null): string {
	if (agent === null || agent.trim() === '') return 'unknown device';

	const browser = BROWSERS.find(([pattern]) => pattern.test(agent))?.[1];
	const system = SYSTEMS.find(([pattern]) => pattern.test(agent))?.[1];

	if (browser !== undefined && system !== undefined) return `${browser} on ${system}`;

	return browser ?? system ?? agent;
}
