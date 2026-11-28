<script lang="ts">
	/**
	 * The Moves dialog's Adds stepper, −5 to +5, for action, spell and
	 * progress rolls. Its look is the dialog's (MovesDialog, `.md-adds-*`,
	 * `.md-adj`).
	 */
	let {
		value = $bindable(0),
		disabled = false,
	}: {
		value?: number;
		/** Off: a roll is under way, or a roll that needs a character has none. */
		disabled?: boolean;
	} = $props();
</script>

<span class="md-adds-label">Adds</span>
<button
	class="md-adj"
	onclick={() => (value = Math.max(-5, value - 1))}
	disabled={disabled || value <= -5}
	aria-label="Decrease adds">−</button
>
<span class="md-adds-val" class:positive={value > 0} class:negative={value < 0}
	>{value >= 0 ? '+' : ''}{value}</span
>
<button
	class="md-adj"
	onclick={() => (value = Math.min(5, value + 1))}
	disabled={disabled || value >= 5}
	aria-label="Increase adds">+</button
>
