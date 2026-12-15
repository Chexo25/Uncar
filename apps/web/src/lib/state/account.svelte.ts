import { authClient } from '#lib/auth/authClient.js';
import type { ApiClient } from '#lib/api/client.js';
import { describeApiError } from '#lib/api/messages.js';

export interface AccountUser {
	id: string;
	name: string;
	email: string;
}

export class AccountState {
	user = $state<AccountUser | null>(null);
	submissionCount = $state(0);
	isLoading = $state(true);
	isBusy = $state(false);
	error = $state('');
	message = $state('');

	constructor(private readonly api: ApiClient) {}

	async refresh(): Promise<void> {
		this.isLoading = true;
		this.error = '';
		try {
			const session = await authClient.getSession();
			if (session.error) throw new Error(session.error.message);

			this.user = session.data?.user ?? null;
			if (!this.user) {
				this.submissionCount = 0;
				return;
			}
			this.submissionCount = (await this.api.listSubmissions()).length;
		} catch (err) {
			console.error('Erreur lors du chargement de la session :', err);
			this.error = err instanceof Error ? describeError(err, 'Impossible de charger la session.') : 'Impossible de charger la session.';
			this.user = null;
			this.submissionCount = 0;
		} finally {
			this.isLoading = false;
		}
	}

	async signIn(email: string, password: string): Promise<void> {
		await this.run('Connexion réussie.', 'Échec de l’authentification.', async () => {
			const result = await authClient.signIn.email({ email, password });
			if (result.error) throw new Error(result.error.message);
		});
	}

	async signUp(name: string, email: string, password: string, consent: boolean): Promise<void> {
		if (!consent) {
			this.error = 'Le consentement RGPD est obligatoire pour créer un compte.';
			return;
		}
		await this.run('Compte créé et connecté.', 'Échec de l’authentification.', async () => {
			// `consent` is checked by the API before the account is created.
			const result = await authClient.signUp.email({ name, email, password, consent } as Parameters<
				typeof authClient.signUp.email
			>[0]);
			if (result.error) throw new Error(result.error.message);
		});
	}

	/** @returns true once signed out. */
	async signOut(): Promise<boolean> {
		return this.leave('Vous êtes déconnecté.', 'Échec de la déconnexion.', async () => {
			const result = await authClient.signOut();
			if (result.error) throw new Error(result.error.message);
		});
	}

	/** @returns true once the account and its data are deleted. */
	async deleteAccount(): Promise<boolean> {
		return this.leave('Votre compte et vos données ont été supprimés.', 'Échec de la suppression du compte.', async () => {
			const result = await authClient.deleteUser();
			if (result.error) throw new Error(result.error.message);
		});
	}

	private async run(success: string, failure: string, action: () => Promise<void>): Promise<void> {
		this.error = '';
		this.message = '';
		this.isBusy = true;
		try {
			await action();
			this.message = success;
			await this.refresh();
		} catch (err) {
			console.error('Erreur d’authentification :', err);
			this.error = describeError(err, failure);
		} finally {
			this.isBusy = false;
		}
	}

	private async leave(success: string, failure: string, action: () => Promise<void>): Promise<boolean> {
		this.error = '';
		this.message = '';
		this.isBusy = true;
		try {
			await action();
			this.user = null;
			this.submissionCount = 0;
			this.message = success;
			return true;
		} catch (err) {
			console.error(failure, err);
			this.error = describeError(err, failure);
			return false;
		} finally {
			this.isBusy = false;
		}
	}
}

function describeError(err: unknown, fallback: string): string {
	return err instanceof Error && err.message ? err.message : describeApiError(err) || fallback;
}
