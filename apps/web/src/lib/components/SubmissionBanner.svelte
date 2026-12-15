<script lang="ts">
	let { error = '', message = '' }: { error?: string; message?: string } = $props();
</script>

{#if error}
	<p class="text-sm text-destructive" role="alert">{error}</p>
{/if}
{#if message}
	<p class="text-sm text-green-700" role="status">{message}</p>
{/if}
