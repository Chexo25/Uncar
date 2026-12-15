import type { TransportMode } from '@uncar/shared';

export const AVAILABLE_MODES: ReadonlyArray<{ value: TransportMode; label: string }> = [
	{ value: 'walk', label: 'Marche' },
	{ value: 'bike', label: 'Vélo' },
	{ value: 'bus_tram', label: 'Bus / Tram' },
	{ value: 'train', label: 'Train' },
	{ value: 'car', label: 'Voiture' }
];
