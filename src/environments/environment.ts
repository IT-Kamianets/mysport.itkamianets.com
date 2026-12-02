// This file can be replaced during build by using the `fileReplacements` array.
import { environment as environmentProd, type AppLanguage } from './environment.prod';

export type { AppLanguage };

export const environment: typeof environmentProd = {
	...environmentProd,
	production: false,
};
