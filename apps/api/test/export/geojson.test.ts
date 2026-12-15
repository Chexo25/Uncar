import { describe, expect, test } from 'bun:test';
import { buildGeoJson } from '../../src/modules/export/geojson';
import { sampleSegments } from '../helpers/segments';

describe('buildGeoJson', () => {
	test('builds a FeatureCollection with [lon, lat] coordinates and segment properties', () => {
		const geoJson = JSON.parse(buildGeoJson('trajet.gpx', 'person-id', 'trip-id', sampleSegments));
		expect(geoJson.type).toBe('FeatureCollection');
		expect(geoJson.properties).toEqual({ fileName: 'trajet.gpx', participantId: 'person-id', submissionId: 'trip-id' });
		expect(geoJson.features).toHaveLength(2);
		expect(geoJson.features[0].geometry.coordinates).toEqual([
			[0.68, 47.39],
			[0.69, 47.4]
		]);
		expect(geoJson.features[0].properties).toMatchObject({ segmentIndex: 0, mode: 'car', confidence: 95 });
		expect(geoJson.features[0].properties.startTime).toBe('2024-01-15T08:00:00.000Z');
	});
});
