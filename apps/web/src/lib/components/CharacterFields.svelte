<script lang="ts">
	/**
	 * The fields the core rules and enabled extensions add to a character
	 * (Region of origin; YRT's religion, touched level and animal), each under
	 * its extension's heading (the core rules have none),
	 * in extension order then declaration order. See docs/character-fields.md.
	 *
	 * The types are an asset's custom field types: dropdown, radio, counter
	 * (pips), switch, string (one line) and markdown (notes, the full width).
	 *
	 * mode "sheet": the Details tab. Values read through to each
	 * field's default; a text box reports its change when it loses focus, and
	 * notes as they're typed.
	 * mode "create": New Character. Every field starts empty and has a d6 when
	 * it rolls from an oracle; Create rolls whatever is still empty.
	 *
	 * A field whose `if` fails is hidden (its value is kept). The parent owns
	 * the values: `onset` hands it each change.
	 */
	import Select from '#lib/components/Select.svelte';
	import Combobox from '#lib/components/Combobox.svelte';
	import SegmentedRadio from '#lib/components/SegmentedRadio.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import MarkdownNotes from '#lib/components/MarkdownNotes.svelte';
	import { tooltip } from '#lib/actions/tooltip.js';
	import diceD6Svg from '#icons/dice-d6-light.svg?raw';
	import {
		characterFieldGroups,
		counterValue,
		fieldHint,
		fieldShown,
		fieldValue,
		findCharacterField,
		optionIndex,
		rollCharacterField,
		rollOracleTitle,
		valueLabel,
		type FieldOption,
		type ResolvedField,
	} from '#lib/characterFields.svelte.js';

	let {
		values,
		mode,
		onset,
	}: {
		values: Record<string, string> | undefined;
		mode: 'sheet' | 'create';
		onset: (field: ResolvedField, value: string) => void;
	} = $props();

	/** What's typed in a custom dropdown's search, by field id: offered as a
	 *  value of its own when it isn't one of the options. */
	let customSearch = $state<Record<string, string>>({});

	/** A custom dropdown's "Use "…"" row for the typed text, unless it names
	 *  an option already. */
	function customActions(f: ResolvedField) {
		const typed = (customSearch[f.id] ?? '').trim();
		if (!typed || f.options.some((o) => o.label.toLowerCase() === typed.toLowerCase())) return [];
		return [{ label: `Use “${typed}”`, value: `use ${typed}`, onselect: () => onset(f, typed) }];
	}

	const groups = $derived(characterFieldGroups());

	/** What the control shows: on the sheet, the value or its default; in New
	 *  Character, only what's been rolled or picked. */
	const shown = (f: ResolvedField) =>
		mode === 'sheet' ? fieldValue(f, values) : (values?.[f.id] ?? '');

	/** The field a die waits for: its roll's column field, while unset. */
	function waitingFor(f: ResolvedField): ResolvedField | null {
		const col = f.roll?.column;
		if (!col) return null;
		const other = findCharacterField(col.field);
		if (!other) return null;
		return optionIndex(other, fieldValue(other, values)) < 0 ? other : null;
	}

	/** A dropdown's options, and its value kept from a list not in use now
	 *  (Region of origin's Oray Hills with YRT off): it shows, by its label,
	 *  until another is picked. */
	function selectOptions(f: ResolvedField, v: string) {
		const opts = f.options.map((o) => ({ value: o.id, label: o.label }));
		return v && !f.options.some((o) => o.id === v)
			? [{ value: v, label: valueLabel(f, v) }, ...opts]
			: opts;
	}

	function roll(f: ResolvedField) {
		const r = rollCharacterField(f, values);
		if (r) onset(f, r.value);
	}
</script>

{#if groups.length}
	<div
		class="cf"
		class:cf--sheet={mode === 'sheet'}
		data-tour={mode === 'sheet' ? 'char-fields' : 'new-char-fields'}
	>
		{#each groups as g (g.source)}
			{@const visible = g.fields.filter((f) => fieldShown(f, values, findCharacterField))}
			{#if visible.length}
				<div class="cf-group">
					{#if mode === 'sheet'}
						<div class="cf-side" class:cf-side--blank={!g.heading}>{g.heading ?? ''}</div>
					{:else if g.heading}
						<div class="cf-heading">{g.heading}</div>
					{/if}
					<div class="cf-grid">
						{#each visible as f (f.id)}
							{@const v = shown(f)}
							{@const hint = fieldHint(f, v)}
							{@const waits = mode === 'create' ? waitingFor(f) : null}
							<div
								class="cf-field co-field"
								class:cf-field--wide={f.type === 'markdown'}
								data-tour={mode === 'sheet' ? `char-field-${f.id}` : `randomize-${f.id}`}
							>
								<span class="cf-label co-field-label" use:tooltip={hint}>{f.label}</span>
								<div class="cf-row co-name-row">
									{#if f.type === 'dropdown' && f.custom}
										<!-- A custom dropdown takes the options or any text typed. -->
										<Combobox
											items={f.options}
											getKey={(o: FieldOption) => o.id}
											getLabel={(o: FieldOption) => o.label}
											activeKey={v || null}
											onselect={(o: FieldOption) => onset(f, o.id)}
											triggerValue={valueLabel(f, v)}
											placeholder="—"
											searchPlaceholder="Search or type…"
											ariaLabel={f.label}
											clearItem={{ label: '—', onselect: () => onset(f, '') }}
											actions={customActions(f)}
											bind:search={() => customSearch[f.id] ?? '', (q) => (customSearch[f.id] = q)}
										/>
									{:else if f.type === 'dropdown'}
										<Select
											value={v}
											options={selectOptions(f, v)}
											placeholder="—"
											ariaLabel={f.label}
											onchange={(nv) => onset(f, nv)}
										/>
									{:else if f.type === 'radio'}
										<SegmentedRadio
											value={v}
											ariaLabel={f.label}
											labels="always"
											options={f.options.map((o) => ({
												value: o.id,
												label: o.label,
												text: o.label,
											}))}
											onchange={(nv) => onset(f, nv)}
										/>
									{:else if f.type === 'counter'}
										{@const n = counterValue(f, v)}
										{@const max = f.maxValue ?? 0}
										<div class="cf-pips" role="group" aria-label={f.label}>
											{#each { length: max } as _, j (j)}
												<button
													type="button"
													class="cf-pip"
													class:cf-pip--on={j < n}
													aria-label={`${f.label} ${j + 1}`}
													aria-pressed={j < n}
													onclick={() => onset(f, String(j < n ? j : j + 1))}
												></button>
											{/each}
											<span class="cf-count">{n}/{max}</span>
										</div>
									{:else if f.type === 'switch'}
										<Checkbox
											variant="switch"
											checked={v === '1'}
											ariaLabel={f.label}
											onCheckedChange={(c) => onset(f, c ? '1' : '0')}
										/>
									{:else if f.type === 'markdown'}
										{#if mode === 'sheet'}
											<MarkdownNotes
												value={v}
												placeholder={f.placeholder ?? 'Click to edit (markdown supported)'}
												rows={3}
												oninput={(nv) => onset(f, nv)}
											/>
										{:else}
											<textarea
												class="co-input cf-input"
												rows="3"
												value={v}
												placeholder={f.placeholder ?? ''}
												aria-label={f.label}
												oninput={(e) => onset(f, (e.currentTarget as HTMLTextAreaElement).value)}
											></textarea>
										{/if}
									{:else}
										<input
											class="co-input cf-input"
											type="text"
											value={v}
											placeholder={f.placeholder ?? ''}
											aria-label={f.label}
											oninput={mode === 'create'
												? (e) => onset(f, (e.currentTarget as HTMLInputElement).value)
												: undefined}
											onchange={mode === 'sheet'
												? (e) => onset(f, (e.currentTarget as HTMLInputElement).value.trim())
												: undefined}
										/>
									{/if}
									{#if mode === 'create' && f.roll}
										<button
											class="dice-btn"
											type="button"
											disabled={!!waits}
											onclick={() => roll(f)}
											use:tooltip={waits
												? `Pick a ${waits.label} first`
												: `Roll on ${rollOracleTitle(f)}`}
											aria-label={`Roll ${f.label}`}
											data-tour={`roll-${f.id}`}>{@html diceD6Svg}</button
										>
									{/if}
								</div>
							</div>
						{/each}
					</div>
				</div>
			{/if}
		{/each}
	</div>
{/if}

<style>
	.cf {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	/* In New Character: its own section, set off like "Also randomize". */
	.cf:not(.cf--sheet) {
		margin-top: 10px;
		padding-top: 8px;
		border-top: 1px solid var(--border);
	}
	.cf-heading {
		font-family: var(--font-ui);
		font-size: 0.7rem;
		font-weight: 800;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--text-dimmer);
		margin-bottom: 4px;
	}
	.cf-grid {
		display: flex;
		flex-direction: column;
		gap: 8px;
		flex: 1;
		min-width: 0;
	}
	.cf-row :global(.bui-select-trigger) {
		flex: 1;
		min-width: 0;
	}
	.cf-input {
		flex: 1;
		min-width: 0;
	}
	.cf-field--wide {
		grid-column: 1 / -1;
	}
	.cf-field--wide .cf-row {
		display: block;
	}
	/* A counter: pips like an asset card's, with the count beside them. */
	.cf-pips {
		display: flex;
		align-items: center;
		gap: 4px;
		flex-wrap: wrap;
	}
	.cf-pip {
		all: unset;
		box-sizing: border-box;
		width: 16px;
		height: 16px;
		border: 1.5px solid var(--text-accent);
		border-radius: 50%;
		cursor: pointer;
	}
	.cf-pip--on {
		background: var(--text-accent);
	}
	.cf-pip:focus-visible {
		outline: 2px solid var(--text-accent);
		outline-offset: 2px;
	}
	.cf-count {
		margin-left: 4px;
		font-family: var(--font-ui);
		font-size: 0.8rem;
		color: var(--text-muted);
	}

	/* On the sheet: a row like Stats and Vitals, with the heading as the
	   vertical side label and the fields two to a row (one on a phone). */
	.cf--sheet {
		gap: 0;
	}
	.cf--sheet .cf-group {
		display: flex;
		align-items: stretch;
		gap: 8px;
		border-top: 1px solid var(--border);
		padding-top: 8px;
		margin-top: 8px;
	}
	/* The first group starts the Details tab: no rule above it. */
	.cf--sheet .cf-group:first-child {
		border-top: none;
		padding-top: 0;
		margin-top: 0;
	}
	.cf-side {
		writing-mode: vertical-rl;
		transform: rotate(180deg);
		font-family: var(--font-ui);
		font-size: 0.55rem;
		font-weight: 800;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--text-dimmer);
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		border-left: 1px solid var(--border);
		padding-left: 6px;
		padding-right: 2px;
	}
	/* No heading (Delve, Lodestar): keep the column so the fields line up. */
	.cf-side--blank {
		min-width: 23px;
		box-sizing: border-box;
	}
	.cf--sheet .cf-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px 12px;
	}
	@media (max-width: 600px) {
		.cf--sheet .cf-grid {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
