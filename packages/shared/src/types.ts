export interface GPSPoint {
	lat: number;
	lon: number;
	time: Date;
	speed?: number;
	distance?: number;
	calculatedSpeed?: number;
}

export type TransportMode = 'walk' | 'bike' | 'car' | 'bus_tram' | 'train';

export interface Segment {
	id: number;
	mode: TransportMode;
	confidence: number;
	points: GPSPoint[];
	startTime: Date;
	endTime: Date;
	distanceMeters: number;
	durationSeconds: number;
	avgSpeed: number;
}

export type SegmentSummary = Omit<Segment, 'points'>;

export interface AnalysisResult {
	segments: Segment[];
	totalDistanceMeters: number;
	durationSeconds: number;
	maxSpeed: number;
}

export interface AnalysisSummary {
	segments: SegmentSummary[];
	totalDistanceMeters: number;
	durationSeconds: number;
	maxSpeed: number;
}
