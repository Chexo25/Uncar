<script lang="ts">
	import { onMount } from 'svelte';
	import { createApiClient } from '#lib/api/client.js';
	import AuthPanel from '#lib/components/AuthPanel.svelte';
	import SegmentTable from '#lib/components/SegmentTable.svelte';
	import TripSummary from '#lib/components/TripSummary.svelte';
	import UploadZone from '#lib/components/UploadZone.svelte';
	import { AccountState } from '#lib/state/account.svelte.js';
	import { TripSession } from '#lib/state/trip.svelte.js';

	const api = createApiClient();
	const account = new AccountState(api);
	const session = new TripSession(api);

	onMount(() => {
		void account.refresh();
	});

	async function submit() {
		if (!account.user) {
			session.submissionError = 'Connectez-vous pour envoyer votre trajet au laboratoire.';
			return;
		}
		if (await session.submit()) await account.refresh();
	}
</script>

<main class="max-w-6xl mx-auto p-6 space-y-6">
	<div class="w-full text-center py-4">
		<h1 class="text-3xl font-bold tracking-tight">Uncar</h1>
	</div>

	<AuthPanel {account} busy={session.isSubmitting} onSignedOut={() => session.cancel()} />
	<UploadZone {account} {session} />

	{#if session.segments.length > 0}
		<TripSummary
			totalDistanceMeters={session.totals.distanceMeters}
			durationSeconds={session.totals.durationSeconds}
			maxSpeed={session.totals.maxSpeed}
		/>
	{/if}

	{#if session.file}
		<SegmentTable {account} {session} onSubmit={submit} />
	{/if}
</main>
