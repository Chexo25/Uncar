import type { TransportMode } from '@uncar/shared';

export type GTFSMode = Extract<TransportMode, 'bus_tram' | 'train'>;

export interface GTFSStop {
	id: string;
	name: string;
	lat: number;
	lon: number;
	type: GTFSMode;
	network: 'filbleu' | 'remi';
}

export interface GTFSShapePoint {
	shapeId?: string;
	lat: number;
	lon: number;
	sequence?: number;
}

export interface BoundingBox {
	minLat: number;
	maxLat: number;
	minLon: number;
	maxLon: number;
}

export interface GTFSShape {
	id: string;
	points: GTFSShapePoint[];
	bbox: BoundingBox;
	routeType?: number;
}

export interface GtfsIndex {
	stops: GTFSStop[];
	filbleuShapes: GTFSShape[];
	remiShapes: GTFSShape[];
}
