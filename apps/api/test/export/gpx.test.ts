import { describe, expect, test } from 'bun:test';
import { XMLParser } from 'fast-xml-parser';
import { buildModifiedGpx } from '../../src/modules/export/gpx';
import { sampleSegments } from '../helpers/segments';

describe('buildModifiedGpx', () => {
	test('writes one track per segment with mode extensions', () => {
		const gpx = buildModifiedGpx('trajet.gpx', sampleSegments);
		expect((gpx.match(/<trk>/g) ?? []).length).toBe(2);
		expect(gpx).toContain('<uncar:mode>car</uncar:mode>');
		expect(gpx).toContain('<uncar:confidence>95</uncar:confidence>');
		expect(gpx).toContain('<name>Segment 1 - Voiture</name>');
		expect(gpx).toContain('<name>Segment 2 - Marche</name>');
	});

	test('escapes XML special characters and strips control characters in the file name', () => {
		const gpx = buildModifiedGpx('trajet & <1> "a" \'b\'\u0001.gpx', sampleSegments);
		expect(gpx).toContain('trajet &amp; &lt;1&gt; &quot;a&quot; &apos;b&apos;.gpx');
		expect(gpx).not.toContain('\u0001');
	});

	test('output is well-formed XML with the expected track points', () => {
		const parsed = new XMLParser({ ignoreAttributes: false, isArray: (n) => n === 'trk' || n === 'trkpt' }).parse(
			buildModifiedGpx('x.gpx', sampleSegments)
		);
		expect(parsed.gpx.trk).toHaveLength(2);
		expect(parsed.gpx.trk[0].trkseg.trkpt).toHaveLength(2);
		expect(parsed.gpx.trk[0].trkseg.trkpt[0]['@_lat']).toBe('47.39000000');
	});
});
