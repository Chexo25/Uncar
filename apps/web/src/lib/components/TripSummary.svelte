<script lang="ts">
	import { Card, CardDescription, CardHeader, CardTitle } from '#lib/components/ui/card/index.js';
	import { formatTotalDuration } from '#lib/format.js';

	let {
		totalDistanceMeters,
		durationSeconds,
		maxSpeed
	}: { totalDistanceMeters: number; durationSeconds: number; maxSpeed: number } = $props();
</script>

<div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
	<Card>
		<CardHeader class="pb-2">
			<CardDescription>Distance totale</CardDescription>
			<CardTitle class="text-2xl">{(totalDistanceMeters / 1000).toFixed(2)} km</CardTitle>
		</CardHeader>
	</Card>

	<Card>
		<CardHeader class="pb-2">
			<CardDescription>Durée</CardDescription>
			<CardTitle class="text-2xl">{formatTotalDuration(durationSeconds)}</CardTitle>
		</CardHeader>
	</Card>

	<Card>
		<CardHeader class="pb-2">
			<CardDescription>Vitesse max</CardDescription>
			<CardTitle class="text-2xl">{maxSpeed.toFixed(1)} km/h</CardTitle>
		</CardHeader>
	</Card>
</div>
