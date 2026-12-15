<script lang="ts">
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import UploadIcon from '@lucide/svelte/icons/upload';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Card, CardContent } from '#lib/components/ui/card/index.js';
	import SubmissionBanner from '#lib/components/SubmissionBanner.svelte';
	import type { AccountState } from '#lib/state/account.svelte.js';
	import type { TripSession } from '#lib/state/trip.svelte.js';

	let { account, session }: { account: AccountState; session: TripSession } = $props();

	let input: HTMLInputElement | undefined = $state();

	const disabled = $derived(!account.user || account.isLoading || session.isAnalyzing || session.isSubmitting);

	function handleChange(event: Event) {
		const target = event.target as HTMLInputElement;
		const file = target.files?.[0];
		if (!file) return;
		void session.load(file);
		// allow picking the same file again after a cancel
		target.value = '';
	}
</script>

<Card>
	<CardContent class="p-6 flex flex-col items-center justify-center space-y-4">
		<input bind:this={input} type="file" accept=".gpx" onchange={handleChange} class="hidden" {disabled} />

		<span title={!account.user ? 'Vous devez être connecté pour importer un fichier GPX.' : undefined}>
			<Button variant="default" {disabled} onclick={() => input?.click()}>
				{#if session.isAnalyzing}
					<LoaderCircleIcon size={16} class="animate-spin" />
					Analyse en cours...
				{:else}
					<UploadIcon size={16} />
					Importer un fichier GPX
				{/if}
			</Button>
		</span>

		{#if session.error}
			<p class="text-sm text-destructive font-medium">{session.error}</p>
		{/if}

		{#if session.fileName}
			<p class="text-sm text-muted-foreground">
				Fichier chargé : <span class="font-semibold text-foreground">{session.fileName}</span>
			</p>
		{/if}

		<SubmissionBanner error={session.submissionError} message={session.submissionMessage} />
	</CardContent>
</Card>
