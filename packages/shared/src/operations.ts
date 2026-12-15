import type { EditOperation } from './schemas';
import type { GPSPoint, SegmentSummary } from './types';

export class InvalidOperationError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'InvalidOperationError';
	}
}

type EditableSegment = SegmentSummary & { points?: GPSPoint[] };

function indexOf(segments: readonly EditableSegment[], segmentId: number): number {
	const index = segments.findIndex((segment) => segment.id === segmentId);
	if (index === -1) {
		throw new InvalidOperationError(`Le segment ${segmentId} n’existe pas.`);
	}
	return index;
}

function merge<S extends EditableSegment>(first: S, second: S): S {
	const startTime = new Date(first.startTime);
	const endTime = new Date(second.endTime);
	const distanceMeters = first.distanceMeters + second.distanceMeters;
	const durationSeconds = Math.max(1, (endTime.getTime() - startTime.getTime()) / 1000);
	const merged: S = {
		...first,
		mode: first.distanceMeters >= second.distanceMeters ? first.mode : second.mode,
		confidence: 100,
		startTime,
		endTime,
		distanceMeters,
		durationSeconds,
		avgSpeed: distanceMeters / durationSeconds
	};
	if (first.points && second.points) {
		merged.points = [...first.points, ...second.points];
	}
	return merged;
}

export function applyOperation<S extends EditableSegment>(
	segments: readonly S[],
	operation: EditOperation
): S[] {
	const index = indexOf(segments, operation.segmentId);

	switch (operation.type) {
		case 'setMode':
			return segments.map((segment, i) =>
				i === index ? { ...segment, mode: operation.mode, confidence: 100 } : segment
			);
		case 'delete':
			return segments.filter((_, i) => i !== index);
		case 'merge': {
			if (index >= segments.length - 1) {
				throw new InvalidOperationError('Le dernier segment ne peut pas être fusionné avec le suivant.');
			}
			return [
				...segments.slice(0, index),
				merge(segments[index], segments[index + 1]),
				...segments.slice(index + 2)
			];
		}
	}
}

export function applyOperations<S extends EditableSegment>(
	segments: readonly S[],
	operations: readonly EditOperation[]
): S[] {
	return operations.reduce<S[]>((current, operation) => applyOperation(current, operation), [...segments]);
}
