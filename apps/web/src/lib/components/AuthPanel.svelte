<script lang="ts">
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import TrashIcon from '@lucide/svelte/icons/trash';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import type { AccountState } from '#lib/state/account.svelte.js';

	let {
		account,
		busy = false,
		onSignedOut
	}: { account: AccountState; busy?: boolean; onSignedOut: () => void } = $props();

	let authMode = $state<'sign-in' | 'sign-up'>('sign-in');
	let name = $state('');
	let email = $state('');
	let password = $state('');
	let consentAccepted = $state(false);

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (authMode === 'sign-up') {
			await account.signUp(name, email, password, consentAccepted);
		} else {
			await account.signIn(email, password);
		}
		if (account.user) {
			name = '';
			password = '';
			consentAccepted = false;
		}
	}

	async function handleSignOut() {
		if (await account.signOut()) onSignedOut();
	}

	async function handleDeleteAccount() {
		if (
			!window.confirm(
				'Cette action supprimera définitivement votre compte, vos trajets déposés et les fichiers GPX. Continuer ?'
			)
		) {
			return;
		}
		if (await account.deleteAccount()) onSignedOut();
	}

	function toggleMode() {
		authMode = authMode === 'sign-in' ? 'sign-up' : 'sign-in';
		account.error = '';
		account.message = '';
	}
</script>

<section class="rounded-lg border bg-card p-5 space-y-4" aria-live="polite">
	{#if account.isLoading}
		<p class="text-sm text-muted-foreground">Chargement de la session…</p>
	{:else if account.user}
		<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
			<div>
				<p class="font-semibold">{account.user.name} · {account.user.email}</p>
				<p class="text-sm text-muted-foreground">
					{account.submissionCount} trajet{account.submissionCount > 1 ? 's' : ''} déposé{account.submissionCount > 1 ? 's' : ''} au laboratoire
				</p>
			</div>
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button {...props} variant="outline" size="sm" title="Paramètres du compte">
							<SettingsIcon size={16} />
							Paramètres
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" class="w-64">
					<DropdownMenu.Item onclick={handleSignOut} disabled={account.isBusy || busy}>
						Déconnexion
					</DropdownMenu.Item>
					<DropdownMenu.Separator />
					<DropdownMenu.Item
						class="text-destructive focus:text-destructive"
						onclick={handleDeleteAccount}
						disabled={account.isBusy || busy}
					>
						<TrashIcon size={16} />
						Supprimer mon compte et mes données (RGPD)
					</DropdownMenu.Item>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		</div>
	{:else}
		<div class="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
			<div>
				<h2 class="font-semibold">
					{authMode === 'sign-in' ? 'Connexion au laboratoire' : 'Créer un compte'}
				</h2>
				<p class="text-sm text-muted-foreground">
					Connectez-vous pour déposer vos trajets et contribuer à la recherche.
				</p>
			</div>
			<form class="grid w-full gap-3 md:max-w-2xl md:grid-cols-2" onsubmit={handleSubmit}>
				{#if authMode === 'sign-up'}
					<label class="grid gap-1 text-sm">
						<span>Nom</span>
						<input class="h-10 rounded-md border bg-background px-3" type="text" autocomplete="name" bind:value={name} required />
					</label>
				{/if}
				<label class="grid gap-1 text-sm">
					<span>Email</span>
					<input class="h-10 rounded-md border bg-background px-3" type="email" autocomplete="email" bind:value={email} required />
				</label>
				<label class="grid gap-1 text-sm">
					<span>Mot de passe</span>
					<input
						class="h-10 rounded-md border bg-background px-3"
						type="password"
						autocomplete={authMode === 'sign-in' ? 'current-password' : 'new-password'}
						minlength="8"
						bind:value={password}
						required
					/>
				</label>
				{#if authMode === 'sign-up'}
					<label class="flex items-start gap-2 text-sm md:col-span-2">
						<input class="mt-1" type="checkbox" bind:checked={consentAccepted} required />
						<span>
							J’accepte que mes trajets GPX soient stockés et utilisés pour le laboratoire de recherche.
							Le compte et les données associées pourront être supprimés à tout moment.
						</span>
					</label>
				{/if}
				<div class="flex flex-wrap items-center gap-2 md:col-span-2">
					<Button type="submit" disabled={account.isBusy}>
						{account.isBusy
							? 'Veuillez patienter…'
							: authMode === 'sign-in'
								? 'Se connecter'
								: 'Créer mon compte'}
					</Button>
					<Button type="button" variant="ghost" onclick={toggleMode}>
						{authMode === 'sign-in' ? 'Créer un compte' : 'J’ai déjà un compte'}
					</Button>
				</div>
			</form>
		</div>
	{/if}
	{#if account.error}
		<p class="text-sm text-destructive" role="alert">{account.error}</p>
	{/if}
	{#if account.message}
		<p class="text-sm text-green-700" role="status">{account.message}</p>
	{/if}
</section>
