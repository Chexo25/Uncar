<script lang="ts">
	import BikeIcon from '@lucide/svelte/icons/bike';
	import BusFrontIcon from '@lucide/svelte/icons/bus-front';
	import CarFrontIcon from '@lucide/svelte/icons/car-front';
	import FootprintsIcon from '@lucide/svelte/icons/footprints';
	import TrainFrontIcon from '@lucide/svelte/icons/train-front';

	let { mode }: { mode: string } = $props();
</script>

{#if mode === 'walk'}
	<FootprintsIcon size={16} />
{:else if mode === 'bike'}
	<BikeIcon size={16} />
{:else if mode === 'bus_tram'}
	<BusFrontIcon size={16} />
{:else if mode === 'train'}
	<TrainFrontIcon size={16} />
{:else if mode === 'car'}
	<CarFrontIcon size={16} />
{/if}
