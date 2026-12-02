import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslateDirective } from '@wawjs/ngx-translate';
import { ThemeService } from '@wawjs/ngx-ui';
import { CompanyService } from '../../feature/company/company.service';

interface FooterPageLink {
	label: string;
	path: string;
}

@Component({
	selector: 'app-footer',
	imports: [RouterLink, TranslateDirective],
	templateUrl: './footer.component.html',
})
export class FooterComponent {
	private readonly _companyService = inject(CompanyService);
	private readonly _themeService = inject(ThemeService);

	protected readonly company = this._companyService.company;
	protected readonly currentYear = new Date().getFullYear();
	protected readonly pageLinks = computed<FooterPageLink[]>(() => [
		{
			label: 'Landing',
			path: '/',
		},
		{
			label: 'Login',
			path: '/login',
		},
		{
			label: 'Profile',
			path: '/profile',
		},
	]);
	protected readonly companyImage = computed(() =>
		(this._themeService.mode() ?? 'light') === 'dark' ? 'logo-dark.png' : 'logo-light.png',
	);
	protected readonly companyImageAlt = computed(() =>
		this.company().name ? this.company().name : 'Company image',
	);
}
