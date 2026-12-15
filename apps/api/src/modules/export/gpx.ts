import type { Segment } from '@uncar/shared';
import { MODE_LABELS } from './labels';

function escapeXml(value: string): string {
	return value
		.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&apos;');
}

/** Corrected GPX: one track per segment, with the validated mode as an extension. */
export function buildModifiedGpx(fileName: string, segments: Segment[]): string {
	const tracks = segments
		.map((segment, index) => {
			const points = segment.points
				.map(
					(point) =>
						`<trkpt lat="${point.lat.toFixed(8)}" lon="${point.lon.toFixed(8)}"><time>${point.time.toISOString()}</time></trkpt>`
				)
				.join('');

			return `<trk><name>Segment ${index + 1} - ${MODE_LABELS[segment.mode]}</name><type>${segment.mode}</type><extensions><uncar:mode>${segment.mode}</uncar:mode><uncar:confidence>${segment.confidence}</uncar:confidence></extensions><trkseg>${points}</trkseg></trk>`;
		})
		.join('');

	return `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Uncar" xmlns="http://www.topografix.com/GPX/1/1" xmlns:uncar="https://github.com/Chexo25/Uncar/extensions/gpx/1"><metadata><name>${escapeXml(fileName)}</name></metadata>${tracks}</gpx>`;
}
