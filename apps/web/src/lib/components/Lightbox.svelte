<script lang="ts">
	/**
	 * Lightbox — modal overlay for an enlarged image, or a gallery of them.
	 *
	 * Sized to fit-the-viewport: image scales until either 80vw or 80vh is hit
	 * (whichever comes first), preserving aspect ratio. Close via the corner
	 * button, the backdrop, or Escape.
	 *
	 * Usage:
	 *   <Lightbox src="/foes/wolf.webp" alt="Wolf" onclose={() => open = false} />
	 *   <Lightbox images={[{ src, caption }, …]} start={2} alt="Locus" onclose={…} />
	 *
	 * A gallery of two or more shows ‹ › arrows and a tracking dot per image,
	 * steps with ArrowLeft / ArrowRight and a left / right swipe, and wraps
	 * from the last image to the first. A caption shows under its image.
	 *
	 * bits-ui Dialog under the hood — Portal + Overlay + Content. Backdrop
	 * click closes via Overlay's click handler; Escape via Dialog.Root's
	 * onOpenChange.
	 */
	import { tooltip } from '#lib/actions/tooltip.js';
	import { swipe } from '#lib/actions/swipe.js';
	import { Dialog } from 'bits-ui';
	import { pushDialog, popDialog, overlayZ, contentZ } from '#lib/dialogStack.svelte.js';
	import xmarkSvg from '#icons/xmark-solid.svg?raw';

	let {
		src = '',
		alt = '',
		images,
		start = 0,
		onclose,
	}: {
		/** A single image (when `images` isn't given). */
		src?: string;
		alt?: string;
		/** A gallery: each image's URL and caption, in order. */
		images?: ReadonlyArray<{ src: string; caption?: string }>;
		/** The gallery image to open on. */
		start?: number;
		onclose: () => void;
	} = $props();

	const gallery = $derived(images?.length ? images : [{ src, caption: '' }]);
	const count = $derived(gallery.length);
	const many = $derived(count > 1);
	// svelte-ignore state_referenced_locally
	let index = $state(Math.min(Math.max(start, 0), Math.max(gallery.length - 1, 0)));
	const shown = $derived(gallery[Math.min(index, count - 1)] ?? { src, caption: '' });

	function step(by: number) {
		if (!many) return;
		index = (index + by + count) % count;
	}

	function onKey(e: KeyboardEvent) {
		if (!many) return;
		if (e.key === 'ArrowLeft') {
			step(-1);
			e.preventDefault();
		} else if (e.key === 'ArrowRight') {
			step(1);
			e.preventDefault();
		}
	}

	// bits-ui expects a bound `open` state; parent gates render with `{#if open}`
	// so we simply seed to `true` and route any close (Escape, backdrop) back
	// through `onclose`.
	let dialogOpen = $state(true);
	let stackDepth = $state(1);
	$effect(() => {
		if (!dialogOpen) return;
		stackDepth = pushDialog();
		return () => popDialog();
	});
</script>

<Dialog.Root
	bind:open={dialogOpen}
	onOpenChange={(next) => {
		if (!next) onclose();
	}}
>
	<Dialog.Portal>
		<!-- svelte-ignore a11y_click_events_have_key_events -->
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<Dialog.Overlay
			class="dialog-overlay dialog-overlay--dark lb-overlay"
			style="z-index: {overlayZ(stackDepth)}"
			onclick={onclose}
		/>
		<Dialog.Content
			class="lightbox"
			style="z-index: {contentZ(stackDepth)}"
			onkeydown={onKey}
			aria-label={many ? `${alt} — image ${index + 1} of ${count}` : alt || undefined}
		>
			<figure
				class="lb-figure"
				use:swipe={{ onswipe: (dir) => step(-dir), enabled: many }}
				data-lb-index={index}
			>
				<img class="lb-img" src={shown.src} alt={shown.caption || alt} draggable="false" />
				{#if shown.caption}
					<figcaption class="lb-caption">{shown.caption}</figcaption>
				{/if}
			</figure>
			{#if many}
				<button
					type="button"
					class="lb-arrow lb-arrow--prev"
					onclick={() => step(-1)}
					aria-label="Previous image">‹</button
				>
				<button
					type="button"
					class="lb-arrow lb-arrow--next"
					onclick={() => step(1)}
					aria-label="Next image">›</button
				>
				<div class="lb-dots">
					{#each { length: count } as _, i}
						<button
							type="button"
							class="lb-dot"
							class:is-active={i === index}
							onclick={() => (index = i)}
							aria-label={`Go to image ${i + 1}`}
							aria-current={i === index ? 'true' : undefined}
						></button>
					{/each}
				</div>
			{/if}
			<button
				type="button"
				class="lb-close"
				onclick={onclose}
				use:tooltip={'Close'}
				aria-label="Close">{@html xmarkSvg}</button
			>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>

<style>
	/* bits-ui portals Content + Overlay to <body>, so scope every rule
	   globally. z-index is set inline via dialogStack — see <script>. */
	:global(.lightbox) {
		position: fixed;
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
		background: transparent;
		outline: none;
	}

	:global(.lb-img) {
		display: block;
		max-width: 80vw;
		max-height: 80vh;
		width: auto;
		height: auto;
		object-fit: contain;
		border-radius: 6px;
		box-shadow: 0 18px 60px #00000080;
	}

	:global(.lb-figure) {
		margin: 0;
		user-select: none;
	}

	:global(.lb-caption) {
		max-width: 80vw;
		margin: 0.6rem auto 0;
		color: #f2f2f2;
		font-family: var(--font-ui);
		font-size: 0.85rem;
		line-height: 1.4;
		text-align: center;
		text-shadow: 0 1px 3px #000000cc;
	}

	:global(.lb-arrow) {
		position: absolute;
		top: 50%;
		transform: translateY(-50%);
		width: 40px;
		height: 56px;
		border: none;
		border-radius: 6px;
		background: rgba(0, 0, 0, 0.45);
		color: #fff;
		font-size: 2rem;
		line-height: 1;
		cursor: pointer;
		padding: 0;
	}
	:global(.lb-arrow:hover) {
		background: rgba(0, 0, 0, 0.7);
	}
	:global(.lb-arrow:focus-visible) {
		outline: 2px solid var(--text-accent);
		outline-offset: 2px;
	}
	:global(.lb-arrow--prev) {
		left: 8px;
	}
	:global(.lb-arrow--next) {
		right: 8px;
	}

	:global(.lb-dots) {
		display: flex;
		justify-content: center;
		gap: 8px;
		margin-top: 0.6rem;
	}
	:global(.lb-dot) {
		width: 9px;
		height: 9px;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: rgba(255, 255, 255, 0.4);
		cursor: pointer;
		transition:
			background 0.15s,
			transform 0.15s;
	}
	:global(.lb-dot:hover) {
		background: rgba(255, 255, 255, 0.7);
	}
	:global(.lb-dot.is-active) {
		background: rgba(255, 255, 255, 0.95);
		transform: scale(1.2);
	}
	:global(.lb-dot:focus-visible) {
		outline: 2px solid var(--text-accent);
		outline-offset: 2px;
	}

	:global(.lb-close) {
		position: absolute;
		top: -14px;
		right: -14px;
		width: 36px;
		height: 36px;
		border-radius: 50%;
		border: 1px solid var(--border-mid);
		background: var(--bg-card);
		color: var(--text);
		font-size: 1rem;
		line-height: 1;
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-shadow: 0 4px 14px #00000080;
		transition:
			background 0.12s,
			color 0.12s,
			border-color 0.12s;
	}
	:global(.lb-close svg) {
		width: 0.95rem;
		height: 0.95rem;
		fill: currentColor;
		display: block;
	}
	:global(.lb-close:hover) {
		background: var(--bg-hover);
		color: var(--text-accent);
		border-color: var(--text-accent);
	}
	:global(.lb-close:focus-visible) {
		outline: 2px solid var(--text-accent);
		outline-offset: 2px;
	}
</style>
