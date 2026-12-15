export function formatDuration(seconds: number): string {
	const m = Math.floor(seconds / 60);
	const s = Math.floor(seconds % 60);
	return `${m}m ${s}s`;
}

export function formatTotalDuration(seconds: number): string {
	return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

export function confidenceBadgeClass(confidence: number): string {
	if (confidence >= 80) return 'bg-green-100 text-green-800 border-green-300';
	if (confidence >= 60) return 'bg-yellow-100 text-yellow-800 border-yellow-300';
	return 'bg-red-100 text-red-800 border-red-300';
}

export function formatSegmentTime(time: Date): string {
	return time.toLocaleString([], {
		day: '2-digit',
		month: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit'
	});
}
