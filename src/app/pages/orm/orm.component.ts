import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '@wawjs/ngx-translate';
import { AppTranslatePipe } from '../../core/i18n/translate.pipe';

type Formula = 'epley' | 'brzycki' | 'lander' | 'lombardi';

@Component({
	selector: 'app-orm',
	imports: [FormsModule, DecimalPipe, AppTranslatePipe],
	template: `
		<div class="mx-auto max-w-2xl space-y-5 px-4 py-5 sm:space-y-6 sm:py-8">
			<!-- Header -->
			<div class="border-b-2 border-[var(--c-border)] pb-4">
				<h1 class="text-2xl font-black tracking-tight" style="color: var(--c-text-strong)">
					{{ 'Калькулятор ОПМ' | appTranslate }}
				</h1>
				<p class="mt-1 text-sm" style="color: var(--c-text-muted)">
					{{ 'Одноповторний максимум' | appTranslate }}
				</p>
			</div>

			<!-- Card: Inputs -->
			<div class="overflow-hidden rounded-[var(--radius-card)] border-2 border-[var(--c-border)] bg-[var(--c-bg-secondary)]">
				<div class="h-1.5" style="background: var(--c-primary)"></div>
				<div class="space-y-5 p-4 sm:p-5">

					<!-- Exercise selector (keeps weight & reps unchanged when switching) -->
					<div>
						<p class="mb-2 text-xs font-semibold uppercase tracking-wider" style="color: var(--c-text-muted)">
							{{ 'Швидкий вибір' | appTranslate }}
						</p>
						<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
							@for (exercise of exercises; track exercise) {
								<button
									class="theme-interactive min-h-10 rounded-full border-2 px-3 py-1.5 text-xs font-semibold transition-all sm:text-sm"
									[style.borderColor]="selectedExercise() === exercise ? 'var(--c-primary)' : 'var(--c-border)'"
									[style.background]="selectedExercise() === exercise ? 'var(--c-primary)' : 'var(--c-bg-primary)'"
									[style.color]="selectedExercise() === exercise ? '#fff' : 'var(--c-text)'"
									(click)="selectExercise(exercise)"
									type="button"
								>{{ exercise | appTranslate }}</button>
							}
						</div>
					</div>

					<!-- Weight & Reps inputs -->
					<div class="grid grid-cols-2 gap-3 sm:gap-4">
						<div>
							<label class="mb-1 block text-xs font-semibold" style="color: var(--c-text-muted)">
								{{ 'Вага' | appTranslate }} ({{ isEn() ? 'kg' : 'кг' }})
							</label>
							<input
								[ngModel]="weight()"
								(ngModelChange)="updateWeight($event)"
								type="number"
								inputmode="decimal"
								min="1"
								max="500"
								class="h-12 w-full rounded-[var(--radius-btn)] border-2 border-[var(--c-border)] bg-[var(--c-bg-primary)] px-3 text-lg font-bold outline-none focus:border-[color:var(--c-primary)]"
								style="color: var(--c-text-strong)"
							/>
						</div>
						<div>
							<label class="mb-1 block text-xs font-semibold" style="color: var(--c-text-muted)">
								{{ 'Повторення' | appTranslate }}
							</label>
							<input
								[ngModel]="reps()"
								(ngModelChange)="updateReps($event)"
								type="number"
								inputmode="numeric"
								min="1"
								max="36"
								class="h-12 w-full rounded-[var(--radius-btn)] border-2 border-[var(--c-border)] bg-[var(--c-bg-primary)] px-3 text-lg font-bold outline-none focus:border-[color:var(--c-primary)]"
								style="color: var(--c-text-strong)"
							/>
						</div>
					</div>

					<!-- Formula selector -->
					<div>
						<p class="mb-2 text-xs font-semibold uppercase tracking-wider" style="color: var(--c-text-muted)">
							{{ 'Формула' | appTranslate }}
						</p>
						<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
							@for (f of formulaOptions; track f.value) {
								<button
									class="theme-interactive min-h-10 rounded-full border-2 px-3 py-1.5 text-xs font-semibold transition-all sm:text-sm"
									[style.borderColor]="formula() === f.value ? 'var(--c-primary)' : 'var(--c-border)'"
									[style.background]="formula() === f.value ? 'var(--c-primary)' : 'var(--c-bg-primary)'"
									[style.color]="formula() === f.value ? '#fff' : 'var(--c-text)'"
									(click)="formula.set(f.value)"
									type="button"
								>{{ f.label }}</button>
							}
						</div>
					</div>
				</div>
			</div>

			<!-- Result banner -->
			<div
				class="rounded-[var(--radius-card)] border-2 p-5 text-center"
				[style.borderColor]="'var(--c-primary)'"
				style="background: var(--c-bg-secondary)"
			>
				<p class="mb-1 text-xs font-semibold uppercase tracking-wider" style="color: var(--c-text-muted)">
					{{ 'Одноповторний максимум' | appTranslate }} · {{ selectedExercise() | appTranslate }} ({{ currentFormulaLabel() }})
				</p>
				<p class="text-4xl font-black sm:text-5xl" style="color: var(--c-primary)">
					{{ orm1rm() | number: '1.1-1' }} {{ isEn() ? 'kg' : 'кг' }}
				</p>
			</div>

			<!-- Table: Відсотки від ОПМ -->
			<div class="overflow-hidden rounded-[var(--radius-card)] border-2 border-[var(--c-border)] bg-[var(--c-bg-secondary)]">
				<div class="h-1.5" style="background: var(--c-primary)"></div>
				<div class="p-5">
					<p class="mb-3 text-xs font-semibold uppercase tracking-wider" style="color: var(--c-text-muted)">
						{{ 'Відсотки від ОПМ' | appTranslate }}
					</p>
					<div class="overflow-x-auto">
						<table class="w-full text-sm">
							<thead>
								<tr class="border-b-2 border-[var(--c-border)]">
									<th class="pb-2 text-left font-semibold" style="color: var(--c-text-muted)">%</th>
									<th class="pb-2 text-right font-semibold" style="color: var(--c-text-muted)">{{ isEn() ? 'Weight (kg)' : 'Вага (кг)' }}</th>
									<th class="pb-2 text-right font-semibold" style="color: var(--c-text-muted)">{{ 'Таблиця повторень' | appTranslate }}</th>
								</tr>
							</thead>
							<tbody>
								@for (row of percentageRows(); track row.pct) {
									<tr
										class="border-b border-[var(--c-border)] transition-colors"
										[style.background]="row.pct === 100 ? 'color-mix(in srgb, var(--c-primary) 10%, transparent)' : 'transparent'"
									>
										<td class="py-2 font-bold" [style.color]="row.pct === 100 ? 'var(--c-primary)' : 'var(--c-text-strong)'">
											{{ row.pct }}%
										</td>
										<td class="py-2 text-right font-semibold" style="color: var(--c-text-strong)">
											{{ row.weight | number: '1.1-1' }}
										</td>
										<td class="py-2 text-right" style="color: var(--c-text-muted)">
											~{{ row.approxReps }} {{ isEn() ? 'reps' : 'повт.' }}
										</td>
									</tr>
								}
							</tbody>
						</table>
					</div>
				</div>
			</div>
		</div>
	`,
})
export class OrmComponent {
	private readonly _languageService = inject(LanguageService);

	readonly isEn = computed(() => this._languageService.language() === 'en');
	readonly weight = signal(100);
	readonly reps = signal(5);
	readonly formula = signal<Formula>('epley');
	readonly selectedExercise = signal<string>('Жим лежачи');

	readonly formulaOptions: { value: Formula; label: string }[] = [
		{ value: 'epley', label: 'Epley' },
		{ value: 'brzycki', label: 'Brzycki' },
		{ value: 'lander', label: 'Lander' },
		{ value: 'lombardi', label: 'Lombardi' },
	];

	readonly exercises: string[] = [
		'Жим лежачи',
		'Присідання',
		'Станова тяга',
		'Армійський жим',
	];

	readonly orm1rm = computed(() => {
		const w = Math.max(0, this.weight());
		const r = Math.min(36, Math.max(0, this.reps()));
		if (r <= 0 || w <= 0) return 0;
		if (r === 1) return w;
		switch (this.formula()) {
			case 'epley':
				return w * (1 + r / 30);
			case 'brzycki':
				return w * (36 / (37 - r));
			case 'lander': {
				const denom = 101.3 - 2.67123 * r;
				return denom > 5 ? (100 * w) / denom : w * (1 + r / 30);
			}
			case 'lombardi':
				return w * Math.pow(r, 0.1);
		}
	});

	readonly currentFormulaLabel = computed(
		() => this.formulaOptions.find((f) => f.value === this.formula())?.label ?? '',
	);

	readonly percentageRows = computed(() => {
		const max = this.orm1rm();
		const steps = [100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50];
		return steps.map((pct) => ({
			pct,
			weight: (max * pct) / 100,
			approxReps: this._approxReps(pct),
		}));
	});

	selectExercise(exercise: string): void {
		this.selectedExercise.set(exercise);
	}

	updateWeight(value: number | string | null): void {
		const parsed = Number(value);
		this.weight.set(Number.isFinite(parsed) ? Math.max(0, Math.min(1000, parsed)) : 0);
	}

	updateReps(value: number | string | null): void {
		const parsed = Number(value);
		this.reps.set(Number.isFinite(parsed) ? Math.max(0, Math.min(36, Math.round(parsed))) : 0);
	}

	private _approxReps(pct: number): number {
		// Approximate reps from % 1RM (Prilepin-inspired table)
		if (pct >= 100) return 1;
		if (pct >= 95) return 2;
		if (pct >= 90) return 3;
		if (pct >= 85) return 4;
		if (pct >= 80) return 5;
		if (pct >= 75) return 6;
		if (pct >= 70) return 8;
		if (pct >= 65) return 10;
		if (pct >= 60) return 12;
		if (pct >= 55) return 15;
		return 20;
	}
}
