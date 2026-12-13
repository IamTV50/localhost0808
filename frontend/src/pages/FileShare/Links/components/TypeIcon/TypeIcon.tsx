import { File, FileImage, FileMusic, FilePlay, FileText } from 'lucide-react';

import type { TypeIconProps } from '../../types';

const ICON = { className: 'shrink-0 text-ink-muted', size: 16, strokeWidth: 1.5 };

function TypeIcon({ mimeType }: TypeIconProps) {
	if (mimeType?.startsWith('image/')) return <FileImage {...ICON} />;
	if (mimeType?.startsWith('video/')) return <FilePlay {...ICON} />;
	if (mimeType?.startsWith('audio/')) return <FileMusic {...ICON} />;
	if (mimeType === 'application/pdf') return <FileText {...ICON} />;

	return <File {...ICON} />;
}

export default TypeIcon;
