import { InvalidOperationError, type EditOperation, type TransportMode } from '@uncar/shared';
import type { ApiClient } from '#lib/api/client.js';
import { describeApiError } from '#lib/api/messages.js';
import { applyEdit, canUndo, createTrip, undo, type TripState } from '#lib/trip/tripEditor.js';

export class TripSession {
	file = $state<File | null>(null);
	trip = $state<TripState | null>(null);
	totals = $state({ distanceMeters: 0, durationSeconds: 0, maxSpeed: 0 });
	isAnalyzing = $state(false);
	isSubmitting = $state(false);
	error = $state('');
	submissionError = $state('');
	submissionMessage = $state('');

	private analysisToken = 0;

	constructor(private readonly api: ApiClient) {}

	get fileName(): string {
		return this.file?.name ?? '';
	}

	get segments() {
		return this.trip?.segments ?? [];
	}

	get canUndo(): boolean {
		return this.trip ? canUndo(this.trip) : false;
	}

	async load(file: File): Promise<void> {
		this.reset();
		this.file = file;
		this.isAnalyzing = true;
		const token = ++this.analysisToken;

		try {
			const analysis = await this.api.analyze(file);
			if (token !== this.analysisToken) return;
			this.trip = createTrip(analysis.segments);
			this.totals = {
				distanceMeters: analysis.totalDistanceMeters,
				durationSeconds: analysis.durationSeconds,
				maxSpeed: analysis.maxSpeed
			};
		} catch (err) {
			if (token !== this.analysisToken) return;
			console.error('Erreur lors de l’analyse du fichier GPX :', err);
			this.error = describeApiError(err);
		} finally {
			if (token === this.analysisToken) this.isAnalyzing = false;
		}
	}

	setMode(segmentId: number, mode: TransportMode): void {
		this.edit({ type: 'setMode', segmentId, mode });
	}

	mergeWithNext(index: number): void {
		const segment = this.segments[index];
		if (segment && index < this.segments.length - 1) this.edit({ type: 'merge', segmentId: segment.id });
	}

	mergeWithPrevious(index: number): void {
		if (index > 0) this.mergeWithNext(index - 1);
	}

	deleteSegment(segmentId: number): void {
		this.edit({ type: 'delete', segmentId });
	}

	undo(): void {
		if (this.trip && !this.isSubmitting) this.trip = undo(this.trip);
	}

	/** Abandons the current file: nothing has been sent to the server. */
	cancel(): void {
		this.reset();
		this.submissionMessage = '';
	}

	/** @returns true when the trip was accepted by the laboratory. */
	async submit(): Promise<boolean> {
		if (!this.file) {
			this.submissionError = 'Importez un fichier GPX avant de l’envoyer.';
			return false;
		}
		if (this.segments.length === 0) {
			this.submissionError = 'Le trajet doit contenir au moins un segment.';
			return false;
		}

		this.isSubmitting = true;
		this.submissionError = '';
		this.submissionMessage = '';
		try {
			await this.api.submit(this.file, this.trip?.operations ?? []);
			this.reset();
			this.submissionMessage = 'Votre trajet a été envoyé au laboratoire.';
			return true;
		} catch (err) {
			console.error('Erreur lors de l’envoi du trajet :', err);
			this.submissionError = describeApiError(err);
			return false;
		} finally {
			this.isSubmitting = false;
		}
	}

	private edit(operation: EditOperation): void {
		if (!this.trip || this.isSubmitting) return;
		try {
			this.trip = applyEdit(this.trip, operation);
		} catch (err) {
			if (!(err instanceof InvalidOperationError)) throw err;
			console.error('Modification ignorée :', err);
		}
	}

	private reset(): void {
		this.analysisToken++;
		this.isAnalyzing = false;
		this.file = null;
		this.trip = null;
		this.totals = { distanceMeters: 0, durationSeconds: 0, maxSpeed: 0 };
		this.error = '';
		this.submissionError = '';
	}
}
