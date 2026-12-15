import { applyOperation, type EditOperation, type SegmentSummary } from '@uncar/shared';

export interface TripSnapshot {
	segments: SegmentSummary[];
	operations: EditOperation[];
}

export interface TripState extends TripSnapshot {
	history: TripSnapshot[];
}

export function createTrip(segments: SegmentSummary[]): TripState {
	return { segments, operations: [], history: [] };
}

export function canUndo(state: TripState): boolean {
	return state.history.length > 0;
}

/**
 * Applies an edit locally (live preview) and records it. The server replays the same operations
 * on its own analysis: the recorded operations are what gets submitted, never the segments.
 * @throws InvalidOperationError when the operation does not apply to the current segments.
 */
export function applyEdit(state: TripState, operation: EditOperation): TripState {
	if (operation.type === 'setMode') {
		const target = state.segments.find((segment) => segment.id === operation.segmentId);
		if (target?.mode === operation.mode) return state;
	}

	const segments = applyOperation(state.segments, operation);
	return {
		segments,
		operations: [...state.operations, operation],
		history: [...state.history, { segments: state.segments, operations: state.operations }]
	};
}

export function undo(state: TripState): TripState {
	const previous = state.history.at(-1);
	if (!previous) return state;
	return { ...previous, history: state.history.slice(0, -1) };
}
