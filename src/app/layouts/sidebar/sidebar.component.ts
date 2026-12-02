import { NgOptimizedImage } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { LanguageService } from '@wawjs/ngx-translate';
import { ThemeService } from '@wawjs/ngx-ui';
import { AppTranslatePipe } from '../../core/i18n/translate.pipe';
import { AuthService } from '../../core/services/auth.service';

interface NavItem {
	icon: string;
	labelKey: string;
	mobileLabelKey: string;
	path: string;
	exact: boolean;
}

@Component({
	selector: 'app-sidebar',
	imports: [RouterLink, RouterLinkActive, NgOptimizedImage, AppTranslatePipe],
	templateUrl: './sidebar.component.html',
})
export class SidebarComponent {
	protected readonly authService = inject(AuthService);
	private readonly _languageService = inject(LanguageService);
	private readonly _themeService = inject(ThemeService);

	protected readonly mode = computed(() => this._themeService.mode() ?? 'light');
	protected readonly isEn = computed(() => this._languageService.language() === 'en');

	protected readonly navItems = computed<NavItem[]>(() => {
		this._languageService.language();
		return [
			{
				icon: 'fitness_center',
				labelKey: 'Тренування',
				mobileLabelKey: 'Тренування',
				path: '/training',
				exact: false,
			},
			{
				icon: 'calculate',
				labelKey: 'Калькулятор ОПМ',
				mobileLabelKey: 'ОПМ',
				path: '/orm',
				exact: false,
			},
			{
				icon: 'settings',
				labelKey: 'Налаштування',
				mobileLabelKey: 'Налашт.',
				path: '/settings',
				exact: false,
			},
		];
	});

	protected toggleTheme(): void {
		this._themeService.setMode(this.mode() === 'dark' ? 'light' : 'dark');
	}
}
