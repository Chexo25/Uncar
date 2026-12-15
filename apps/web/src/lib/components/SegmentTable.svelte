<script lang="ts">
	import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import MergeIcon from '@lucide/svelte/icons/merge';
	import TrashIcon from '@lucide/svelte/icons/trash';
	import type { TransportMode } from '@uncar/shared';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Card, CardContent, CardHeader, CardTitle } from '#lib/components/ui/card/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#lib/components/ui/table/index.js';
	import ModeIcon from '#lib/components/ModeIcon.svelte';
	import { confidenceBadgeClass, formatDuration, formatSegmentTime } from '#lib/format.js';
	import { AVAILABLE_MODES } from '#lib/modes.js';
	import type { AccountState } from '#lib/state/account.svelte.js';
	import type { TripSession } from '#lib/state/trip.svelte.js';

	let { account, session, onSubmit }: { account: AccountState; session: TripSession; onSubmit: () => void } = $props();

	const segments = $derived(session.segments);
</script>

<Card class="mt-6">
	<CardHeader class="flex flex-row items-center justify-between">
		<CardTitle>Segments détectés ({segments.length})</CardTitle>
		<div class="flex flex-wrap items-center justify-end gap-2">
			<Button variant="outline" size="sm" onclick={() => session.undo()} disabled={!session.canUndo || session.isSubmitting}>
				Annuler la dernière modification
			</Button>
			<Button variant="outline" size="sm" onclick={() => session.cancel()} disabled={session.isSubmitting}>
				Annuler le fichier
			</Button>
			<Button size="sm" onclick={onSubmit} disabled={!account.user || session.isSubmitting || segments.length === 0}>
				{#if session.isSubmitting}
					<LoaderCircleIcon size={16} class="animate-spin" />
					Envoi en cours…
				{:else}
					Envoyer mes trajets au laboratoire
				{/if}
			</Button>
		</div>
	</CardHeader>
	{#if !account.user}
		<p class="px-6 text-sm text-muted-foreground">Connectez-vous pour envoyer ce trajet au laboratoire.</p>
	{/if}
	{#if segments.length === 0 && !session.isAnalyzing}
		<p class="px-6 text-sm text-muted-foreground">
			{session.canUndo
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
													<DropdownMenu.Item onclick={() => session.mergeWithPrevious(index)} disabled={session.isSubmitting}>
														<MergeIcon size={16} />
														Fusionner avec le précédent
													</DropdownMenu.Item>
												{/if}

												{#if index < segments.length - 1}
													<DropdownMenu.Item onclick={() => session.mergeWithNext(index)} disabled={session.isSubmitting}>
														<MergeIcon size={16} />
														Fusionner avec le suivant
													</DropdownMenu.Item>
												{/if}

												{#if segments.length > 1}
													<DropdownMenu.Separator />
												{/if}

												<DropdownMenu.Item
													class="text-destructive focus:text-destructive"
													onclick={() => session.deleteSegment(seg.id)}
													disabled={session.isSubmitting}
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
										disabled={session.isSubmitting}
										onValueChange={(v) => {
											if (v) session.setMode(seg.id, v as TransportMode);
										}}
									>
										<Select.Trigger class="h-8 w-[145px]">
											<span class="flex items-center gap-2">
												<ModeIcon mode={seg.mode} />
												{AVAILABLE_MODES.find((m) => m.value === seg.mode)?.label ?? seg.mode}
											</span>
										</Select.Trigger>
										<Select.Content>
											{#each AVAILABLE_MODES as option (option.value)}
												<Select.Item value={option.value} label={option.label}>
													<span class="flex items-center gap-2">
														<ModeIcon mode={option.value} />
														{option.label}
													</span>
												</Select.Item>
											{/each}
										</Select.Content>
									</Select.Root>
								</TableCell>

								<TableCell class="text-center">
									<span class="inline-block px-2 py-0.5 text-xs font-semibold rounded-full border {confidenceBadgeClass(seg.confidence)}">
										{seg.confidence} %
									</span>
								</TableCell>

								<TableCell>{formatSegmentTime(seg.startTime)}</TableCell>
								<TableCell>{formatSegmentTime(seg.endTime)}</TableCell>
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
