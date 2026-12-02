<script lang="ts">
	import { authClient } from '$lib/auth-client';
	import { parseGPX } from '$lib/parsers/gpxParser';
	import type { Segment } from '$lib/types/gpx';
	import { onMount } from 'svelte';
	import { parseGTFSStops, parseGTFSShapes } from '$lib/parsers/gtfsParser';	
	import GpxWorker from '$lib/workers/gpxWorker?worker';
	import type { GTFSStop, GTFSShape } from '$lib/types/gtfs';

	import {Button} from '$lib/components/ui/button';
	import {Card, CardContent, CardHeader, CardTitle, CardDescription} from '$lib/components/ui/card';
	import {Table,TableBody,TableCell,TableHead,TableHeader,TableRow} from '$lib/components/ui/table';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import * as Select from '$lib/components/ui/select';
	import BikeIcon from '@lucide/svelte/icons/bike';
	import BusFrontIcon from '@lucide/svelte/icons/bus-front';
	import CarFrontIcon from '@lucide/svelte/icons/car-front';
	import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
	import FootprintsIcon from '@lucide/svelte/icons/footprints';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import MergeIcon from '@lucide/svelte/icons/merge';
	import TrainFrontIcon from '@lucide/svelte/icons/train-front';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import TrashIcon from '@lucide/svelte/icons/trash';
	import UploadIcon from '@lucide/svelte/icons/upload';
    
    let totalDistanceMeters = $state<number>(0);
    let durationSeconds = $state<number>(0);
    let maxSpeed = $state<number>(0);
	let segments = $state<Segment[]>([]);
    let editHistory = $state<Segment[][]>([]);
    let fileName = $state<string>('');
    let rawGpxFile = $state<File | null>(null);
    let error = $state<string>('');
	let gtfsStops = $state<GTFSStop[]>([]);
	let filbleuShapes = $state<Map<string, GTFSShape>>(new Map());
	let remiShapes = $state<Map<string, GTFSShape>>(new Map());
	let isAnalyzing = $state<boolean>(false);
    let currentUser = $state<{ id: string; name: string; email: string } | null>(null);
    let submissionCount = $state(0);
    let isAccountLoading = $state(true);
    let isAuthBusy = $state(false);
    let isSubmitting = $state(false);
    let authMode = $state<'sign-in' | 'sign-up'>('sign-in');
    let authName = $state('');
    let authEmail = $state('');
    let authPassword = $state('');
    let consentAccepted = $state(false);
    let accountError = $state('');
    let accountMessage = $state('');
    let submissionError = $state('');
    let submissionMessage = $state('');
    let activeFileReader: FileReader | null = null;
    let activeWorker: Worker | null = null;

	onMount(async () => {
		void refreshAccountData();

		try {
			const [filbleuStopsRes, remiStopsRes, filbleuShapesRes, remiShapesRes] = await Promise.all([
				fetch('/gtfs/filbleu/stops.txt'),
				fetch('/gtfs/remi/stops.txt'),
				fetch('/gtfs/filbleu/shapes.txt'),
				fetch('/gtfs/remi/shapes.txt')
			]);

			const [filbleuStopsTxt, remiStopsTxt, filbleuShapesTxt, remiShapesTxt] = await Promise.all([
				filbleuStopsRes.text(),
				remiStopsRes.text(),
				filbleuShapesRes.text(),
				remiShapesRes.text()
			]);

			const filbleuStops = parseGTFSStops(filbleuStopsTxt, 'filbleu');
			const remiStops = parseGTFSStops(remiStopsTxt, 'remi');
			gtfsStops = [...filbleuStops, ...remiStops];

			filbleuShapes = parseGTFSShapes(filbleuShapesTxt, 'filbleu');
			remiShapes = parseGTFSShapes(remiShapesTxt, 'remi');

		} catch (e) {
			console.error('Erreur lors du chargement des fichiers GTFS :', e);
		}
	});

    function handleFileUpload(event: Event) {
        const input = event.target as HTMLInputElement;
		if (!currentUser) {
			error = 'Vous devez être connecté pour importer un fichier GPX.';
			input.value = '';
			return;
		}
        if (!input.files || input.files.length === 0) return;

        const file = input.files[0];
		clearCurrentTrip();
		rawGpxFile = file;
        fileName = file.name;
        error = '';
		submissionError = '';
		submissionMessage = '';
        isAnalyzing = true;

        const reader = new FileReader();
		activeFileReader = reader;

        reader.onload = (e) => {
			if (activeFileReader !== reader) return;
			activeFileReader = null;
            const content = e.target?.result as string;
            if (!content) {
				error = 'Le fichier GPX est vide ou illisible.';
                isAnalyzing = false;
                return;
            }

            try {
                const parsedPoints = parseGPX(content);
                const worker = new GpxWorker();
				activeWorker = worker;
                const plainStops = gtfsStops.map((s) => ({
                    id: s.id,
                    name: s.name,
                    lat: s.lat,
                    lon: s.lon,
                    type: s.type
                }));

                const plainFilbleuShapes = Array.from(filbleuShapes.values()).map((s) => ({
                    id: s.id,
                    points: s.points.map((p) => ({ lat: p.lat, lon: p.lon })),
                    bbox: { ...s.bbox },
                    routeType: s.routeType
                }));

                const plainRemiShapes = Array.from(remiShapes.values()).map((s) => ({
                    id: s.id,
                    points: s.points.map((p) => ({ lat: p.lat, lon: p.lon })),
                    bbox: { ...s.bbox },
                    routeType: s.routeType
                }));

                const plainPoints = parsedPoints.map((p) => ({
                    lat: p.lat,
                    lon: p.lon,
                    time: p.time instanceof Date ? p.time.toISOString() : p.time,
                    speed: p.speed,
                    calculatedSpeed: p.calculatedSpeed,
                    distance: p.distance
                }));

                worker.onmessage = (msgEvent: MessageEvent) => {
					if (activeWorker !== worker) return;
					activeWorker = null;
                    isAnalyzing = false;
                    if (msgEvent.data.success) {
                        segments = msgEvent.data.segments;
                        totalDistanceMeters = msgEvent.data.totalDistanceMeters;
                        durationSeconds = msgEvent.data.durationSeconds;
                        maxSpeed = msgEvent.data.maxSpeed;
                    } else {
                        error = msgEvent.data.error;
                    }
                    worker.terminate();
                };

                worker.onerror = (err) => {
					if (activeWorker !== worker) return;
					activeWorker = null;
                    console.error("Erreur dans le Web Worker :", err);
                    error = "Erreur pendant l'analyse dans le Worker.";
                    isAnalyzing = false;
                    worker.terminate();
                };

                worker.postMessage({
                    parsedPoints: plainPoints,
                    gtfsStops: plainStops,
                    filbleuShapes: plainFilbleuShapes,
                    remiShapes: plainRemiShapes
                });

            } catch (err) {
				activeWorker?.terminate();
				activeWorker = null;
                console.error("Erreur lors de la lecture du GPX :", err);
                error = "Impossible de lire le fichier GPX.";
                isAnalyzing = false;
            }
        };

		reader.onerror = () => {
			if (activeFileReader !== reader) return;
			activeFileReader = null;
			error = 'Impossible de lire le fichier GPX.';
			isAnalyzing = false;
		};

        reader.readAsText(file);
    }

	function clearCurrentTrip() {
		if (activeFileReader?.readyState === FileReader.LOADING) {
			activeFileReader.abort();
		}
		activeFileReader = null;
		activeWorker?.terminate();
		activeWorker = null;
		isAnalyzing = false;
		rawGpxFile = null;
		fileName = '';
		segments = [];
		editHistory = [];
		totalDistanceMeters = 0;
		durationSeconds = 0;
		maxSpeed = 0;
		error = '';
		submissionError = '';

		const input = document.getElementById('fileInput') as HTMLInputElement | null;
		if (input) input.value = '';
	}

	function cancelCurrentFile() {
		clearCurrentTrip();
		submissionMessage = '';
	}

	function saveEditSnapshot() {
		editHistory = [...editHistory, [...segments]];
	}

	function undoLastEdit() {
		const previousSegments = editHistory.at(-1);
		if (!previousSegments) return;
		editHistory = editHistory.slice(0, -1);
		segments = [...previousSegments];
	}

	async function refreshAccountData() {
		isAccountLoading = true;
		accountError = '';

		try {
			const sessionResult = await authClient.getSession();
			if (sessionResult.error) {
				throw new Error(sessionResult.error.message);
			}

			currentUser = sessionResult.data?.user ?? null;
			if (!currentUser) {
				submissionCount = 0;
				return;
			}

			const response = await fetch('/api/submissions');
			const result = (await response.json()) as {
				submissions?: Array<{ id: string }>;
				error?: string;
			};
			if (!response.ok) {
				throw new Error(result.error ?? 'Impossible de charger vos trajets déposés.');
			}

			submissionCount = result.submissions?.length ?? 0;
		} catch (err) {
			console.error('Erreur lors du chargement de la session :', err);
			accountError = err instanceof Error ? err.message : 'Impossible de charger la session.';
			currentUser = null;
			submissionCount = 0;
		} finally {
			isAccountLoading = false;
		}
	}

	async function handleAuthSubmit(event: SubmitEvent) {
		event.preventDefault();
		accountError = '';
		accountMessage = '';

		if (authMode === 'sign-up' && !consentAccepted) {
			accountError = 'Le consentement RGPD est obligatoire pour créer un compte.';
			return;
		}

		isAuthBusy = true;
		try {
			const result =
				authMode === 'sign-up'
					? await authClient.signUp.email({
							name: authName,
							email: authEmail,
							password: authPassword,
							consentGivenAt: new Date()
						})
					: await authClient.signIn.email({
							email: authEmail,
							password: authPassword
						});

			if (result.error) {
				throw new Error(result.error.message);
			}

			authName = '';
			authPassword = '';
			consentAccepted = false;
			accountMessage = authMode === 'sign-up' ? 'Compte créé et connecté.' : 'Connexion réussie.';
			await refreshAccountData();
		} catch (err) {
			console.error('Erreur d’authentification :', err);
			accountError = err instanceof Error ? err.message : 'Échec de l’authentification.';
		} finally {
			isAuthBusy = false;
		}
	}

	async function handleSignOut() {
		accountError = '';
		accountMessage = '';
		isAuthBusy = true;
		try {
			const result = await authClient.signOut();
			if (result.error) {
				throw new Error(result.error.message);
			}
			currentUser = null;
			submissionCount = 0;
			clearCurrentTrip();
			accountMessage = 'Vous êtes déconnecté.';
		} catch (err) {
			console.error('Erreur lors de la déconnexion :', err);
			accountError = err instanceof Error ? err.message : 'Échec de la déconnexion.';
		} finally {
			isAuthBusy = false;
		}
	}

	async function handleDeleteAccount() {
		if (
			!window.confirm(
				'Cette action supprimera définitivement votre compte, vos trajets déposés et les fichiers GPX. Continuer ?'
			)
		) {
			return;
		}

		accountError = '';
		accountMessage = '';
		isAuthBusy = true;
		try {
			const result = await authClient.deleteUser();
			if (result.error) {
				throw new Error(result.error.message);
			}
			currentUser = null;
			submissionCount = 0;
			clearCurrentTrip();
			accountMessage = 'Votre compte et vos données ont été supprimés.';
		} catch (err) {
			console.error('Erreur lors de la suppression du compte :', err);
			accountError = err instanceof Error ? err.message : 'Échec de la suppression du compte.';
		} finally {
			isAuthBusy = false;
		}
	}

	async function submitToLaboratory() {
		if (!rawGpxFile) {
			submissionError = 'Importez un fichier GPX avant de l’envoyer.';
			return;
		}
		if (segments.length === 0) {
			submissionError = 'Le trajet doit contenir au moins un segment.';
			return;
		}
		if (!currentUser) {
			submissionError = 'Connectez-vous pour envoyer votre trajet au laboratoire.';
			return;
		}

		isSubmitting = true;
		submissionError = '';
		submissionMessage = '';
		try {
			const formData = new FormData();
			formData.set('file', rawGpxFile, rawGpxFile.name);
			formData.set('segments', JSON.stringify(segments));

			const response = await fetch('/api/submissions', {
				method: 'POST',
				body: formData
			});
			const result = (await response.json()) as { error?: string };
			if (!response.ok) {
				throw new Error(result.error ?? 'Impossible d’envoyer le trajet.');
			}

			submissionMessage = 'Votre trajet a été envoyé au laboratoire.';
			clearCurrentTrip();
			await refreshAccountData();
		} catch (err) {
			console.error('Erreur lors de l’envoi du trajet :', err);
			submissionError = err instanceof Error ? err.message : 'Échec de l’envoi du trajet.';
		} finally {
			isSubmitting = false;
		}
	}

	function formatDuration(seconds: number): string {
		const m = Math.floor(seconds / 60);
		const s = Math.floor(seconds % 60);
		return `${m}m ${s}s`;
	}

	function getConfidenceBadgeClass(confidence: number): string {
		if (confidence >= 80) return 'bg-green-100 text-green-800 border-green-300';
		if (confidence >= 60) return 'bg-yellow-100 text-yellow-800 border-yellow-300';
		return 'bg-red-100 text-red-800 border-red-300';
	}

	function formatSegmentTime(time: Date): string {
		return time.toLocaleString([], {
			day: '2-digit',
			month: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit'
		});
	}
	const AVAILABLE_MODES = [
		{ value: 'walk', label: 'Marche' },
		{ value: 'bike', label: 'Vélo' },
		{ value: 'bus_tram', label: 'Bus / Tram' },
		{ value: 'train', label: 'Train' },
		{ value: 'car', label: 'Voiture' }
	];

	function handleModeChange(segmentId: string | number, newMode: string) {
		if (isSubmitting) return;
		const targetSegment = segments.find((segment) => segment.id === segmentId);
		if (!targetSegment || targetSegment.mode === newMode) return;
		saveEditSnapshot();
		segments = segments.map((seg) =>
			seg.id === segmentId
				? { ...seg, mode: newMode as Segment['mode'], confidence: 100 }
				: seg
		);
	}

	function handleMergeWithNext(index: number) {
		if (isSubmitting) return;
		if (index < 0 || index >= segments.length - 1) return;
		saveEditSnapshot();

		const first = segments[index];
		const second = segments[index + 1];

		const newStartTime = new Date(first.startTime);
		const newEndTime = new Date(second.endTime);
		const newDistance = first.distanceMeters + second.distanceMeters;
		const newDuration = Math.max(1, (newEndTime.getTime() - newStartTime.getTime()) / 1000);
		const newAvgSpeed = newDistance / newDuration;
		const dominantMode = first.distanceMeters >= second.distanceMeters ? first.mode : second.mode;

		const merged: Segment = {
			...first,
			mode: dominantMode,
			confidence: 100,
			startTime: newStartTime,
			endTime: newEndTime,
			distanceMeters: newDistance,
			durationSeconds: newDuration,
			avgSpeed: newAvgSpeed,
			points: [...(first.points || []), ...(second.points || [])]
		};

		segments = [
			...segments.slice(0, index),
			merged,
			...segments.slice(index + 2)
		];
	}

	function handleMergeWithPrevious(index: number) {
		if (index <= 0) return;
		handleMergeWithNext(index - 1);
	}

	function handleDeleteSegment(segmentId: string | number) {
		if (isSubmitting || !segments.some((segment) => segment.id === segmentId)) return;
		saveEditSnapshot();
		segments = segments.filter((seg) => seg.id !== segmentId);
	}

</script>

{#snippet ModeIcon(mode: string)}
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
{/snippet}

<main class="max-w-6xl mx-auto p-6 space-y-6">
	<div class="w-full text-center py-4">
		<h1 class="text-3xl font-bold tracking-tight">Uncar</h1>
	</div>

	<section class="rounded-lg border bg-card p-5 space-y-4" aria-live="polite">
		{#if isAccountLoading}
			<p class="text-sm text-muted-foreground">Chargement de la session…</p>
		{:else if currentUser}
			<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
				<div>
					<p class="font-semibold">{currentUser.name} · {currentUser.email}</p>
					<p class="text-sm text-muted-foreground">
						{submissionCount} trajet{submissionCount > 1 ? 's' : ''} déposé{submissionCount > 1 ? 's' : ''} au laboratoire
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
						<DropdownMenu.Item onclick={handleSignOut} disabled={isAuthBusy || isSubmitting}>
							Déconnexion
						</DropdownMenu.Item>
						<DropdownMenu.Separator />
						<DropdownMenu.Item
							class="text-destructive focus:text-destructive"
							onclick={handleDeleteAccount}
							disabled={isAuthBusy || isSubmitting}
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
				<form class="grid w-full gap-3 md:max-w-2xl md:grid-cols-2" onsubmit={handleAuthSubmit}>
					{#if authMode === 'sign-up'}
						<label class="grid gap-1 text-sm">
							<span>Nom</span>
							<input
								class="h-10 rounded-md border bg-background px-3"
								type="text"
								autocomplete="name"
								bind:value={authName}
								required
							/>
						</label>
					{/if}
					<label class="grid gap-1 text-sm">
						<span>Email</span>
						<input
							class="h-10 rounded-md border bg-background px-3"
							type="email"
							autocomplete="email"
							bind:value={authEmail}
							required
						/>
					</label>
					<label class="grid gap-1 text-sm">
						<span>Mot de passe</span>
						<input
							class="h-10 rounded-md border bg-background px-3"
							type="password"
							autocomplete={authMode === 'sign-in' ? 'current-password' : 'new-password'}
							minlength="8"
							bind:value={authPassword}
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
						<Button type="submit" disabled={isAuthBusy}>
							{isAuthBusy
								? 'Veuillez patienter…'
								: authMode === 'sign-in'
									? 'Se connecter'
									: 'Créer mon compte'}
						</Button>
						<Button
							type="button"
							variant="ghost"
							onclick={() => {
								authMode = authMode === 'sign-in' ? 'sign-up' : 'sign-in';
								accountError = '';
								accountMessage = '';
							}}
						>
							{authMode === 'sign-in' ? 'Créer un compte' : 'J’ai déjà un compte'}
						</Button>
					</div>
				</form>
			</div>
		{/if}
		{#if accountError}
			<p class="text-sm text-destructive" role="alert">{accountError}</p>
		{/if}
		{#if accountMessage}
			<p class="text-sm text-green-700" role="status">{accountMessage}</p>
		{/if}
	</section>

	<Card>
		<CardContent class="p-6 flex flex-col items-center justify-center space-y-4">
			<input 
				type="file" 
				accept=".gpx" 
				onchange={handleFileUpload} 
				id="fileInput" 
				class="hidden" 
				disabled={!currentUser || isAccountLoading || isAnalyzing || isSubmitting}
			/>
			
			<span title={!currentUser ? 'Vous devez être connecté pour importer un fichier GPX.' : undefined}>
				<Button
					variant="default"
					disabled={!currentUser || isAccountLoading || isAnalyzing || isSubmitting}
					onclick={() => document.getElementById('fileInput')?.click()}
				>
					{#if isAnalyzing}
						<LoaderCircleIcon size={16} class="animate-spin" />
						Analyse en cours...
					{:else}
						<UploadIcon size={16} />
						Importer un fichier GPX
					{/if}
				</Button>
			</span>

			{#if error}
				<p class="text-sm text-destructive font-medium">{error}</p>
			{/if}

			{#if fileName}
				<p class="text-sm text-muted-foreground">
					Fichier chargé : <span class="font-semibold text-foreground">{fileName}</span>
				</p>
			{/if}

			{#if submissionError}
				<p class="text-sm text-destructive" role="alert">{submissionError}</p>
			{/if}
			{#if submissionMessage}
				<p class="text-sm text-green-700" role="status">{submissionMessage}</p>
			{/if}
		</CardContent>
	</Card>

	{#if segments.length > 0}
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
					<CardTitle class="text-2xl">
						{Math.floor(durationSeconds / 3600)}h {Math.floor((durationSeconds % 3600) / 60)}m
					</CardTitle>
				</CardHeader>
			</Card>

			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Vitesse max</CardDescription>
					<CardTitle class="text-2xl">{maxSpeed.toFixed(1)} km/h</CardTitle>
				</CardHeader>
			</Card>
		</div>
	{/if}

	{#if rawGpxFile}
		<Card class="mt-6">
			<CardHeader class="flex flex-row items-center justify-between">
				<CardTitle>Segments détectés ({segments.length})</CardTitle>
				<div class="flex flex-wrap items-center justify-end gap-2">
					<Button
						variant="outline"
						size="sm"
						onclick={undoLastEdit}
						disabled={editHistory.length === 0 || isSubmitting}
					>
						Annuler la dernière modification
					</Button>
					<Button
						variant="outline"
						size="sm"
						onclick={cancelCurrentFile}
						disabled={isSubmitting}
					>
						Annuler le fichier
					</Button>
					<Button
						size="sm"
						onclick={submitToLaboratory}
						disabled={!currentUser || isSubmitting || segments.length === 0}
					>
						{#if isSubmitting}
							<LoaderCircleIcon size={16} class="animate-spin" />
							Envoi en cours…
						{:else}
							Envoyer mes trajets au laboratoire
						{/if}
					</Button>
				</div>
			</CardHeader>
			{#if !currentUser}
				<p class="px-6 text-sm text-muted-foreground">
					Connectez-vous pour envoyer ce trajet au laboratoire.
				</p>
			{/if}
			{#if segments.length === 0 && !isAnalyzing}
				<p class="px-6 text-sm text-muted-foreground">
					{editHistory.length > 0
						? 'Aucun segment. Annulez la dernière modification pour restaurer le trajet.'
						: 'Aucun segment détecté dans le fichier.'}
				</p>
			{/if}
			<CardContent>
				{#if segments.length > 0}
				<div class="border rounded-md">
					<Table>
						<TableHeader class="sticky top-0 bg-background z-10">
							<TableRow>
								<TableHead>Segment</TableHead>
								<TableHead>Mode de transport</TableHead>
								<TableHead class="text-center">Confiance</TableHead>
								<TableHead>Début</TableHead>
								<TableHead>Fin</TableHead>
								<TableHead class="text-right">Distance</TableHead>
								<TableHead class="text-right">Durée</TableHead>
								<TableHead class="text-right">Vitesse moy.</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{#each segments as seg, index (seg.id)}
								<TableRow>
									<TableCell class="font-medium whitespace-nowrap">
										<div class="flex items-center gap-1">
											<DropdownMenu.Root>
												<DropdownMenu.Trigger>
													{#snippet child({ props })}
														<Button {...props} variant="ghost" size="icon" class="h-7 w-7" title="Actions">
															<EllipsisVerticalIcon size={16} />
														</Button>
													{/snippet}
												</DropdownMenu.Trigger>

												<DropdownMenu.Content align="start" class="w-56">
													{#if index > 0}
														<DropdownMenu.Item onclick={() => handleMergeWithPrevious(index)} disabled={isSubmitting}>
															<MergeIcon size={16} />
															Fusionner avec le précédent
														</DropdownMenu.Item>
													{/if}

													{#if index < segments.length - 1}
														<DropdownMenu.Item onclick={() => handleMergeWithNext(index)} disabled={isSubmitting}>
															<MergeIcon size={16} />
															Fusionner avec le suivant
														</DropdownMenu.Item>
													{/if}

													{#if segments.length > 1}
														<DropdownMenu.Separator />
													{/if}

													<DropdownMenu.Item
														class="text-destructive focus:text-destructive"
														onclick={() => handleDeleteSegment(seg.id)}
														disabled={isSubmitting}
													>
														<TrashIcon size={16} />
														Supprimer le segment
													</DropdownMenu.Item>
												</DropdownMenu.Content>
											</DropdownMenu.Root>

											<span>#{seg.id}</span>
										</div>
									</TableCell>

									<TableCell>
										<Select.Root
											type="single"
											value={seg.mode}
											disabled={isSubmitting}
											onValueChange={(v) => {
												if (v) handleModeChange(seg.id, v);
											}}
										>
											<Select.Trigger class="h-8 w-[145px]">
												<span class="flex items-center gap-2">
													{@render ModeIcon(seg.mode)}
													{AVAILABLE_MODES.find((m) => m.value === seg.mode)?.label ?? seg.mode}
												</span>
											</Select.Trigger>
											<Select.Content>
												{#each AVAILABLE_MODES as option}
													<Select.Item value={option.value} label={option.label}>
														<span class="flex items-center gap-2">
															{@render ModeIcon(option.value)}
															{option.label}
														</span>
													</Select.Item>
												{/each}
											</Select.Content>
										</Select.Root>
									</TableCell>

									<TableCell class="text-center">
										<span
											class="inline-block px-2 py-0.5 text-xs font-semibold rounded-full border {getConfidenceBadgeClass(
												seg.confidence
											)}"
										>
											{seg.confidence} %
										</span>
									</TableCell>

									<TableCell>{formatSegmentTime(new Date(seg.startTime))}</TableCell>
									<TableCell>{formatSegmentTime(new Date(seg.endTime))}</TableCell>
									<TableCell class="text-right">{seg.distanceMeters.toFixed(1)} m</TableCell>
									<TableCell class="text-right">{formatDuration(seg.durationSeconds)}</TableCell>
									<TableCell class="text-right">{(seg.avgSpeed * 3.6).toFixed(1)} km/h</TableCell>

								</TableRow>
							{/each}
						</TableBody>
					</Table>
				</div>
				{/if}
			</CardContent>
		</Card>
	{/if}
</main>